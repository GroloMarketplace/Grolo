import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { getUnreadCommunityContentCounts, markCommunityUpdatesRead } from "../lib/api/vendorCommunities";

export { markCommunityUpdatesRead };

// Unread organizer announcements, resources, and status updates across all
// communities the user belongs to as a vendor (plus update events for
// non-member applicants). Returns { total, byCommunity, byMarket }.
export function useCommunityUnreadCounts() {
  const { user } = useAuth();
  const [counts, setCounts] = useState({ total: 0, byCommunity: {}, byMarket: {} });

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) {
      setCounts({ total: 0, byCommunity: {}, byMarket: {} });
      return undefined;
    }
    let cancelled = false;
    let refreshTimer;
    const load = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        getUnreadCommunityContentCounts()
          .then(({ byCommunity, byMarket }) => {
            if (cancelled) return;
            const total = Object.values(byCommunity).reduce(
              (sum, entry) => sum + (entry.announcements ?? 0) + (entry.resources ?? 0) + (entry.updates ?? 0),
              0,
            );
            setCounts({ total, byCommunity, byMarket });
          })
          .catch(() => {});
      }, 300);
    };
    load();
    const channel = supabase
      .channel(`unread-community-content:${user.id}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_announcement_reads", filter: `user_id=eq.${user.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_resource_reads", filter: `user_id=eq.${user.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_announcements" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_resources" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_updates", filter: `recipient_id=eq.${user.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_update_reads", filter: `user_id=eq.${user.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_members", filter: `user_id=eq.${user.id}` }, load)
      .subscribe();
    return () => { cancelled = true; window.clearTimeout(refreshTimer); channel.unsubscribe(); };
  }, [user?.id]);

  return counts;
}
