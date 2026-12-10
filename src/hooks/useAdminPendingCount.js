import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { getPendingOrganizerVerificationCount } from "../lib/api/organizerVerification";
import { getOpenReportsCount } from "../lib/api/trustSafety";

const EMPTY_COUNTS = { pendingVerifications: 0, openReports: 0 };

// Total pending administrative actions across all admin queues. Add new
// count sources here (and to COUNT_FETCHERS) as admin tools are introduced.
const COUNT_FETCHERS = [
  ["pendingVerifications", getPendingOrganizerVerificationCount],
  ["openReports", getOpenReportsCount],
];

export function useAdminPendingCount() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [error, setError] = useState("");
  const channelId = useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}`);

  const refresh = useCallback(() => {
    if (!isAdmin || !isSupabaseConfigured) {
      setCounts(EMPTY_COUNTS);
      return;
    }
    Promise.all(COUNT_FETCHERS.map(([, fetcher]) => fetcher()))
      .then((values) => {
        setCounts(Object.fromEntries(COUNT_FETCHERS.map(([key], index) => [key, values[index] ?? 0])));
        setError("");
      })
      .catch((loadError) => setError(loadError?.message || "Admin counts could not be loaded."));
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) {
      setCounts(EMPTY_COUNTS);
      return undefined;
    }
    refresh();
    if (!isSupabaseConfigured) return undefined;
    const channel = supabase
      .channel(`admin-pending-count:${channelId.current}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "reports" }, refresh)
      .subscribe();
    return () => { channel.unsubscribe(); };
  }, [isAdmin, refresh]);

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return { ...counts, total, error, refresh };
}
