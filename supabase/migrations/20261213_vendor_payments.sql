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
