# ClipsXlove AI web app

Next.js 16 (App Router, TypeScript, Tailwind v4) frontend. It talks to the
Python processing backend at the repo root (ClipForge FastAPI), which does
transcription, clip selection and FFmpeg rendering.

## Features

- Sign up / sign in (email, and Google when enabled), protected dashboard
- Upload a video (MP4, MOV, MKV, WebM, AVI, up to 2 GB), or import from a direct https link
- Clip settings: shortest and longest length, number of clips, caption style, word highlight
- Clip editor: trim inside the original clip, aspect ratio (9:16, 1:1, 16:9), caption templates,
  title and brand overlays, captions on or off, word-by-word transcript edits, thumbnail from any frame
- YouTube: Google OAuth with the `youtube.upload` scope only, explicit confirmation per upload,
  custom thumbnail (needs a verified channel), upload history
- Projects: rename, delete, processing status, download

## Run locally

1. Start the backend (see the root README): `uvicorn app.main:app --reload` on port 8000.
2. In `web/`: `cp .env.example .env.local` and fill in the values you have.
3. `npm install --legacy-peer-deps`, then `npm run dev`. Open http://localhost:3000.

Without Supabase keys the landing and login pages render, but the dashboard
redirects to login with a configuration message and API routes return 503.

## Environment variables

| Variable | Needed for | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | everything | No (public by design) |
| `CLIPFORGE_API_URL` | processing | No, but keep it off the public internet |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_YOUTUBE_REDIRECT_URI` | YouTube | **Client secret: yes** |
| `TOKEN_ENCRYPTION_KEY` | storing YouTube tokens | **Yes** (`openssl rand -base64 32`) |
| `NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED`, `NEXT_PUBLIC_SITE_URL` | Google sign-in | No |

Never commit `.env.local`. Put secrets in the hosting provider's dashboard.

## Supabase setup

1. Create a free project at supabase.com.
2. Run the files in `supabase/migrations/` in order (`0001`, `0002`, `0003`) in the SQL editor,
   or with the Supabase CLI.
3. Under Authentication, decide whether email confirmation is required. The sign-up form handles both.
4. For Google sign-in, enable the Google provider there and add your site's `/auth/callback` URL.

Row-level security is on for every table. Users only see their own rows. The app
never uses the service-role key.

## Google / YouTube setup

1. In Google Cloud Console, create a project, enable the **YouTube Data API v3**, and configure
   the OAuth consent screen (add yourself as a test user while the app is unverified).
2. Create an OAuth client of type **Web application**. Add the redirect URI
   `https://<your-domain>/api/youtube/callback` (and `http://localhost:3000/api/youtube/callback` for local dev).
3. Copy the client ID and secret into the env vars above.

Scope requested: `https://www.googleapis.com/auth/youtube.upload`. Uploads are never sent
without the user ticking a confirmation box, and the server checks that again.

## Scripts

- `npm run dev`: development server
- `npm run build`: production build
- `npm test`: unit tests (Vitest)
- `npm run typecheck`: TypeScript check
- `npx eslint src`: lint

## Architecture notes

- `src/proxy.ts` refreshes the Supabase session and guards `/dashboard`.
- `src/lib/import-url.ts` checks URL imports: https only, no platform links, no private
  addresses. The connection itself uses a lookup that refuses private IPs, so DNS rebinding cannot
  point the request at an internal host. Redirects are not followed.
- YouTube refresh tokens are encrypted with AES-256-GCM before they are stored. Access tokens are
  minted per request and never stored.
- The browser never talks to the processing backend directly. All file access goes through
  route handlers that check ownership first.

## Deploy (free tiers)

| Piece | Where | Free-tier limits to know |
|---|---|---|
| Web app | Vercel (Hobby) | Serverless function time limits. Long URL imports or uploads may need a paid plan or a different host. |
| Database and auth | Supabase (Free) | Projects pause after about a week of inactivity. Check the current quotas in the Supabase docs. |
| Processing backend | Render (Free, Docker) | Sleeps after 15 minutes idle. No persistent disk, so files and jobs are lost on restart. Limited RAM and CPU. |
| Transcription | faster-whisper, local | Use `WHISPER_MODEL=tiny` or `base` on small machines. Larger models can run out of memory. |
| Clip picking | Gemini API (free tier) | Rate and daily limits apply. |
| YouTube uploads | YouTube Data API | The default quota is shared across the project. Each upload uses a large share of it, so only a few uploads per day fit on the free quota. Check the current cost in Google's docs and request more quota if needed. |

Paid usage: anything beyond the free tiers above, and storage if you want clips to
survive restarts (Render persistent disk or object storage). None of this is free at scale.

Steps:
1. Deploy the backend from the repo root with `render.yaml` (Render Blueprint). Set `GEMINI_API_KEY`.
2. Deploy `web/` to Vercel with root directory `web`. Set the `NEXT_PUBLIC_*` vars,
   `CLIPFORGE_API_URL` (the Render URL), and the Google and encryption vars.
3. Set `NEXT_PUBLIC_SITE_URL` and the Google redirect URI to the Vercel domain.

## Known gaps

- The backend has no authentication. Keep it private, or put it behind auth before exposing it.
- Upload progress is shown for the browser-to-server step only, not for the server-to-YouTube step.
- The editor trims only inside the original clip window.
- Captions are generated from speech-to-text, so word edits are the way to fix mistakes.
- Account deletion and billing are not built yet.
