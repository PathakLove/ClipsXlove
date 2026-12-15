"""The clipping pipeline: transcribe -> pick moments with an LLM -> render clips."""

import json
import os
import subprocess
from pathlib import Path
from typing import Callable

import httpx

from .captions import Word, build_ass

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "small")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
MAX_CLIPS = int(os.getenv("MAX_CLIPS", "3"))
MIN_CLIP_SECONDS = 15
MAX_CLIP_SECONDS = 60

_whisper = None


def _get_whisper():
    # Imported lazily so the API and tests start fast without loading the model.
    global _whisper
    if _whisper is None:
        from faster_whisper import WhisperModel

        _whisper = WhisperModel(WHISPER_MODEL, device="auto", compute_type="int8")
    return _whisper


def transcribe(video: Path) -> tuple[list[dict], list[Word]]:
    """Return (segments for the LLM, word-level timestamps for captions)."""
    segments_iter, _info = _get_whisper().transcribe(
        str(video), word_timestamps=True, vad_filter=True
    )
    segments: list[dict] = []
    words: list[Word] = []
    for seg in segments_iter:
        segments.append({"start": seg.start, "end": seg.end, "text": seg.text.strip()})
        for w in seg.words or []:
            words.append(Word(w.start, w.end, w.word.strip()))
    return segments, words


PROMPT = """You are an expert short-form video editor (YouTube Shorts, Instagram Reels).
Below is a timestamped transcript of a long video.

Pick the {n} most engaging, self-contained moments that work as a vertical short.
Rules:
- Each clip must be between {min_s} and {max_s} seconds long.
- Start on a strong hook. End on a natural sentence break.
- Only use start and end times that appear in the transcript.
- Do not pick overlapping moments.

Respond with JSON only, in exactly this shape:
{{"clips": [{{"start": <number, seconds>, "end": <number, seconds>, "title": "<short title>", "score": <integer 0-100>}}]}}

Transcript:
{transcript}
"""


def pick_clips(segments: list[dict]) -> list[dict]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set. Add it to your .env file.")

    transcript = "\n".join(
        f"[{s['start']:.1f}-{s['end']:.1f}] {s['text']}" for s in segments
    )
    prompt = PROMPT.format(
        n=MAX_CLIPS, min_s=MIN_CLIP_SECONDS, max_s=MAX_CLIP_SECONDS, transcript=transcript
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.4},
    }
    resp = httpx.post(url, params={"key": api_key}, json=body, timeout=120)
    resp.raise_for_status()
    text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
    clips = json.loads(text).get("clips", [])

    valid = []
    for c in clips:
        duration = float(c["end"]) - float(c["start"])
        # Small tolerance on both sides, since the model is not exact.
        if float(c["start"]) >= 0 and MIN_CLIP_SECONDS - 5 <= duration <= MAX_CLIP_SECONDS + 5:
            valid.append(c)
    valid.sort(key=lambda c: -int(c.get("score", 0)))
    return valid[:MAX_CLIPS]


def render_clip(
    source: Path, out_path: Path, start: float, end: float, words: list[Word], workdir: Path
) -> None:
    """Cut [start, end], crop to 9:16, and burn in captions with ffmpeg."""
    # ffmpeg runs inside workdir, so every path must be absolute.
    source = source.resolve()
    out_path = out_path.resolve()
    workdir = workdir.resolve()

    duration = end - start
    relative = [
        Word(max(0.0, w.start - start), max(0.0, w.end - start), w.text)
        for w in words
        if w.end > start and w.start < end
    ]
    ass_file = workdir / "captions.ass"
    ass_file.write_text(build_ass(relative, duration=duration), encoding="utf-8")

    # scale to 1920 tall, then take the centre 1080 wide. Works for landscape and portrait input.
    video_filter = f"scale=-2:1920,crop=1080:1920,ass={ass_file.name}"
    cmd = [
        "ffmpeg", "-y",
        "-ss", f"{start:.3f}",
        "-i", str(source),
        "-t", f"{duration:.3f}",
        "-vf", video_filter,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        str(out_path),
    ]
    subprocess.run(cmd, cwd=workdir, check=True, capture_output=True)


def process(job_dir: Path, source: Path, log: Callable[[str], None]) -> list[dict]:
    log("Transcribing audio (this takes a while on long videos)...")
    segments, words = transcribe(source)
    log(f"Transcribed {len(words)} words. Asking Gemini for the best moments...")

    clips = pick_clips(segments)
    if not clips:
        raise RuntimeError("Gemini did not return any usable clips for this video.")

    results = []
    for i, clip in enumerate(clips, start=1):
        out = job_dir / f"clip_{i}.mp4"
        log(f"Rendering clip {i}/{len(clips)}: {clip.get('title', 'untitled')}")
        render_clip(source, out, float(clip["start"]), float(clip["end"]), words, job_dir)
        results.append({
            "title": clip.get("title", f"Clip {i}"),
            "score": int(clip.get("score", 0)),
            "start": float(clip["start"]),
            "end": float(clip["end"]),
            "file": out.name,
        })
    log("All clips are ready.")
    return results
