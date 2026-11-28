-- 015_notifications.sql : real notifications (Tingles page + unread badge).
-- Rows are created ONLY by database triggers (security definer), never by the browser.
-- Users can read their own notifications, mark them as read, and delete them.
-- Requires the base tables posts, likes, comments, follows, messages and mingle_swipes to exist.
-- Safe to re-run.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,   -- receiver
  actor_id uuid references auth.users(id) on delete cascade,           -- who did the action
  type text not null check (type in ('like', 'comment', 'follow', 'message', 'match')),
  post_id uuid references public.posts(id) on delete cascade,
  body text,                                                            -- comment or message preview
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications read own" on public.notifications;
create policy "notifications read own" on public.notifications
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "notifications mark read own" on public.notifications;
create policy "notifications mark read own" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "notifications delete own" on public.notifications;
create policy "notifications delete own" on public.notifications
  for delete to authenticated using (user_id = auth.uid());

-- Only the is_read flag may be changed by the browser
revoke update on public.notifications from authenticated, anon;
grant update (is_read) on public.notifications to authenticated;

-- ---------- triggers that create notifications ----------

-- Someone liked a post
create or replace function public.notify_on_like() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner_id uuid;
begin
  select p.user_id into owner_id from public.posts p where p.id = new.post_id;
  if owner_id is not null and owner_id <> new.user_id then
    insert into public.notifications (user_id, actor_id, type, post_id)
    values (owner_id, new.user_id, 'like', new.post_id);
  end if;
  return new;
end $$;

drop trigger if exists trg_notify_like on public.likes;
create trigger trg_notify_like after insert on public.likes
  for each row execute function public.notify_on_like();

-- Someone commented on a post
create or replace function public.notify_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner_id uuid;
begin
  select p.user_id into owner_id from public.posts p where p.id = new.post_id;
  if owner_id is not null and owner_id <> new.user_id then
    insert into public.notifications (user_id, actor_id, type, post_id, body)
    values (owner_id, new.user_id, 'comment', new.post_id, left(new.content, 140));
  end if;
  return new;
end $$;

drop trigger if exists trg_notify_comment on public.comments;
create trigger trg_notify_comment after insert on public.comments
  for each row execute function public.notify_on_comment();

-- Someone followed a user
create or replace function public.notify_on_follow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.following_id <> new.follower_id then
    insert into public.notifications (user_id, actor_id, type)
    values (new.following_id, new.follower_id, 'follow');
  end if;
  return new;
end $$;

drop trigger if exists trg_notify_follow on public.follows;
create trigger trg_notify_follow after insert on public.follows
  for each row execute function public.notify_on_follow();

-- New direct message
create or replace function public.notify_on_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.receiver_id <> new.sender_id then
    insert into public.notifications (user_id, actor_id, type, body)
    values (new.receiver_id, new.sender_id, 'message', left(coalesce(new.content, ''), 140));
  end if;
  return new;
end $$;

drop trigger if exists trg_notify_message on public.messages;
create trigger trg_notify_message after insert on public.messages
  for each row execute function public.notify_on_message();

-- Mutual like on Mingle: both people get a "match" notification.
-- Fires only when the second like completes the match, so it is created once.
create or replace function public.notify_on_match() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.action = 'like' and (tg_op = 'INSERT' or old.action is distinct from new.action) then
    if exists (select 1 from public.mingle_swipes s
               where s.user_id = new.target_id and s.target_id = new.user_id and s.action = 'like') then
      insert into public.notifications (user_id, actor_id, type)
      values (new.target_id, new.user_id, 'match'),
             (new.user_id, new.target_id, 'match');
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_notify_match on public.mingle_swipes;
create trigger trg_notify_match after insert or update on public.mingle_swipes
  for each row execute function public.notify_on_match();

-- ---------- realtime (so the list and badge update without refresh) ----------
do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end $$;
