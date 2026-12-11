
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

-- ============================================================
-- 20261209_market_booth_fees.sql
-- ============================================================

-- Booth fees: organizers can communicate vendor participation costs ahead of
-- payment functionality. No payment processing is implemented yet.
alter table public.markets add column if not exists booth_fee numeric(10, 2) not null default 0;

-- ============================================================
-- 20261210_notification_overload_fix.sql
-- ============================================================

-- Fix ambiguous create_activity_notification resolution.
--
-- Two overloads exist in the database:
--   create_activity_notification(uuid, text, text, text, text)                          -- 5 args (20260813_phase_8h)
--   create_activity_notification(uuid, text, text, text, text, uuid, text, text, text)  -- 9 args, params 6-9 DEFAULT NULL (20260816_social_notification_context / 20260817)
--
-- Because the 9-arg version has defaults, any call with exactly 5 arguments matches
-- BOTH candidates and PostgreSQL raises:
--   function public.create_activity_notification(uuid, unknown, unknown, unknown, text) is not unique
--
-- This breaks submit_market_application, withdraw_market_application,
-- review_market_application, and the client-side createNotification RPC — every
-- caller that passes only the original 5 parameters.
--
-- The 9-arg function is a strict superset: it writes the same notification columns
-- plus actor/subject/store fields, which stay null when the extra args are omitted.
-- Dropping the obsolete 5-arg overload makes all existing 5-arg calls resolve
-- unambiguously to the 9-arg function with identical behavior.

drop function if exists public.create_activity_notification(uuid, text, text, text, text);

-- Sanity check: exactly one overload should remain.
do $$
declare
  remaining int;
begin
  select count(*) into remaining
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'create_activity_notification';
  if remaining <> 1 then
    raise warning 'create_activity_notification has % overloads remaining; expected 1. Run: select oidvectortypes(proargtypes) from pg_proc where proname = ''create_activity_notification'';', remaining;
  end if;
end $$;

notify pgrst, 'reload schema';

-- ============================================================
-- 20261210_market_notification_types.sql
-- ============================================================

-- Allow market application and organizer verification notification types.
--
-- The latest notifications_type_check (20260826_event_attendance_confirmation)
-- predates the Organizer Hub / Market Application features, so inserts with the
-- new types violate the constraint and abort the surrounding transaction
-- (e.g. submit_market_application fails when firing its notifications).
--
-- New types added:
--   market_application_received / submitted / approved / waitlisted / declined / withdrawn
--   organizer_verification_request  (admin notification from 20261209_admin_centre trigger)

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
    'organizer_verification_request'
  ));

notify pgrst, 'reload schema';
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
-- Market Schedule: one row per operating day with its own hours.
-- Complements markets.start_date/end_date (the overall market window) with
-- specific scheduled days, e.g. a weekend market or a recurring seasonal series.

create table if not exists public.market_schedule (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.markets(id) on delete cascade,
  market_date date not null,
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index if not exists market_schedule_market_idx on public.market_schedule (market_id, market_date);

alter table public.market_schedule enable row level security;

drop policy if exists "Schedule visible with its market" on public.market_schedule;
create policy "Schedule visible with its market"
  on public.market_schedule for select
  using (exists (
    select 1 from public.markets m
    where m.id = market_id
      and (m.status in ('published', 'closed') or m.organizer_id = auth.uid())
  ));

drop policy if exists "Organizers can add schedule days" on public.market_schedule;
create policy "Organizers can add schedule days"
  on public.market_schedule for insert
  with check (exists (
    select 1 from public.markets m
    where m.id = market_id and m.organizer_id = auth.uid()
  ));

drop policy if exists "Organizers can update schedule days" on public.market_schedule;
create policy "Organizers can update schedule days"
  on public.market_schedule for update
  using (exists (
    select 1 from public.markets m
    where m.id = market_id and m.organizer_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.markets m
    where m.id = market_id and m.organizer_id = auth.uid()
  ));

drop policy if exists "Organizers can remove schedule days" on public.market_schedule;
create policy "Organizers can remove schedule days"
  on public.market_schedule for delete
  using (exists (
    select 1 from public.markets m
    where m.id = market_id and m.organizer_id = auth.uid()
  ));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'market_schedule'
    ) then
      alter publication supabase_realtime add table public.market_schedule;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';
-- Phase 2B: Approved vendor roster support.
--
-- approved_at records when an application was approved (used for the roster's
-- Approval Date and CSV export). update_vendor_roster_note lets organizers save
-- private notes on approved vendors -- notes stay on market_applications.
-- organizer_notes, visible to organizers only (vendors cannot read applications
-- they don't own, and there is no vendor-facing read of organizer_notes).

alter table public.market_applications
  add column if not exists approved_at timestamptz;

-- Backfill: best available approximation is the last update timestamp.
update public.market_applications
  set approved_at = updated_at
  where status = 'approved' and approved_at is null;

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
        approved_at = case when p_status = 'approved' then now() else approved_at end,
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

revoke all on function public.review_market_application(uuid, text, text) from public;
grant execute on function public.review_market_application(uuid, text, text) to authenticated;

-- Organizer-only private notes on a vendor application (used by the roster).
create or replace function public.update_vendor_roster_note(
  p_application_id uuid,
  p_notes text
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
    raise exception 'Only the market organizer can edit vendor notes.' using errcode = 'insufficient_privilege';
  end if;

  update public.market_applications
    set organizer_notes = nullif(btrim(coalesce(p_notes, '')), ''),
        updated_at = now()
    where id = p_application_id
    returning * into result;
  return result;
end;
$$;

revoke all on function public.update_vendor_roster_note(uuid, text) from public;
grant execute on function public.update_vendor_roster_note(uuid, text) to authenticated;

notify pgrst, 'reload schema';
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
-- Vendor contact email for market applications.
--
-- Adds market_applications.contact_email so organizers always have a way to
-- reach vendors. Backfills from profiles.seller_email where available, and
-- submit_market_application now accepts p_contact_email (preferring the
-- provided value, then profiles.seller_email).

alter table public.market_applications add column if not exists contact_email text;

-- Backfill existing applications from the vendor's seller email.
update public.market_applications ma
set contact_email = p.seller_email
from public.profiles p
where p.id = ma.vendor_id
  and (ma.contact_email is null or btrim(ma.contact_email) = '')
  and p.seller_email is not null
  and btrim(p.seller_email) <> '';

-- Replace submit_market_application with a 5-arg version. The old 4-arg
-- signature is dropped to avoid function-overload ambiguity (same class of
-- bug fixed in 20261210_notification_overload_fix.sql).
drop function if exists public.submit_market_application(uuid, text, text, text);

create or replace function public.submit_market_application(
  p_market_id uuid,
  p_category text,
  p_message text,
  p_notes text default null,
  p_contact_email text default null
)
returns public.market_applications
language plpgsql
security definer
set search_path = public
as $$
declare
  target_market public.markets;
  result public.market_applications;
  resolved_email text;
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

  resolved_email := nullif(btrim(coalesce(p_contact_email, '')), '');
  if resolved_email is null then
    select nullif(btrim(coalesce(seller_email, '')), '') into resolved_email
    from public.profiles where id = auth.uid();
  end if;
  if resolved_email is not null and resolved_email !~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Please enter a valid contact email.' using errcode = 'check_violation';
  end if;

  insert into public.market_applications (market_id, vendor_id, status, category, application_message, organizer_notes, contact_email)
  values (p_market_id, auth.uid(), 'pending', nullif(btrim(p_category), ''), btrim(coalesce(p_message, '')), nullif(btrim(p_notes), ''), resolved_email)
  on conflict (market_id, vendor_id) do update
    set status = 'pending',
        category = excluded.category,
        application_message = excluded.application_message,
        organizer_notes = null,
        contact_email = coalesce(excluded.contact_email, public.market_applications.contact_email),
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

revoke all on function public.submit_market_application(uuid, text, text, text, text) from public;
grant execute on function public.submit_market_application(uuid, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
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
-- Phase 3A: Vendor registration payments & access control.
--
-- Approval no longer grants community access by itself. When a market has a
-- booth_fee > 0, approving an application moves it to payment_status 'unpaid';
-- community membership (and therefore community, group chat, resources,
-- announcements, member directory, and booth visibility) is only granted once
-- payment_status becomes 'paid' (or 'not_required' for free markets).
--
-- record_market_application_payment is the single completion path: the market
-- organizer can record an offline payment today, and a future Stripe Connect
-- webhook (service role) can call the same RPC. No client can mark itself paid.

-- ============================================================
-- Columns
-- ============================================================

alter table public.market_applications
  add column if not exists payment_status text not null default 'not_required',
  add column if not exists paid_at timestamptz;

alter table public.market_applications drop constraint if exists market_applications_payment_status_check;
alter table public.market_applications
  add constraint market_applications_payment_status_check
  check (payment_status in ('not_required', 'unpaid', 'paid', 'refunded'));

-- Optional organizer-provided payment instructions shown to vendors.
alter table public.markets add column if not exists payment_instructions text;

-- Backfill: existing approved vendors are grandfathered as paid on fee markets
-- so current communities do not lose access. Free markets stay not_required.
update public.market_applications ma
set payment_status = case when coalesce(m.booth_fee, 0) > 0 then 'paid' else 'not_required' end
from public.markets m
where m.id = ma.market_id
  and ma.status = 'approved'
  and ma.payment_status = 'not_required';

-- ============================================================
-- Membership gating: approved AND paid (or no fee) only
-- ============================================================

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
  target_payment text;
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
  target_payment := coalesce(new.payment_status, 'not_required');
  select id into target_community_id from public.market_communities where market_id = new.market_id;
  if target_community_id is null then
    return new;
  end if;

  if target_status = 'approved' and target_payment in ('paid', 'not_required') then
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
  after insert or update of status, payment_status or delete on public.market_applications
  for each row execute function public.sync_vendor_community_membership();

-- ============================================================
-- Review: approval sets payment state based on the market fee
-- ============================================================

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
  target_fee numeric;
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

  select booth_fee into target_fee from public.markets where id = target_application.market_id;

  update public.market_applications
    set status = p_status,
        organizer_notes = nullif(btrim(coalesce(p_notes, '')), ''),
        approved_at = case when p_status = 'approved' then now() else approved_at end,
        payment_status = case
          when p_status <> 'approved' then payment_status
          when target_application.payment_status = 'paid' then 'paid'
          when coalesce(target_fee, 0) > 0 then 'unpaid'
          else 'not_required'
        end,
        updated_at = now()
    where id = p_application_id
    returning * into result;

  if p_status = 'approved'
     and result.payment_status = 'unpaid'
     and coalesce(target_fee, 0) > 0 then
    perform public.create_activity_notification(
      result.vendor_id,
      'market_application_payment_required',
      'Payment Required',
      'Vendor fee of $' || trim(to_char(target_fee, 'FM999999990.00')) || ' is required to confirm your spot.',
      result.market_id::text
    );
  else
    perform public.create_activity_notification(
      result.vendor_id,
      'market_application_' || p_status,
      'Application ' || initcap(p_status),
      'Application ' || p_status || '.',
      result.market_id::text
    );
  end if;
  return result;
end;
$$;

revoke all on function public.review_market_application(uuid, text, text) from public;
grant execute on function public.review_market_application(uuid, text, text) to authenticated;

-- ============================================================
-- Payment completion: single path to 'paid'
-- ============================================================

create or replace function public.record_market_application_payment(p_application_id uuid)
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
  -- The market organizer records offline payments today; a future Stripe
  -- Connect webhook calls this same RPC with the service role (auth.uid()
  -- is null), which is also permitted.
  if auth.uid() is not null and target_market.organizer_id <> auth.uid() then
    raise exception 'Only the market organizer can record vendor payments.' using errcode = 'insufficient_privilege';
  end if;
  if target_application.status <> 'approved' or target_application.payment_status <> 'unpaid' then
    raise exception 'This application has no payment due.' using errcode = 'check_violation';
  end if;

  update public.market_applications
    set payment_status = 'paid',
        paid_at = now(),
        updated_at = now()
    where id = p_application_id
    returning * into result;

  perform public.create_activity_notification(
    result.vendor_id,
    'market_application_paid',
    'Payment Confirmed',
    'Your vendor fee payment was received — you are officially participating.',
    result.market_id::text
  );
  return result;
end;
$$;

revoke all on function public.record_market_application_payment(uuid) from public;
revoke all on function public.record_market_application_payment(uuid) from anon;
grant execute on function public.record_market_application_payment(uuid) to authenticated;
grant execute on function public.record_market_application_payment(uuid) to service_role;

-- ============================================================
-- Resubmission resets payment state
-- ============================================================

create or replace function public.submit_market_application(
  p_market_id uuid,
  p_category text,
  p_message text,
  p_notes text default null,
  p_contact_email text default null
)
returns public.market_applications
language plpgsql
security definer
set search_path = public
as $$
declare
  target_market public.markets;
  result public.market_applications;
  resolved_email text;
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

  resolved_email := nullif(btrim(coalesce(p_contact_email, '')), '');
  if resolved_email is null then
    select nullif(btrim(coalesce(seller_email, '')), '') into resolved_email
    from public.profiles where id = auth.uid();
  end if;
  if resolved_email is not null and resolved_email !~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Please enter a valid contact email.' using errcode = 'check_violation';
  end if;

  insert into public.market_applications (market_id, vendor_id, status, category, application_message, organizer_notes, contact_email)
  values (p_market_id, auth.uid(), 'pending', nullif(btrim(p_category), ''), btrim(coalesce(p_message, '')), nullif(btrim(p_notes), ''), resolved_email)
  on conflict (market_id, vendor_id) do update
    set status = 'pending',
        category = excluded.category,
        application_message = excluded.application_message,
        organizer_notes = null,
        contact_email = coalesce(excluded.contact_email, public.market_applications.contact_email),
        payment_status = 'not_required',
        paid_at = null,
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

revoke all on function public.submit_market_application(uuid, text, text, text, text) from public;
grant execute on function public.submit_market_application(uuid, text, text, text, text) to authenticated;

-- ============================================================
-- Community status updates: payment transitions are unread events too
-- ============================================================

create or replace function public.log_market_application_status_update()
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

  -- Status transitions (approved / waitlisted / declined).
  if new.status in ('approved', 'waitlisted', 'declined')
     and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    insert into public.market_community_updates (community_id, market_id, recipient_id, kind, ref_id, message)
    values (
      v_community_id,
      new.market_id,
      new.vendor_id,
      'application_status',
      new.id,
      case
        when new.status = 'approved' and new.payment_status = 'unpaid'
          then 'Application approved — payment required to confirm your spot.'
        else 'Your application status changed to ' || new.status || '.'
      end
    );
    return new;
  end if;

  -- Payment-only transitions (e.g. unpaid -> paid grants community access).
  if tg_op = 'UPDATE'
     and new.payment_status is distinct from old.payment_status
     and new.payment_status = 'paid' then
    insert into public.market_community_updates (community_id, market_id, recipient_id, kind, ref_id, message)
    values (
      v_community_id,
      new.market_id,
      new.vendor_id,
      'application_status',
      new.id,
      'Your vendor fee payment was confirmed — welcome to the market!'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists market_applications_status_updates on public.market_applications;
create trigger market_applications_status_updates
  after insert or update of status, payment_status on public.market_applications
  for each row execute function public.log_market_application_status_update();

-- ============================================================
-- Notification types
-- ============================================================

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
    'market_application_payment_required', 'market_application_paid',
    'organizer_verification_request',
    'market_announcement',
    'market_resource',
    'booth_assignment'
  ));

notify pgrst, 'reload schema';
