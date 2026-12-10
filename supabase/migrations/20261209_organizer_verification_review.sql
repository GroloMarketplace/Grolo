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
