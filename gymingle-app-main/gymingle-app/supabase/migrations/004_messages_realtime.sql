-- 004_messages_realtime.sql : realtime chat + safer messages table. Safe to re-run.

-- 1) Realtime: new messages / read receipts reach the browser without refresh
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- 2) Receiver may only flip is_read. Nobody can edit message text after it is sent.
revoke update on public.messages from authenticated, anon;
grant update (is_read) on public.messages to authenticated;

-- 3) Sender can delete their own messages
drop policy if exists "messages delete own" on public.messages;
create policy "messages delete own" on public.messages
  for delete to authenticated
  using (auth.uid() = sender_id);
grant delete on public.messages to authenticated;

-- 4) Faster chat loading + no messaging yourself
create index if not exists messages_receiver_idx on public.messages (receiver_id, created_at desc);
create index if not exists messages_sender_idx   on public.messages (sender_id,   created_at desc);

alter table public.messages drop constraint if exists messages_not_self;
alter table public.messages add constraint messages_not_self check (sender_id <> receiver_id) not valid;
