import { isSupabaseConfigured, supabase } from "../supabaseClient";

function requireSupabase() {
  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");
}

export function communityFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    marketId: row.market_id,
    name: row.name ?? "",
    organizerId: row.organizer_id,
    marketTitle: row.markets?.title ?? row.market_title ?? "",
    createdAt: row.created_at,
  };
}

function profileCard(profile) {
  if (!profile) return null;
  return {
    ...profile,
    avatar: profile.avatar_url ?? profile.avatar ?? null,
    name: profile.display_name || profile.username || "Community Member",
  };
}

export function memberFromRow(row) {
  if (!row) return null;
  return {
    communityId: row.community_id,
    userId: row.user_id,
    role: row.role ?? "vendor",
    joinedAt: row.joined_at,
    profile: profileCard(row.profiles),
  };
}

export function announcementFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    communityId: row.community_id,
    authorId: row.author_id,
    title: row.title ?? "",
    body: row.body ?? "",
    createdAt: row.created_at,
    author: profileCard(row.profiles),
  };
}

export function announcementCommentFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    announcementId: row.announcement_id,
    authorId: row.author_id,
    body: row.body ?? "",
    createdAt: row.created_at,
    author: profileCard(row.profiles),
  };
}

const COMMUNITY_SELECT = "*, markets(title)";
const MEMBER_SELECT = "*, profiles!user_id(display_name, username, avatar_url, organizer_name, verification_status)";
const ANNOUNCEMENT_SELECT = "*, profiles!author_id(display_name, username, avatar_url, organizer_name)";
const COMMENT_SELECT = "*, profiles!author_id(display_name, username, avatar_url, organizer_name)";

export async function getCommunity(communityId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_communities")
    .select(COMMUNITY_SELECT)
    .eq("id", communityId)
    .maybeSingle();
  if (error) throw error;
  return communityFromRow(data);
}

export async function getCommunityByMarket(marketId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_communities")
    .select(COMMUNITY_SELECT)
    .eq("market_id", marketId)
    .maybeSingle();
  if (error) throw error;
  return communityFromRow(data);
}

export async function getMyCommunities(userId) {
  requireSupabase();
  const { data: memberships, error: memberError } = await supabase
    .from("market_community_members")
    .select("community_id, role, joined_at")
    .eq("user_id", userId);
  if (memberError) throw memberError;
  const communityIds = (memberships ?? []).map((row) => row.community_id);
  if (communityIds.length === 0) return [];
  const { data: communities, error } = await supabase
    .from("market_communities")
    .select(COMMUNITY_SELECT)
    .in("id", communityIds);
  if (error) throw error;
  const roleByCommunity = Object.fromEntries((memberships ?? []).map((row) => [row.community_id, row.role]));
  return (communities ?? [])
    .map((row) => ({ ...communityFromRow(row), role: roleByCommunity[row.id] ?? "vendor" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getCommunitiesMemberRow(communityId, userId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_community_members")
    .select("community_id, role, joined_at")
    .eq("community_id", communityId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? { communityId: data.community_id, role: data.role, joinedAt: data.joined_at } : null;
}

export async function getCommunityMembers(communityId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_community_members")
    .select(MEMBER_SELECT)
    .eq("community_id", communityId)
    .order("joined_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(memberFromRow);
}

export async function getCommunityMemberCount(communityId) {
  requireSupabase();
  const { count, error } = await supabase
    .from("market_community_members")
    .select("user_id", { count: "exact", head: true })
    .eq("community_id", communityId)
    .eq("role", "vendor");
  if (error) throw error;
  return count ?? 0;
}

export async function getAnnouncements(communityId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_announcements")
    .select(ANNOUNCEMENT_SELECT)
    .eq("community_id", communityId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(announcementFromRow);
}

export async function createAnnouncement({ communityId, title, body }) {
  requireSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You must be signed in.");
  const { data, error } = await supabase
    .from("market_announcements")
    .insert({ community_id: communityId, author_id: user.id, title: title.trim(), body: body ?? "" })
    .select(ANNOUNCEMENT_SELECT)
    .single();
  if (error) throw error;
  return announcementFromRow(data);
}

export async function deleteAnnouncement(announcementId) {
  requireSupabase();
  const { error } = await supabase.from("market_announcements").delete().eq("id", announcementId);
  if (error) throw error;
}

export async function getAnnouncementComments(announcementIds) {
  requireSupabase();
  if (!announcementIds.length) return [];
  const { data, error } = await supabase
    .from("market_announcement_comments")
    .select(COMMENT_SELECT)
    .in("announcement_id", announcementIds)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(announcementCommentFromRow);
}

export async function addAnnouncementComment({ announcementId, body }) {
  requireSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You must be signed in.");
  const { data, error } = await supabase
    .from("market_announcement_comments")
    .insert({ announcement_id: announcementId, author_id: user.id, body: body.trim() })
    .select(COMMENT_SELECT)
    .single();
  if (error) throw error;
  return announcementCommentFromRow(data);
}

export async function deleteAnnouncementComment(commentId) {
  requireSupabase();
  const { error } = await supabase.from("market_announcement_comments").delete().eq("id", commentId);
  if (error) throw error;
}

export async function getAnnouncementLikes(announcementIds, userId) {
  requireSupabase();
  if (!announcementIds.length) return { likesByAnnouncement: {}, likedIds: new Set() };
  const { data, error } = await supabase
    .from("market_announcement_likes")
    .select("announcement_id, user_id")
    .in("announcement_id", announcementIds);
  if (error) throw error;
  const likesByAnnouncement = {};
  const likedIds = new Set();
  for (const row of data ?? []) {
    likesByAnnouncement[row.announcement_id] = (likesByAnnouncement[row.announcement_id] ?? 0) + 1;
    if (userId && row.user_id === userId) likedIds.add(row.announcement_id);
  }
  return { likesByAnnouncement, likedIds };
}

export async function markAnnouncementsRead(announcementIds) {
  requireSupabase();
  if (!announcementIds.length) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase
    .from("market_announcement_reads")
    .upsert(
      announcementIds.map((announcementId) => ({ announcement_id: announcementId, user_id: user.id })),
      { onConflict: "announcement_id,user_id", ignoreDuplicates: true },
    );
  if (error) throw error;
}

export async function getUnreadCommunityAnnouncementCount() {
  requireSupabase();
  const { data, error } = await supabase.rpc("unread_community_announcement_count");
  if (error) throw error;
  return data ?? 0;
}

export async function getUnreadCommunityContentCounts() {
  requireSupabase();
  const { data, error } = await supabase.rpc("unread_community_content_counts");
  if (error) throw error;
  const byCommunity = {};
  const byMarket = {};
  for (const row of data ?? []) {
    const entry = {
      announcements: row.unread_announcements ?? 0,
      resources: row.unread_resources ?? 0,
      updates: row.unread_updates ?? 0,
    };
    byCommunity[row.community_id] = entry;
    byMarket[row.market_id] = (byMarket[row.market_id] ?? 0) + entry.updates;
  }
  return { byCommunity, byMarket };
}

export async function markCommunityUpdatesRead(marketId) {
  requireSupabase();
  const { error } = await supabase.rpc("mark_community_updates_read", { p_market_id: marketId });
  if (error) throw error;
}

export async function toggleAnnouncementLike(announcementId, currentlyLiked) {
  requireSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("You must be signed in.");
  if (currentlyLiked) {
    const { error } = await supabase
      .from("market_announcement_likes")
      .delete()
      .eq("announcement_id", announcementId)
      .eq("user_id", user.id);
    if (error) throw error;
    return false;
  }
  const { error } = await supabase
    .from("market_announcement_likes")
    .insert({ announcement_id: announcementId, user_id: user.id });
  if (error) throw error;
  return true;
}
