# ClipsXlove AI web app

Next.js 16 (App Router, TypeScript, Tailwind v4) frontend for ClipsXlove AI.
It talks to the Python processing backend at the repo root (ClipForge FastAPI),
which does transcription, clip selection and FFmpeg rendering.

## Run locally

1. Start the backend (see the root README): `uvicorn app.main:app --reload` on port 8000.
2. In `web/`: `cp .env.example .env.local` and fill in your Supabase URL and anon key.
3. `npm install --legacy-peer-deps` then `npm run dev`. Open http://localhost:3000.

Without Supabase keys the landing page and login page render, but the dashboard
redirects to login with a configuration message. Uploads return 503.

## Supabase setup

1. Create a free project at supabase.com.
2. Run `supabase/migrations/0001_init.sql` in the SQL editor, or with the Supabase CLI.
3. Under Authentication, decide whether email confirmation is required. The
   sign-up form handles both cases.

Row-level security is on for `projects` and `clips`. Each user only sees their
own rows. The app never uses the service-role key.

## Scripts

- `npm run dev`: development server
- `npm run build`: production build
- `npm test`: unit tests for input validation (Vitest)
- `npm run typecheck`: TypeScript check

## Architecture notes

- `src/proxy.ts` refreshes the Supabase session and guards `/dashboard`.
- `src/app/api/jobs/route.ts` validates the upload, creates a project row, and forwards the file to the backend.
- `src/app/api/projects/[id]` returns live status from the backend and stores the final state in the database.
- Clip downloads stream through `src/app/api/projects/[id]/clips/[file]`, after an ownership check. The backend is never exposed to the browser.

## Limits and known gaps

- The backend has no authentication. Run it on a private network, or add auth
  before exposing it. Anyone who can reach it can create jobs.
- Backend jobs live in memory. A backend restart loses them. The status route
  reports the job as failed with a clear message.
- Direct URL import is validated but disabled. The app never downloads from
  platforms that forbid it.
- Not built yet: YouTube OAuth upload, the trim/caption/aspect-ratio editor,
  custom clip durations, and billing. These are the next milestones.
- Free-tier hosting: the backend's CPU-heavy transcription is slow on small
  machines. Gemini's free tier has rate limits.
