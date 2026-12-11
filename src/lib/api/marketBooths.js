import { isSupabaseConfigured, supabase } from "../supabaseClient";

const BOOTH_SELECT = `
  *,
  profiles!assigned_vendor_id(display_name, username, shop_name, avatar_url, seller_email)
`;

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error("Supabase is not configured.");
  }
}

export function boothFromRow(row) {
  if (!row) return null;
  const vendor = row.profiles ?? null;
  return {
    id: row.id,
    marketId: row.market_id,
    boothName: row.booth_name ?? "",
    notes: row.notes ?? "",
    assignedVendorId: row.assigned_vendor_id ?? null,
    assignedVendor: vendor
      ? {
          ...vendor,
          name: vendor.shop_name || vendor.display_name || vendor.username || "Vendor",
          avatar: vendor.avatar_url ?? null,
        }
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getMarketBooths(marketId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_booths")
    .select(BOOTH_SELECT)
    .eq("market_id", marketId)
    .order("booth_name", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(boothFromRow);
}

export async function getVendorBoothAssignment(marketId, vendorId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_booths")
    .select(BOOTH_SELECT)
    .eq("market_id", marketId)
    .eq("assigned_vendor_id", vendorId)
    .maybeSingle();
  if (error) throw error;
  return boothFromRow(data);
}

export async function createMarketBooth({ marketId, boothName, notes }) {
  requireSupabase();
  const name = boothName?.trim();
  if (!name) throw new Error("Please enter a booth name.");
  const { data, error } = await supabase
    .from("market_booths")
    .insert({ market_id: marketId, booth_name: name, notes: notes?.trim() ?? "" })
    .select(BOOTH_SELECT)
    .single();
  if (error) throw error;
  return boothFromRow(data);
}

export async function updateMarketBooth({ boothId, boothName, notes, assignedVendorId }) {
  requireSupabase();
  const updates = { updated_at: new Date().toISOString() };
  if (boothName !== undefined) {
    const name = boothName?.trim();
    if (!name) throw new Error("Please enter a booth name.");
    updates.booth_name = name;
  }
  if (notes !== undefined) updates.notes = notes?.trim() ?? "";
  if (assignedVendorId !== undefined) updates.assigned_vendor_id = assignedVendorId || null;
  const { data, error } = await supabase
    .from("market_booths")
    .update(updates)
    .eq("id", boothId)
    .select(BOOTH_SELECT)
    .single();
  if (error) throw error;
  return boothFromRow(data);
}

export async function deleteMarketBooth(boothId) {
  requireSupabase();
  const { error } = await supabase.from("market_booths").delete().eq("id", boothId);
  if (error) throw error;
}
