-- 024_notifications_phase3.sql : Mingle likes notify the other person.
-- Adds the 'mingle_like' type. A mutual like is still reported as 'match' by notify_on_match.
-- Safe to re-run. Run after 023.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like', 'comment', 'follow', 'message', 'match', 'mingle_like'));

create or replace function public.notify_on_mingle_like() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Only a new like counts (a skip, or a like that was already there, does nothing)
  if new.action <> 'like' then return new; end if;
  if tg_op = 'UPDATE' and old.action = 'like' then return new; end if;

  -- If the other person already liked this user, the match trigger handles it
  if exists (
    select 1 from public.mingle_swipes s
    where s.user_id = new.target_id and s.target_id = new.user_id and s.action = 'like'
  ) then
    return new;
  end if;

  insert into public.notifications (user_id, actor_id, type)
  values (new.target_id, new.user_id, 'mingle_like');
  return new;
end $$;

drop trigger if exists trg_notify_mingle_like on public.mingle_swipes;
create trigger trg_notify_mingle_like after insert or update on public.mingle_swipes
  for each row execute function public.notify_on_mingle_like();