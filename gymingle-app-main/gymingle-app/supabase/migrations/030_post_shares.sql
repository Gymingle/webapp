-- 030_post_shares.sql : share a post to a story (repost) or to people (message), with counts.
-- Stories can now carry the post they came from and a caption. Safe to re-run. Run after 029.

alter table public.stories add column if not exists post_id uuid references public.posts(id) on delete set null;
alter table public.stories add column if not exists caption text;

create table if not exists public.post_shares (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('story', 'message')),
  created_at timestamptz not null default now()
);
create index if not exists post_shares_post on public.post_shares (post_id);
alter table public.post_shares enable row level security;

-- counts are public (no names are shown), so every signed-in user can read the rows
drop policy if exists "post shares read" on public.post_shares;
create policy "post shares read" on public.post_shares for select to authenticated using (true);

drop policy if exists "post shares insert own" on public.post_shares;
create policy "post shares insert own" on public.post_shares for insert to authenticated
  with check (user_id = auth.uid());