-- ClipsXlove AI: YouTube connection, upload history, and clip upserts.
-- Refresh tokens are encrypted by the app (AES-256-GCM, TOKEN_ENCRYPTION_KEY)
-- before they are written, so a leaked database row alone is not usable.

-- One clip per backend file per project, so re-opening a project does not duplicate rows.
create unique index if not exists clips_project_file_uidx on public.clips (project_id, backend_filename);

-- Clips need update rights for the upsert on re-open.
drop policy if exists "clips_update_own" on public.clips;
create policy "clips_update_own" on public.clips
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.youtube_connections (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  encrypted_refresh_token text not null,
  channel_title text,
  scope text not null,
  connected_at timestamptz not null default now()
);

alter table public.youtube_connections enable row level security;

drop policy if exists "yt_conn_select_own" on public.youtube_connections;
create policy "yt_conn_select_own" on public.youtube_connections
  for select using (auth.uid() = owner_id);

drop policy if exists "yt_conn_insert_own" on public.youtube_connections;
create policy "yt_conn_insert_own" on public.youtube_connections
  for insert with check (auth.uid() = owner_id);

drop policy if exists "yt_conn_update_own" on public.youtube_connections;
create policy "yt_conn_update_own" on public.youtube_connections
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "yt_conn_delete_own" on public.youtube_connections;
create policy "yt_conn_delete_own" on public.youtube_connections
  for delete using (auth.uid() = owner_id);

create table if not exists public.youtube_uploads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  clip_id uuid references public.clips (id) on delete set null,
  youtube_video_id text,
  title text not null,
  privacy text not null check (privacy in ('private', 'unlisted', 'public')),
  status text not null default 'uploading' check (status in ('uploading', 'done', 'failed')),
  error text,
  created_at timestamptz not null default now()
);

create index if not exists youtube_uploads_owner_idx on public.youtube_uploads (owner_id, created_at desc);
alter table public.youtube_uploads enable row level security;

drop policy if exists "yt_uploads_select_own" on public.youtube_uploads;
create policy "yt_uploads_select_own" on public.youtube_uploads
  for select using (auth.uid() = owner_id);

drop policy if exists "yt_uploads_insert_own" on public.youtube_uploads;
create policy "yt_uploads_insert_own" on public.youtube_uploads
  for insert with check (auth.uid() = owner_id);

drop policy if exists "yt_uploads_update_own" on public.youtube_uploads;
create policy "yt_uploads_update_own" on public.youtube_uploads
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
