-- 006_message_pins.sql : pin message for both users, auto-expires after 30 days. Safe to re-run.

create table if not exists public.message_pins (
  message_id uuid primary key references public.messages(id) on delete cascade,
  pinned_by  uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

alter table public.message_pins enable row level security;

drop policy if exists "pins read"   on public.message_pins;
drop policy if exists "pins add"    on public.message_pins;
drop policy if exists "pins remove" on public.message_pins;

create policy "pins read" on public.message_pins
  for select to authenticated
  using (exists (select 1 from public.messages m
                 where m.id = message_id and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())));

create policy "pins add" on public.message_pins
  for insert to authenticated
  with check (pinned_by = auth.uid() and exists (select 1 from public.messages m
                 where m.id = message_id and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())));

create policy "pins remove" on public.message_pins
  for delete to authenticated
  using (exists (select 1 from public.messages m
                 where m.id = message_id and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())));

grant select, insert, delete on public.message_pins to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_pins'
  ) then
    alter publication supabase_realtime add table public.message_pins;
  end if;
end $$;