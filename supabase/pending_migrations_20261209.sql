
-- ============================================================
-- 20261023_terms_acceptance.sql
-- ============================================================

-- Require an explicit acceptance of the current legal agreements.
alter table public.profiles
  add column if not exists accepted_terms boolean not null default false,
  add column if not exists accepted_terms_at timestamptz;

comment on column public.profiles.accepted_terms is 'Whether the user accepted the current Terms of Use, Privacy Policy, and Community Guidelines.';
comment on column public.profiles.accepted_terms_at is 'Time at which the user accepted the current legal agreements.';


-- ============================================================
-- 20261025_moderation_notifications.sql
-- ============================================================

-- Notify every admin in-app when a new report is submitted.
create table if not exists public.moderation_notifications (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  admin_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  reported_user_id uuid references auth.users(id) on delete set null,
  content_type text not null,
  content_id text not null,
  created_at timestamptz not null default now(),
  read boolean not null default false,
  unique (report_id, admin_user_id)
);

create index if not exists moderation_notifications_admin_created_idx
  on public.moderation_notifications (admin_user_id, created_at desc);
create index if not exists moderation_notifications_unread_idx
  on public.moderation_notifications (admin_user_id, read, created_at desc);

alter table public.moderation_notifications enable row level security;
drop policy if exists "Admins can view moderation notifications" on public.moderation_notifications;
create policy "Admins can view moderation notifications"
  on public.moderation_notifications for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
drop policy if exists "Admins can update moderation notifications" on public.moderation_notifications;
create policy "Admins can update moderation notifications"
  on public.moderation_notifications for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

create or replace function public.notify_admins_on_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.moderation_notifications (
    report_id,
    admin_user_id,
    reason,
    reporter_user_id,
    reported_user_id,
    content_type,
    content_id
  )
  select
    new.id,
    p.id,
    new.reason,
    new.reporter_user_id,
    new.reported_user_id,
    new.content_type,
    new.content_id
  from public.profiles p
  where p.is_admin
  on conflict (report_id, admin_user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.notify_admins_on_report() from public;

drop trigger if exists reports_create_moderation_notifications on public.reports;
create trigger reports_create_moderation_notifications
after insert on public.reports
for each row execute function public.notify_admins_on_report();

notify pgrst, 'reload schema';


-- ============================================================
-- 20261026_allow_user_blocked_reports.sql
-- ============================================================

-- Allow automatic moderation reports created by the Block User action.
alter table public.reports drop constraint if exists reports_reason_check;
alter table public.reports add constraint reports_reason_check check (reason in ('spam', 'harassment_bullying', 'hate_speech', 'fraud_scam', 'explicit_inappropriate', 'illegal_goods_services', 'other', 'user_blocked'));

notify pgrst, 'reload schema';


-- ============================================================
-- 20261106_hidden_content.sql
-- ============================================================

create table if not exists public.hidden_content (
  user_id uuid not null references auth.users(id) on delete cascade,
  content_type text not null,
  content_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, content_type, content_id)
);

create index if not exists hidden_content_user_idx on public.hidden_content (user_id, created_at desc);
alter table public.hidden_content enable row level security;
grant select, insert, delete on public.hidden_content to authenticated;
drop policy if exists "Users can manage their own hidden content" on public.hidden_content;
create policy "Users can manage their own hidden content" on public.hidden_content for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);


-- ============================================================
-- 20261113_public_reputation_reads.sql
-- ============================================================

-- App Store Guideline 5.1.1: guests browse marketplace content without an
-- account. Public seller/member profiles display badges and reputation
-- snapshots, so these tables must be readable by anonymous users as well.
-- Writes remain owner-only.
--
-- Some environments may not have the reputation tables at all, so each
-- policy change is applied only when the table exists.

do $$
begin
  if to_regclass('public.badge_definitions') is not null then
    execute 'drop policy if exists "Active badge definitions are viewable by everyone" on public.badge_definitions';
    execute 'create policy "Active badge definitions are viewable by everyone"
      on public.badge_definitions for select
      using (active)';
  end if;

  if to_regclass('public.user_badges') is not null then
    execute 'drop policy if exists "User badges are viewable by authenticated users" on public.user_badges';
    execute 'drop policy if exists "User badges are viewable by everyone" on public.user_badges';
    execute 'create policy "User badges are viewable by everyone"
      on public.user_badges for select
      using (true)';
  end if;

  if to_regclass('public.user_reputation_status') is not null then
    execute 'drop policy if exists "Reputation statuses are viewable by authenticated users" on public.user_reputation_status';
    execute 'drop policy if exists "Reputation statuses are viewable by everyone" on public.user_reputation_status';
    execute 'create policy "Reputation statuses are viewable by everyone"
      on public.user_reputation_status for select
      using (true)';
  end if;
end $$;


-- ============================================================
-- 20261123_user_deletion_fks.sql
-- ============================================================

-- Allow Supabase Auth user deletion to cascade cleanly.
--
-- Deleting auth.users cascades to profiles, but profiles deletion was
-- blocked by RESTRICT foreign keys on orders.seller_id and
-- payments.seller_id, by a NO ACTION foreign key on
-- trade_proposals.accepted_by, and by order_items.listing_id RESTRICT
-- (profile deletion cascades to listings). Convert them to
-- ON DELETE SET NULL so financial/order history is preserved while the
-- deleted user's references are cleared.

alter table public.orders alter column seller_id drop not null;
alter table public.orders drop constraint if exists orders_seller_id_fkey;
alter table public.orders
  add constraint orders_seller_id_fkey
  foreign key (seller_id) references public.profiles(id) on delete set null;

alter table if exists public.payments alter column seller_id drop not null;
alter table if exists public.payments drop constraint if exists payments_seller_id_fkey;
alter table if exists public.payments
  add constraint payments_seller_id_fkey
  foreign key (seller_id) references public.profiles(id) on delete set null;

alter table public.trade_proposals drop constraint if exists trade_proposals_accepted_by_fkey;
alter table public.trade_proposals
  add constraint trade_proposals_accepted_by_fkey
  foreign key (accepted_by) references auth.users(id) on delete set null;

-- Deleting a profile cascades to their listings, which was blocked by
-- order_items.listing_id RESTRICT. Clear the reference instead so order
-- history survives listing deletion.
alter table public.order_items alter column listing_id drop not null;
alter table public.order_items drop constraint if exists order_items_listing_id_fkey;
alter table public.order_items
  add constraint order_items_listing_id_fkey
  foreign key (listing_id) references public.listings(id) on delete set null;


-- ============================================================
-- 20261123_user_deletion_triggers.sql
-- ============================================================

-- Allow Supabase Auth user deletion to complete.
--
-- The FK migration (20261123_user_deletion_fks) converts blocking
-- constraints to ON DELETE SET NULL / CASCADE, but three immutability
-- triggers still reject the resulting writes:
--   * protect_order_immutable_fields blocks orders.seller_id -> NULL
--   * prevent_order_item_updates blocks order_items.listing_id -> NULL
--     and cascade deletes of order_items when their order is deleted
--   * prevent_message_mutation blocks cascade deletes of messages when
--     the sender's profile or conversation is deleted
--
-- Each function is relaxed only for the exact referential-action case:
-- the change is permitted solely when the referenced row no longer
-- exists, so direct tampering via the API remains blocked.

create or replace function protect_order_immutable_fields()
returns trigger
language plpgsql
as $$
begin
  if (new.buyer_id is distinct from old.buyer_id
    or (new.seller_id is distinct from old.seller_id
        and not (new.seller_id is null
                 and old.seller_id is not null
                 and not exists (select 1 from public.profiles p where p.id = old.seller_id)))
    or new.subtotal is distinct from old.subtotal
    or new.delivery_fee is distinct from old.delivery_fee
    or new.total is distinct from old.total
    or new.fulfillment_method is distinct from old.fulfillment_method
    or new.created_at is distinct from old.created_at
    or new.metadata is distinct from old.metadata)
  then
    raise exception 'Order ownership, fulfillment, totals, and metadata are immutable after creation.'
      using errcode = 'check_violation';
  end if;

  if new.status is distinct from old.status
    and new.status = 'Cancelled'
    and current_user = session_user
  then
    raise exception 'Orders can only be cancelled by the buyer cancellation operation.'
      using errcode = 'insufficient_privilege';
  end if;

  if new.inventory_restored is distinct from old.inventory_restored
    and current_user = session_user
  then
    raise exception 'inventory_restored can only be changed by the cancellation operation.'
      using errcode = 'insufficient_privilege';
  end if;

  if old.inventory_restored and not new.inventory_restored then
    raise exception 'inventory_restored cannot be reset.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create or replace function prevent_order_item_updates()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    -- Permit only the FK SET NULL when the referenced listing was deleted;
    -- every other column must be unchanged (updated_at is managed by its
    -- own trigger and is excluded).
    if new.listing_id is null
      and old.listing_id is not null
      and not exists (select 1 from public.listings l where l.id = old.listing_id)
      and (to_jsonb(new) - 'listing_id' - 'updated_at')
        = (to_jsonb(old) - 'listing_id' - 'updated_at')
    then
      return new;
    end if;
  elsif tg_op = 'DELETE' then
    -- Permit cascade deletes when the parent order is already gone.
    if not exists (select 1 from public.orders o where o.id = old.order_id) then
      return old;
    end if;
  end if;

  raise exception 'Order items are immutable after creation.'
    using errcode = 'insufficient_privilege';
end;
$$;

create or replace function prevent_message_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    -- Permit cascade deletes when the sender's profile or the parent
    -- conversation no longer exists.
    if not exists (select 1 from public.profiles p where p.id = old.sender_id)
      or not exists (select 1 from public.conversations c where c.id = old.conversation_id)
    then
      return old;
    end if;
  end if;

  raise exception 'Messages are immutable after creation.'
    using errcode = 'insufficient_privilege';
end;
$$;


-- ============================================================
-- 20261124_official_accounts.sql
-- ============================================================

-- Official Grolo Marketplace accounts.
-- is_official is the single source of truth for the verified badge and
-- feed-visibility override; it supports any number of official accounts.
alter table profiles add column if not exists is_official boolean not null default false;

-- Flag the Grolo Marketplace official account by email (never by username).
update profiles p
set is_official = true
from auth.users u
where p.id = u.id
  and lower(u.email) = 'larissa@grolomarketplace.ca';


-- ============================================================
-- 20261125_seller_business_links.sql
-- ============================================================

-- Optional business links shown on seller/store profiles.
alter table public.profiles add column if not exists instagram_handle text;
alter table public.profiles add column if not exists facebook_handle text;
alter table public.profiles add column if not exists x_handle text;
alter table public.profiles add column if not exists tiktok_handle text;
alter table public.profiles add column if not exists youtube_handle text;
alter table public.profiles add column if not exists etsy_handle text;
alter table public.profiles add column if not exists seller_website text;
alter table public.profiles add column if not exists seller_phone text;
alter table public.profiles add column if not exists seller_email text;


-- ============================================================
-- 20261209_organizer_hub.sql
-- ============================================================

-- Organizer Hub: lets an existing Grolo member activate organizer features
-- without creating a separate account.
alter table public.profiles
  add column if not exists organizer_enabled boolean not null default false;


-- ============================================================
-- 20261209_organizer_verification.sql
-- ============================================================

-- Organizer verification: stores a market organizer's verification request
-- details and review status on the existing profile.
-- verification_status is one of 'unverified' | 'pending' | 'verified'.
-- Manual review/approval can update verification_status later.
alter table public.profiles add column if not exists organizer_organization_name text;
alter table public.profiles add column if not exists organizer_name text;
alter table public.profiles add column if not exists organizer_contact_email text;
alter table public.profiles add column if not exists organizer_url text;
alter table public.profiles add column if not exists verification_status text not null default 'unverified';
alter table public.profiles add column if not exists verification_submitted_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_verification_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_verification_status_check
      check (verification_status in ('unverified', 'pending', 'verified'));
  end if;
end $$;


-- ============================================================
-- 20261209_organizer_verification_review.sql
-- ============================================================

-- Organizer verification review: audit fields plus an admin-only RPC so
-- reviewers can approve/reject pending requests without a broad profiles
-- update policy. Manual SQL updates of verification_status remain possible.
alter table public.profiles add column if not exists verified_at timestamptz;
alter table public.profiles add column if not exists verified_by uuid references auth.users(id) on delete set null;

create or replace function public.review_organizer_verification(p_user_id uuid, p_approved boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'Admin access required.' using errcode = 'insufficient_privilege';
  end if;
  if p_approved then
    update public.profiles
      set verification_status = 'verified',
          verified_at = now(),
          verified_by = auth.uid()
      where id = p_user_id and verification_status = 'pending';
  else
    update public.profiles
      set verification_status = 'unverified',
          verified_at = null,
          verified_by = null
      where id = p_user_id and verification_status = 'pending';
  end if;
  if not found then
    raise exception 'No pending verification request found for this organizer.' using errcode = 'no_data_found';
  end if;
end;
$$;

revoke all on function public.review_organizer_verification(uuid, boolean) from public;
grant execute on function public.review_organizer_verification(uuid, boolean) to authenticated;


-- ============================================================
-- 20261209_admin_centre.sql
-- ============================================================

-- Admin Centre: notify admins (in-app) when an organizer submits a
-- verification request, and publish profiles/reports to realtime so admin
-- badge counts update without a refresh.

create or replace function public.notify_admins_on_verification_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.verification_status = 'pending'
     and old.verification_status is distinct from 'pending' then
    insert into public.notifications (user_id, type, title, message, related_id)
    select
      p.id,
      'organizer_verification_request',
      'Organizer Verification',
      'New organizer verification request received.',
      new.id::text
    from public.profiles p
    where p.is_admin
      and p.id <> new.id
    on conflict do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.notify_admins_on_verification_request() from public;

drop trigger if exists profiles_notify_admins_on_verification on public.profiles;
create trigger profiles_notify_admins_on_verification
  after update on public.profiles
  for each row execute function public.notify_admins_on_verification_request();

-- Admin Centre badge counts subscribe to these tables for realtime updates.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
    ) then
      alter publication supabase_realtime add table public.profiles;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'reports'
    ) then
      alter publication supabase_realtime add table public.reports;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';

-- ============================================================
-- 20261209_markets.sql
-- ============================================================

-- Market Creation: markets table with RLS. Only verified organizers can
-- create markets; published/closed markets are publicly readable while
-- drafts are organizer-only.

create table if not exists public.markets (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  cover_image_url text,
  location text,
  start_date date,
  end_date date,
  application_deadline date,
  vendor_capacity integer,
  accepted_categories text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'published', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists markets_status_idx on public.markets (status, start_date);
create index if not exists markets_organizer_idx on public.markets (organizer_id);

alter table public.markets enable row level security;

drop policy if exists "Published markets are viewable by everyone" on public.markets;
create policy "Published markets are viewable by everyone"
  on public.markets for select
  using (status in ('published', 'closed'));

drop policy if exists "Organizers can view their own markets" on public.markets;
create policy "Organizers can view their own markets"
  on public.markets for select
  using (organizer_id = auth.uid());

drop policy if exists "Verified organizers can create markets" on public.markets;
create policy "Verified organizers can create markets"
  on public.markets for insert
  with check (
    organizer_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.verification_status = 'verified'
    )
  );

drop policy if exists "Organizers can update their own markets" on public.markets;
create policy "Organizers can update their own markets"
  on public.markets for update
  using (organizer_id = auth.uid())
  with check (organizer_id = auth.uid());

drop policy if exists "Organizers can delete their own markets" on public.markets;
create policy "Organizers can delete their own markets"
  on public.markets for delete
  using (organizer_id = auth.uid());

-- Market discovery subscribes to this table for realtime updates.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'markets'
    ) then
      alter publication supabase_realtime add table public.markets;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';

-- ============================================================
-- 20261209_market_applications.sql
-- ============================================================

-- Vendor Applications: vendors apply to published markets using their
-- existing Grolo profile. All writes go through security-definer RPCs so
-- vendors cannot self-approve and organizers cannot edit vendor submissions.

create table if not exists public.market_applications (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets(id) on delete cascade,
  vendor_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'waitlisted', 'declined', 'withdrawn')),
  category text,
  application_message text not null default '',
  organizer_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (market_id, vendor_id)
);

create index if not exists market_applications_market_idx on public.market_applications (market_id, status);
create index if not exists market_applications_vendor_idx on public.market_applications (vendor_id);

alter table public.market_applications enable row level security;

-- Vendors see their own applications; market organizers see applications for
-- their markets. No insert/update/delete policies: writes are RPC-only.
drop policy if exists "Vendors and organizers can view applications" on public.market_applications;
create policy "Vendors and organizers can view applications"
  on public.market_applications for select
  using (
    vendor_id = auth.uid()
    or exists (
      select 1 from public.markets m
      where m.id = market_id and m.organizer_id = auth.uid()
    )
  );

create or replace function public.submit_market_application(
  p_market_id uuid,
  p_category text,
  p_message text,
  p_notes text default null
)
returns public.market_applications
language plpgsql
security definer
set search_path = public
as $$
declare
  target_market public.markets;
  result public.market_applications;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to apply.' using errcode = 'insufficient_privilege';
  end if;

  select * into target_market from public.markets where id = p_market_id;
  if not found or target_market.status <> 'published' then
    raise exception 'This market is not open for applications.' using errcode = 'no_data_found';
  end if;
  if target_market.organizer_id = auth.uid() then
    raise exception 'Organizers cannot apply to their own markets.' using errcode = 'check_violation';
  end if;

  insert into public.market_applications (market_id, vendor_id, status, category, application_message, organizer_notes)
  values (p_market_id, auth.uid(), 'pending', nullif(btrim(p_category), ''), btrim(coalesce(p_message, '')), nullif(btrim(p_notes), ''))
  on conflict (market_id, vendor_id) do update
    set status = 'pending',
        category = excluded.category,
        application_message = excluded.application_message,
        organizer_notes = null,
        updated_at = now()
    where public.market_applications.status in ('declined', 'withdrawn')
  returning * into result;

  if result.id is null then
    raise exception 'You already have an active application for this market.' using errcode = 'unique_violation';
  end if;

  perform public.create_activity_notification(
    target_market.organizer_id,
    'market_application_received',
    'New Vendor Application',
    'New vendor application received.',
    p_market_id::text
  );
  perform public.create_activity_notification(
    auth.uid(),
    'market_application_submitted',
    'Application Submitted',
    'Application submitted.',
    p_market_id::text
  );
  return result;
end;
$$;

create or replace function public.withdraw_market_application(p_application_id uuid)
returns public.market_applications
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.market_applications;
begin
  update public.market_applications
    set status = 'withdrawn', updated_at = now()
    where id = p_application_id
      and vendor_id = auth.uid()
      and status in ('pending', 'waitlisted', 'approved')
    returning * into result;

  if result.id is null then
    raise exception 'Application not found or can no longer be withdrawn.' using errcode = 'no_data_found';
  end if;

  perform public.create_activity_notification(
    auth.uid(),
    'market_application_withdrawn',
    'Application Withdrawn',
    'Application withdrawn.',
    result.market_id::text
  );
  return result;
end;
$$;

create or replace function public.review_market_application(
  p_application_id uuid,
  p_status text,
  p_notes text default null
)
returns public.market_applications
language plpgsql
security definer
set search_path = public
as $$
declare
  target_application public.market_applications;
  target_market public.markets;
  result public.market_applications;
begin
  select * into target_application from public.market_applications where id = p_application_id;
  if not found then
    raise exception 'Application not found.' using errcode = 'no_data_found';
  end if;

  select * into target_market from public.markets where id = target_application.market_id;
  if target_market.organizer_id <> auth.uid() then
    raise exception 'Only the market organizer can review applications.' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('approved', 'waitlisted', 'declined') then
    raise exception 'Invalid application status.' using errcode = 'check_violation';
  end if;
  if target_application.status in ('withdrawn', 'declined') then
    raise exception 'This application can no longer be reviewed.' using errcode = 'check_violation';
  end if;

  update public.market_applications
    set status = p_status,
        organizer_notes = nullif(btrim(coalesce(p_notes, '')), ''),
        updated_at = now()
    where id = p_application_id
    returning * into result;

  perform public.create_activity_notification(
    result.vendor_id,
    'market_application_' || p_status,
    'Application ' || initcap(p_status),
    'Application ' || p_status || '.',
    result.market_id::text
  );
  return result;
end;
$$;

revoke all on function public.submit_market_application(uuid, text, text, text) from public;
grant execute on function public.submit_market_application(uuid, text, text, text) to authenticated;
revoke all on function public.withdraw_market_application(uuid) from public;
grant execute on function public.withdraw_market_application(uuid) to authenticated;
revoke all on function public.review_market_application(uuid, text, text) from public;
grant execute on function public.review_market_application(uuid, text, text) to authenticated;

-- Application lists and status badges subscribe to this table.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'market_applications'
    ) then
      alter publication supabase_realtime add table public.market_applications;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';
