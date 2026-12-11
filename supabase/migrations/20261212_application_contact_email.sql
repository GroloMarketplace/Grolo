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
