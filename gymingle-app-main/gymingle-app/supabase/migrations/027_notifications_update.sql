-- 027_notifications_update.sql : users can mark their own notifications as read.
-- Without this UPDATE policy, "mark as read" silently does nothing and the Tingles count stays.
-- Safe to re-run. Run after 026.

alter table public.notifications enable row level security;

drop policy if exists "notifications update own" on public.notifications;
create policy "notifications update own" on public.notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());