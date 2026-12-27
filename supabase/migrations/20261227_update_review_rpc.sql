-- Allows review authors to edit published reviews through a security-definer
-- RPC that whitelists content fields, then closes the direct UPDATE path that
-- previously let clients change protected columns (status, listing_id,
-- order_id, order_item_id, reviewee_id, review_type, created_at).
--
-- Parameter semantics: NULL arguments leave the column unchanged. To clear a
-- nullable text field (title/body) pass an empty string.

create or replace function public.update_review(
  p_review_id uuid,
  p_rating smallint default null,
  p_title text default null,
  p_body text default null,
  p_criteria jsonb default null,
  p_photos jsonb default null
)
returns public.reviews
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_review public.reviews;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_review
  from public.reviews
  where id = p_review_id
  for update;

  if not found then
    raise exception 'Review not found.' using errcode = 'no_data_found';
  end if;

  if v_review.reviewer_id is distinct from auth.uid() then
    raise exception 'You can only edit your own reviews.' using errcode = 'insufficient_privilege';
  end if;

  if v_review.status <> 'published' or v_review.deleted_at is not null then
    raise exception 'Only published reviews can be edited.' using errcode = 'insufficient_privilege';
  end if;

  -- Same validation rules as public.create_review, applied to edited content.
  if p_rating is not null and (p_rating < 1 or p_rating > 5) then
    raise exception 'Review rating must be between 1 and 5.' using errcode = 'check_violation';
  end if;
  if p_criteria is not null and jsonb_typeof(p_criteria) <> 'object' then
    raise exception 'Review criteria must be a JSON object.' using errcode = 'check_violation';
  end if;
  if p_photos is not null then
    if jsonb_typeof(p_photos) <> 'array' then
      raise exception 'Review photos must be a JSON array.' using errcode = 'check_violation';
    end if;
    if exists (
      select 1
      from jsonb_array_elements_text(p_photos) as photo_urls(url)
      where url !~ '^https://'
    ) then
      raise exception 'Review photos must be permanent HTTPS URLs.' using errcode = 'check_violation';
    end if;
  end if;

  -- Only whitelisted content columns can change. reviewer_id, reviewee_id,
  -- listing_id, order_id, order_item_id, review_type, status, created_at,
  -- published_at and deleted_at are intentionally left untouched.
  update public.reviews
  set
    rating = coalesce(p_rating, rating),
    title = case when p_title is null then title else p_title end,
    body = case when p_body is null then body else p_body end,
    criteria = coalesce(p_criteria, criteria),
    photos = coalesce(p_photos, photos),
    updated_at = now()
  where id = p_review_id
    and reviewer_id = auth.uid()
  returning * into v_review;

  if not found then
    raise exception 'Review could not be updated.' using errcode = 'insufficient_privilege';
  end if;

  return v_review;
end;
$$;

-- Close the direct-update loophole: the previous policy let clients update any
-- column on their own reviews, including moderation status and purchase links.
drop policy if exists "Users can update their own review content" on public.reviews;
revoke update on public.reviews from public;
revoke update on public.reviews from anon, authenticated;

revoke execute on function public.update_review(uuid, smallint, text, text, jsonb, jsonb) from public;
grant execute on function public.update_review(uuid, smallint, text, text, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
