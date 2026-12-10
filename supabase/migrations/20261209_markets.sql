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
