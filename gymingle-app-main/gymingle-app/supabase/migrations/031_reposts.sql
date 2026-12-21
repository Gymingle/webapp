-- 031_reposts.sql : Instagram-style repost. A repost shows in the reposter's feed and on their profile
-- with the original author's name. It is not a story and does not expire. You cannot repost your own post.
-- Safe to re-run. Run after 030.

create table if not exists public.reposts (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists reposts_post on public.reposts (post_id);
alter table public.reposts enable row level security;

-- Reposts are public, so every signed-in user can read them (counts and feeds)
drop policy if exists "reposts read" on public.reposts;
create policy "reposts read" on public.reposts for select to authenticated using (true);

drop policy if exists "reposts insert own" on public.reposts;
create policy "reposts insert own" on public.reposts for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.posts p where p.id = reposts.post_id and p.user_id <> auth.uid())
  );

drop policy if exists "reposts delete own" on public.reposts;
create policy "reposts delete own" on public.reposts for delete to authenticated
  using (user_id = auth.uid());