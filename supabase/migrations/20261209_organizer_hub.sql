-- Organizer Hub: lets an existing Grolo member activate organizer features
-- without creating a separate account.
alter table public.profiles
  add column if not exists organizer_enabled boolean not null default false;
