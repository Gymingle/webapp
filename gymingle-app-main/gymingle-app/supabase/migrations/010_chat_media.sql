-- 010_chat_media.sql : video, file, camera and voice message attachments. Safe to re-run.

-- 1) Extra columns for attachments
alter table public.messages add column if not exists attachment_name text;
alter table public.messages add column if not exists attachment_size bigint;
alter table public.messages add column if not exists attachment_duration integer;

-- 2) Bucket size limit: 50 MB per file
update storage.buckets set file_size_limit = 52428800 where id = 'chat-attachments';