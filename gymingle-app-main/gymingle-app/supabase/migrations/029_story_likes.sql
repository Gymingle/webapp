-- 029_story_likes.sql : likes on stories. The owner sees the count, nobody else sees who liked.
-- Safe to re-run. Run after 028.

create table if not exists public.story_likes (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
alter table public.story_likes enable row level security;

drop policy if exists "story likes insert own" on public.story_likes;
create policy "story likes insert own" on public.story_likes for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "story likes delete own" on public.story_likes;
create policy "story likes delete own" on public.story_likes for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "story likes read" on public.story_likes;
create policy "story likes read" on public.story_likes for select to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from public.stories s where s.id = story_likes.story_id and s.user_id = auth.uid())
  );