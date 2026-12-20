-- ClipsXlove AI: editor state and upload options.
-- current_file points at the latest render (or the original clip when not edited).

alter table public.clips add column if not exists current_file text;
alter table public.clips add column if not exists thumbnail_file text;
alter table public.clips add column if not exists edit_options jsonb not null default '{}'::jsonb;

alter table public.projects add column if not exists options jsonb not null default '{}'::jsonb;
