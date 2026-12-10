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

export const ACTIVE_APPLICATION_STATUSES = ["pending", "approved", "waitlisted"];

export function applicationFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    marketId: row.market_id,
    vendorId: row.vendor_id,
    status: row.status ?? "pending",
    category: row.category ?? "",
    message: row.application_message ?? "",
    organizerNotes: row.organizer_notes ?? "",
    marketTitle: row.markets?.title ?? row.market_title ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const APPLICATION_SELECT = "*, markets(title)";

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

export async function submitMarketApplication({ marketId, category, message, notes }) {
  requireSupabase();
  const { data, error } = await supabase.rpc("submit_market_application", {
    p_market_id: marketId,
    p_category: category ?? "",
    p_message: message ?? "",
    p_notes: notes ?? null,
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
