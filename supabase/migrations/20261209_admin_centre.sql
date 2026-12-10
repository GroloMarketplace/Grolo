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
