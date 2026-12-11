import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Heart, MessageCircle, Store } from "lucide-react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import ProfileAvatar from "../components/ProfileAvatar";
import VendorResourcesSection from "../components/VendorResourcesSection";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import {
  addAnnouncementComment,
  createAnnouncement,
  deleteAnnouncementComment,
  getAnnouncementComments,
  getAnnouncementLikes,
  getAnnouncements,
  getCommunitiesMemberRow,
  getCommunity,
  getCommunityMemberCount,
  getCommunityMembers,
  getUnreadCommunityContentCounts,
  markAnnouncementsRead,
  markCommunityUpdatesRead,
  toggleAnnouncementLike,
} from "../lib/api/vendorCommunities";
import { getVendorBoothAssignment } from "../lib/api/marketBooths";

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " · " + date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function displayName(profile) {
  return profile?.display_name || profile?.username || "Community Member";
}

export default function VendorCommunity() {
  const navigate = useNavigate();
  const { communityId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const [community, setCommunity] = useState(null);
  const [members, setMembers] = useState([]);
  const [vendorCount, setVendorCount] = useState(0);
  const [myRole, setMyRole] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [commentsByAnnouncement, setCommentsByAnnouncement] = useState({});
  const [likesByAnnouncement, setLikesByAnnouncement] = useState({});
  const [likedAnnouncementIds, setLikedAnnouncementIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [commentDrafts, setCommentDrafts] = useState({});
  const [expandedComments, setExpandedComments] = useState({});
  const [unreadCounts, setUnreadCounts] = useState({ announcements: 0, resources: 0 });
  const [myBooth, setMyBooth] = useState(null);

  const isOrganizer = myRole === "organizer";
  const isMember = Boolean(myRole);
  const markedReadRef = useRef(new Set());
  const activeTab = searchParams.get("section") === "resources" ? "resources" : "announcements";
  const setActiveTab = (tab) => {
    setSearchParams(tab === "resources" ? { section: "resources" } : {}, { replace: true });
  };

  const refreshCounts = useCallback(async () => {
    try {
      const { byCommunity } = await getUnreadCommunityContentCounts();
      setUnreadCounts(byCommunity[communityId] ?? { announcements: 0, resources: 0, updates: 0 });
    } catch {
      // Unread badges are best-effort; don't block the community view.
    }
  }, [communityId]);

  const updatesMarkedRef = useRef(new Set());
  useEffect(() => {
    if (!isMember || !community?.marketId || updatesMarkedRef.current.has(community.marketId)) return;
    updatesMarkedRef.current.add(community.marketId);
    markCommunityUpdatesRead(community.marketId)
      .then(() => refreshCounts())
      .catch((markError) => console.error("Unable to mark community updates read", markError));
  }, [isMember, community?.marketId, refreshCounts]);

  useEffect(() => {
    if (!isMember || announcements.length === 0) return;
    const unreadIds = announcements.map((item) => item.id).filter((id) => !markedReadRef.current.has(id));
    if (unreadIds.length === 0) return;
    unreadIds.forEach((id) => markedReadRef.current.add(id));
    markAnnouncementsRead(unreadIds)
      .then(() => refreshCounts())
      .catch((markError) => console.error("Unable to mark announcements read", markError));
  }, [isMember, announcements, refreshCounts]);

  const organizer = useMemo(() => members.find((member) => member.role === "organizer") ?? null, [members]);

  const loadMyBooth = useCallback(async (marketId) => {
    if (!marketId || !user?.id) {
      setMyBooth(null);
      return;
    }
    try {
      setMyBooth(await getVendorBoothAssignment(marketId, user.id));
    } catch {
      setMyBooth(null);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!isSupabaseConfigured || !community?.marketId || !user?.id) return undefined;
    const marketId = community.marketId;
    const channel = supabase
      .channel(`vendor-booth:${marketId}:${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_booths", filter: `market_id=eq.${marketId}` }, () => { loadMyBooth(marketId); })
      .subscribe();
    return () => channel.unsubscribe();
  }, [community?.marketId, user?.id, loadMyBooth]);

  const refresh = useCallback(async () => {
    if (!communityId || !user?.id) return;
    const [communityData, memberRows, count, announcementRows] = await Promise.all([
      getCommunity(communityId),
      getCommunityMembers(communityId).catch(() => []),
      getCommunityMemberCount(communityId).catch(() => 0),
      getAnnouncements(communityId).catch(() => []),
    ]);
    setCommunity(communityData);
    setMembers(memberRows);
    setVendorCount(count);
    setAnnouncements(announcementRows);

    const membership = await getCommunitiesMemberRow(communityId, user.id).catch(() => null);
    setMyRole(membership?.role ?? null);

    const announcementIds = announcementRows.map((item) => item.id);
    const [comments, likes] = await Promise.all([
      getAnnouncementComments(announcementIds).catch(() => []),
      getAnnouncementLikes(announcementIds, user.id).catch(() => ({ likesByAnnouncement: {}, likedIds: new Set() })),
    ]);
    const grouped = {};
    for (const comment of comments) {
      (grouped[comment.announcementId] ??= []).push(comment);
    }
    setCommentsByAnnouncement(grouped);
    setLikesByAnnouncement(likes.likesByAnnouncement);
    setLikedAnnouncementIds(likes.likedIds);
    loadMyBooth(communityData?.marketId);
    refreshCounts();
  }, [communityId, user?.id, refreshCounts, loadMyBooth]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    refresh()
      .catch((loadError) => { if (!cancelled) setError(loadError?.message || "Community could not be loaded."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    if (!isSupabaseConfigured) return () => { cancelled = true; };
    const channel = supabase
      .channel(`vendor-community:${communityId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_communities", filter: `id=eq.${communityId}` }, () => { if (!cancelled) refresh().catch(() => {}); })
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_members", filter: `community_id=eq.${communityId}` }, () => { if (!cancelled) refresh().catch(() => {}); })
      .on("postgres_changes", { event: "*", schema: "public", table: "market_announcements", filter: `community_id=eq.${communityId}` }, () => { if (!cancelled) refresh().catch(() => {}); })
      .on("postgres_changes", { event: "*", schema: "public", table: "market_announcement_comments" }, () => { if (!cancelled) refresh().catch(() => {}); })
      .on("postgres_changes", { event: "*", schema: "public", table: "market_announcement_likes" }, () => { if (!cancelled) refresh().catch(() => {}); })
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, [communityId, refresh]);

  const postAnnouncement = async () => {
    if (!title.trim() || posting) return;
    setPosting(true);
    setError("");
    try {
      await createAnnouncement({ communityId, title, body });
      setTitle("");
      setBody("");
      await refresh();
    } catch (postError) {
      setError(postError?.message || "Announcement could not be posted.");
    } finally {
      setPosting(false);
    }
  };

  const handleLike = async (announcementId) => {
    try {
      await toggleAnnouncementLike(announcementId, likedAnnouncementIds.has(announcementId));
      await refresh();
    } catch (likeError) {
      setError(likeError?.message || "Unable to update like.");
    }
  };

  const submitComment = async (announcementId) => {
    const text = (commentDrafts[announcementId] ?? "").trim();
    if (!text) return;
    try {
      await addAnnouncementComment({ announcementId, body: text });
      setCommentDrafts((drafts) => ({ ...drafts, [announcementId]: "" }));
      await refresh();
    } catch (commentError) {
      setError(commentError?.message || "Comment could not be posted.");
    }
  };

  if (loading) {
    return <MobileScreenLayout><Header title="Vendor Community" onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }

  if (!community || !isMember) {
    return (
      <MobileScreenLayout>
        <Header title="Vendor Community" onBack={() => navigate(-1)} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[14px] text-body">{error || "This community is only visible to approved vendors and the organizer."}</p>
          <button type="button" onClick={() => navigate("/my-vendor-communities")} className="rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">My Vendor Communities</button>
        </div>
      </MobileScreenLayout>
    );
  }

  return (
    <MobileScreenLayout>
      <Header title="Vendor Community" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5 pb-8">
        <div className="flex flex-col gap-5">
          <section className="rounded-lg border border-line bg-surface p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><Store className="h-5 w-5" strokeWidth={1.5} /></div>
              <div className="min-w-0">
                <h1 className="text-[18px] font-semibold">{community.name}</h1>
                {community.marketTitle && community.marketTitle !== community.name && <p className="mt-0.5 text-[12px] text-soft">{community.marketTitle}</p>}
                <p className="mt-1 text-[13px] text-body">
                  Organized by <span className="font-medium">{displayName(organizer?.profile)}</span>
                </p>
                <button
                  type="button"
                  onClick={() => navigate(`/vendor-community/${communityId}/members`)}
                  className="mt-1 flex items-center gap-1 text-[12px] font-medium text-brand"
                >
                  {members.length} {members.length === 1 ? "member" : "members"} · {vendorCount} approved {vendorCount === 1 ? "vendor" : "vendors"}
                  <span className="text-[10px]">›</span>
                </button>
              </div>
            </div>
          </section>

          {isOrganizer ? (
            <button
              type="button"
              onClick={() => navigate(`/market-chat/${communityId}`)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-brand/40 bg-brand-soft py-2.5 text-[13px] font-medium text-brand"
            >
              <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
              Open Market Group Chat
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate(`/market-chat/${communityId}`)}
              className="flex w-fit items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-body"
            >
              <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
              Market Group Chat
            </button>
          )}

          {myBooth && (
            <section className="rounded-lg border border-brand/30 bg-brand-soft p-4">
              <p className="text-[11px] font-medium uppercase tracking-wide text-brand">My Booth Assignment</p>
              <p className="mt-1 text-[17px] font-semibold">Booth {myBooth.boothName}</p>
              {myBooth.notes && <p className="mt-1 text-[13px] text-body">{myBooth.notes}</p>}
            </section>
          )}

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}

          <div className="flex gap-1 rounded-lg bg-subtle p-1">
            {[
              ["announcements", unreadCounts.announcements],
              ["resources", unreadCounts.resources],
            ].map(([tab, unread]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-[13px] font-medium capitalize transition-colors ${activeTab === tab ? "bg-surface text-ink shadow-sm" : "text-soft"}`}
              >
                {tab === "announcements" ? "Announcements" : "Resources"}
                {unread > 0 && <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">{unread > 99 ? "99+" : unread}</span>}
              </button>
            ))}
          </div>

          {activeTab === "resources" && (
            <VendorResourcesSection communityId={communityId} marketId={community.marketId} isOrganizer={isOrganizer} onRead={refreshCounts} />
          )}

          {activeTab === "announcements" && (<>
          {isOrganizer && (
            <section className="rounded-lg border border-line bg-surface p-4">
              <h2 className="text-[15px] font-semibold">New Announcement</h2>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Announcement title"
                className="mt-3 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-[14px] outline-none focus:border-brand"
              />
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Share an update with your vendors..."
                rows={3}
                className="mt-2 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2.5 text-[14px] outline-none focus:border-brand"
              />
              <button
                type="button"
                disabled={!title.trim() || posting}
                onClick={postAnnouncement}
                className="mt-3 w-full rounded-lg bg-brand py-2.5 text-[14px] font-medium text-white disabled:opacity-50"
              >
                {posting ? "Posting..." : "Post Announcement"}
              </button>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-[16px] font-semibold">Announcements</h2>
            {announcements.length === 0 && <p className="rounded-lg border border-line bg-surface p-4 text-center text-[13px] text-soft">No announcements yet.</p>}
            <div className="flex flex-col gap-3">
              {announcements.map((announcement) => {
                const comments = commentsByAnnouncement[announcement.id] ?? [];
                const likeCount = likesByAnnouncement[announcement.id] ?? 0;
                const liked = likedAnnouncementIds.has(announcement.id);
                const expanded = expandedComments[announcement.id] ?? false;
                return (
                  <article key={announcement.id} className="rounded-lg border border-line bg-surface p-4">
                    <div className="flex items-start gap-3">
                      <ProfileAvatar profile={announcement.author} size="w-9 h-9" className="shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-semibold">{displayName(announcement.author)}</p>
                        <p className="text-[11px] text-soft">{formatDateTime(announcement.createdAt)}</p>
                      </div>
                    </div>
                    <h3 className="mt-3 text-[15px] font-semibold">{announcement.title}</h3>
                    {announcement.body && <p className="mt-1 whitespace-pre-wrap text-[13px] leading-[150%] text-body">{announcement.body}</p>}

                    <div className="mt-3 flex items-center gap-4 border-t border-line pt-3">
                      <button
                        type="button"
                        onClick={() => handleLike(announcement.id)}
                        className={`flex items-center gap-1.5 text-[12px] font-medium ${liked ? "text-brand" : "text-soft"}`}
                        aria-pressed={liked}
                      >
                        <Heart size={15} fill={liked ? "currentColor" : "none"} />
                        {likeCount > 0 ? likeCount : "Like"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedComments((state) => ({ ...state, [announcement.id]: !expanded }))}
                        className="text-[12px] font-medium text-soft"
                      >
                        {comments.length > 0 ? `${comments.length} ${comments.length === 1 ? "comment" : "comments"}` : "Comment"}
                      </button>
                    </div>

                    {expanded && (
                      <div className="mt-3 flex flex-col gap-2.5 border-t border-line pt-3">
                        {comments.map((comment) => (
                          <div key={comment.id} className="flex items-start gap-2.5">
                            <ProfileAvatar profile={comment.author} size="w-7 h-7" className="shrink-0" />
                            <div className="min-w-0 flex-1 rounded-lg bg-subtle px-3 py-2">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-[12px] font-semibold">{displayName(comment.author)}</p>
                                <p className="shrink-0 text-[10px] text-soft">{formatDateTime(comment.createdAt)}</p>
                              </div>
                              <p className="mt-0.5 whitespace-pre-wrap text-[13px] text-body">{comment.body}</p>
                              {comment.authorId === user?.id && (
                                <button
                                  type="button"
                                  onClick={async () => { await deleteAnnouncementComment(comment.id).catch(() => {}); await refresh(); }}
                                  className="mt-1 text-[11px] text-soft underline"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={commentDrafts[announcement.id] ?? ""}
                            onChange={(event) => setCommentDrafts((drafts) => ({ ...drafts, [announcement.id]: event.target.value }))}
                            onKeyDown={(event) => { if (event.key === "Enter") submitComment(announcement.id); }}
                            placeholder="Add a comment..."
                            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] outline-none focus:border-brand"
                          />
                          <button
                            type="button"
                            onClick={() => submitComment(announcement.id)}
                            className="shrink-0 rounded-lg bg-brand px-3 py-2 text-[12px] font-medium text-white"
                          >
                            Post
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
          </>)}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
