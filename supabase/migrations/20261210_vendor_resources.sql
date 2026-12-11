-- Phase 2C: Vendor resources & documents.
--
-- Organizers upload PDFs, images, and DOCX files into a market's vendor
-- community. Vendors can view and download; only organizers manage resources.
-- Files live in Supabase Storage (grolo-images bucket, resources/ path prefix);
-- this table stores metadata and the public URL.

create table if not exists public.market_community_resources (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.market_communities(id) on delete cascade,
  market_id uuid not null references public.markets(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  file_name text not null,
  file_url text not null,
  file_path text not null,
  file_type text not null,
  file_size bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists market_community_resources_community_idx
  on public.market_community_resources (community_id, created_at desc);

alter table public.market_community_resources enable row level security;

drop policy if exists "Members can view resources" on public.market_community_resources;
create policy "Members can view resources"
  on public.market_community_resources for select
  using (public.is_market_community_member(community_id));

drop policy if exists "Organizers can upload resources" on public.market_community_resources;
create policy "Organizers can upload resources"
  on public.market_community_resources for insert
  with check (
    uploaded_by = auth.uid()
    and public.is_market_community_organizer(community_id)
  );

drop policy if exists "Organizers can update resources" on public.market_community_resources;
create policy "Organizers can update resources"
  on public.market_community_resources for update
  using (public.is_market_community_organizer(community_id))
  with check (public.is_market_community_organizer(community_id));

drop policy if exists "Organizers can delete resources" on public.market_community_resources;
create policy "Organizers can delete resources"
  on public.market_community_resources for delete
  using (public.is_market_community_organizer(community_id));

-- New notification type for resource uploads.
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
    'market_resource'
  ));

create or replace function public.notify_market_resource()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, title, message, related_id)
  select m.user_id,
         'market_resource',
         'New Market Resource',
         'New market resource available.',
         new.community_id::text
  from public.market_community_members m
  where m.community_id = new.community_id
    and m.role = 'vendor'
    and m.user_id <> new.uploaded_by;
  return new;
end;
$$;

drop trigger if exists market_resources_notify on public.market_community_resources;
create trigger market_resources_notify
  after insert on public.market_community_resources
  for each row execute function public.notify_market_resource();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'market_community_resources'
    ) then
      alter publication supabase_realtime add table public.market_community_resources;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';
