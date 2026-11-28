-- Gymingle migration 001: profiles + auto-create on signup + RLS
-- Run in Supabase Dashboard > SQL Editor.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  full_name text,
  bio text,
  avatar_url text,
  age integer,
  gender text,
  country text,
  city text,
  latitude numeric,
  longitude numeric,
  workout_level text,
  fitness_goal text,
  workout_style text,
  gym_frequency text,
  interests text[] default '{}',
  role text not null default 'user' check (role in ('user','admin')),
  verified boolean default false,
  last_active_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- If profiles already existed (older/partial version), make sure every column is there.
alter table public.profiles
  add column if not exists username text,
  add column if not exists full_name text,
  add column if not exists bio text,
  add column if not exists avatar_url text,
  add column if not exists age integer,
  add column if not exists gender text,
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists latitude numeric,
  add column if not exists longitude numeric,
  add column if not exists workout_level text,
  add column if not exists fitness_goal text,
  add column if not exists workout_style text,
  add column if not exists gym_frequency text,
  add column if not exists interests text[] default '{}',
  add column if not exists role text not null default 'user',
  add column if not exists verified boolean default false,
  add column if not exists last_active_at timestamptz,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

-- Give existing rows a username so the unique/not-null rules hold.
update public.profiles set username = 'user' || substr(id::text,1,8) where username is null;
alter table public.profiles alter column username set not null;
create unique index if not exists profiles_username_key on public.profiles (username);

-- Create a profile row automatically whenever someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, full_name)
  values (
    new.id,
    lower(regexp_replace(split_part(new.email,'@',1), '[^a-zA-Z0-9_]', '', 'g')) || substr(new.id::text,1,4),
    coalesce(new.raw_user_meta_data->>'full_name', '')
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

-- Any logged-in user can read profiles (needed for discovery/search).
drop policy if exists "profiles readable by authenticated" on public.profiles;
create policy "profiles readable by authenticated"
  on public.profiles for select to authenticated using (true);

-- Users can update only their own row, and cannot promote themselves to admin.
drop policy if exists "users update own profile" on public.profiles;
create policy "users update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id and role = (select p.role from public.profiles p where p.id = auth.uid()));

-- Backfill profiles for users who signed up before this script.
insert into public.profiles (id, username, full_name)
select u.id,
       lower(regexp_replace(split_part(u.email,'@',1), '[^a-zA-Z0-9_]', '', 'g')) || substr(u.id::text,1,4),
       coalesce(u.raw_user_meta_data->>'full_name','')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);
