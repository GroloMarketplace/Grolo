-- Optional business links shown on seller/store profiles.
alter table public.profiles add column if not exists instagram_handle text;
alter table public.profiles add column if not exists facebook_handle text;
alter table public.profiles add column if not exists x_handle text;
alter table public.profiles add column if not exists tiktok_handle text;
alter table public.profiles add column if not exists youtube_handle text;
alter table public.profiles add column if not exists etsy_handle text;
alter table public.profiles add column if not exists seller_website text;
alter table public.profiles add column if not exists seller_phone text;
alter table public.profiles add column if not exists seller_email text;
