// Pending organizer actions (vendor applications, market reviews, etc.) will
// feed this count once those queues exist. Returns 0 until then; consumers
// should already handle a zero total gracefully.
export function useOrganizerPendingCount() {
  return { total: 0 };
}
