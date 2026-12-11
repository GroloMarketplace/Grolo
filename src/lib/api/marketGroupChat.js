import { isSupabaseConfigured, supabase } from "../supabaseClient";
import { getCommunityMemberCount, getMyCommunities } from "./vendorCommunities";

const MESSAGE_SELECT = `
  *,
  profiles!sender_id(display_name, username, shop_name, avatar_url)
`;

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error("Supabase is not configured.");
  }
}

export function groupMessageFromRow(row) {
  if (!row) return null;
  const sender = row.profiles ?? null;
  return {
    id: row.id,
    communityId: row.community_id,
    marketId: row.market_id,
    senderId: row.sender_id,
    content: row.content ?? "",
    createdAt: row.created_at,
    sender: sender
      ? {
          ...sender,
          name: sender.shop_name || sender.display_name || sender.username || "Member",
          avatar: sender.avatar_url ?? null,
        }
      : null,
  };
}

export async function getMarketGroupMessages(communityId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_group_messages")
    .select(MESSAGE_SELECT)
    .eq("community_id", communityId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(groupMessageFromRow);
}

export async function sendMarketGroupMessage({ communityId, marketId, content }) {
  requireSupabase();
  const text = content?.trim();
  if (!text) throw new Error("Message cannot be empty.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You must be signed in.");
  const { data, error } = await supabase
    .from("market_group_messages")
    .insert({ community_id: communityId, market_id: marketId, sender_id: user.id, content: text })
    .select(MESSAGE_SELECT)
    .single();
  if (error) throw error;
  return groupMessageFromRow(data);
}

export async function markMarketGroupRead(communityId) {
  requireSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase
    .from("market_group_reads")
    .upsert(
      { community_id: communityId, user_id: user.id, last_read_at: new Date().toISOString() },
      { onConflict: "community_id,user_id" },
    );
  if (error) throw error;
}

export async function getMarketGroupUnreadCounts() {
  requireSupabase();
  const { data, error } = await supabase.rpc("market_group_unread_counts");
  if (error) throw error;
  const counts = {};
  for (const row of data ?? []) counts[row.community_id] = Number(row.unread_count) || 0;
  return counts;
}

// All market groups the user belongs to, with member count, last message,
// timestamp, and unread count — for the Messages "Market Groups" tab.
export async function getMyMarketGroups(userId) {
  requireSupabase();
  const communities = await getMyCommunities(userId);
  if (communities.length === 0) return [];
  const communityIds = communities.map((community) => community.id);

  const [lastMessagesResult, memberCounts, unreadCounts] = await Promise.all([
    supabase
      .from("market_group_messages")
      .select("community_id, content, sender_id, created_at")
      .in("community_id", communityIds)
      .order("created_at", { ascending: false }),
    Promise.all(communities.map((community) => getCommunityMemberCount(community.id).catch(() => 0))),
    getMarketGroupUnreadCounts().catch(() => ({})),
  ]);
  if (lastMessagesResult.error) throw lastMessagesResult.error;

  const lastByCommunity = {};
  for (const row of lastMessagesResult.data ?? []) {
    if (!lastByCommunity[row.community_id]) lastByCommunity[row.community_id] = row;
  }

  return communities.map((community, index) => {
    const last = lastByCommunity[community.id] ?? null;
    return {
      ...community,
      memberCount: memberCounts[index] ?? 0,
      lastMessage: last?.content ?? "",
      lastMessageAt: last?.created_at ?? null,
      lastMessageSenderId: last?.sender_id ?? null,
      unreadCount: unreadCounts[community.id] ?? 0,
    };
  }).sort((a, b) => new Date(b.lastMessageAt ?? 0).getTime() - new Date(a.lastMessageAt ?? 0).getTime());
}
