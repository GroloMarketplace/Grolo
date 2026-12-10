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
