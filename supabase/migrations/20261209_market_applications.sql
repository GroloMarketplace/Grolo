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
