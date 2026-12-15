# Contributing to ClipForge

Thanks for helping out. Small, focused pull requests are easiest to review.

## Setup

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest -q
```

You also need `ffmpeg` installed on your machine.

## Good first issues

- Face tracking for the 9:16 crop (currently a fixed centre crop)
- A caption style picker in the UI
- Save jobs to disk so they survive a restart
- Support for SRT import, so users can skip transcription

## Ground rules

- Add a test for any logic change in `app/captions.py` or the pipeline helpers.
- Do not add code that downloads videos from YouTube or other sites without the owner's permission.
- Do not commit API keys. Use `.env`, which is git-ignored.
