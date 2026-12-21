-- 028_stories.sql : real stories (24 hours), who viewed them, and privacy.
-- Private accounts: only approved followers see their stories. Blocked pairs see nothing.
-- Safe to re-run. Run after 027.

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_url text not null,
  media_type text not null check (media_type in ('image', 'video')),
  created_at timestamptz not null default now()
);
create index if not exists stories_user_time on public.stories (user_id, created_at desc);
alter table public.stories enable row level security;

drop policy if exists "stories read" on public.stories;
create policy "stories read" on public.stories for select to authenticated
  using (
    user_id = auth.uid()
    or (
      created_at > now() - interval '24 hours'
      and not public.is_blocked_pair(user_id, auth.uid())
      and (
        not exists (select 1 from public.profiles p where p.id = stories.user_id and p.is_private)
        or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = stories.user_id)
      )
    )
  );

drop policy if exists "stories insert own" on public.stories;
create policy "stories insert own" on public.stories for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "stories delete own" on public.stories;
create policy "stories delete own" on public.stories for delete to authenticated
  using (user_id = auth.uid());

create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);
alter table public.story_views enable row level security;

drop policy if exists "story views insert own" on public.story_views;
create policy "story views insert own" on public.story_views for insert to authenticated
  with check (viewer_id = auth.uid());

drop policy if exists "story views read" on public.story_views;
create policy "story views read" on public.story_views for select to authenticated
  using (
    viewer_id = auth.uid()
    or exists (select 1 from public.stories s where s.id = story_views.story_id and s.user_id = auth.uid())
  );