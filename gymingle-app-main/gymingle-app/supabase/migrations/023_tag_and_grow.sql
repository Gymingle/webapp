-- 023_tag_and_grow.sql : custom "Tag & Grow" text that a user may show on their profile.
-- Off by default. Safe to re-run.

alter table public.profiles
  add column if not exists tag_grow_text text,
  add column if not exists tag_grow_show boolean not null default false;

do $$
begin
  alter table public.profiles add constraint profiles_tag_grow_len check (char_length(tag_grow_text) <= 140);
exception when duplicate_object then null;
end $$;