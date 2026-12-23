-- 032_push.sql : Web Push (browser notifications when the site is closed).
-- push_subscriptions: one row per device/browser. push_log: makes sure one event is pushed once.
-- Safe to re-run. Run after 031.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

drop policy if exists "push subs read own" on public.push_subscriptions;
create policy "push subs read own" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());

drop policy if exists "push subs insert own" on public.push_subscriptions;
create policy "push subs insert own" on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "push subs update own" on public.push_subscriptions;
create policy "push subs update own" on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "push subs delete own" on public.push_subscriptions;
create policy "push subs delete own" on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

-- Only the Edge Function (service role) reads and writes this table: no policies for users
create table if not exists public.push_log (
  ref text primary key,
  created_at timestamptz not null default now()
);
alter table public.push_log enable row level security;