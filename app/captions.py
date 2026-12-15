"""Caption helpers: turn word timestamps into an ASS subtitle file.

The output targets a 1080x1920 (9:16) frame, so font size and margins are
tuned for vertical video.
"""

from dataclasses import dataclass


@dataclass
class Word:
    start: float
    end: float
    text: str


ASS_HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,96,&H00FFFFFF,&H000000FF,&H00000000,&HFF000000,-1,0,0,0,100,100,0,0,1,7,2,2,80,80,300,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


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


def build_ass(words: list[Word], duration: float | None = None, uppercase: bool = True) -> str:
    """Build an ASS file. Word times must already be relative to the clip start."""
    lines = [ASS_HEADER]
    for group in group_words(words):
        start = group[0].start
        end = group[-1].end
        if duration is not None:
            end = min(end, duration)
        if end <= start:
            continue
        text = " ".join(clean_text(w.text) for w in group)
        if uppercase:
            text = text.upper()
        lines.append(
            f"Dialogue: 0,{ass_time(start)},{ass_time(end)},Default,,0,0,0,,{text}\n"
        )
    return "".join(lines)
