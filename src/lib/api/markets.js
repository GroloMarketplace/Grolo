import { isSupabaseConfigured, supabase } from "../supabaseClient";

function requireSupabase() {
  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");
}

export const MARKET_CATEGORIES = [
  "Food & Beverage",
  "Handmade Goods",
  "Art",
  "Clothing",
  "Home Decor",
  "Vintage",
  "Agriculture",
  "Services",
];

export const MARKET_STATUS_LABELS = {
  draft: "Draft",
  published: "Published",
  closed: "Closed",
};

export function marketFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title ?? "",
    description: row.description ?? "",
    coverImageUrl: row.cover_image_url ?? "",
    location: row.location ?? "",
    startDate: row.start_date ?? "",
    endDate: row.end_date ?? "",
    applicationDeadline: row.application_deadline ?? "",
    vendorCapacity: row.vendor_capacity ?? null,
    boothFee: row.booth_fee ?? 0,
    paymentInstructions: row.payment_instructions ?? "",
    acceptedCategories: Array.isArray(row.accepted_categories) ? row.accepted_categories : [],
    status: row.status ?? "draft",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getMarkets({ status = "published" } = {}) {
  requireSupabase();
  const { data, error } = await supabase
    .from("markets")
    .select("*")
    .eq("status", status)
    .order("start_date", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(marketFromRow);
}

export async function getMarket(id) {
  requireSupabase();
  const { data, error } = await supabase.from("markets").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return marketFromRow(data);
}

export async function getMyMarkets(organizerId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("markets")
    .select("*")
    .eq("organizer_id", organizerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(marketFromRow);
}

export async function createMarket(input) {
  requireSupabase();
  const { data, error } = await supabase.from("markets").insert([marketToRow(input)]).select("*").single();
  if (error) throw error;
  return marketFromRow(data);
}

export async function updateMarket(id, input) {
  requireSupabase();
  const { data, error } = await supabase
    .from("markets")
    .update({ ...marketToRow(input), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return marketFromRow(data);
}

export async function deleteMarket(id) {
  requireSupabase();
  const { error } = await supabase.from("markets").delete().eq("id", id);
  if (error) throw error;
}

function marketToRow(input) {
  return {
    organizer_id: input.organizerId,
    title: input.title?.trim() ?? "",
    description: input.description ?? "",
    cover_image_url: input.coverImageUrl || null,
    location: input.location || null,
    start_date: input.startDate || null,
    end_date: input.endDate || null,
    application_deadline: input.applicationDeadline || null,
    vendor_capacity: input.vendorCapacity == null || input.vendorCapacity === "" ? null : Number(input.vendorCapacity),
    booth_fee: input.boothFee == null || input.boothFee === "" ? 0 : Number(input.boothFee),
    payment_instructions: input.paymentInstructions?.trim() || null,
    accepted_categories: Array.isArray(input.acceptedCategories) ? input.acceptedCategories : [],
    status: input.status ?? "draft",
  };
}
