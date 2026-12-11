-- Vendor Community unread status updates.
--
-- market_community_updates is an event log of organizer-driven changes a
-- vendor should notice: application status transitions (approved, waitlisted,
-- declined) and booth assignment changes. market_community_update_reads stores
-- per-user read receipts, mirroring the announcement/resource read pattern.
-- unread_community_content_counts() is extended with unread_updates and a
-- market_id column so non-member applicants (waitlisted/declined) can also
-- carry unread badges on their application cards.

create table if not exists public.market_community_updates (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.market_communities(id) on delete cascade,
  market_id uuid not null references public.markets(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('application_status', 'booth_assignment')),
  ref_id uuid,
  message text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists market_community_updates_community_idx
  on public.market_community_updates (community_id, created_at desc);
create index if not exists market_community_updates_recipient_idx
  on public.market_community_updates (recipient_id, created_at desc);

alter table public.market_community_updates enable row level security;

drop policy if exists "Recipients can view their updates" on public.market_community_updates;
create policy "Recipients can view their updates"
  on public.market_community_updates for select
  using (recipient_id = auth.uid());

create table if not exists public.market_community_update_reads (
  update_id uuid not null references public.market_community_updates(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (update_id, user_id)
);

create index if not exists market_community_update_reads_user_idx
  on public.market_community_update_reads (user_id);

alter table public.market_community_update_reads enable row level security;

drop policy if exists "Users can view their own update read receipts" on public.market_community_update_reads;
create policy "Users can view their own update read receipts"
  on public.market_community_update_reads for select
  using (user_id = auth.uid());

drop policy if exists "Recipients can mark updates read" on public.market_community_update_reads;
create policy "Recipients can mark updates read"
  on public.market_community_update_reads for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.market_community_updates u
      where u.id = update_id and u.recipient_id = auth.uid()
    )
  );

-- Log application status transitions that vendors should notice.
create or replace function public.log_market_application_status_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_community_id uuid;
begin
  if new.status not in ('approved', 'waitlisted', 'declined') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  select id into v_community_id
  from public.market_communities
  where market_id = new.market_id;
  if v_community_id is null then
    return new;
  end if;

  insert into public.market_community_updates (community_id, market_id, recipient_id, kind, ref_id, message)
  values (
    v_community_id,
    new.market_id,
    new.vendor_id,
    'application_status',
    new.id,
    'Your application status changed to ' || new.status || '.'
  );
  return new;
end;
$$;

drop trigger if exists market_applications_status_updates on public.market_applications;
create trigger market_applications_status_updates
  after insert or update of status on public.market_applications
  for each row execute function public.log_market_application_status_update();

-- Log booth assignment changes as community updates (in addition to the
-- existing notification trigger).
create or replace function public.log_market_booth_assignment_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_community_id uuid;
begin
  select id into v_community_id
  from public.market_communities
  where market_id = new.market_id;
  if v_community_id is null then
    return new;
  end if;

  if new.assigned_vendor_id is not null
     and (tg_op = 'INSERT' or new.assigned_vendor_id is distinct from old.assigned_vendor_id) then
    insert into public.market_community_updates (community_id, market_id, recipient_id, kind, ref_id, message)
    values (v_community_id, new.market_id, new.assigned_vendor_id, 'booth_assignment', new.id, 'Your booth assignment has been updated.');
  end if;

  if tg_op = 'UPDATE'
     and old.assigned_vendor_id is not null
     and old.assigned_vendor_id is distinct from new.assigned_vendor_id then
    insert into public.market_community_updates (community_id, market_id, recipient_id, kind, ref_id, message)
    values (v_community_id, new.market_id, old.assigned_vendor_id, 'booth_assignment', new.id, 'Your booth assignment has been updated.');
  end if;

  return new;
end;
$$;

drop trigger if exists market_booths_assignment_updates on public.market_booths;
create trigger market_booths_assignment_updates
  after insert or update on public.market_booths
  for each row execute function public.log_market_booth_assignment_update();

-- Backfill: approved vendors get an update row for their approval so the
-- badge reflects the current state.
insert into public.market_community_updates (community_id, market_id, recipient_id, kind, ref_id, message, created_at)
select c.id, ma.market_id, ma.vendor_id, 'application_status', ma.id,
       'Your application status changed to approved.', ma.updated_at
from public.market_applications ma
join public.market_communities c on c.market_id = ma.market_id
where ma.status = 'approved'
  and not exists (
    select 1 from public.market_community_updates u
    where u.kind = 'application_status' and u.ref_id = ma.id
  );

-- Extended unread counts: adds unread_updates and market_id. Communities where
-- the user is a vendor member report announcement/resource/update counts;
-- communities where the user only has update events (e.g. waitlisted or
-- declined applicants) report update counts only.
drop function if exists public.unread_community_content_counts();

create or replace function public.unread_community_content_counts()
returns table (community_id uuid, market_id uuid, unread_announcements integer, unread_resources integer, unread_updates integer)
language sql
stable
security definer
set search_path = public
as $$
  select c.id as community_id,
         c.market_id,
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
         ) as unread_resources,
         (
           select count(*)::integer
           from public.market_community_updates u
           where u.community_id = c.id
             and u.recipient_id = auth.uid()
             and not exists (
               select 1 from public.market_community_update_reads r
               where r.update_id = u.id and r.user_id = auth.uid()
             )
         ) as unread_updates
  from public.market_community_members m
  join public.market_communities c on c.id = m.community_id
  where m.user_id = auth.uid()
    and m.role = 'vendor'
  union all
  select c.id as community_id,
         c.market_id,
         0,
         0,
         count(*)::integer
  from public.market_community_updates u
  join public.market_communities c on c.id = u.community_id
  where u.recipient_id = auth.uid()
    and not exists (
      select 1 from public.market_community_update_reads r
      where r.update_id = u.id and r.user_id = auth.uid()
    )
    and not exists (
      select 1 from public.market_community_members m
      where m.community_id = c.id
        and m.user_id = auth.uid()
        and m.role = 'vendor'
    )
  group by c.id, c.market_id;
$$;

revoke all on function public.unread_community_content_counts() from public;
grant execute on function public.unread_community_content_counts() to authenticated;

-- Mark all of the current user's updates for a market as read. Used when a
-- vendor opens the community or the market participation view.
create or replace function public.mark_community_updates_read(p_market_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.market_community_update_reads (update_id, user_id)
  select u.id, auth.uid()
  from public.market_community_updates u
  where u.market_id = p_market_id
    and u.recipient_id = auth.uid()
  on conflict (update_id, user_id) do nothing;
$$;

revoke all on function public.mark_community_updates_read(uuid) from public;
grant execute on function public.mark_community_updates_read(uuid) to authenticated;

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['market_community_updates', 'market_community_update_reads'] loop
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
