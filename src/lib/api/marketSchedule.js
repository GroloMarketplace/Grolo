import { isSupabaseConfigured, supabase } from "../supabaseClient";

function requireSupabase() {
  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");
}

export function scheduleDayFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    marketId: row.market_id,
    date: row.market_date ?? "",
    startTime: (row.start_time ?? "").slice(0, 5),
    endTime: (row.end_time ?? "").slice(0, 5),
  };
}

export async function getMarketSchedule(marketId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_schedule")
    .select("*")
    .eq("market_id", marketId)
    .order("market_date", { ascending: true })
    .order("start_time", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(scheduleDayFromRow);
}

// Replaces the full schedule for a market. Only call for markets the current
// user organizes -- RLS enforces ownership on delete/insert.
export async function replaceMarketSchedule(marketId, days) {
  requireSupabase();
  const { error: deleteError } = await supabase.from("market_schedule").delete().eq("market_id", marketId);
  if (deleteError) throw deleteError;
  const rows = (days ?? [])
    .filter((day) => day.date && day.startTime && day.endTime)
    .map((day) => ({
      market_id: marketId,
      market_date: day.date,
      start_time: day.startTime,
      end_time: day.endTime,
    }));
  if (rows.length === 0) return [];
  const { data, error } = await supabase.from("market_schedule").insert(rows).select("*");
  if (error) throw error;
  return (data ?? []).map(scheduleDayFromRow);
}
