-- Fix ambiguous create_activity_notification resolution.
--
-- Two overloads exist in the database:
--   create_activity_notification(uuid, text, text, text, text)                          -- 5 args (20260813_phase_8h)
--   create_activity_notification(uuid, text, text, text, text, uuid, text, text, text)  -- 9 args, params 6-9 DEFAULT NULL (20260816_social_notification_context / 20260817)
--
-- Because the 9-arg version has defaults, any call with exactly 5 arguments matches
-- BOTH candidates and PostgreSQL raises:
--   function public.create_activity_notification(uuid, unknown, unknown, unknown, text) is not unique
--
-- This breaks submit_market_application, withdraw_market_application,
-- review_market_application, and the client-side createNotification RPC — every
-- caller that passes only the original 5 parameters.
--
-- The 9-arg function is a strict superset: it writes the same notification columns
-- plus actor/subject/store fields, which stay null when the extra args are omitted.
-- Dropping the obsolete 5-arg overload makes all existing 5-arg calls resolve
-- unambiguously to the 9-arg function with identical behavior.

drop function if exists public.create_activity_notification(uuid, text, text, text, text);

-- Sanity check: exactly one overload should remain.
do $$
declare
  remaining int;
begin
  select count(*) into remaining
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'create_activity_notification';
  if remaining <> 1 then
    raise warning 'create_activity_notification has % overloads remaining; expected 1. Run: select oidvectortypes(proargtypes) from pg_proc where proname = ''create_activity_notification'';', remaining;
  end if;
end $$;

notify pgrst, 'reload schema';
