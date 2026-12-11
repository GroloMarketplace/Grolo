import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Users } from "lucide-react";
import SearchBar from "../components/SearchBar";
import { sortConversations, useMessages } from "../context/MessageContext";
import { useOrders } from "../context/OrderContext";
import { useListings } from "../context/ListingContext";
import { useProfileMode } from "../context/ProfileModeContext";
import ProfileAvatar from "../components/ProfileAvatar";
import FoundingMemberBadge from "../components/FoundingMemberBadge";
import OfficialBadge from "../components/OfficialBadge";
import OutlineIcon from "../components/OutlineIcon";
import { getConversationProfile } from "../utils/conversationProfile";
import { useSellerSettings } from "../context/SellerSettingsContext";
import { useBuyerSettings } from "../context/BuyerSettingsContext";
import { getOrderStatusClass, getOrderStatusLabel } from "../utils/orderStatus";
import { readNavigationState, writeNavigationState } from "../hooks/navigationState";
import { formatMessageTimestamp } from "../utils/messageTimestamp";
import { formatLocation } from "../data/locations";
import { useAuth } from "../context/AuthContext";
import { useTrustSafety } from "../context/TrustSafetyContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { useMyVendorCommunityCount } from "../hooks/useMyVendorCommunityCount";
import { getMyMarketGroups } from "../lib/api/marketGroupChat";

const TAB_NAMES = ["All", "Selling", "Buying", "Trading", "Orders"];

function isTradeConversation(conversation) {
  return conversation.conversationType === "trading"
    || conversation.tradeThread === true
    || conversation.category === "Trading";
}

function unreadMessageCount(conversation) {
  return (conversation.messages ?? []).filter((message) => message.unread === true).length;
}

function latestMessageForConversation(conversation) {
  return (conversation.messages ?? []).reduce((latest, candidate) => {
    if (!latest) return candidate;
    const latestTime = new Date(latest.createdAt ?? latest.created_at ?? latest.timestamp).getTime();
    const candidateTime = new Date(candidate.createdAt ?? candidate.created_at ?? candidate.timestamp).getTime();
    return candidateTime > latestTime ? candidate : latest;
  }, null);
}

function conversationActivityTime(conversation) {
  const latest = latestMessageForConversation(conversation);
  const value = latest?.createdAt ?? latest?.created_at ?? latest?.timestamp
    ?? conversation.updated_at ?? conversation.updatedAt ?? conversation.timestamp ?? conversation.createdAt;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function MarketGroupRow({ group, navigate }) {
  return (
    <button
      type="button"
      onClick={() => navigate(`/market-chat/${group.id}`)}
      className={`flex items-center gap-3 border-b border-black/5 px-4 py-3 text-left ${group.unreadCount > 0 ? "bg-brand-soft" : "bg-surface"}`}
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Users className="h-5 w-5" strokeWidth={1.5} /></div>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-[15px] ${group.unreadCount > 0 ? "font-bold" : "font-semibold"} text-ink`}>{group.name}</p>
        <p className="mt-0.5 text-[12px] text-soft">{group.memberCount} {group.memberCount === 1 ? "member" : "members"} · Market Group</p>
        <p className="mt-1 line-clamp-1 text-[13px] text-soft">{group.lastMessage || "No messages yet"}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <span className="text-[11px] text-soft">{group.lastMessageAt ? formatMessageTimestamp(group.lastMessageAt) : ""}</span>
        {group.unreadCount > 0 && <span aria-label="Unread messages" className="flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#C85A3F] px-1.5 text-[10px] font-bold leading-5 text-white">{group.unreadCount}</span>}
      </div>
    </button>
  );
}

export default function Messages() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { blockedUserIds } = useTrustSafety();
  const scrollRef = useRef(null);
  const savedMessagesState = readNavigationState("messages", { tab: "All", scrollTop: 0 });
  const [tab, setTab] = useState(savedMessagesState.tab);
  const tabRef = useRef(tab);
  const saveMessagesState = (nextTab = tabRef.current) => writeNavigationState("messages", { tab: nextTab, scrollTop: scrollRef.current?.scrollTop ?? 0 });
  const { messages } = useMessages();
  const safeMessages = Array.isArray(messages) ? messages.filter(Boolean) : [];
  const { listings } = useListings();
  const { orders } = useOrders();
  const { profileMode } = useProfileMode();
  const { getSellerProfile } = useSellerSettings();
  const { settings: buyerProfile } = useBuyerSettings();
  const vendorCommunityCount = useMyVendorCommunityCount();
  const hasMarketGroups = vendorCommunityCount > 0;
  const [marketGroups, setMarketGroups] = useState([]);
  const baseTabNames = profileMode === "buyer" ? TAB_NAMES.filter((tabName) => tabName !== "Selling") : TAB_NAMES;
  const tabNames = hasMarketGroups ? [...baseTabNames, "Market Groups"] : baseTabNames;

  useEffect(() => {
    if (!user?.id || !hasMarketGroups || !isSupabaseConfigured) {
      setMarketGroups([]);
      return undefined;
    }
    let cancelled = false;
    const load = () => {
      getMyMarketGroups(user.id)
        .then((rows) => { if (!cancelled) setMarketGroups(rows); })
        .catch(() => {});
    };
    load();
    const channel = supabase
      .channel(`messages-market-groups:${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_group_messages" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_group_reads", filter: `user_id=eq.${user.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_members", filter: `user_id=eq.${user.id}` }, load)
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, [user?.id, hasMarketGroups]);

  useEffect(() => {
    if (!tabNames.includes(tab)) {
      tabRef.current = "All";
      setTab("All");
      saveMessagesState("All");
    }
  }, [tabNames, tab]);

  useEffect(() => {
    if (profileMode === "buyer" && tab === "Selling") {
      tabRef.current = "All";
      setTab("All");
      saveMessagesState("All");
    }
  }, [profileMode, tab]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = savedMessagesState.scrollTop;
    const scrollElement = scrollRef.current;
    const saveState = () => saveMessagesState();
    scrollElement?.addEventListener("scroll", saveState, { passive: true });
    return () => {
      saveState();
      scrollElement?.removeEventListener("scroll", saveState);
    };
  }, []);

  const visibleMessages = safeMessages.filter((message) => {
    const participantIds = [message.participantId, message.sellerId, message.buyerId].filter((id) => id && String(id) !== String(user?.id));
    return !participantIds.some((id) => blockedUserIds.has(String(id)));
  });
  const sortedMessages = sortConversations(visibleMessages);
  const filteredMessages = tab === "All"
    ? sortedMessages
    : tab === "Trading"
      ? sortedMessages.filter(isTradeConversation)
      : sortedMessages.filter((m) => !isTradeConversation(m) && m.category === tab);

  useEffect(() => {
  }, [filteredMessages, safeMessages, sortedMessages, tab]);
  const marketGroupUnreadTotal = marketGroups.reduce((count, group) => count + (group.unreadCount ?? 0), 0);
  const unreadCountFor = (tabName) => {
    if (tabName === "Market Groups") {
      return marketGroupUnreadTotal;
    }
    const tabMessages = tabName === "All"
      ? visibleMessages
      : tabName === "Trading"
        ? visibleMessages.filter(isTradeConversation)
        : visibleMessages.filter((m) => !isTradeConversation(m) && m.category === tabName);
    const conversationUnread = tabMessages.reduce((count, message) => count + unreadMessageCount(message), 0);
    return tabName === "All" ? conversationUnread + marketGroupUnreadTotal : conversationUnread;
  };

  // "All" represents every conversation: 1:1 conversations plus market group
  // chats, interleaved by most recent activity.
  const allActivityItems = tab === "All"
    ? [
        ...filteredMessages.map((item) => ({ kind: "conversation", item, time: conversationActivityTime(item) })),
        ...marketGroups.map((item) => ({ kind: "group", item, time: item.lastMessageAt ? new Date(item.lastMessageAt).getTime() : 0 })),
      ].sort((a, b) => b.time - a.time)
    : [];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0 py-3">
        <SearchBar />
      </div>
      <div className="shrink-0 flex gap-2 px-4 pb-3">
        {tabNames.map((tabName) => (
          <button
            key={tabName}
            onClick={() => { tabRef.current = tabName; setTab(tabName); saveMessagesState(tabName); }}
            className={`px-3 py-1.5 rounded-md text-[14px] font-medium border relative ${
              tab === tabName
                ? "bg-brand text-white border-brand"
                : "bg-surface text-ink/90 border-line"
            }`}
          >
            {tabName}
            {unreadCountFor(tabName) > 0 && (
              <span className="absolute -top-1 -right-1 bg-brand text-white text-[10px] font-medium px-1.5 py-0.5 rounded-full">
                {unreadCountFor(tabName)}
              </span>
            )}
          </button>
        ))}
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-0 pb-24 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex flex-col">
        {tab === "Market Groups" ? (
          marketGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <h2 className="text-[18px] font-semibold">Market Groups</h2>
              <p className="mt-2 text-[14px] text-soft">No market groups yet.</p>
              <p className="mt-1 text-[13px] text-soft">Group chats appear here when you're an approved vendor or organizer of a market.</p>
            </div>
          ) : (
            marketGroups.map((group) => <MarketGroupRow key={group.id} group={group} navigate={navigate} />)
          )
        ) : tab === "All" ? (
          allActivityItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <h2 className="text-[18px] font-semibold">Messages</h2>
              <p className="mt-2 text-[14px] text-soft">No conversations yet.</p>
              <p className="mt-1 text-[13px] text-soft">Connect with local buyers and sellers to start chatting.</p>
              <button type="button" onClick={() => navigate("/")} className="mt-4 rounded-lg bg-brand px-4 py-2.5 text-[13px] font-medium text-white">Explore Community</button>
            </div>
          ) : (
            allActivityItems.map(({ kind, item }) => kind === "group" ? (
              <MarketGroupRow key={`group-${item.id}`} group={item} navigate={navigate} />
            ) : (
              <MessageRow
                key={item.id}
                message={item}
                orders={orders}
                navigate={navigate}
                getSellerProfile={getSellerProfile}
                buyerProfile={buyerProfile}
                listings={listings}
              />
            ))
          )
        ) : filteredMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <h2 className="text-[18px] font-semibold">Messages</h2>
            <p className="mt-2 text-[14px] text-soft">No conversations yet.</p>
            <p className="mt-1 text-[13px] text-soft">Connect with local buyers and sellers to start chatting.</p>
            <button type="button" onClick={() => navigate("/")} className="mt-4 rounded-lg bg-brand px-4 py-2.5 text-[13px] font-medium text-white">Explore Community</button>
          </div>
        ) : (
          filteredMessages.map((m) => (
            <MessageRow
              key={m.id}
              message={m}
              orders={orders}
              navigate={navigate}
              getSellerProfile={getSellerProfile}
              buyerProfile={buyerProfile}
              listings={listings}
            />
          ))
        )}
        </div>
      </div>
    </div>
  );
}

function MessageRow({ message, orders, navigate, getSellerProfile, buyerProfile, listings }) {
  const latestMessage = latestMessageForConversation(message);
  const fallbackProfile = getConversationProfile(message, getSellerProfile, buyerProfile);
  const participantProfile = message.participantProfile ?? fallbackProfile ?? {};
  const participantId = message.participantId ?? participantProfile.id;
  const participantName = message.participantName ?? participantProfile.name ?? message.name ?? "User";
  const listing = listings.find((item) => item.id === message.listingId || item.databaseId === message.listingId);
  const listingTitle = listing?.name ?? message.subjectTitle ?? message.serviceContext?.title ?? "Marketplace conversation";
  const conversationProfile = { ...participantProfile, id: participantId, name: participantName, avatar: participantProfile.avatar ?? participantProfile.avatar_url ?? "" };
  const isOrderConversation = message.conversationType === "order" || Boolean(message.orderId || message.orderContext?.orderId);
  const liveOrder = isOrderConversation ? orders.find((order) => order.id === (message.orderId ?? message.orderContext?.orderId)) : null;
  const orderNumber = liveOrder?.id ?? message.orderContext?.orderNumber ?? message.orderId;
  const orderStatus = liveOrder?.status ?? message.orderContext?.status;
  const conversationUnreadCount = unreadMessageCount(message);
  const showUnread = conversationUnreadCount > 0;


  return (
    <div className={`flex gap-3 border-b border-black/5 px-4 py-3 ${showUnread ? "bg-brand-soft" : "bg-surface"}`}>
      <button onClick={() => navigate(`/messages/${message.id}`)} className="flex min-w-0 flex-1 gap-3 text-left">
        <ProfileAvatar profile={conversationProfile} size="h-11 w-11" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1">
            <div className={`truncate text-[15px] ${showUnread ? "font-bold" : "font-semibold"} text-ink`}>{participantName}</div>
            {participantId === message.sellerId && <FoundingMemberBadge sellerId={message.sellerId} compact iconOnly />}
            <OfficialBadge accountId={participantId} />
          </div>
          {(participantProfile.location || message.location) && <div className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-soft"><OutlineIcon name="location" size={12} />{formatLocation(participantProfile) || formatLocation(message.location)}</div>}
          <div className="mt-0.5 truncate text-[13px] font-medium text-identity">{listingTitle}</div>
          <p className="mt-1 line-clamp-1 text-[13px] text-soft">{latestMessage?.text || "No messages yet"}</p>
          {isOrderConversation && <div className={`mt-1 flex min-w-0 items-center gap-1 text-[12px] ${getOrderStatusClass(orderStatus)}`}><span className="truncate">{orderStatus ? getOrderStatusLabel(orderStatus) : "Order"}</span><span aria-hidden="true">•</span><span className="shrink-0">Order #{String(orderNumber ?? "").replace(/^#/, "")}</span></div>}
          {isTradeConversation(message) && <div className="mt-1 flex items-center gap-1 text-[12px] font-medium text-brand"><OutlineIcon name="trade" size={12} />Trade Proposal</div>}
        </div>
      </button>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <span className="text-[11px] text-soft">{formatMessageTimestamp(latestMessage?.createdAt ?? latestMessage?.timestamp ?? message.timestamp)}</span>
        {showUnread && <span aria-label="Unread messages" className="flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#C85A3F] px-1.5 text-[10px] font-bold leading-5 text-white">{conversationUnreadCount}</span>}
      </div>
    </div>
  );
}
