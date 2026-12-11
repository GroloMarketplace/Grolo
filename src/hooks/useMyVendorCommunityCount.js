import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";

export function useMyVendorCommunityCount() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) {
      setCount(0);
      return undefined;
    }
    let cancelled = false;
    const load = async () => {
      const { count: total, error } = await supabase
        .from("market_community_members")
        .select("community_id", { count: "exact", head: true })
        .eq("user_id", user.id);
      if (!cancelled && !error) setCount(total ?? 0);
    };
    load();
    const channel = supabase
      .channel(`vendor-community-count:${user.id}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_members", filter: `user_id=eq.${user.id}` }, load)
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, [user?.id]);

  return count;
}
