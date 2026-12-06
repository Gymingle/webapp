-- 022_registration.sql : full registration flow.
-- New accounts start with profile_complete = false and cannot use the app until the
-- registration form is finished. Accounts that already exist are marked complete,
-- so nothing changes for them. Safe to re-run.

alter table public.profiles
  add column if not exists phone text,
  add column if not exists phone_country text,
  add column if not exists sections text[] not null default '{}',
  add column if not exists profile_complete boolean not null default false;

-- Accounts created before this migration are treated as complete
update public.profiles set profile_complete = true where profile_complete = false;