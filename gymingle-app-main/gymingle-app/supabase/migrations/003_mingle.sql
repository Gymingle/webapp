-- 003_mingle.sql : Mingle swipes (like / skip). Safe to re-run.
create table if not exists public.mingle_swipes (
  user_id    uuid not null references auth.users(id) on delete cascade,
  target_id  uuid not null references auth.users(id) on delete cascade,
  action     text not null check (action in ('like','skip')),
  created_at timestamptz not null default now(),
  primary key (user_id, target_id),
  check (user_id <> target_id)
);

create index if not exists mingle_swipes_target_idx
  on public.mingle_swipes (target_id, action);

alter table public.mingle_swipes enable row level security;

-- I can see my own swipes, and the likes other people sent to me (needed to detect a match)
drop policy if exists "mingle_swipes_select" on public.mingle_swipes;
create policy "mingle_swipes_select" on public.mingle_swipes
  for select to authenticated
  using (user_id = auth.uid() or (target_id = auth.uid() and action = 'like'));

drop policy if exists "mingle_swipes_insert" on public.mingle_swipes;
create policy "mingle_swipes_insert" on public.mingle_swipes
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "mingle_swipes_update" on public.mingle_swipes;
create policy "mingle_swipes_update" on public.mingle_swipes
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "mingle_swipes_delete" on public.mingle_swipes;
create policy "mingle_swipes_delete" on public.mingle_swipes
  for delete to authenticated
  using (user_id = auth.uid());
