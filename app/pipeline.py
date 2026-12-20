"""The clipping pipeline: transcribe -> pick moments with an LLM -> render clips."""

import json
import os
from dataclasses import asdict
from pathlib import Path
from typing import Callable

import httpx

from .captions import Word
from .render import RenderOptions, render_clip

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "small")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
MAX_CLIPS = int(os.getenv("MAX_CLIPS", "3"))
DEFAULT_MIN_SECONDS = 15
DEFAULT_MAX_SECONDS = 60
TRANSCRIPT_FILE = "transcript.json"
MIN_OFFLINE_DENSITY = 1.5  # words per second; below this the window is treated as quiet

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


def pick_clips_offline(
    segments: list[dict],
    n: int = MAX_CLIPS,
    min_s: int = DEFAULT_MIN_SECONDS,
    max_s: int = DEFAULT_MAX_SECONDS,
) -> list[dict]:
    """Keyless fallback: rank windows by speech density (words per second).

    Not as good as an LLM at finding a real hook, but free, offline and deterministic.
    Used when GEMINI_API_KEY is not set.
    """
    target = (min_s + max_s) / 2
    candidates = []
    for seg in segments:
        start = seg["start"]
        window = [s for s in segments if s["end"] > start and s["start"] < start + target]
        if not window:
            continue
        end = min(start + target, window[-1]["end"])
        length = end - start
        if length < min_s or length > max_s:
            continue
        words = sum(len(s["text"].split()) for s in window)
        if words < 10:
            continue
        density = words / length  # roughly 2 to 3 words per second is lively speech
        if density < MIN_OFFLINE_DENSITY:
            continue
        title = window[0]["text"].strip()[:60] or "Clip"
        candidates.append({
            "start": round(start, 2),
            "end": round(end, 2),
            "title": title,
            "score": min(100, int(density / 3 * 100)),
        })

    candidates.sort(key=lambda c: -c["score"])
    chosen: list[dict] = []
    for c in candidates:
        if all(c["end"] <= k["start"] or c["start"] >= k["end"] for k in chosen):
            chosen.append(c)
        if len(chosen) == n:
            break
    return chosen


def pick_clips(
    segments: list[dict],
    n: int = MAX_CLIPS,
    min_s: int = DEFAULT_MIN_SECONDS,
    max_s: int = DEFAULT_MAX_SECONDS,
) -> list[dict]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        return pick_clips_offline(segments, n=n, min_s=min_s, max_s=max_s)

    transcript = "\n".join(
        f"[{s['start']:.1f}-{s['end']:.1f}] {s['text']}" for s in segments
    )
    prompt = PROMPT.format(n=n, min_s=min_s, max_s=max_s, transcript=transcript)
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
        if float(c["start"]) >= 0 and min_s - 5 <= duration <= max_s + 5:
            valid.append(c)
    valid.sort(key=lambda c: -int(c.get("score", 0)))
    return valid[:n]


def save_transcript(job_dir: Path, segments: list[dict], words: list[Word]) -> None:
    """Keep word timestamps on disk so the editor can show and fix the text later."""
    payload = {
        "segments": segments,
        "words": [{"index": i, **asdict(w)} for i, w in enumerate(words)],
    }
    (job_dir / TRANSCRIPT_FILE).write_text(json.dumps(payload), encoding="utf-8")


def process(
    job_dir: Path,
    source: Path,
    log: Callable[[str], None],
    *,
    min_seconds: int = DEFAULT_MIN_SECONDS,
    max_seconds: int = DEFAULT_MAX_SECONDS,
    max_clips: int = MAX_CLIPS,
    template: str = "classic",
    highlight: bool = True,
) -> list[dict]:
    log("Transcribing audio (this takes a while on long videos)...")
    segments, words = transcribe(source)
    save_transcript(job_dir, segments, words)
    log(f"Transcribed {len(words)} words. Asking Gemini for the best moments...")

    if os.getenv("GEMINI_API_KEY"):
        log("Asking Gemini for the best moments...")
    else:
        log("No GEMINI_API_KEY set: picking clips with the free offline ranker.")
    clips = pick_clips(segments, n=max_clips, min_s=min_seconds, max_s=max_seconds)
    if not clips:
        raise RuntimeError("Gemini did not return any usable clips for this video.")

    options = RenderOptions(template=template, highlight=highlight)
    results = []
    for i, clip in enumerate(clips, start=1):
        out = job_dir / f"clip_{i}.mp4"
        log(f"Rendering clip {i}/{len(clips)}: {clip.get('title', 'untitled')}")
        render_clip(source, out, float(clip["start"]), float(clip["end"]), words, job_dir, options)
        results.append({
            "title": clip.get("title", f"Clip {i}"),
            "score": int(clip.get("score", 0)),
            "start": float(clip["start"]),
            "end": float(clip["end"]),
            "file": out.name,
        })
    log("All clips are ready.")
    return results
