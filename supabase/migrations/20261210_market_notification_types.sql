-- Allow market application and organizer verification notification types.
--
-- The latest notifications_type_check (20260826_event_attendance_confirmation)
-- predates the Organizer Hub / Market Application features, so inserts with the
-- new types violate the constraint and abort the surrounding transaction
-- (e.g. submit_market_application fails when firing its notifications).
--
-- New types added:
--   market_application_received / submitted / approved / waitlisted / declined / withdrawn
--   organizer_verification_request  (admin notification from 20261209_admin_centre trigger)

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type in (
    'highlight', 'follower', 'new_follower', 'listing_favorited',
    'order_received', 'order_created', 'order_status', 'order_preparing',
    'order_ready_for_pickup', 'order_completed', 'review_received',
    'promotion_created', 'new_listing', 'new_message', 'message_received',
    'event_attendance', 'event_rsvp', 'event_attendance_confirmation',
    'trade_proposal',
    'market_application_received', 'market_application_submitted',
    'market_application_approved', 'market_application_waitlisted',
    'market_application_declined', 'market_application_withdrawn',
    'organizer_verification_request'
  ));

notify pgrst, 'reload schema';
