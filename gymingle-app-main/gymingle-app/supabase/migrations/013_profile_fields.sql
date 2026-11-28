-- 013_profile_fields.sql : adds the profile columns that js/profile-sync.js reads and writes.
-- Safe to re-run (every column uses "if not exists").
-- Run in Supabase > SQL Editor after 001 to 012.

alter table public.profiles
  add column if not exists dob date,
  add column if not exists hashtags text[] not null default '{}',
  add column if not exists is_private boolean not null default false,
  add column if not exists teach text[] not null default '{}',
  add column if not exists learn text[] not null default '{}',
  add column if not exists links jsonb not null default '[]'::jsonb;

-- interests must be text[] (defined in 001). Make sure it exists with the right type and default.
alter table public.profiles
  add column if not exists interests text[] default '{}';
