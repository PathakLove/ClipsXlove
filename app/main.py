"""ClipForge web API.

Run locally:  uvicorn app.main:app --reload
"""

import json
import os
import re
import shutil
import subprocess
import uuid
from pathlib import Path

from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .captions import TEMPLATES, Word
from .pipeline import DEFAULT_MAX_SECONDS, DEFAULT_MIN_SECONDS, MAX_CLIPS, TRANSCRIPT_FILE, process
from .render import RenderOptions, apply_overrides, render_clip

DATA_DIR = Path(os.getenv("DATA_DIR", "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR = Path(__file__).parent / "static"
ALLOWED_SUFFIXES = {".mp4", ".mov", ".mkv", ".webm", ".avi"}
SAFE_JOB_ID = re.compile(r"^[0-9a-f]{12}$")
SAFE_FILE = re.compile(r"^(clip|render)_[0-9a-f]{8}\.mp4$|^thumb_[0-9a-f]{8}\.jpg$")
MAX_RENDER_SECONDS = 120
MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB, matches the web app limit

# In-memory job store. Jobs are lost on restart; fine for an MVP.
jobs: dict[str, dict] = {}

app = FastAPI(title="ClipForge", version="0.2.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


class RenderRequest(BaseModel):
    start: float = Field(ge=0)
    end: float = Field(gt=0)
    aspect: str = "9:16"
    template: str = "classic"
    highlight: bool = True
    captions: bool = True
    title: str | None = Field(default=None, max_length=200)
    brand: str | None = Field(default=None, max_length=200)
    # Word index -> replacement text. Empty text removes that word.
    overrides: dict[int, str] = Field(default_factory=dict)


class ThumbnailRequest(BaseModel):
    time: float = Field(ge=0)


def _job_or_404(job_id: str) -> dict:
    if not SAFE_JOB_ID.match(job_id):
        raise HTTPException(404, "Job not found")
    job = jobs.get(job_id)
    if job is None:
        raise HTTPException(404, "Job not found")
    return job


def _source_file(job_dir: Path) -> Path:
    for path in job_dir.glob("source.*"):
        return path
    raise HTTPException(409, "Source video is missing for this job.")


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/templates")
def list_templates():
    return {"templates": list(TEMPLATES), "aspects": ["9:16", "1:1", "16:9"]}


@app.post("/api/jobs", status_code=202)
def create_job(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    min_seconds: int = Form(DEFAULT_MIN_SECONDS),
    max_seconds: int = Form(DEFAULT_MAX_SECONDS),
    max_clips: int = Form(MAX_CLIPS),
    template: str = Form("classic"),
    highlight: bool = Form(True),
):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        raise HTTPException(400, f"Unsupported file type. Use one of: {', '.join(sorted(ALLOWED_SUFFIXES))}")
    if not (5 <= min_seconds <= max_seconds <= MAX_RENDER_SECONDS):
        raise HTTPException(400, f"Clip length must be between 5 and {MAX_RENDER_SECONDS} seconds, min <= max.")
    if not (1 <= max_clips <= 10):
        raise HTTPException(400, "max_clips must be between 1 and 10.")
    if template not in TEMPLATES:
        raise HTTPException(400, f"template must be one of: {', '.join(TEMPLATES)}")

    job_id = uuid.uuid4().hex[:12]
    job_dir = DATA_DIR / job_id
    job_dir.mkdir(parents=True)
    source = job_dir / f"source{suffix}"
    with source.open("wb") as out:
        shutil.copyfileobj(file.file, out)

    jobs[job_id] = {"status": "queued", "logs": [], "clips": [], "error": None, "renders": {}}
    options = {
        "min_seconds": min_seconds,
        "max_seconds": max_seconds,
        "max_clips": max_clips,
        "template": template,
        "highlight": highlight,
    }
    background.add_task(_run_job, job_id, job_dir, source, options)
    return {"id": job_id}


def _run_job(job_id: str, job_dir: Path, source: Path, options: dict) -> None:
    job = jobs[job_id]
    job["status"] = "running"
    try:
        job["clips"] = process(job_dir, source, job["logs"].append, **options)
        job["status"] = "done"
    except Exception as exc:  # surface any failure to the UI
        job["status"] = "failed"
        job["error"] = str(exc)


def _validate_options(min_seconds: int, max_seconds: int, max_clips: int, template: str) -> dict:
    if not (5 <= min_seconds <= max_seconds <= MAX_RENDER_SECONDS):
        raise HTTPException(400, f"Clip length must be between 5 and {MAX_RENDER_SECONDS} seconds, min <= max.")
    if not (1 <= max_clips <= 10):
        raise HTTPException(400, "max_clips must be between 1 and 10.")
    if template not in TEMPLATES:
        raise HTTPException(400, f"template must be one of: {', '.join(TEMPLATES)}")
    return {"min_seconds": min_seconds, "max_seconds": max_seconds, "max_clips": max_clips, "template": template}


@app.post("/api/jobs/raw", status_code=202)
async def create_job_raw(
    request: Request,
    background: BackgroundTasks,
    filename: str,
    min_seconds: int = DEFAULT_MIN_SECONDS,
    max_seconds: int = DEFAULT_MAX_SECONDS,
    max_clips: int = MAX_CLIPS,
    template: str = "classic",
    highlight: bool = True,
):
    """Stream a raw video body straight to disk. Used for URL imports, so the
    file is never held in memory. The size limit is enforced while streaming."""
    suffix = Path(filename).suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        raise HTTPException(400, f"Unsupported file type. Use one of: {', '.join(sorted(ALLOWED_SUFFIXES))}")
    options = _validate_options(min_seconds, max_seconds, max_clips, template)
    options["highlight"] = highlight

    job_id = uuid.uuid4().hex[:12]
    job_dir = DATA_DIR / job_id
    job_dir.mkdir(parents=True)
    source = job_dir / f"source{suffix}"
    written = 0
    try:
        with source.open("wb") as out:
            async for chunk in request.stream():
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(413, "File is larger than the 2 GB limit.")
                out.write(chunk)
    except HTTPException:
        shutil.rmtree(job_dir, ignore_errors=True)
        raise
    if written == 0:
        shutil.rmtree(job_dir, ignore_errors=True)
        raise HTTPException(400, "The uploaded file is empty.")

    jobs[job_id] = {"status": "queued", "logs": [], "clips": [], "error": None, "renders": {}}
    background.add_task(_run_job, job_id, job_dir, source, options)
    return {"id": job_id}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str):
    job = _job_or_404(job_id)
    return {
        "id": job_id,
        "status": job["status"],
        "logs": job["logs"],
        "error": job["error"],
        "clips": [
            {**c, "url": f"/api/jobs/{job_id}/clips/{c['file']}"} for c in job["clips"]
        ],
    }


@app.get("/api/jobs/{job_id}/transcript")
def get_transcript(job_id: str):
    _job_or_404(job_id)
    path = DATA_DIR / job_id / TRANSCRIPT_FILE
    if not path.exists():
        raise HTTPException(404, "Transcript is not ready yet.")
    return json.loads(path.read_text(encoding="utf-8"))


@app.get("/api/jobs/{job_id}/clips/{filename}")
def get_clip(job_id: str, filename: str):
    job = _job_or_404(job_id)
    allowed = {c["file"] for c in job["clips"]} | set(job["renders"].values())
    if filename not in allowed:
        raise HTTPException(404, "Clip not found")
    return FileResponse(DATA_DIR / job_id / filename, media_type="video/mp4", filename=filename)


@app.get("/api/jobs/{job_id}/files/{filename}")
def get_file(job_id: str, filename: str):
    _job_or_404(job_id)
    if not SAFE_FILE.match(filename):
        raise HTTPException(404, "File not found")
    path = (DATA_DIR / job_id / filename).resolve()
    if not path.is_file() or DATA_DIR.resolve() not in path.parents:
        raise HTTPException(404, "File not found")
    media = "image/jpeg" if filename.endswith(".jpg") else "video/mp4"
    return FileResponse(path, media_type=media, filename=filename)


@app.post("/api/jobs/{job_id}/clips/{filename}/render", status_code=202)
def start_render(job_id: str, filename: str, body: RenderRequest, background: BackgroundTasks):
    job = _job_or_404(job_id)
    if job["status"] != "done":
        raise HTTPException(409, "Clips are not ready yet.")
    if filename not in {c["file"] for c in job["clips"]}:
        raise HTTPException(404, "Clip not found")
    if body.end <= body.start:
        raise HTTPException(400, "end must be after start.")
    if body.end - body.start > MAX_RENDER_SECONDS:
        raise HTTPException(400, f"A clip can be at most {MAX_RENDER_SECONDS} seconds.")
    try:
        options = RenderOptions(
            aspect=body.aspect,
            template=body.template,
            highlight=body.highlight,
            captions=body.captions,
            title=body.title,
            brand=body.brand,
        ).validated()
    except ValueError as exc:
        raise HTTPException(400, str(exc))

    render_id = uuid.uuid4().hex[:8]
    out_name = f"render_{render_id}.mp4"
    job["renders"][render_id] = out_name
    background.add_task(_run_render, job_id, render_id, filename, body, options)
    return {"renderId": render_id, "file": out_name, "status": "queued"}


def _run_render(job_id: str, render_id: str, clip_file: str, body: RenderRequest, options: RenderOptions) -> None:
    job_dir = DATA_DIR / job_id
    state = jobs[job_id].setdefault("render_state", {})
    state[render_id] = {"status": "running", "error": None}
    try:
        data = json.loads((job_dir / TRANSCRIPT_FILE).read_text(encoding="utf-8"))
        words = [Word(w["start"], w["end"], w["text"]) for w in data["words"]]
        words = apply_overrides(words, body.overrides)
        # Clip-relative editing: the source video is cut at the absolute timestamps.
        render_clip(
            _source_file(job_dir),
            job_dir / jobs[job_id]["renders"][render_id],
            body.start,
            body.end,
            words,
            job_dir,
            options,
        )
        state[render_id] = {"status": "done", "error": None}
    except Exception as exc:
        state[render_id] = {"status": "failed", "error": str(exc)[:300]}


@app.get("/api/jobs/{job_id}/renders/{render_id}")
def get_render(job_id: str, render_id: str):
    job = _job_or_404(job_id)
    if render_id not in job["renders"]:
        raise HTTPException(404, "Render not found")
    state = job.get("render_state", {}).get(render_id, {"status": "queued", "error": None})
    return {
        "renderId": render_id,
        "status": state["status"],
        "error": state["error"],
        "file": job["renders"][render_id] if state["status"] == "done" else None,
    }


@app.post("/api/jobs/{job_id}/clips/{filename}/thumbnail")
def make_thumbnail(job_id: str, filename: str, body: ThumbnailRequest):
    """Extract one frame as a 1280x720 JPEG, the size YouTube accepts for thumbnails."""
    job = _job_or_404(job_id)
    allowed = {c["file"] for c in job["clips"]} | set(job["renders"].values())
    if filename not in allowed:
        raise HTTPException(404, "Clip not found")
    job_dir = DATA_DIR / job_id
    source = (job_dir / filename).resolve()
    if not source.is_file() or job_dir.resolve() not in source.parents:
        raise HTTPException(404, "Clip not found")

    thumb_name = f"thumb_{uuid.uuid4().hex[:8]}.jpg"
    cmd = [
        "ffmpeg", "-y", "-ss", f"{body.time:.3f}", "-i", str(source),
        "-frames:v", "1",
        "-vf", "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720",
        "-q:v", "3", str(job_dir / thumb_name),
    ]
    try:
        subprocess.run(cmd, check=True, capture_output=True)
    except subprocess.CalledProcessError as exc:
        raise HTTPException(500, f"Could not extract a frame: {exc.stderr[-200:].decode(errors='ignore')}")
    return {"file": thumb_name, "url": f"/api/jobs/{job_id}/files/{thumb_name}"}
