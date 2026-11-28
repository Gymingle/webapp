-- 021_group_phase1.sql : starred messages and group change history.
-- Starred messages are private to each user. Group events are visible to group members only.
-- Requires 012 (message_hidden) and 019/020 (groups). Safe to re-run.

-- Starred messages (per user)
create table if not exists public.starred_messages (
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
alter table public.starred_messages enable row level security;

drop policy if exists "starred read own" on public.starred_messages;
create policy "starred read own" on public.starred_messages for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "starred insert own" on public.starred_messages;
create policy "starred insert own" on public.starred_messages for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "starred delete own" on public.starred_messages;
create policy "starred delete own" on public.starred_messages for delete to authenticated
  using (user_id = auth.uid());

-- Group change history
create table if not exists public.group_events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  text text not null check (char_length(text) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists group_events_group_idx on public.group_events (group_id, created_at desc);
alter table public.group_events enable row level security;

drop policy if exists "group events read members" on public.group_events;
create policy "group events read members" on public.group_events for select to authenticated
  using (public.is_group_member(group_id));

drop policy if exists "group events insert members" on public.group_events;
create policy "group events insert members" on public.group_events for insert to authenticated
  with check (actor_id = auth.uid() and public.is_group_member(group_id));