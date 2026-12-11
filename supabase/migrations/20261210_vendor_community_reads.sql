-- Vendor Community unread announcement tracking.
--
-- market_announcement_reads records which announcements a user has viewed.
-- The sidebar badge counts announcements in communities where the user is a
-- vendor member that have no read receipt. Designed to extend to other unread
-- item types (replies, tags, resources) later.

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

-- Unread count for the current user: announcements in communities where they
-- are a vendor member, minus announcements they have already read.
create or replace function public.unread_community_announcement_count()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.market_announcements a
  join public.market_community_members m
    on m.community_id = a.community_id
   and m.user_id = auth.uid()
   and m.role = 'vendor'
  where not exists (
    select 1 from public.market_announcement_reads r
    where r.announcement_id = a.id and r.user_id = auth.uid()
  );
$$;

revoke all on function public.unread_community_announcement_count() from public;
grant execute on function public.unread_community_announcement_count() to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'market_announcement_reads'
    ) then
      alter publication supabase_realtime add table public.market_announcement_reads;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';
