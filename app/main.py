"""ClipsXlove web API. Run with: uvicorn app.main:app --reload"""

import shutil
import uuid
from pathlib import Path
from urllib.parse import urlparse

from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .pipeline import process

DATA_DIR = Path("data")
DATA_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR = Path(__file__).parent / "static"
ALLOWED_SUFFIXES = {".mp4", ".mov", ".mkv", ".webm", ".avi"}
MAX_UPLOAD_BYTES = 500 * 1024 * 1024
YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be"}

jobs: dict[str, dict] = {}
app = FastAPI(title="ClipsXlove", version="0.2.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


def _valid_youtube_url(url: str) -> bool:
    try:
        parsed = urlparse(url.strip())
        return parsed.scheme == "https" and (parsed.hostname or "").lower() in YOUTUBE_HOSTS
    except ValueError:
        return False


@app.post("/api/jobs", status_code=202)
def create_job(
    background: BackgroundTasks,
    file: UploadFile | None = File(default=None),
    url: str | None = Form(default=None),
):
    if (file is None) == (not url):
        raise HTTPException(400, "Provide either a video file or a YouTube URL.")

    job_id = uuid.uuid4().hex[:12]
    job_dir = DATA_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    jobs[job_id] = {"status": "queued", "logs": [], "clips": [], "error": None}

    if file is not None:
        suffix = Path(file.filename or "").suffix.lower()
        if suffix not in ALLOWED_SUFFIXES:
            raise HTTPException(400, "Unsupported video file type.")
        source = job_dir / f"source{suffix}"
        size = 0
        with source.open("wb") as out:
            while chunk := file.file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    out.close()
                    source.unlink(missing_ok=True)
                    job_dir.rmdir()
                    jobs.pop(job_id, None)
                    raise HTTPException(413, "Video exceeds the 500 MB upload limit.")
                out.write(chunk)
        background.add_task(_run_job, job_id, job_dir, source)
    else:
        clean_url = url.strip()
        if not _valid_youtube_url(clean_url):
            jobs.pop(job_id, None)
            shutil.rmtree(job_dir, ignore_errors=True)
            raise HTTPException(400, "Please enter a valid HTTPS YouTube video URL.")
        background.add_task(_run_youtube_job, job_id, job_dir, clean_url)

    return {"id": job_id}


def _run_youtube_job(job_id: str, job_dir: Path, url: str) -> None:
    job = jobs[job_id]
    job["status"] = "running"
    try:
        job["logs"].append("Getting your permitted YouTube video…")
        from yt_dlp import YoutubeDL

        options = {
            "format": "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b",
            "outtmpl": str(job_dir / "source.%(ext)s"),
            "merge_output_format": "mp4",
            "noplaylist": True,
            "max_filesize": MAX_UPLOAD_BYTES,
            "match_filter": "duration <= 7200",
            "quiet": True,
            "no_warnings": True,
        }
        with YoutubeDL(options) as ydl:
            ydl.download([url])
        candidates = [p for p in job_dir.glob("source.*") if p.suffix.lower() in ALLOWED_SUFFIXES]
        if not candidates:
            raise RuntimeError("Could not obtain a supported video file from that URL.")
        source = candidates[0]
        job["logs"].append("Video ready. Starting AI clipping…")
        job["clips"] = process(job_dir, source, job["logs"].append)
        job["status"] = "done"
    except Exception as exc:
        job["status"] = "failed"
        job["error"] = str(exc)


def _run_job(job_id: str, job_dir: Path, source: Path) -> None:
    job = jobs[job_id]
    job["status"] = "running"
    try:
        job["clips"] = process(job_dir, source, job["logs"].append)
        job["status"] = "done"
    except Exception as exc:
        job["status"] = "failed"
        job["error"] = str(exc)


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str):
    job = jobs.get(job_id)
    if job is None:
        raise HTTPException(404, "Job not found")
    return {
        "id": job_id,
        "status": job["status"],
        "logs": job["logs"],
        "error": job["error"],
        "clips": [{**c, "url": f"/api/jobs/{job_id}/clips/{c['file']}"} for c in job["clips"]],
    }


@app.get("/api/jobs/{job_id}/clips/{filename}")
def get_clip(job_id: str, filename: str):
    job = jobs.get(job_id)
    if job is None or filename not in {c["file"] for c in job["clips"]}:
        raise HTTPException(404, "Clip not found")
    return FileResponse(DATA_DIR / job_id / filename, media_type="video/mp4", filename=filename)
