-- Phase 2D: Booth assignments.
--
-- Organizers create named booths per market and assign approved vendors
-- (0 or 1 vendor per booth). Vendors see their assignment inside the Vendor
-- Community. Foundation for future booth maps, premium booths, and payments.

-- Market-scoped community helpers (booths key off market_id, not community_id).
create or replace function public.is_market_community_member_by_market(p_market_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.market_community_members m
    join public.market_communities c on c.id = m.community_id
    where c.market_id = p_market_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_market_community_organizer_by_market(p_market_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.market_community_members m
    join public.market_communities c on c.id = m.community_id
    where c.market_id = p_market_id
      and m.user_id = auth.uid()
      and m.role = 'organizer'
  );
$$;

revoke all on function public.is_market_community_member_by_market(uuid) from public;
revoke all on function public.is_market_community_organizer_by_market(uuid) from public;
grant execute on function public.is_market_community_member_by_market(uuid) to authenticated;
grant execute on function public.is_market_community_organizer_by_market(uuid) to authenticated;

create table if not exists public.market_booths (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets(id) on delete cascade,
  booth_name text not null,
  notes text not null default '',
  assigned_vendor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (market_id, booth_name)
);

create index if not exists market_booths_market_idx on public.market_booths (market_id);
create index if not exists market_booths_vendor_idx on public.market_booths (assigned_vendor_id) where assigned_vendor_id is not null;

alter table public.market_booths enable row level security;

drop policy if exists "Community members can view booths" on public.market_booths;
create policy "Community members can view booths"
  on public.market_booths for select
  using (public.is_market_community_member_by_market(market_id));

drop policy if exists "Organizers can create booths" on public.market_booths;
create policy "Organizers can create booths"
  on public.market_booths for insert
  with check (public.is_market_community_organizer_by_market(market_id));

drop policy if exists "Organizers can update booths" on public.market_booths;
create policy "Organizers can update booths"
  on public.market_booths for update
  using (public.is_market_community_organizer_by_market(market_id))
  with check (public.is_market_community_organizer_by_market(market_id));

drop policy if exists "Organizers can delete booths" on public.market_booths;
create policy "Organizers can delete booths"
  on public.market_booths for delete
  using (public.is_market_community_organizer_by_market(market_id));

-- New notification type for booth assignment changes.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type in (
    'highlight', 'follower', 'new_follower', 'listing_favorited',
    'order_received', 'order_created', 'order_status', 'order_preparing',
    'order_ready_for_pickup', 'order_completed', 'review_received',
    'promotion_created', 'new_listing', 'new_message', 'message_received',
    'event_attendance', 'event_rsvp', 'event_attendance_confirmation',
    'trade_proposal',
    'market_application_received', 'market_application_submitted',
    'market_application_approved', 'market_application_waitlisted',
    'market_application_declined', 'market_application_withdrawn',
    'organizer_verification_request',
    'market_announcement',
    'market_resource',
    'booth_assignment'
  ));

create or replace function public.notify_market_booth_assignment()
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

  -- Notify the newly assigned vendor.
  if new.assigned_vendor_id is not null
     and (tg_op = 'INSERT' or new.assigned_vendor_id is distinct from old.assigned_vendor_id) then
    insert into public.notifications (user_id, type, title, message, related_id)
    values (
      new.assigned_vendor_id,
      'booth_assignment',
      'Booth Assignment',
      'Your booth assignment has been updated.',
      v_community_id::text
    );
  end if;

  -- Notify the previous vendor when a booth is reassigned or unassigned.
  if tg_op = 'UPDATE'
     and old.assigned_vendor_id is not null
     and old.assigned_vendor_id is distinct from new.assigned_vendor_id then
    insert into public.notifications (user_id, type, title, message, related_id)
    values (
      old.assigned_vendor_id,
      'booth_assignment',
      'Booth Assignment',
      'Your booth assignment has been updated.',
      v_community_id::text
    );
  end if;

  return new;
end;
$$;

drop trigger if exists market_booths_notify on public.market_booths;
create trigger market_booths_notify
  after insert or update on public.market_booths
  for each row execute function public.notify_market_booth_assignment();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'market_booths'
    ) then
      alter publication supabase_realtime add table public.market_booths;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';
