import { isSupabaseConfigured, supabase } from "../supabaseClient";

function requireSupabase() {
  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");
}

export const APPLICATION_STATUS_LABELS = {
  pending: "Pending",
  approved: "Approved",
  waitlisted: "Waitlisted",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

export const PAYMENT_STATUS_LABELS = {
  not_required: "No fee",
  unpaid: "Payment Required",
  paid: "Paid",
  refunded: "Refunded",
};

export const ACTIVE_APPLICATION_STATUSES = ["pending", "approved", "waitlisted"];

// A vendor is an official participant only once approved AND paid
// (or the market has no fee). Community membership mirrors this rule.
export function isVendorParticipant(application) {
  return application?.status === "approved"
    && ["paid", "not_required"].includes(application.paymentStatus ?? "not_required");
}

export function applicationFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    marketId: row.market_id,
    vendorId: row.vendor_id,
    status: row.status ?? "pending",
    paymentStatus: row.payment_status ?? "not_required",
    paidAt: row.paid_at ?? null,
    category: row.category ?? "",
    message: row.application_message ?? "",
    organizerNotes: row.organizer_notes ?? "",
    contactEmail: row.contact_email ?? "",
    approvedAt: row.approved_at ?? null,
    marketTitle: row.markets?.title ?? row.market_title ?? "",
    marketBoothFee: row.markets?.booth_fee ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const APPLICATION_SELECT = "*, markets(title, booth_fee)";

export async function getMarketApplications(marketId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_applications")
    .select(APPLICATION_SELECT)
    .eq("market_id", marketId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(applicationFromRow);
}

export async function getMyApplications(vendorId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_applications")
    .select(APPLICATION_SELECT)
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(applicationFromRow);
}

export async function getMyApplicationForMarket(marketId, vendorId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_applications")
    .select(APPLICATION_SELECT)
    .eq("market_id", marketId)
    .eq("vendor_id", vendorId)
    .maybeSingle();
  if (error) throw error;
  return applicationFromRow(data);
}

export async function submitMarketApplication({ marketId, category, message, notes, contactEmail }) {
  requireSupabase();
  const { data, error } = await supabase.rpc("submit_market_application", {
    p_market_id: marketId,
    p_category: category ?? "",
    p_message: message ?? "",
    p_notes: notes ?? null,
    p_contact_email: contactEmail ?? null,
  });
  if (error) throw error;
  return applicationFromRow(data);
}

export async function withdrawMarketApplication(applicationId) {
  requireSupabase();
  const { data, error } = await supabase.rpc("withdraw_market_application", { p_application_id: applicationId });
  if (error) throw error;
  return applicationFromRow(data);
}

export async function updateVendorRosterNote(applicationId, notes) {
  requireSupabase();
  const { data, error } = await supabase.rpc("update_vendor_roster_note", {
    p_application_id: applicationId,
    p_notes: notes ?? "",
  });
  if (error) throw error;
  return applicationFromRow(data);
}

export async function reviewMarketApplication(applicationId, status, notes = null) {
  requireSupabase();
  const { data, error } = await supabase.rpc("review_market_application", {
    p_application_id: applicationId,
    p_status: status,
    p_notes: notes,
  });
  if (error) throw error;
  return applicationFromRow(data);
}

// Records vendor fee payment (organizer for offline payments today; a future
// Stripe Connect webhook will call the same RPC via the service role).
export async function recordMarketApplicationPayment(applicationId) {
  requireSupabase();
  const { data, error } = await supabase.rpc("record_market_application_payment", {
    p_application_id: applicationId,
  });
  if (error) throw error;
  return applicationFromRow(data);
}
