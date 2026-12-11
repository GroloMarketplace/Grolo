-- Booth fees: organizers can communicate vendor participation costs ahead of
-- payment functionality. No payment processing is implemented yet.
alter table public.markets add column if not exists booth_fee numeric(10, 2) not null default 0;
