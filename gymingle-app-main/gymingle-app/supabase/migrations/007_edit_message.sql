-- 007_edit_message.sql : sender apna message edit kar sake. Safe to re-run.

-- 1) Edit ka time save karne ke liye column
alter table public.messages add column if not exists edited_at timestamptz;

-- 2) Sirf sender apna message update kar sakta hai
drop policy if exists "messages edit own" on public.messages;
create policy "messages edit own" on public.messages
  for update to authenticated
  using (auth.uid() = sender_id)
  with check (auth.uid() = sender_id);

-- 3) Sirf content aur edited_at ka update allowed
grant update (content, edited_at) on public.messages to authenticated;