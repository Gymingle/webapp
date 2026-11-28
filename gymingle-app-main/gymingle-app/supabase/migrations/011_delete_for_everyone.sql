-- 011_delete_for_everyone.sql : sender can delete a message for both users within 15 minutes.
-- Safe to re-run.

-- 1) Flag that marks a message as deleted for everyone
alter table public.messages add column if not exists deleted_at timestamptz;

-- 2) Sender can delete their own message within 15 minutes of sending
drop policy if exists "messages delete own recent" on public.messages;
create policy "messages delete own recent" on public.messages
  for delete to authenticated
  using (sender_id = auth.uid() and created_at > now() - interval '15 minutes');

-- 3) Sender can mark their own message as deleted for everyone (soft delete, same 15 minute window)
drop policy if exists "messages mark deleted own recent" on public.messages;
create policy "messages mark deleted own recent" on public.messages
  for update to authenticated
  using (sender_id = auth.uid() and created_at > now() - interval '15 minutes' and deleted_at is null)
  with check (sender_id = auth.uid());

-- 4) Allow the update column for the soft delete
grant update (deleted_at) on public.messages to authenticated;