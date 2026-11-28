-- 012_message_hidden.sql : "Delete for me" support. Each user can hide a message from their own screen only.
-- Safe to re-run.

-- 1) Table: one row per (message, user) that the user hid from their own chat
create table if not exists public.message_hidden (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

-- 2) Row Level Security: a user can only see and manage their own hidden rows
alter table public.message_hidden enable row level security;

drop policy if exists "message_hidden read own" on public.message_hidden;
create policy "message_hidden read own" on public.message_hidden
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "message_hidden insert own" on public.message_hidden;
create policy "message_hidden insert own" on public.message_hidden
  for insert to authenticated
  with check (user_id = auth.uid());

-- 3) Realtime is not needed here: hiding only affects the user's own screen

-- 4) Index for quick lookup per user
create index if not exists message_hidden_user_idx on public.message_hidden (user_id);