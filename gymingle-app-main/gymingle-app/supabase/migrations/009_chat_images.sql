-- 009_chat_images.sql : image attachments in chat. Safe to re-run.

-- 1) Columns for the attached image
alter table public.messages add column if not exists attachment_url text;
alter table public.messages add column if not exists attachment_type text;

-- 2) Storage bucket for chat images
insert into storage.buckets (id, name, public)
values ('chat-attachments', 'chat-attachments', true)
on conflict (id) do update set public = true;

-- 3) Storage policies
drop policy if exists "chat attachments upload" on storage.objects;
drop policy if exists "chat attachments read" on storage.objects;
drop policy if exists "chat attachments delete own" on storage.objects;

-- Users can upload only into their own folder (folder name = their user id)
create policy "chat attachments upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-attachments' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "chat attachments read" on storage.objects
  for select to public
  using (bucket_id = 'chat-attachments');

create policy "chat attachments delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'chat-attachments' and (storage.foldername(name))[1] = auth.uid()::text);