-- Phase 2A: Vendor Communities foundation.
--
-- Every market automatically gets a vendor community. The organizer is a member
-- by default; vendors become members when their market application is approved
-- and are removed if their status changes away from approved. Membership is
-- maintained entirely by triggers -- clients never write member rows directly.

-- ============================================================
-- Tables
-- ============================================================

create table if not exists public.market_communities (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null unique references public.markets(id) on delete cascade,
  name text not null,
  organizer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.market_community_members (
  community_id uuid not null references public.market_communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('organizer', 'vendor')),
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create table if not exists public.market_announcements (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.market_communities(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.market_announcement_comments (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.market_announcements(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.market_announcement_likes (
  announcement_id uuid not null references public.market_announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

create index if not exists market_communities_market_idx on public.market_communities (market_id);
create index if not exists market_communities_organizer_idx on public.market_communities (organizer_id);
create index if not exists market_community_members_user_idx on public.market_community_members (user_id);
create index if not exists market_announcements_community_idx on public.market_announcements (community_id, created_at desc);
create index if not exists market_announcement_comments_announcement_idx on public.market_announcement_comments (announcement_id, created_at);

-- ============================================================
-- Membership helpers (security definer to avoid RLS recursion)
-- ============================================================

create or replace function public.is_market_community_member(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.market_community_members m
    where m.community_id = p_community_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_market_community_organizer(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.market_community_members m
    where m.community_id = p_community_id and m.user_id = auth.uid() and m.role = 'organizer'
  );
$$;

revoke all on function public.is_market_community_member(uuid) from public;
revoke all on function public.is_market_community_organizer(uuid) from public;
grant execute on function public.is_market_community_member(uuid) to authenticated;
grant execute on function public.is_market_community_organizer(uuid) to authenticated;

-- ============================================================
-- RLS
-- ============================================================

alter table public.market_communities enable row level security;
alter table public.market_community_members enable row level security;
alter table public.market_announcements enable row level security;
alter table public.market_announcement_comments enable row level security;
alter table public.market_announcement_likes enable row level security;

drop policy if exists "Community members can view their communities" on public.market_communities;
create policy "Community members can view their communities"
  on public.market_communities for select
  using (public.is_market_community_member(id));

drop policy if exists "Community members can view the roster" on public.market_community_members;
create policy "Community members can view the roster"
  on public.market_community_members for select
  using (public.is_market_community_member(community_id));

drop policy if exists "Members can view announcements" on public.market_announcements;
create policy "Members can view announcements"
  on public.market_announcements for select
  using (public.is_market_community_member(community_id));

drop policy if exists "Organizers can create announcements" on public.market_announcements;
create policy "Organizers can create announcements"
  on public.market_announcements for insert
  with check (
    author_id = auth.uid()
    and public.is_market_community_organizer(community_id)
  );

drop policy if exists "Authors can delete their announcements" on public.market_announcements;
create policy "Authors can delete their announcements"
  on public.market_announcements for delete
  using (author_id = auth.uid());

drop policy if exists "Members can view comments" on public.market_announcement_comments;
create policy "Members can view comments"
  on public.market_announcement_comments for select
  using (exists (
    select 1 from public.market_announcements a
    where a.id = announcement_id
      and public.is_market_community_member(a.community_id)
  ));

drop policy if exists "Members can comment" on public.market_announcement_comments;
create policy "Members can comment"
  on public.market_announcement_comments for insert
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.market_announcements a
      where a.id = announcement_id
        and public.is_market_community_member(a.community_id)
    )
  );

drop policy if exists "Authors can delete their comments" on public.market_announcement_comments;
create policy "Authors can delete their comments"
  on public.market_announcement_comments for delete
  using (author_id = auth.uid());

drop policy if exists "Members can view likes" on public.market_announcement_likes;
create policy "Members can view likes"
  on public.market_announcement_likes for select
  using (exists (
    select 1 from public.market_announcements a
    where a.id = announcement_id
      and public.is_market_community_member(a.community_id)
  ));

drop policy if exists "Members can like announcements" on public.market_announcement_likes;
create policy "Members can like announcements"
  on public.market_announcement_likes for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.market_announcements a
      where a.id = announcement_id
        and public.is_market_community_member(a.community_id)
    )
  );

drop policy if exists "Users can remove their own likes" on public.market_announcement_likes;
create policy "Users can remove their own likes"
  on public.market_announcement_likes for delete
  using (user_id = auth.uid());

-- ============================================================
-- Community + membership automation
-- ============================================================

create or replace function public.create_market_community()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  community_id uuid;
begin
  insert into public.market_communities (market_id, name, organizer_id)
  values (new.id, new.title || ' Vendors', new.organizer_id)
  on conflict (market_id) do nothing
  returning id into community_id;

  if community_id is not null then
    insert into public.market_community_members (community_id, user_id, role)
    values (community_id, new.organizer_id, 'organizer')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists markets_create_community on public.markets;
create trigger markets_create_community
  after insert on public.markets
  for each row execute function public.create_market_community();

create or replace function public.sync_vendor_community_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_community_id uuid;
  target_vendor_id uuid;
  target_status text;
begin
  if tg_op = 'DELETE' then
    target_vendor_id := old.vendor_id;
    select id into target_community_id from public.market_communities where market_id = old.market_id;
    if target_community_id is not null then
      delete from public.market_community_members
      where community_id = target_community_id and user_id = target_vendor_id and role = 'vendor';
    end if;
    return old;
  end if;

  target_vendor_id := new.vendor_id;
  target_status := new.status;
  select id into target_community_id from public.market_communities where market_id = new.market_id;
  if target_community_id is null then
    return new;
  end if;

  if target_status = 'approved' then
    insert into public.market_community_members (community_id, user_id, role)
    values (target_community_id, target_vendor_id, 'vendor')
    on conflict (community_id, user_id) do update set role = 'vendor';
  else
    delete from public.market_community_members
    where community_id = target_community_id and user_id = target_vendor_id and role = 'vendor';
  end if;
  return new;
end;
$$;

drop trigger if exists market_applications_sync_community on public.market_applications;
create trigger market_applications_sync_community
  after insert or update of status or delete on public.market_applications
  for each row execute function public.sync_vendor_community_membership();

-- Backfill communities/members for markets and applications that predate this migration.
insert into public.market_communities (market_id, name, organizer_id)
select m.id, m.title || ' Vendors', m.organizer_id
from public.markets m
on conflict (market_id) do nothing;

insert into public.market_community_members (community_id, user_id, role)
select c.id, c.organizer_id, 'organizer'
from public.market_communities c
on conflict do nothing;

insert into public.market_community_members (community_id, user_id, role)
select c.id, a.vendor_id, 'vendor'
from public.market_applications a
join public.market_communities c on c.market_id = a.market_id
where a.status = 'approved'
on conflict (community_id, user_id) do nothing;

-- ============================================================
-- Announcement notifications
-- ============================================================

-- Allow the new notification type.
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
    'market_announcement'
  ));

create or replace function public.notify_market_announcement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, title, message, related_id)
  select m.user_id,
         'market_announcement',
         'New Market Announcement',
         'New market announcement.',
         new.community_id::text
  from public.market_community_members m
  where m.community_id = new.community_id
    and m.role = 'vendor'
    and m.user_id <> new.author_id;
  return new;
end;
$$;

drop trigger if exists market_announcements_notify on public.market_announcements;
create trigger market_announcements_notify
  after insert on public.market_announcements
  for each row execute function public.notify_market_announcement();

-- ============================================================
-- Realtime
-- ============================================================

do $$
declare
  community_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach community_table in array array[
      'market_communities',
      'market_community_members',
      'market_announcements',
      'market_announcement_comments',
      'market_announcement_likes'
    ] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = community_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', community_table);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';
