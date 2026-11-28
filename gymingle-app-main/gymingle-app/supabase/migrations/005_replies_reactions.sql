-- 005_replies_reactions.sql : reply aur reaction support. Safe to re-run.

-- 1) Reply: naye message ko kisi purane message se link karta hai
alter table public.messages
  add column if not exists reply_to_id uuid references public.messages(id) on delete set null;

-- 2) Reactions: har user ek message par ek emoji ek baar de sakta hai
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  emoji      text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

alter table public.message_reactions enable row level security;

drop policy if exists "reactions read"   on public.message_reactions;
drop policy if exists "reactions add"    on public.message_reactions;
drop policy if exists "reactions remove" on public.message_reactions;

-- sirf chat ke dono participants reaction dekh aur de sakein
create policy "reactions read" on public.message_reactions
  for select to authenticated
  using (exists (select 1 from public.messages m
                 where m.id = message_id and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())));

create policy "reactions add" on public.message_reactions
  for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.messages m
                 where m.id = message_id and (m.sender_id = auth.uid() or m.receiver_id = auth.uid())));

create policy "reactions remove" on public.message_reactions
  for delete to authenticated
  using (user_id = auth.uid());

grant select, insert, delete on public.message_reactions to authenticated;

-- 3) Realtime: reaction live dikhe
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions'
  ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;