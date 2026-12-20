"""Render one clip: trim, crop to an aspect ratio, burn in captions and overlays.

Everything the user can change in the editor maps to RenderOptions. Validation
happens here so a bad request fails before ffmpeg runs.
"""

import subprocess
from dataclasses import dataclass, replace
from pathlib import Path

from .captions import ASPECTS, TEMPLATES, Word, build_ass_full

MAX_OVERLAY_CHARS = 80


@dataclass(frozen=True)
class RenderOptions:
    aspect: str = "9:16"
    template: str = "classic"
    highlight: bool = True
    captions: bool = True
    uppercase: bool = True
    title: str | None = None
    brand: str | None = None

    def validated(self) -> "RenderOptions":
        if self.aspect not in ASPECTS:
            raise ValueError(f"aspect must be one of {', '.join(ASPECTS)}")
        if self.template not in TEMPLATES:
            raise ValueError(f"template must be one of {', '.join(TEMPLATES)}")
        title = (self.title or "").strip()[:MAX_OVERLAY_CHARS] or None
        brand = (self.brand or "").strip()[:MAX_OVERLAY_CHARS] or None
        return replace(self, title=title, brand=brand)


def apply_overrides(words: list[Word], overrides: dict[int, str]) -> list[Word]:
    """Replace word text by index. An empty string removes the word from the captions."""
    edited = []
    for i, w in enumerate(words):
        text = overrides.get(i, w.text)
        edited.append(Word(w.start, w.end, text))
    return edited


def build_filter(aspect: str, has_subtitles: bool) -> str:
    width, height = ASPECTS[aspect]
    # Scale so the frame covers the target size, then take the centre crop.
    # Works for any input shape.
    parts = [f"scale={width}:{height}:force_original_aspect_ratio=increase", f"crop={width}:{height}"]
    return ",".join(parts)


def render_clip(
    source: Path,
    out_path: Path,
    start: float,
    end: float,
    words: list[Word],
    workdir: Path,
    options: RenderOptions = RenderOptions(),
) -> None:
    """Trim [start, end], crop, and burn in the requested overlays with ffmpeg."""
    opts = options.validated()
    if end <= start:
        raise ValueError("end must be after start")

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

    needs_ass = opts.captions or opts.title or opts.brand
    video_filter = build_filter(opts.aspect, needs_ass)
    if needs_ass:
        ass_name = f"subs_{out_path.stem}.ass"
        (workdir / ass_name).write_text(
            build_ass_full(
                relative,
                duration=duration,
                template=opts.template,
                aspect=opts.aspect,
                highlight=opts.highlight,
                uppercase=opts.uppercase,
                captions=opts.captions,
                title=opts.title,
                brand=opts.brand,
            ),
            encoding="utf-8",
        )
        video_filter += f",ass={ass_name}"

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
