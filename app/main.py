"""ClipForge web API.

Run locally:  uvicorn app.main:app --reload
"""

import os
import shutil
import uuid
from pathlib import Path

from fastapi import BackgroundTasks, FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .pipeline import process

DATA_DIR = Path(os.getenv("DATA_DIR", "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR = Path(__file__).parent / "static"
ALLOWED_SUFFIXES = {".mp4", ".mov", ".mkv", ".webm", ".avi"}

# In-memory job store. Jobs are lost on restart; fine for an MVP.
jobs: dict[str, dict] = {}

app = FastAPI(title="ClipForge", version="0.1.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.post("/api/jobs", status_code=202)
def create_job(background: BackgroundTasks, file: UploadFile = File(...)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        raise HTTPException(400, f"Unsupported file type. Use one of: {', '.join(sorted(ALLOWED_SUFFIXES))}")

    job_id = uuid.uuid4().hex[:12]
    job_dir = DATA_DIR / job_id
    job_dir.mkdir(parents=True)
    source = job_dir / f"source{suffix}"
    with source.open("wb") as out:
        shutil.copyfileobj(file.file, out)

    jobs[job_id] = {"status": "queued", "logs": [], "clips": [], "error": None}
    background.add_task(_run_job, job_id, job_dir, source)
    return {"id": job_id}


def _run_job(job_id: str, job_dir: Path, source: Path) -> None:
    job = jobs[job_id]
    job["status"] = "running"
    try:
        job["clips"] = process(job_dir, source, job["logs"].append)
        job["status"] = "done"
    except Exception as exc:  # surface any failure to the UI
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
        "clips": [
            {**c, "url": f"/api/jobs/{job_id}/clips/{c['file']}"} for c in job["clips"]
        ],
    }


@app.get("/api/jobs/{job_id}/clips/{filename}")
def get_clip(job_id: str, filename: str):
    job = jobs.get(job_id)
    if job is None or filename not in {c["file"] for c in job["clips"]}:
        raise HTTPException(404, "Clip not found")
    return FileResponse(DATA_DIR / job_id / filename, media_type="video/mp4", filename=filename)
