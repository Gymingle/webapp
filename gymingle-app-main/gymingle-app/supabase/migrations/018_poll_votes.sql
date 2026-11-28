-- 018_poll_votes.sql : one vote per person per poll message.
-- A poll message is stored in `messages` (attachment_type = 'poll'); its question and options are JSON in content.
-- Only the two people in the chat can read or vote. Safe to re-run.

create table if not exists public.poll_votes (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  option_index int not null check (option_index >= 0),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.poll_votes enable row level security;

drop policy if exists "poll votes read participants" on public.poll_votes;
create policy "poll votes read participants" on public.poll_votes
  for select to authenticated
  using (exists (
    select 1 from public.messages m
    where m.id = poll_votes.message_id
      and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())
  ));

drop policy if exists "poll votes insert own" on public.poll_votes;
create policy "poll votes insert own" on public.poll_votes
  for insert to authenticated
  with check (
    user_id = auth.uid() and exists (
      select 1 from public.messages m
      where m.id = poll_votes.message_id
        and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())
    )
  );

drop policy if exists "poll votes update own" on public.poll_votes;
create policy "poll votes update own" on public.poll_votes
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());