-- 034_music.sql : music for posts.
-- music_tracks: the library (added by the owner in Supabase, read by everyone).
-- posts.music_*: the track a post uses (from the library or an uploaded audio file).
-- Safe to re-run. Run after 033.

create table if not exists public.music_tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist text,
  url text not null,
  duration_sec integer,
  created_at timestamptz not null default now()
);
alter table public.music_tracks enable row level security;

drop policy if exists "music read" on public.music_tracks;
create policy "music read" on public.music_tracks for select to authenticated using (true);
-- No insert/update/delete policy for users: tracks are added from the Supabase dashboard

alter table public.posts add column if not exists music_url text;
alter table public.posts add column if not exists music_title text;
alter table public.posts add column if not exists music_artist text;