import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Send, Users } from "lucide-react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import ProfileAvatar from "../components/ProfileAvatar";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { getCommunity, getCommunityMemberCount, getCommunitiesMemberRow } from "../lib/api/vendorCommunities";
import {
  getMarketGroupMessages,
  markMarketGroupRead,
  sendMarketGroupMessage,
} from "../lib/api/marketGroupChat";

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function displayName(profile) {
  return profile?.display_name || profile?.username || "Community Member";
}

export default function MarketGroupChat() {
  const navigate = useNavigate();
  const { communityId } = useParams();
  const { user } = useAuth();
  const [community, setCommunity] = useState(null);
  const [memberCount, setMemberCount] = useState(0);
  const [isMember, setIsMember] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef(null);
  const markedReadRef = useRef(false);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!communityId || !user?.id) return;
    const [communityData, count, membership, messageRows] = await Promise.all([
      getCommunity(communityId),
      getCommunityMemberCount(communityId).catch(() => 0),
      getCommunitiesMemberRow(communityId, user.id).catch(() => null),
      getMarketGroupMessages(communityId).catch(() => []),
    ]);
    setCommunity(communityData);
    setMemberCount(count);
    setIsMember(Boolean(membership));
    setMessages(messageRows);
  }, [communityId, user?.id]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    refresh()
      .catch((loadError) => { if (!cancelled) setError(loadError?.message || "Chat could not be loaded."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    if (!isSupabaseConfigured) return () => { cancelled = true; };
    const channel = supabase
      .channel(`market-group-chat:${communityId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_group_messages", filter: `community_id=eq.${communityId}` }, () => { if (!cancelled) refresh().catch(() => {}); })
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_members", filter: `community_id=eq.${communityId}` }, () => { if (!cancelled) refresh().catch(() => {}); })
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, [communityId, refresh]);

  useEffect(() => { scrollToBottom(); }, [messages.length, scrollToBottom]);

  // Mark the group read while the chat is open: on mount, and whenever the
  // latest message isn't from the current user.
  useEffect(() => {
    if (!isMember || !communityId || markedReadRef.current) return;
    markedReadRef.current = true;
    markMarketGroupRead(communityId).catch(() => {});
  }, [isMember, communityId]);

  useEffect(() => {
    const latest = messages[messages.length - 1];
    if (!isMember || !latest || latest.senderId === user?.id) return;
    markMarketGroupRead(communityId).catch(() => {});
  }, [messages, isMember, communityId, user?.id]);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending || !community) return;
    setSending(true);
    setError("");
    try {
      await sendMarketGroupMessage({ communityId, marketId: community.marketId, content: text });
      setDraft("");
      await refresh();
    } catch (sendError) {
      setError(sendError?.message || "Message could not be sent.");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <MobileScreenLayout><Header title="Group Chat" onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }

  if (!community || !isMember) {
    return (
      <MobileScreenLayout>
        <Header title="Group Chat" onBack={() => navigate(-1)} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[14px] text-body">{error || "Group chats are only available to approved vendors and the organizer."}</p>
          <button type="button" onClick={() => navigate("/my-vendor-communities")} className="rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">My Vendor Communities</button>
        </div>
      </MobileScreenLayout>
    );
  }

  return (
    <MobileScreenLayout>
      <Header title={community.marketTitle || community.name} onBack={() => navigate(-1)} />
      <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <Users className="h-4 w-4 text-soft" />
        <p className="text-[12px] text-soft">{memberCount} {memberCount === 1 ? "member" : "members"} · {community.name}</p>
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-4">
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}
        {messages.length === 0 && (
          <p className="py-10 text-center text-[13px] text-soft">No messages yet. Say hello to the group.</p>
        )}
        <div className="flex flex-col gap-3">
          {messages.map((message) => {
            const own = message.senderId === user?.id;
            return (
              <div key={message.id} className={`flex items-end gap-2 ${own ? "flex-row-reverse" : ""}`}>
                {!own && <ProfileAvatar profile={message.sender} size="w-7 h-7" className="shrink-0" />}
                <div className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 ${own ? "bg-brand text-white" : "bg-subtle text-ink"}`}>
                  {!own && <p className="text-[11px] font-semibold text-soft">{displayName(message.sender)}</p>}
                  <p className="whitespace-pre-wrap text-[14px] leading-[150%]">{message.content}</p>
                  <p className={`mt-1 text-right text-[10px] ${own ? "text-white/70" : "text-soft"}`}>{formatTime(message.createdAt)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-3">
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") send(); }}
          placeholder="Message the group..."
          className="min-w-0 flex-1 rounded-full border border-line bg-surface px-4 py-2.5 text-[14px] outline-none focus:border-brand"
        />
        <button
          type="button"
          onClick={send}
          disabled={!draft.trim() || sending}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-white disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </MobileScreenLayout>
  );
}
