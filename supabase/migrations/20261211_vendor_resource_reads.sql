-- Vendor Community unread resource tracking + combined unread counts.
--
-- market_resource_reads mirrors market_announcement_reads for organizer
-- uploaded resources. unread_community_content_counts() returns per-community
-- unread totals (announcements + resources) for communities where the current
-- user is a vendor member, powering the sidebar badge, community list badges,
-- and in-community tab indicators.

-- Ensure the announcement read-receipts table exists (created by
-- 20261210_vendor_community_reads.sql; duplicated here so this migration is
-- safe to run standalone).
create table if not exists public.market_announcement_reads (
  announcement_id uuid not null references public.market_announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

create index if not exists market_announcement_reads_user_idx on public.market_announcement_reads (user_id);

alter table public.market_announcement_reads enable row level security;

drop policy if exists "Users can view their own read receipts" on public.market_announcement_reads;
create policy "Users can view their own read receipts"
  on public.market_announcement_reads for select
  using (user_id = auth.uid());

drop policy if exists "Members can mark announcements read" on public.market_announcement_reads;
create policy "Members can mark announcements read"
  on public.market_announcement_reads for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.market_announcements a
      where a.id = announcement_id
        and public.is_market_community_member(a.community_id)
    )
  );

create table if not exists public.market_resource_reads (
  resource_id uuid not null references public.market_community_resources(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (resource_id, user_id)
);

create index if not exists market_resource_reads_user_idx on public.market_resource_reads (user_id);

alter table public.market_resource_reads enable row level security;

drop policy if exists "Users can view their own resource read receipts" on public.market_resource_reads;
create policy "Users can view their own resource read receipts"
  on public.market_resource_reads for select
  using (user_id = auth.uid());

drop policy if exists "Members can mark resources read" on public.market_resource_reads;
create policy "Members can mark resources read"
  on public.market_resource_reads for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.market_community_resources r
      where r.id = resource_id
        and public.is_market_community_member(r.community_id)
    )
  );

-- Per-community unread counts for the current user (vendor memberships only).
create or replace function public.unread_community_content_counts()
returns table (community_id uuid, unread_announcements integer, unread_resources integer)
language sql
stable
security definer
set search_path = public
as $$
  select c.id as community_id,
         (
           select count(*)::integer
           from public.market_announcements a
           where a.community_id = c.id
             and not exists (
               select 1 from public.market_announcement_reads r
               where r.announcement_id = a.id and r.user_id = auth.uid()
             )
         ) as unread_announcements,
         (
           select count(*)::integer
           from public.market_community_resources res
           where res.community_id = c.id
             and not exists (
               select 1 from public.market_resource_reads r
               where r.resource_id = res.id and r.user_id = auth.uid()
             )
         ) as unread_resources
  from public.market_community_members m
  join public.market_communities c on c.id = m.community_id
  where m.user_id = auth.uid()
    and m.role = 'vendor'
  group by c.id;
$$;

revoke all on function public.unread_community_content_counts() from public;
grant execute on function public.unread_community_content_counts() to authenticated;

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['market_announcement_reads', 'market_resource_reads'] loop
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
