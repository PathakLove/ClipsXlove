# ClipForge

Turn a long video into short vertical clips with captions. Open source, MIT licensed.

ClipForge does this:

1. Transcribes your video locally with [faster-whisper](https://github.com/SYSTRAN/faster-whisper), with word-level timestamps.
2. Asks Gemini (free tier) to pick the most engaging 15 to 60 second moments and give each one a title and score.
3. Cuts each moment with `ffmpeg`, crops it to 9:16 (1080x1920), and burns in word-group captions.

## Quick start

You need Python 3.11+ and `ffmpeg`.

```bash
git clone https://github.com/<your-username>/clipforge.git
cd clipforge
cp .env.example .env          # then add your GEMINI_API_KEY
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://localhost:8000, upload a video, and wait for the clips.

### Docker

```bash
docker build -t clipforge .
docker run -p 8000:8000 --env-file .env -v $PWD/data:/data clipforge
```

## Configuration

| Variable | Default | What it does |
|---|---|---|
| `GEMINI_API_KEY` | (required) | Free key from Google AI Studio |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Which Gemini model picks the clips |
| `WHISPER_MODEL` | `small` | `tiny`, `base`, `small`, `medium`, or `large-v3`. Bigger is more accurate and slower. |
| `MAX_CLIPS` | `3` | How many clips to make per video |
| `DATA_DIR` | `data` | Where uploads and rendered clips are stored |

## API

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/jobs` | Upload a video (multipart field `file`). Returns `{"id": ...}`. |
| `GET` | `/api/jobs/{id}` | Status, log lines, and clips with download URLs |
| `GET` | `/api/jobs/{id}/clips/{file}` | Download a rendered clip |

## Limitations (MVP)

- Crop is a fixed centre crop. Face tracking is planned.
- Jobs are kept in memory, so they are lost when the server restarts.
- No upload size limit yet. Put a reverse proxy in front for production.
- Processing is CPU-heavy. A 1 hour video can take a long time on a small machine.

## Responsible use

Only process videos you made or have permission to use. This project does not download videos from YouTube or other sites. Respect platform terms and copyright.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)

## Web app (Next.js)

The `web/` folder is the user-facing app: sign-in, projects, clip editor,
YouTube upload and URL import. It calls this FastAPI backend for processing.

- Setup, Supabase steps, env vars and deploy guide: [web/README.md](web/README.md)
- Backend endpoints added for the web app:
  - `POST /api/jobs` now takes `min_seconds`, `max_seconds`, `max_clips`, `template`, `highlight`.
  - `POST /api/jobs/raw?filename=...` streams a raw video body (used by URL import).
  - `GET /api/jobs/{id}/transcript` returns word-level timestamps.
  - `POST /api/jobs/{id}/clips/{file}/render` starts a re-render with trim, aspect, caption style, overlays and word edits. Poll `GET /api/jobs/{id}/renders/{render_id}`.
  - `POST /api/jobs/{id}/clips/{file}/thumbnail` extracts a 1280x720 JPEG frame.
  - `GET /api/templates` lists caption templates and aspect ratios.
