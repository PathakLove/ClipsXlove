import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    main.jobs.clear()
    return TestClient(main.app)


def make_done_job(tmp_path: Path, job_id: str = "abcdef012345") -> str:
    job_dir = tmp_path / job_id
    job_dir.mkdir()
    (job_dir / "source.mp4").write_bytes(b"fake-source")
    (job_dir / "clip_1.mp4").write_bytes(b"fake-clip")
    (job_dir / "transcript.json").write_text(json.dumps({
        "segments": [],
        "words": [
            {"index": 0, "start": 1.0, "end": 1.4, "text": "hello"},
            {"index": 1, "start": 1.4, "end": 1.9, "text": "world"},
        ],
    }))
    main.jobs[job_id] = {
        "status": "done", "logs": [], "error": None,
        "clips": [{"file": "clip_1.mp4", "title": "Hook", "score": 90, "start": 1.0, "end": 20.0}],
        "renders": {},
    }
    return job_id


def test_upload_rejects_bad_options(client):
    files = {"file": ("talk.mp4", b"data", "video/mp4")}
    assert client.post("/api/jobs", files=files, data={"template": "comic"}).status_code == 400
    assert client.post("/api/jobs", files=files, data={"min_seconds": 50, "max_seconds": 20}).status_code == 400
    assert client.post("/api/jobs", files=files, data={"max_clips": 99}).status_code == 400


def test_upload_rejects_unsupported_extension(client):
    res = client.post("/api/jobs", files={"file": ("notes.txt", b"x", "text/plain")})
    assert res.status_code == 400


def test_unknown_job_is_404(client):
    assert client.get("/api/jobs/aaaaaaaaaaaa").status_code == 404
    assert client.get("/api/jobs/not-a-valid-id").status_code == 404


def test_transcript_is_served_for_finished_job(client, tmp_path):
    job_id = make_done_job(tmp_path)
    res = client.get(f"/api/jobs/{job_id}/transcript")
    assert res.status_code == 200
    assert res.json()["words"][0]["text"] == "hello"


def test_render_with_overrides_runs_and_reports_done(client, tmp_path, monkeypatch):
    captured = {}

    def fake_render(source, out, start, end, words, workdir, options):
        captured["texts"] = [w.text for w in words]
        captured["options"] = options
        out.write_bytes(b"rendered")

    monkeypatch.setattr(main, "render_clip", fake_render)
    job_id = make_done_job(tmp_path)

    res = client.post(
        f"/api/jobs/{job_id}/clips/clip_1.mp4/render",
        json={"start": 1.0, "end": 16.0, "aspect": "1:1", "overrides": {"1": "WORLD"}, "title": "New"},
    )
    assert res.status_code == 202
    render_id = res.json()["renderId"]

    status = client.get(f"/api/jobs/{job_id}/renders/{render_id}").json()
    assert status["status"] == "done"
    assert captured["texts"] == ["hello", "WORLD"]
    assert captured["options"].aspect == "1:1"
    assert status["file"].startswith("render_")

    served = client.get(f"/api/jobs/{job_id}/clips/{status['file']}")
    assert served.status_code == 200


def test_render_failure_is_reported(client, tmp_path, monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError("ffmpeg exploded")

    monkeypatch.setattr(main, "render_clip", boom)
    job_id = make_done_job(tmp_path)
    render_id = client.post(
        f"/api/jobs/{job_id}/clips/clip_1.mp4/render", json={"start": 1.0, "end": 10.0}
    ).json()["renderId"]
    status = client.get(f"/api/jobs/{job_id}/renders/{render_id}").json()
    assert status["status"] == "failed"
    assert "ffmpeg exploded" in status["error"]


def test_render_rejects_bad_ranges_and_unknown_clip(client, tmp_path):
    job_id = make_done_job(tmp_path)
    url = f"/api/jobs/{job_id}/clips/clip_1.mp4/render"
    assert client.post(url, json={"start": 5.0, "end": 4.0}).status_code == 400
    assert client.post(url, json={"start": 0.0, "end": 500.0}).status_code == 400
    assert client.post(f"/api/jobs/{job_id}/clips/clip_9.mp4/render", json={"start": 0, "end": 5}).status_code == 404


def test_render_rejects_unknown_aspect(client, tmp_path):
    job_id = make_done_job(tmp_path)
    res = client.post(
        f"/api/jobs/{job_id}/clips/clip_1.mp4/render",
        json={"start": 0.0, "end": 5.0, "aspect": "4:3"},
    )
    assert res.status_code == 400


def test_file_route_blocks_path_traversal(client, tmp_path):
    job_id = make_done_job(tmp_path)
    assert client.get(f"/api/jobs/{job_id}/files/..%2Fsource.mp4").status_code == 404
    assert client.get(f"/api/jobs/{job_id}/files/source.mp4").status_code == 404


def test_thumbnail_rejects_unknown_clip(client, tmp_path):
    job_id = make_done_job(tmp_path)
    assert client.post(f"/api/jobs/{job_id}/clips/nope.mp4/thumbnail", json={"time": 1}).status_code == 404


def test_raw_upload_streams_to_disk_and_starts_job(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "process", lambda *a, **k: [])
    res = client.post(
        "/api/jobs/raw?filename=talk.mp4&min_seconds=20&max_seconds=40&max_clips=2&template=neon",
        content=b"0123456789",
        headers={"Content-Type": "video/mp4"},
    )
    assert res.status_code == 202
    job_id = res.json()["id"]
    assert (tmp_path / job_id / "source.mp4").read_bytes() == b"0123456789"


def test_raw_upload_rejects_empty_body_and_bad_extension(client):
    assert client.post("/api/jobs/raw?filename=talk.mp4", content=b"").status_code == 400
    assert client.post("/api/jobs/raw?filename=notes.txt", content=b"x").status_code == 400
