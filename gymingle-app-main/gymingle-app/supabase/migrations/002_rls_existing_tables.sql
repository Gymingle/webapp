-- Gymingle migration 002: Row Level Security for the existing tables.
-- Safe to re-run. Only touches policies named "gm_*".

alter table public.posts          enable row level security;
alter table public.comments       enable row level security;
alter table public.likes          enable row level security;
alter table public.follows        enable row level security;
alter table public.saved_posts    enable row level security;
alter table public.saves          enable row level security;
alter table public.messages       enable row level security;
alter table public.notifications  enable row level security;

-- posts: everyone logged in can read; only the owner writes
drop policy if exists gm_posts_read   on public.posts;
drop policy if exists gm_posts_insert on public.posts;
drop policy if exists gm_posts_update on public.posts;
drop policy if exists gm_posts_delete on public.posts;
create policy gm_posts_read   on public.posts for select to authenticated using (true);
create policy gm_posts_insert on public.posts for insert to authenticated with check (user_id = auth.uid());
create policy gm_posts_update on public.posts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy gm_posts_delete on public.posts for delete to authenticated using (user_id = auth.uid());

-- comments
drop policy if exists gm_comments_read   on public.comments;
drop policy if exists gm_comments_insert on public.comments;
drop policy if exists gm_comments_delete on public.comments;
create policy gm_comments_read   on public.comments for select to authenticated using (true);
create policy gm_comments_insert on public.comments for insert to authenticated with check (user_id = auth.uid());
create policy gm_comments_delete on public.comments for delete to authenticated using (user_id = auth.uid());

-- likes
drop policy if exists gm_likes_read   on public.likes;
drop policy if exists gm_likes_insert on public.likes;
drop policy if exists gm_likes_delete on public.likes;
create policy gm_likes_read   on public.likes for select to authenticated using (true);
create policy gm_likes_insert on public.likes for insert to authenticated with check (user_id = auth.uid());
create policy gm_likes_delete on public.likes for delete to authenticated using (user_id = auth.uid());

-- follows
drop policy if exists gm_follows_read   on public.follows;
drop policy if exists gm_follows_insert on public.follows;
drop policy if exists gm_follows_delete on public.follows;
create policy gm_follows_read   on public.follows for select to authenticated using (true);
create policy gm_follows_insert on public.follows for insert to authenticated with check (follower_id = auth.uid());
create policy gm_follows_delete on public.follows for delete to authenticated using (follower_id = auth.uid());

-- saved posts (private to the owner). Both tables covered; the app uses saved_posts.
drop policy if exists gm_saved_all on public.saved_posts;
drop policy if exists gm_saves_all on public.saves;
create policy gm_saved_all on public.saved_posts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy gm_saves_all on public.saves       for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- messages: only the two people in the chat
drop policy if exists gm_msg_read   on public.messages;
drop policy if exists gm_msg_insert on public.messages;
drop policy if exists gm_msg_update on public.messages;
create policy gm_msg_read   on public.messages for select to authenticated using (sender_id = auth.uid() or receiver_id = auth.uid());
create policy gm_msg_insert on public.messages for insert to authenticated with check (sender_id = auth.uid());
create policy gm_msg_update on public.messages for update to authenticated using (receiver_id = auth.uid()) with check (receiver_id = auth.uid());

-- notifications: you read/mark your own; you may create one only as yourself (actor)
drop policy if exists gm_notif_read   on public.notifications;
drop policy if exists gm_notif_insert on public.notifications;
drop policy if exists gm_notif_update on public.notifications;
create policy gm_notif_read   on public.notifications for select to authenticated using (user_id = auth.uid());
create policy gm_notif_insert on public.notifications for insert to authenticated with check (actor_id = auth.uid());
create policy gm_notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Check afterwards: any extra (older) policies that may still allow too much
-- select tablename, policyname, cmd, roles from pg_policies where schemaname='public' order by 1,2;
