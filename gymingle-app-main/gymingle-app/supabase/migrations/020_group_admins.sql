-- 020_group_admins.sql : group admins, group photo and description, and privacy settings.
-- Admins can rename the group, change its photo, add or remove members, and make other admins.
-- Members can leave any time. The "only admins" settings are enforced here, not only in the app.
-- Safe to re-run. Run after 019.

alter table public.groups add column if not exists description text;
alter table public.groups add column if not exists avatar_url text;
alter table public.groups add column if not exists only_admins_send boolean not null default false;
alter table public.groups add column if not exists only_admins_edit boolean not null default true;

alter table public.group_members add column if not exists role text not null default 'member';
do $$
begin
  alter table public.group_members add constraint group_members_role_check check (role in ('admin', 'member'));
exception when duplicate_object then null;
end $$;

-- The creator of every existing group becomes an admin
update public.group_members gm set role = 'admin'
from public.groups g
where g.id = gm.group_id and g.created_by = gm.user_id;

-- Helpers (security definer avoids policy recursion)
create or replace function public.is_group_admin(gid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = gid and user_id = auth.uid() and role = 'admin');
$$;

create or replace function public.can_send_group(gid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.group_members gm
    join public.groups g on g.id = gm.group_id
    where gm.group_id = gid and gm.user_id = auth.uid()
      and (not g.only_admins_send or gm.role = 'admin')
  );
$$;

-- Groups: admins can change the group; admins can delete it
drop policy if exists "groups update admins" on public.groups;
create policy "groups update admins" on public.groups for update to authenticated
  using (public.is_group_admin(id)) with check (public.is_group_admin(id));

drop policy if exists "groups delete admins" on public.groups;
create policy "groups delete admins" on public.groups for delete to authenticated
  using (public.is_group_admin(id));

-- Members: admins add, change roles and remove; anyone can remove themselves (leave)
drop policy if exists "group members insert by creator" on public.group_members;
drop policy if exists "group members insert by admin" on public.group_members;
create policy "group members insert by admin" on public.group_members for insert to authenticated
  with check (
    public.is_group_admin(group_id)
    or exists (select 1 from public.groups g where g.id = group_id and g.created_by = auth.uid())
  );

drop policy if exists "group members update admins" on public.group_members;
create policy "group members update admins" on public.group_members for update to authenticated
  using (public.is_group_admin(group_id)) with check (public.is_group_admin(group_id));

drop policy if exists "group members delete" on public.group_members;
create policy "group members delete" on public.group_members for delete to authenticated
  using (user_id = auth.uid() or public.is_group_admin(group_id));

-- Group messages: when only admins may send, members cannot insert
drop policy if exists "group messages insert members" on public.messages;
create policy "group messages insert members" on public.messages for insert to authenticated
  with check (group_id is not null and sender_id = auth.uid() and public.can_send_group(group_id));