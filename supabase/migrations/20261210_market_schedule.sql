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
