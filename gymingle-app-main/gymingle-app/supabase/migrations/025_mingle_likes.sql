-- 025_mingle_likes.sql : Mingle like count for any profile.
-- mingle_swipes can only be read by its owner, so the count is taken by a security definer
-- function that returns only the number. Run after 024.

create or replace function public.mingle_like_count(uid uuid) returns integer
language sql security definer stable set search_path = public as $$
  select count(*)::int from public.mingle_swipes where target_id = uid and action = 'like';
$$;

grant execute on function public.mingle_like_count(uuid) to authenticated;