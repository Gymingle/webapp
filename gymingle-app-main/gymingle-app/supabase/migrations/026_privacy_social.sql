-- 026_privacy_social.sql : follow requests for private accounts, blocks, and "Show on Mingle".
-- Private accounts: posts are visible only to approved followers. Blocked pairs see nothing of each other.
-- Safe to re-run. Run after 025.

alter table public.profiles add column if not exists show_on_mingle boolean not null default true;

-- Follow requests (for private accounts)
create table if not exists public.follow_requests (
  requester_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending')),
  created_at timestamptz not null default now(),
  primary key (requester_id, target_id)
);
alter table public.follow_requests enable row level security;

drop policy if exists "follow requests read" on public.follow_requests;
create policy "follow requests read" on public.follow_requests for select to authenticated
  using (requester_id = auth.uid() or target_id = auth.uid());

drop policy if exists "follow requests insert own" on public.follow_requests;
create policy "follow requests insert own" on public.follow_requests for insert to authenticated
  with check (requester_id = auth.uid());

drop policy if exists "follow requests delete" on public.follow_requests;
create policy "follow requests delete" on public.follow_requests for delete to authenticated
  using (requester_id = auth.uid() or target_id = auth.uid());

-- Blocks
create table if not exists public.blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.blocks enable row level security;

drop policy if exists "blocks read own" on public.blocks;
create policy "blocks read own" on public.blocks for select to authenticated
  using (blocker_id = auth.uid());

drop policy if exists "blocks insert own" on public.blocks;
create policy "blocks insert own" on public.blocks for insert to authenticated
  with check (blocker_id = auth.uid());

drop policy if exists "blocks delete own" on public.blocks;
create policy "blocks delete own" on public.blocks for delete to authenticated
  using (blocker_id = auth.uid());

-- True when either person has blocked the other
create or replace function public.is_blocked_pair(a uuid, b uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- Posts: a private account's posts are visible only to its approved followers (and the owner),
-- and nobody sees posts of a user they have blocked or who has blocked them.
drop policy if exists "posts privacy and blocks" on public.posts;
create policy "posts privacy and blocks" on public.posts as restrictive for select to authenticated
  using (
    user_id = auth.uid()
    or (
      not public.is_blocked_pair(user_id, auth.uid())
      and (
        not exists (select 1 from public.profiles p where p.id = posts.user_id and p.is_private)
        or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = posts.user_id)
      )
    )
  );

-- Approve a follow request (only the person who was asked can approve)
create or replace function public.accept_follow_request(p_requester uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.follow_requests
    where requester_id = p_requester and target_id = auth.uid()
  ) then
    raise exception 'No pending follow request';
  end if;
  insert into public.follows (follower_id, following_id)
  select p_requester, auth.uid()
  where not exists (
    select 1 from public.follows where follower_id = p_requester and following_id = auth.uid()
  );
  delete from public.follow_requests where requester_id = p_requester and target_id = auth.uid();
end $$;
grant execute on function public.accept_follow_request(uuid) to authenticated;

-- Notify the person who was asked (type added to the notifications check)
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like', 'comment', 'follow', 'message', 'match', 'mingle_like', 'follow_request'));

create or replace function public.notify_on_follow_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, actor_id, type)
  values (new.target_id, new.requester_id, 'follow_request');
  return new;
end $$;

drop trigger if exists trg_notify_follow_request on public.follow_requests;
create trigger trg_notify_follow_request after insert on public.follow_requests
  for each row execute function public.notify_on_follow_request();