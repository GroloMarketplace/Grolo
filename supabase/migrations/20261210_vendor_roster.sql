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
