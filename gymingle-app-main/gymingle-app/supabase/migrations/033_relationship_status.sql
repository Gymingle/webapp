-- 033_relationship_status.sql : relationship status for Mingle.
-- Only users with status 'single' can appear on Mingle. Any other status turns show_on_mingle off.
-- Safe to re-run. Run after 032.

alter table public.profiles add column if not exists relationship_status text;

alter table public.profiles drop constraint if exists profiles_relationship_status_check;
alter table public.profiles add constraint profiles_relationship_status_check
  check (relationship_status is null or relationship_status in ('single', 'in_relationship', 'married', 'prefer_not_to_say'));

create or replace function public.enforce_mingle_status()
returns trigger
language plpgsql
as $$
begin
  if new.relationship_status is distinct from 'single' then
    new.show_on_mingle := false;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_mingle_status on public.profiles;
create trigger profiles_mingle_status
  before insert or update of relationship_status, show_on_mingle on public.profiles
  for each row execute function public.enforce_mingle_status();

-- Existing profiles that are not marked single are removed from Mingle until they choose a status
update public.profiles set show_on_mingle = false
  where relationship_status is distinct from 'single' and show_on_mingle = true;