import { isSupabaseConfigured, supabase } from "../supabaseClient";

function requireSupabase() {
  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");
}

export async function getPendingOrganizerVerifications() {
  requireSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, organizer_organization_name, organizer_name, organizer_contact_email, organizer_url, verification_submitted_at, display_name, username, avatar_url")
    .eq("verification_status", "pending")
    .order("verification_submitted_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function getPendingOrganizerVerificationCount() {
  requireSupabase();
  const { count, error } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("verification_status", "pending");
  if (error) throw error;
  return count ?? 0;
}

export async function reviewOrganizerVerification(userId, approved) {
  requireSupabase();
  const { error } = await supabase.rpc("review_organizer_verification", {
    p_user_id: userId,
    p_approved: approved,
  });
  if (error) throw error;
}
