"""Caption helpers: turn word timestamps into ASS subtitles.

Supports three frame shapes (9:16, 1:1, 16:9), four caption templates, word
highlighting, and optional title and brand overlays.

ASS colours are written as &HAABBGGRR (blue and red are swapped compared to CSS).
"""

from dataclasses import dataclass

ASPECTS: dict[str, tuple[int, int]] = {
    "9:16": (1080, 1920),
    "1:1": (1080, 1080),
    "16:9": (1920, 1080),
}

# Per-aspect layout: caption/title/brand distance from the bottom or top edge,
# and a font scale so text stays readable on a wide frame.
LAYOUT: dict[str, dict[str, float]] = {
    "9:16": {"caption": 300, "title": 260, "brand": 60, "scale": 1.0},
    "1:1": {"caption": 180, "title": 140, "brand": 40, "scale": 0.8},
    "16:9": {"caption": 90, "title": 60, "brand": 30, "scale": 0.6},
}


@dataclass
class Word:
    start: float
    end: float
    text: str


@dataclass(frozen=True)
class Template:
    font: str
    size: int
    primary: str
    highlight: str
    outline: str
    outline_w: int
    back: str
    border_style: int
    bold: int


TEMPLATES: dict[str, Template] = {
    "classic": Template("Arial", 96, "&H00FFFFFF", "&H0000FFFF", "&H00000000", 7, "&H00000000", 1, -1),
    "neon": Template("Arial Black", 100, "&H00FFFFFF", "&H00FF00FF", "&H00FF00FF", 4, "&H00000000", 1, -1),
    "boxed": Template("Arial", 88, "&H00FFFFFF", "&H0000FFFF", "&H00000000", 0, "&HB0000000", 3, -1),
    "minimal": Template("Arial", 80, "&H00FFFFFF", "&H00FFFF00", "&H00000000", 3, "&H00000000", 1, 0),
}


def ass_time(seconds: float) -> str:
    """Format seconds as ASS time: H:MM:SS.cc"""
    seconds = max(0.0, seconds)
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = seconds % 60
    return f"{hours}:{minutes:02d}:{secs:05.2f}"


def clean_text(text: str) -> str:
    # Braces start ASS override tags, so swap them out.
    return text.replace("{", "(").replace("}", ")").replace("\n", " ").strip()


def group_words(words: list[Word], max_words: int = 3, max_gap: float = 0.6) -> list[list[Word]]:
    """Group words into short on-screen chunks (2-3 words reads best on Shorts)."""
    groups: list[list[Word]] = []
    current: list[Word] = []
    for word in words:
        if not word.text.strip():
            continue
        too_many = len(current) >= max_words
        long_pause = bool(current) and (word.start - current[-1].end) > max_gap
        if current and (too_many or long_pause):
            groups.append(current)
            current = []
        current.append(word)
    if current:
        groups.append(current)
    return groups


def _style(name: str, t: Template, size: int, alignment: int, margin_v: int, bold: int) -> str:
    return (
        f"Style: {name},{t.font},{size},{t.primary},{t.highlight},{t.outline},{t.back},"
        f"{bold},0,0,0,100,100,0,0,{t.border_style},{t.outline_w},2,{alignment},80,80,{margin_v},1"
    )


def ass_header(template: str = "classic", aspect: str = "9:16") -> str:
    if template not in TEMPLATES:
        raise ValueError(f"Unknown caption template: {template}")
    if aspect not in ASPECTS:
        raise ValueError(f"Unsupported aspect ratio: {aspect}")
    t = TEMPLATES[template]
    width, height = ASPECTS[aspect]
    layout = LAYOUT[aspect]
    size = round(t.size * layout["scale"])
    styles = [
        _style("Default", t, size, 2, int(layout["caption"]), t.bold),
        _style("Title", t, round(size * 0.8), 8, int(layout["title"]), -1),
        _style("Brand", t, round(size * 0.45), 3, int(layout["brand"]), 0),
    ]
    return (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {width}\n"
        f"PlayResY: {height}\n"
        "WrapStyle: 2\n"
        "ScaledBorderAndShadow: yes\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        + "\n".join(styles)
        + "\n\n[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )


def _dialogue(start: float, end: float, text: str, style: str = "Default") -> str:
    return f"Dialogue: 0,{ass_time(start)},{ass_time(end)},{style},,0,0,0,,{text}\n"


def _caption_lines(words: list[Word], duration: float | None, template: str, highlight: bool, uppercase: bool) -> list[str]:
    t = TEMPLATES[template]
    lines: list[str] = []
    for group in group_words(words):
        g_start = group[0].start
        g_end = group[-1].end if duration is None else min(group[-1].end, duration)
        if g_end <= g_start:
            continue
        texts = [clean_text(w.text) for w in group]
        if uppercase:
            texts = [x.upper() for x in texts]

        if not highlight or len(group) == 1:
            lines.append(_dialogue(g_start, g_end, " ".join(texts)))
            continue

        # Highlight: one dialogue per word, with that word coloured in the highlight colour.
        for i, w in enumerate(group):
            start = w.start
            end = group[i + 1].start if i + 1 < len(group) else g_end
            if duration is not None:
                end = min(end, duration)
            if end <= start:
                continue
            parts = []
            for j, text in enumerate(texts):
                if j == i:
                    parts.append("{\\1c" + t.highlight + "&}" + text + "{\\1c" + t.primary + "&}")
                else:
                    parts.append(text)
            lines.append(_dialogue(start, end, " ".join(parts)))
    return lines


def build_ass_full(
    words: list[Word],
    duration: float | None = None,
    *,
    template: str = "classic",
    aspect: str = "9:16",
    highlight: bool = False,
    uppercase: bool = True,
    captions: bool = True,
    title: str | None = None,
    brand: str | None = None,
) -> str:
    """Build a complete ASS file. Word times must already be relative to the clip start."""
    if duration is None and words:
        duration = max(w.end for w in words)
    lines: list[str] = []
    if captions:
        lines += _caption_lines(words, duration, template, highlight, uppercase)
    if title and duration:
        lines.append(_dialogue(0.0, duration, clean_text(title).upper() if uppercase else clean_text(title), "Title"))
    if brand and duration:
        lines.append(_dialogue(0.0, duration, clean_text(brand), "Brand"))
    return ass_header(template, aspect) + "".join(lines)


def build_ass(words: list[Word], duration: float | None = None, uppercase: bool = True) -> str:
    """Backwards-compatible default: classic template, 9:16, captions only."""
    return build_ass_full(words, duration, uppercase=uppercase)
