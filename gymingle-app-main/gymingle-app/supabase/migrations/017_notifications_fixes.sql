sql
-- 017_notifications_fixes.sql : makes the notifications table match 015, and shows
-- "Photo", "Video", "Voice message" as the preview for attachments.
-- Safe to re-run.

alter table public.notifications
  add column if not exists actor_id uuid references auth.users(id) on delete cascade,
  add column if not exists post_id uuid references public.posts(id) on delete cascade,
  add column if not exists body text,
  add column if not exists is_read boolean not null default false,
  add column if not exists created_at timestamptz not null default now();

create or replace function public.notify_on_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.receiver_id <> new.sender_id then
    insert into public.notifications (user_id, actor_id, type, body)
    values (
      new.receiver_id,
      new.sender_id,
      'message',
      left(coalesce(
        nullif(new.content, ''),
        case new.attachment_type
          when 'image' then 'Photo'
          when 'video' then 'Video'
          when 'voice' then 'Voice message'
          when 'file'  then 'Document'
          else ''
        end
      ), 140)
    );
  end if;
  return new;
end $$;