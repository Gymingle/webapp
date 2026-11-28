-- 008_edit_once.sql : a message can be edited only once. Safe to re-run.

-- Recreate the update policy: the sender may update only messages that have not been edited yet
drop policy if exists "messages edit own" on public.messages;
create policy "messages edit own" on public.messages
  for update to authenticated
  using (auth.uid() = sender_id and edited_at is null)
  with check (auth.uid() = sender_id);