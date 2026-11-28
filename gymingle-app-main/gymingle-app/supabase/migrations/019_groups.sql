-- 019_groups.sql : group chats.
-- A group message has group_id set and receiver_id empty. Only members can read or send group messages.
-- Group notifications go to every member except the sender. Safe to re-run.

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

alter table public.messages add column if not exists group_id uuid references public.groups(id) on delete cascade;
alter table public.messages alter column receiver_id drop not null;
create index if not exists messages_group_idx on public.messages (group_id, created_at);

-- Membership check used by the policies (security definer avoids policy recursion)
create or replace function public.is_group_member(gid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = gid and user_id = auth.uid());
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;

drop policy if exists "groups read members" on public.groups;
create policy "groups read members" on public.groups for select to authenticated
  using (created_by = auth.uid() or public.is_group_member(id));

drop policy if exists "groups insert own" on public.groups;
create policy "groups insert own" on public.groups for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "group members read" on public.group_members;
create policy "group members read" on public.group_members for select to authenticated
  using (public.is_group_member(group_id) or exists (select 1 from public.groups g where g.id = group_id and g.created_by = auth.uid()));

drop policy if exists "group members insert by creator" on public.group_members;
create policy "group members insert by creator" on public.group_members for insert to authenticated
  with check (exists (select 1 from public.groups g where g.id = group_id and g.created_by = auth.uid()));

-- Group messages: members can read them, and can send them
drop policy if exists "group messages read members" on public.messages;
create policy "group messages read members" on public.messages for select to authenticated
  using (group_id is not null and public.is_group_member(group_id));

drop policy if exists "group messages insert members" on public.messages;
create policy "group messages insert members" on public.messages for insert to authenticated
  with check (group_id is not null and sender_id = auth.uid() and public.is_group_member(group_id));

-- Notifications: every member except the sender gets one for a group message
create or replace function public.notify_on_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare preview text;
begin
  preview := left(coalesce(
    nullif(new.content, ''),
    case new.attachment_type
      when 'image' then 'Photo'
      when 'video' then 'Video'
      when 'voice' then 'Voice message'
      when 'audio' then 'Audio'
      when 'file'  then 'Document'
      when 'sticker' then 'Sticker'
      else ''
    end
  ), 140);

  if new.group_id is not null then
    insert into public.notifications (user_id, actor_id, type, body)
    select gm.user_id, new.sender_id, 'message', preview
    from public.group_members gm
    where gm.group_id = new.group_id and gm.user_id <> new.sender_id;
  elsif new.receiver_id is not null and new.receiver_id <> new.sender_id then
    insert into public.notifications (user_id, actor_id, type, body)
    values (new.receiver_id, new.sender_id, 'message', preview);
  end if;
  return new;
end $$;

-- Chat attachments: group members can open attachments of group messages
drop policy if exists "chat attachments read participants" on storage.objects;
create policy "chat attachments read participants" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-attachments' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.messages m
        where m.deleted_at is null
          and (m.attachment_url = name or position('/chat-attachments/' || name in m.attachment_url) > 0)
          and (
            m.sender_id = auth.uid() or m.receiver_id = auth.uid()
            or (m.group_id is not null and public.is_group_member(m.group_id))
          )
      )
    )
  );

-- Realtime: members learn about new group memberships
do $$
begin
  alter publication supabase_realtime add table public.group_members;
exception when duplicate_object then null;
end $$;