-- 016_private_chat_attachments.sql : chat attachments become private.
-- Only the sender and the receiver of a message can open its attachment, and only through a
-- signed URL that the app creates. Deleted messages stop granting access.
-- Existing files stay where they are (same paths). Safe to re-run.

update storage.buckets set public = false where id = 'chat-attachments';

-- Remove the old "anyone can read" policy from 009
drop policy if exists "chat attachments read" on storage.objects;
drop policy if exists "chat attachments read participants" on storage.objects;

create policy "chat attachments read participants" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-attachments' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.messages m
        where (m.sender_id = auth.uid() or m.receiver_id = auth.uid())
          and m.deleted_at is null
          and (m.attachment_url = name
               or position('/chat-attachments/' || name in m.attachment_url) > 0)
      )
    )
  );
