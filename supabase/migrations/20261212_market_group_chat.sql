-- Phase 2E: Market group chats.
--
-- Each vendor community gets an automatic group chat for real-time discussion
-- between the organizer and approved vendors. Membership reuses
-- market_community_members (already synced with application approvals), so
-- pending/waitlisted/declined vendors never gain access. Unread state is a
-- per-member last_read_at watermark — messages before a member joined or
-- before their last read do not count as unread.

create table if not exists public.market_group_messages (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.market_communities(id) on delete cascade,
  market_id uuid not null references public.markets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(btrim(content)) > 0 and char_length(content) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists market_group_messages_community_idx
  on public.market_group_messages (community_id, created_at);

alter table public.market_group_messages enable row level security;

drop policy if exists "Members can view group messages" on public.market_group_messages;
create policy "Members can view group messages"
  on public.market_group_messages for select
  using (public.is_market_community_member(community_id));

drop policy if exists "Members can send group messages" on public.market_group_messages;
create policy "Members can send group messages"
  on public.market_group_messages for insert
  with check (
    sender_id = auth.uid()
    and public.is_market_community_member(community_id)
  );

create table if not exists public.market_group_reads (
  community_id uuid not null references public.market_communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

alter table public.market_group_reads enable row level security;

drop policy if exists "Users can view their own group read state" on public.market_group_reads;
create policy "Users can view their own group read state"
  on public.market_group_reads for select
  using (user_id = auth.uid());

drop policy if exists "Members can update their group read state" on public.market_group_reads;
create policy "Members can update their group read state"
  on public.market_group_reads for insert
  with check (
    user_id = auth.uid()
    and public.is_market_community_member(community_id)
  );

drop policy if exists "Members can refresh their group read state" on public.market_group_reads;
create policy "Members can refresh their group read state"
  on public.market_group_reads for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Per-community unread message counts for the current user. Baseline is the
-- member's last_read_at, or their joined_at when they have never opened the
-- chat (so pre-join history never counts as unread).
create or replace function public.market_group_unread_counts()
returns table (community_id uuid, unread_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select m.community_id, count(gm.id)::bigint as unread_count
  from public.market_community_members m
  left join public.market_group_reads r
    on r.community_id = m.community_id and r.user_id = m.user_id
  join public.market_group_messages gm
    on gm.community_id = m.community_id
   and gm.sender_id <> m.user_id
   and gm.created_at > coalesce(r.last_read_at, m.joined_at)
  where m.user_id = auth.uid()
  group by m.community_id;
$$;

revoke all on function public.market_group_unread_counts() from public;
grant execute on function public.market_group_unread_counts() to authenticated;

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['market_group_messages', 'market_group_reads'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';
