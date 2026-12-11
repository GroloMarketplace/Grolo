import { Store } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import MobileScreenLayout from "../components/MobileScreenLayout";
import Header from "../components/Header";
import { formatLocation } from "../data/locations";
import CommunityImpactCard from "../components/CommunityImpactCard";
import ShareSheet from "../components/ShareSheet";
import { useSavedItems } from "../context/SavedContext";
import { useRegrow } from "../context/RegrowContext";
import { useEngagement } from "../context/EngagementContext";
import {
  followingPosts,
  products,
  currentUser,
  notificationsHighlights,
  notificationsFollowers,
  sellers,
} from "../data/mockData";
import { useFollow } from "../context/FollowContext";
import { useAuth } from "../context/AuthContext";
import { useAuthPrompt } from "../context/AuthPromptContext";
import { useOrders } from "../context/OrderContext";
import {
  eventStatus,
  formatEventDate,
  formatEventTime,
  useEvents,
} from "../context/EventContext";
import { displayPostClassification } from "../data/postClassifications";
import { formatListingPrice } from "../utils/listingDisplay";
import { formatRelativeTime } from "../utils/relativeTime";
import ServiceCategoryLabel from "../components/ServiceCategoryLabel";
import OutlineIcon from "../components/OutlineIcon";
import FoundingMemberBadge from "../components/FoundingMemberBadge";
import ReviewSummary from "../components/ReviewSummary";
import { EventAttendanceCount } from "../components/EventRsvp";
import { readNavigationState, writeNavigationState } from "../hooks/navigationState";
import { toggleCommentLike as persistCommentLike } from "../lib/api/commentLikes";
import { useSellerSettings } from "../context/SellerSettingsContext";
import { useListings } from "../context/ListingContext";
import { usePosts } from "../context/PostContext";
import TradeBadge from "../components/TradeBadge";
import PromotionBadge from "../components/PromotionBadge";
import TrustSafetyActions from "../components/TrustSafetyActions";
import ProfileAvatar from "../components/ProfileAvatar";
import { useBuyerSettings } from "../context/BuyerSettingsContext";
import { useNotifications } from "../context/NotificationContext";
import { useTrustSafety } from "../context/TrustSafetyContext";
import { discoveryRadiusLabel, isWithinDiscoveryRadius, resolveUserLocation } from "../utils/locationRadius";
import DistanceLabel from "../components/DistanceLabel";
import { useResolvedSeller } from "../hooks/useEntityResolution";
import { contentTimestamp, rankFeedItems } from "../utils/feedRanking";
import { promotionMatchesListing, promotedContentImage } from "../utils/promotionMedia";
import { promotionUrgencyLabel, usePromotions } from "../context/PromotionContext";
import OfficialBadge from "../components/OfficialBadge";
import { useOfficialAccountCheck } from "../hooks/useOfficialAccount";
import UpcomingMarketsSection from "../components/UpcomingMarketsSection";
import Markets from "./Markets";

function withinRadiusOrOfficial(content, sellerId, location, radius, isOfficial) {
  return isOfficial(sellerId) || isWithinDiscoveryRadius(content, location, radius);
}

const TABS = ["Following", "Your Community"];
const COMMUNITY_FILTERS = ["For You", "Listings", "Events", "Markets"];

function imageReferenceMatches(first, second) {
  if (!first || !second) return true;
  return first.split("?")[0] === second.split("?")[0];
}

function sellerIdMatches(followedSellerIds, sellerId) {
  const normalizedSellerId = sellerId == null ? "" : String(sellerId).trim().toLowerCase();
  return normalizedSellerId !== "" && followedSellerIds.some((followedSellerId) => (
    String(followedSellerId).trim().toLowerCase() === normalizedSellerId
  ));
}

// Promotions don't carry their own location, so resolve one from a linked
// listing (falling back to the promotion itself) for radius filtering/sorting.
function promotionLocationContent(promotion, listings) {
  const product = listings.find((item) => promotionMatchesListing(promotion, item));
  return {
    ...promotion,
    location: promotion.location ?? product?.location,
    latitude: promotion.latitude ?? product?.latitude,
    longitude: promotion.longitude ?? product?.longitude,
  };
}

function eventMatchesDiscoveryRadius(event, location, radius) {
  return isWithinDiscoveryRadius(event, location, radius);
}

export default function Feed() {
  const location = useLocation();
  const navigate = useNavigate();
  const scrollContainerRef = useRef(null);
  const mainTabContentRef = useRef(null);
  const savedFeedState = readNavigationState("feed", { tab: "Your Community", communityFilter: "For You", scrollTop: 0 });
  const requestedFeedTab = location.state?.activeTab ?? location.state?.tab;
  const requestedCommunityFilter = location.state?.selectedTab ?? location.state?.communityFilter;
  const initialTabRef = useRef(TABS.includes(requestedFeedTab) ? requestedFeedTab : savedFeedState.tab);
  const communityFilterRef = useRef(COMMUNITY_FILTERS.includes(requestedCommunityFilter)
    ? requestedCommunityFilter
    : COMMUNITY_FILTERS.includes(savedFeedState.communityFilter)
      ? savedFeedState.communityFilter
      : "For You");
  const [tab, setTab] = useState(initialTabRef.current);
  const [communityFilter, setCommunityFilter] = useState(communityFilterRef.current);
  const [shareContent, setShareContent] = useState(null);
  const [feedToast, setFeedToast] = useState("");
  const [refreshDistance, setRefreshDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedVersion, setFeedVersion] = useState(0);
  const touchStartRef = useRef(null);
  const pullDistanceRef = useRef(0);
  const { requireAuth } = useAuthPrompt();
  const { unreadCount: unreadNotificationCount } = useNotifications();
  const { refreshListings } = useListings();
  const { followedSellers } = useFollow();
  const { savedItems } = useSavedItems();
  const { settings: buyerSettings = {} } = useBuyerSettings();
  const { buyerOrders } = useOrders();
  const { blockedUserIds, hiddenContentIds } = useTrustSafety();
  const totalUnreadNotifications = unreadNotificationCount;

  useEffect(() => {
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = savedFeedState.scrollTop;
    const initialIndex = TABS.indexOf(initialTabRef.current);
    if (initialIndex > 0 && mainTabContentRef.current) mainTabContentRef.current.scrollLeft = initialIndex * mainTabContentRef.current.clientWidth;
    const scrollElement = scrollContainerRef.current;
    const saveState = () => writeNavigationState("feed", { tab: initialTabRef.current, communityFilter: communityFilterRef.current, scrollTop: scrollElement?.scrollTop ?? 0 });
    scrollElement?.addEventListener("scroll", saveState, { passive: true });
    return () => {
      saveState();
      scrollElement?.removeEventListener("scroll", saveState);
    };
  }, []);

  const saveFeedNavigationState = () => {
    writeNavigationState("feed", {
      tab: initialTabRef.current,
      communityFilter: communityFilterRef.current,
      scrollTop: scrollContainerRef.current?.scrollTop ?? 0,
    });
  };

  const openFeedDetail = (path, state = {}) => {
    saveFeedNavigationState();
    navigate(path, {
      state: {
        ...state,
        feedOrigin: {
          tab: initialTabRef.current,
          communityFilter: communityFilterRef.current,
        },
      },
    });
  };

  const openComments = (content) => {
    sessionStorage.setItem(
      "grolo-feed-scroll-top",
      String(scrollContainerRef.current?.scrollTop ?? 0),
    );
    navigate("/comments", { state: { content } });
  };

  const handleCommunityFilterChange = (nextFilter) => {
    if (!COMMUNITY_FILTERS.includes(nextFilter)) return;
    communityFilterRef.current = nextFilter;
    setCommunityFilter(nextFilter);
    saveFeedNavigationState();
  };

  const handleTabChange = (nextTab) => {
    const nextIndex = TABS.indexOf(nextTab);
    setTab(nextTab);
    initialTabRef.current = nextTab;
    writeNavigationState("feed", { tab: nextTab, communityFilter: communityFilterRef.current, scrollTop: scrollContainerRef.current?.scrollTop ?? 0 });
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    mainTabContentRef.current?.scrollTo({
      left: nextIndex * mainTabContentRef.current.clientWidth,
      behavior: "smooth",
    });
  };

  const handleMainTabScroll = (event) => {
    const index = Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth);
    if (index >= 0 && index < TABS.length && TABS[index] !== tab) {
      setTab(TABS[index]);
      initialTabRef.current = TABS[index];
      writeNavigationState("feed", { tab: TABS[index], communityFilter: communityFilterRef.current, scrollTop: scrollContainerRef.current?.scrollTop ?? 0 });
    }
  };

  const showFeedToast = (message) => {
    setFeedToast(message);
    window.setTimeout(() => setFeedToast(""), 2200);
  };

  const openShare = (content, onComplete) => setShareContent({ content, onComplete });

  const refreshFeed = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setRefreshDistance(72);
    try {
      await refreshListings();
      setFeedVersion((version) => version + 1);
      await new Promise((resolve) => window.setTimeout(resolve, 500));
    } catch (error) {
      console.error("Unable to refresh feed", error);
    } finally {
      setIsRefreshing(false);
      setRefreshDistance(0);
      pullDistanceRef.current = 0;
    }
  };

  const handleTouchStart = (event) => {
    if (event.touches.length !== 1 || isRefreshing) return;
    if (scrollContainerRef.current?.scrollTop === 0) {
      touchStartRef.current = event.touches[0].clientY;
      pullDistanceRef.current = 0;
    }
  };

  const handleTouchMove = (event) => {
    if (touchStartRef.current === null || isRefreshing || event.touches.length !== 1) return;
    if (scrollContainerRef.current?.scrollTop !== 0) {
      touchStartRef.current = null;
      pullDistanceRef.current = 0;
      setRefreshDistance(0);
      return;
    }
    const distance = event.touches[0].clientY - touchStartRef.current;
    if (distance <= 0) {
      pullDistanceRef.current = 0;
      setRefreshDistance(0);
      return;
    }
    pullDistanceRef.current = distance;
    setRefreshDistance(Math.min(distance, 96));
    event.preventDefault();
  };

  const handleTouchEnd = () => {
    if (touchStartRef.current === null) return;
    const shouldRefresh = pullDistanceRef.current >= 64;
    touchStartRef.current = null;
    if (shouldRefresh) refreshFeed();
    else {
      setRefreshDistance(0);
      pullDistanceRef.current = 0;
    }
  };

  return (
    <MobileScreenLayout>
      <div className="sticky top-0 bg-surface z-10 flex items-center justify-center gap-8 px-4 py-2.5 border-b border-black/5 relative">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => handleTabChange(t)}
            className={`text-[14px] font-semibold tracking-[-0.28px] relative ${
              tab === t ? "text-brand" : "text-ink/40"
            }`}
          >
            {t}
            {tab === t && <div className="absolute -bottom-2.5 left-0 right-0 h-0.5 bg-brand" />}
          </button>
        ))}
        <button type="button" onClick={() => requireAuth(() => navigate("/notifications", { state: { fromTab: tab } }), "view notifications")} aria-label="Notifications" className="absolute right-4 p-1">
          <span className={`relative block ${totalUnreadNotifications > 0 ? "animate-pulse" : ""}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 21V11m0 0C8 11 5 8.5 5 4c4.5 0 7 2.5 7 7Zm0 2c0-5 3-8 8-8 0 4.5-3 8-8 8Z" stroke="#098863" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
            {totalUnreadNotifications > 0 && <span className="absolute -right-1 -top-1 flex h-2 min-w-2 items-center justify-center rounded-full bg-brand px-0.5 text-[8px] font-bold text-white">{totalUnreadNotifications > 9 ? "9+" : totalUnreadNotifications}</span>}
          </span>
        </button>
      </div>

      <div
        ref={scrollContainerRef}
        className="overflow-y-auto flex-1 overscroll-y-contain no-scrollbar"
        style={{ touchAction: "pan-y" }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        {(refreshDistance > 0 || isRefreshing) && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-center overflow-hidden text-brand transition-[height] duration-150"
            style={{ height: `${isRefreshing ? 64 : refreshDistance}px` }}
          >
            <div className="flex flex-col items-center gap-1 text-[12px] font-medium">
              <span className={isRefreshing ? "animate-spin text-brand" : "text-brand"}><OutlineIcon name="sprout" size={20} /></span>
              <span>{isRefreshing ? "Loading fresh local content..." : "Pull to refresh"}</span>
            </div>
          </div>
        )}
        <div className="w-full max-w-full overflow-hidden">
          <div
            ref={mainTabContentRef}
            onScroll={handleMainTabScroll}
            className="flex w-full max-w-full snap-x snap-mandatory overflow-x-auto no-scrollbar"
          >
            <div className="box-border w-full min-w-full max-w-full shrink-0 snap-start">
              <FollowingFeed
                key={`following-${feedVersion}`}
                followedSellers={followedSellers}
                location={resolveUserLocation(buyerSettings)}
                radius={buyerSettings.locationRadius ?? 25}
                hiddenContentIds={hiddenContentIds}
                blockedUserIds={blockedUserIds}
                onComment={openComments}
                onShare={openShare}
              />
            </div>
            <div className="box-border w-full min-w-full max-w-full shrink-0 snap-start">
              <CommunityFeed
                key={`community-${feedVersion}`}
                filter={communityFilter}
                followedSellers={followedSellers}
                onFilterChange={handleCommunityFilterChange}
                onOpenDetail={openFeedDetail}
                onComment={openComments}
                onShare={openShare}
                location={resolveUserLocation(buyerSettings)}
                radius={buyerSettings.locationRadius ?? 25}
                followedSellerIds={followedSellers}
                interactedSellerIds={buyerOrders().map((order) => order.sellerId ?? order.seller?.id).filter(Boolean)}
                savedItems={savedItems}
                hiddenContentIds={hiddenContentIds}
                blockedUserIds={blockedUserIds}
              />
            </div>

          </div>
        </div>
      </div>
      {shareContent && (
        <ShareSheet
          content={shareContent.content}
          onClose={() => setShareContent(null)}
          onSuccess={(message) => {
            shareContent.onComplete?.();
            showFeedToast(message);
          }}
        />
      )}
      {feedToast && <div className="pointer-events-none absolute bottom-20 left-1/2 z-[90] -translate-x-1/2 rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-white shadow-lg">{feedToast}</div>}
    </MobileScreenLayout>
  );
}

function FollowingFeed({ followedSellers, location, radius, hiddenContentIds, blockedUserIds, onComment, onShare }) {
  const { upcomingEvents } = useEvents();
  const { listings } = useListings();
  const { posts } = usePosts();
  const isOfficial = useOfficialAccountCheck();
  const visibleAccount = (accountId) => !blockedUserIds.has(String(accountId));
  const events = upcomingEvents().filter((event) => visibleAccount(event.sellerId) && sellerIdMatches(followedSellers, event.sellerId) && (isOfficial(event.sellerId) || eventMatchesDiscoveryRadius(event, location, radius)));
  const followedPosts = [...followingPosts, ...posts].filter((post) => visibleAccount(post.sellerId) && sellerIdMatches(followedSellers, post.sellerId) && withinRadiusOrOfficial(post, post.sellerId, location, radius, isOfficial));
  const followedListings = listings.filter((product) => visibleAccount(product.sellerId) && sellerIdMatches(followedSellers, product.sellerId) && withinRadiusOrOfficial(product, product.sellerId, location, radius, isOfficial));
  const items = getFollowedItems({ posts: followedPosts, events, listings: followedListings, hiddenContentIds, location });

  return (
    <div className="flex flex-col">
      {items.length === 0 ? (
        <div className="text-center py-12 px-4"><p className="text-[14px] text-soft">{followedSellers.length === 0 ? "Follow stores to see their posts here" : "No content from followed stores yet"}</p></div>
      ) : (
        items.map((item, index) => (
          <div key={item.id} className={index > 0 ? "border-t border-line" : ""}>
            {renderCommunityItem(item, null, onComment, onShare)}
          </div>
        ))
      )}
    </div>
  );
}

function getFollowedItems({ posts, events, listings, hiddenContentIds }) {
  const items = [
    ...posts.map((post) => ({ type: "post", id: `post:${post.id}`, post })),
    ...events.map((event) => ({ type: "event", id: `event:${event.id}`, event })),
    ...listings.map((product) => ({ type: "listing", id: `listing:${product.id}`, product })),
  ];
  const visible = items.filter((item) => !hiddenContentIds.has(item.id));
  return visible.sort((a, b) => contentTimestamp(feedItemContent(b)) - contentTimestamp(feedItemContent(a)));
}

function feedItemContent(item) {
  return item.post ?? item.event ?? item.product ?? item.promotion ?? {};
}

const QUICK_RADIUS_OPTIONS = [5, 10, 25, 50, 100, Infinity];

function CommunityFeed({ filter, followedSellers, followedSellerIds, interactedSellerIds, savedItems, onFilterChange, onOpenDetail, onComment, onShare, location, radius, hiddenContentIds, blockedUserIds }) {
  const { upcomingEvents } = useEvents();
  const { listings } = useListings();
  const { posts } = usePosts();
  const { getEngagement } = useEngagement();
  const { activePromotions } = usePromotions();
  const { updateSettings } = useBuyerSettings();
  const [touchStart, setTouchStart] = useState(null);
  const [radiusSaving, setRadiusSaving] = useState(false);

  const changeRadius = async (event) => {
    const value = event.target.value === "Infinity" ? Infinity : Number(event.target.value);
    if (value === radius || radiusSaving) return;
    setRadiusSaving(true);
    try {
      await updateSettings({ locationRadius: value });
    } catch (radiusError) {
      console.error("Unable to update discovery radius", radiusError);
    } finally {
      setRadiusSaving(false);
    }
  };
  const isOfficial = useOfficialAccountCheck();
  const visibleAccount = (accountId) => !blockedUserIds.has(String(accountId));
  const events = upcomingEvents().filter((event) => visibleAccount(event.sellerId) && (isOfficial(event.sellerId) || eventMatchesDiscoveryRadius(event, location, radius)));
  const nearbyListings = listings.filter((listing) => visibleAccount(listing.sellerId) && withinRadiusOrOfficial(listing, listing.sellerId, location, radius, isOfficial));
  const nearbyPosts = posts.filter((post) => visibleAccount(post.sellerId ?? post.authorId) && withinRadiusOrOfficial(post, post.sellerId ?? post.authorId, location, radius, isOfficial));
  const currentPromotions = activePromotions().filter((promotion) => visibleAccount(promotion.sellerId) && (isOfficial(promotion.sellerId) || isWithinDiscoveryRadius(promotionLocationContent(promotion, listings), location, radius)));
  const items = getCommunityItems(filter, {
    events,
    listings: nearbyListings,
    posts: nearbyPosts,
    currentPromotions,
    followedSellers,
    followedSellerIds,
    interactedSellerIds,
    savedItems,
    getEngagement,
    hiddenContentIds,
    location,
    radius,
  });

  const changeFilter = (nextFilter) => onFilterChange(nextFilter);
  const handlePointerEnd = (event) => {
    if (touchStart === null) return;
    const distance = event.clientX - touchStart;
    const currentIndex = COMMUNITY_FILTERS.indexOf(filter);
    if (Math.abs(distance) > 40) {
      const nextIndex = distance < 0 ? Math.min(currentIndex + 1, COMMUNITY_FILTERS.length - 1) : Math.max(currentIndex - 1, 0);
      onFilterChange(COMMUNITY_FILTERS[nextIndex]);
    }
    setTouchStart(null);
  };

  return (
    <div className="flex flex-col">
      <div
        className="sticky top-0 z-20 touch-pan-x overflow-x-auto border-b border-black/5 bg-surface px-4 py-2 no-scrollbar"
        onPointerDown={(event) => {
          event.stopPropagation();
          setTouchStart(event.clientX);
        }}
        onPointerUp={(event) => {
          event.stopPropagation();
          handlePointerEnd(event);
        }}
        onPointerCancel={(event) => {
          event.stopPropagation();
          setTouchStart(null);
        }}
      >
        <div className="mx-auto flex min-w-max justify-center gap-6">
        {COMMUNITY_FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => changeFilter(item)}
            className={`relative shrink-0 py-1 text-[14px] font-semibold ${filter === item ? "text-brand" : "text-ink/40"}`}
          >
            {item}
            {filter === item && <span className="absolute -bottom-2 left-0 right-0 h-0.5 bg-brand" />}
          </button>
        ))}
        </div>
      </div>
      <div className="flex flex-col">
        <div className="px-4 py-3 border-b border-line">
          <div className="flex items-center gap-1.5 text-[12px] text-soft">
            <span>Showing results within</span>
            <select
              value={String(radius)}
              onChange={changeRadius}
              disabled={radiusSaving}
              aria-label="Discovery radius"
              className="cursor-pointer appearance-none rounded-md bg-transparent py-0.5 pl-1 pr-4 text-[12px] font-medium text-brand outline-none focus:ring-1 focus:ring-brand disabled:opacity-50"
              style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%236b7280' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E\")", backgroundRepeat: "no-repeat", backgroundPosition: "right center" }}
            >
              {QUICK_RADIUS_OPTIONS.map((option) => (
                <option key={String(option)} value={String(option)}>{discoveryRadiusLabel(option)}</option>
              ))}
            </select>
          </div>
          <CommunityImpactCard />
        </div>
        {filter === "For You" && <UpcomingMarketsSection location={location} radius={radius} />}
        {filter === "Markets" ? (
          <Markets embedded />
        ) : (
          items.map((item, index) => (
            <div key={item.id} className={index > 0 ? "border-t border-line" : ""}>
              {renderCommunityItem(item, onOpenDetail, onComment, onShare)}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function getCommunityItems(filter, { events, listings, posts, currentPromotions, followedSellers = [], followedSellerIds = followedSellers, interactedSellerIds = [], savedItems = [], getEngagement, hiddenContentIds, location, radius }) {
  const listingItems = listings.map((product) => ({ type: "listing", id: `listing:${product.id}`, product }));
  const postItems = posts.map((post) => ({ type: "post", id: `post:${post.id}`, post }));
  const eventItems = events.map((event) => ({ type: "event", id: `event:${event.id}`, event }));
  const promotionItems = currentPromotions.map((promotion) => ({
    type: "promotion",
    id: `promotion:${promotion.id}`,
    promotion,
    product: listings.find((product) => promotionMatchesListing(promotion, product)),
  }));
  const allItems = [...postItems, ...eventItems, ...listingItems, ...promotionItems];
  const visibleItems = allItems.filter((item) => !hiddenContentIds.has(item.id));
  const filtered = filter === "For You"
    ? visibleItems
    : visibleItems.filter((item) => item.type === filter.slice(0, -1).toLowerCase());

  return rankFeedItems(filtered, {
    location,
    radius,
    followedSellers: followedSellerIds,
    interactedSellerIds,
    savedItems,
    viewedCategories: savedItems.map((item) => item.category).filter(Boolean),
    getEngagement,
  });
}


function renderCommunityItem(item, onOpenDetail, onComment, onShare) {
  if (item.type === "post") return <Post key={item.id} post={item.post} stacked onOpenDetail={onOpenDetail} onComment={onComment} onShare={onShare} />;
  if (item.type === "event") return <EventPost key={item.id} event={item.event} onOpenDetail={onOpenDetail} onComment={onComment} onShare={onShare} />;
  if (item.type === "listing") return <ListingFeedCard key={item.id} product={item.product} onOpenDetail={onOpenDetail} onShare={onShare} />;
  return <PromotionFeedCard key={item.id} promotion={item.promotion} product={item.product} onOpenDetail={onOpenDetail} onShare={onShare} />;
}

function ListingImageCarousel({ images, alt, onOpen, promotion }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef(null);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return undefined;
    const handleScroll = () => {
      const index = Math.round(container.scrollLeft / Math.max(1, container.clientWidth * 0.85));
      setActiveIndex((current) => current === index ? current : index);
    };
    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, [images.length]);

  const scrollToIndex = (index) => {
    const container = scrollRef.current;
    if (!container) return;
    const nextIndex = Math.max(0, Math.min(index, images.length - 1));
    container.scrollTo({ left: nextIndex * container.clientWidth * 0.85, behavior: "smooth" });
    setActiveIndex(nextIndex);
  };

  if (!images?.length) return null;
  const multiple = images.length > 1;

  return (
    <div>
      <div
        ref={scrollRef}
        className={multiple ? "flex gap-1 overflow-x-auto no-scrollbar" : "relative"}
        role="region"
        aria-label={`${alt} images`}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") scrollToIndex(activeIndex - 1);
          if (event.key === "ArrowRight") scrollToIndex(activeIndex + 1);
        }}
      >
        {images.map((image, index) => (
          <button
            key={`${image}-${index}`}
            type="button"
            onClick={onOpen}
            className={multiple
              ? "relative aspect-square w-[85%] shrink-0 overflow-hidden rounded"
              : "relative aspect-square w-full shrink-0 overflow-hidden rounded"}
          >
            <img
              src={image}
              alt={`${alt} ${index + 1}`}
              className="h-full w-full object-cover transition-opacity hover:opacity-90"
              loading="lazy"
            />
            {index === 0 && promotion && <PromotionBadge promotion={promotion} className="absolute left-2 top-2" />}
          </button>
        ))}
      </div>
      {multiple && (
        <div className="mt-2 flex justify-center gap-1.5" aria-label={`${activeIndex + 1} of ${images.length}`}>
          {images.map((_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`Go to image ${index + 1}`}
              onClick={(event) => {
                event.stopPropagation();
                scrollToIndex(index);
              }}
              className={`h-1.5 w-1.5 rounded-full transition-colors ${index === activeIndex ? "bg-brand" : "bg-line"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ListingFeedCard({ product, onOpenDetail, onShare }) {
  const navigate = useNavigate();
  const openDetail = onOpenDetail ?? ((path, state) => navigate(path, { state }));
  const resolvedSeller = useResolvedSeller(product.sellerId);
  const seller = resolvedSeller ?? sellers[product.sellerId];
  const originalPrice = Number(product.originalPrice ?? product.price);
  const discountedPrice = Number(product.discountedPrice);
  const hasDiscount = Number.isFinite(discountedPrice) && Number.isFinite(originalPrice) && discountedPrice < originalPrice;
  const savedItem = { id: `listing:${product.id}`, type: "listing", sourceId: product.id, name: product.name, storeName: product.shop, image: product.image, description: product.name };
  const menuContent = { id: `listing:${product.id}`, type: "listing", title: product.name, name: product.name, sellerId: product.sellerId, productId: product.id, sharePath: `/product/${product.id}`, savedItem };
  const openProduct = () => {
      openDetail(`/product/${product.id}`, { sellerId: product.sellerId });
  };
  const openReviews = () => openDetail(`/product/${product.id}/reviews`, { sellerId: product.sellerId });
  const openStore = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const sellerId = seller?.id ?? product.sellerId;
    if (sellerId) navigate(`/seller/${encodeURIComponent(sellerId)}`);
  };
  const listingImages = product.images?.length ? product.images : product.image ? [product.image] : [];
  const createdAtTime = product.createdAt ? new Date(product.createdAt).getTime() : NaN;
  const listingAge = Date.now() - createdAtTime;
  const isNewListing = Number.isFinite(createdAtTime) && listingAge >= 0 && listingAge < 14 * 86400000;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={openProduct}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") openProduct();
      }}
      className="cursor-pointer px-4 pt-3 pb-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={openStore} className="flex min-w-0 items-center gap-2 text-left">
            <ProfileAvatar profile={seller} size="w-8 h-8" className="shrink-0" />
            <span className="truncate text-[14px] font-semibold text-identity">{seller?.name ?? product.shop}</span>
            <OfficialBadge accountId={product.sellerId} />
          </button>
          <FoundingMemberBadge sellerId={product.sellerId} iconOnly />
        </div>
        <TrustSafetyActions contentType="listing" contentId={product.databaseId ?? product.id} reportedUserId={product.sellerId} hideItem={{ contentType: "listing", contentId: product.id }} compact />
      </div>
      <DistanceLabel content={product} className="mt-1" />
      <ServiceCategoryLabel listing={product} className="mt-1 block" />
      <VacationBadge sellerId={product.sellerId} />
      <div className="mt-2" onClick={(event) => event.stopPropagation()}>
        <ListingImageCarousel
          images={listingImages}
          alt={product.name}
          onOpen={openProduct}
          promotion={product.promotion}
        />
      </div>
      <button type="button" onClick={openProduct} className="mt-2 block text-left">
        <div className="flex items-center gap-2">
          <h3 className="text-[16px] font-semibold">{product.name}</h3>
          {isNewListing && <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">NEW</span>}
        </div>
        {hasDiscount ? <p className="text-[14px] text-price">${discountedPrice.toFixed(2)} <span className="text-[11px] text-soft line-through">${originalPrice.toFixed(2)}</span></p> : <p className="text-[14px] text-price">{formatListingPrice(product)}</p>}
        <TradeBadge listing={product} compact className="mt-1" />
      </button>
      <ReviewSummary product={product} onClick={openReviews} />
      <div className="mt-2 flex justify-end gap-4"><SaveButton savedItem={savedItem} /><ShareButton onClick={() => onShare(menuContent, undefined)} /></div>
    </div>
  );
}

function PromotionFeedCard({ promotion, product, onOpenDetail, onShare }) {
  const navigate = useNavigate();
  const sellerProfile = useResolvedSeller(promotion.sellerId);
  const seller = sellerProfile ?? sellers[promotion.sellerId] ?? {};
  const openDetail = onOpenDetail ?? ((path, state) => navigate(path, { state }));
  const isStorePromotion = !product;
  const storeName = product?.shop || seller.name || seller.shopName || promotion.storeName;
  const storeLocation = product?.location || seller.location || promotion.location;
  const heroImage = promotedContentImage({ listing: product, promotion });
  const destination = `/promotion/${promotion.id}`;
  const destinationState = undefined;
  const savedItem = product ? { id: `listing:${product.id}`, type: "listing", sourceId: product.id, name: product.name, storeName, image: product.image, description: product.name } : null;
  const menuContent = { id: `promotion:${promotion.id}`, type: "promotion", title: promotion.title, name: promotion.title, sellerId: promotion.sellerId, productId: product?.id, sharePath: destination, savedItem: { id: `promotion:${promotion.id}`, type: "promotion", sourceId: promotion.id, name: promotion.title, storeName, image: heroImage, description: promotion.title, promotion, productId: product?.id } };
  const openDestination = () => openDetail(destination, destinationState);
  const openSeller = () => navigate(`/seller/${promotion.sellerId}`);

  return (
    <article className="px-4 pt-3 pb-3">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={openSeller} className="flex min-w-0 items-center gap-2 text-left">
          <ProfileAvatar profile={seller} size="w-8 h-8" className="shrink-0" />
          <span className="truncate text-[14px] font-semibold text-identity">{storeName}</span>
          <OfficialBadge accountId={promotion.sellerId} />
        </button>
      </div>
      <div className="pt-2">
        <PromotionBadge promotion={promotion} variant={isStorePromotion ? "featured" : undefined} label={isStorePromotion ? "Featured" : undefined} />
      </div>
      <VacationBadge sellerId={promotion.sellerId} />
      <button type="button" onClick={openDestination} className="group relative mt-2 block h-[210px] w-full overflow-hidden text-left">
        {heroImage ? <img src={heroImage} alt={isStorePromotion ? storeName || "Featured store" : product.name} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <div className="flex h-full w-full items-center justify-center bg-brand-soft text-brand"><Store aria-hidden="true" className="h-16 w-16" strokeWidth={1.3} /></div>}
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-transparent" />
      </button>
      <div className="pt-2">
        <h2 className="text-[20px] font-semibold tracking-[-0.3px]">{promotion.title}</h2>
        {storeLocation && <DistanceLabel content={{ ...(product ?? promotion), location: storeLocation }} className="mt-2" />}
        <p className="mt-2 text-[12px] font-medium uppercase tracking-[0.4px] text-soft">{promotionUrgencyLabel(promotion)}</p>
        <div className="mt-3 flex items-center justify-between gap-4"><button type="button" onClick={openDestination} className="rounded-xl bg-brand px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_3px_8px_rgba(9,136,99,0.18)]">View Promotion</button><div className="flex gap-4">{savedItem && <SaveButton savedItem={savedItem} />}<ShareButton onClick={() => onShare(menuContent, undefined)} /></div></div>
      </div>
    </article>
  );
}

function AttachedListingCard({ product, onOpenDetail }) {
  const navigate = useNavigate();
  const openDetail = onOpenDetail ?? ((path, state) => navigate(path, { state }));
  const seller = sellers[product.sellerId];
  const openProduct = (event) => {
    event.stopPropagation();
    openDetail(`/product/${product.id}`, { sellerId: product.sellerId });
  };
  return (
    <button type="button" onClick={openProduct} className="rounded-lg bg-subtle p-3 text-left w-full">
      <p className="mb-2 text-[12px] font-medium text-soft">Attached Listing</p>
      <div className="flex items-center gap-3">
        {product.image && <img src={product.image} alt={product.name} className="h-12 w-12 shrink-0 rounded-lg object-cover" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">{product.name}</p>
          <p className="text-[13px] text-price">{formatListingPrice(product)}</p>
          <p className="text-[12px] text-soft">Seller: {seller?.name ?? product.shop}</p>
          <TradeBadge listing={product} compact className="mt-1" />
        </div>
      </div>
    </button>
  );
}

function ShareButton({ onClick }) {
  return <button type="button" aria-label="Share" onClick={(event) => { event.stopPropagation(); onClick(event); }} className="flex items-center gap-1 text-[12px] text-soft"><svg width="16" height="16" viewBox="0 0 20 20" fill="none"><path d="M18.33 1.67 9.17 10.83M9.17 10.83 1.67 7.5l16.66-5.83-5.83 16.66-3.33-7.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>Share</button>;
}

function SaveButton({ savedItem }) {
  const { isSaved, toggleSaved } = useSavedItems();
  const saved = isSaved(savedItem.id);
  return (
    <button
      type="button"
      aria-label={saved ? "Remove from Saved Items" : "Save product"}
      aria-pressed={saved}
      onClick={(event) => { event.stopPropagation(); toggleSaved([savedItem]); }}
      className="flex items-center gap-1 text-[12px] text-soft"
    >
      <OutlineIcon name="heart" size={16} fill={saved ? "currentColor" : "none"} />
      {saved ? "Saved" : "Save"}
    </button>
  );
}

function VacationBadge({ sellerId }) {
  const { getSellerProfile } = useSellerSettings();
  return getSellerProfile(sellerId)?.vacationMode
    ? <div className="mt-2 w-fit rounded-full bg-brand-soft px-2 py-1 text-[11px] font-medium text-body">Temporarily Closed</div>
    : null;
}

function EventPost({ event, onOpenDetail, onComment, onShare }) {
  const navigate = useNavigate();
  const openDetail = onOpenDetail ?? ((path, state) => navigate(path, { state }));
  const { toggleSaved } = useSavedItems();
  const { isRegrown, toggleRegrow } = useRegrow();
  const { getEngagement, toggleLike, incrementShares, toggleRegrow: toggleEngagementRegrow } = useEngagement();
  const resolvedSeller = useResolvedSeller(event.sellerId);
  const seller = resolvedSeller ?? sellers[event.sellerId];
  const engagement = getEngagement("event", event);
  const likes = engagement.likes;
  const reposts = engagement.regrows;
  const shares = engagement.shares;

  const openEvent = () => openDetail(`/event/${event.id}`);
  const openSeller = () => seller && navigate(`/seller/${seller.id}`);
  const savedEvent = {
    id: `event:${event.id}`,
    type: "event",
    sourceId: event.id,
    name: event.title,
    storeName: seller?.name,
    storeImage: seller?.avatar,
    image: event.image,
    description: event.description,
    event,
  };

  const menuContent = { id: `event:${event.id}`, type: "event", title: event.title, name: event.title, sellerId: event.sellerId, eventId: event.id, sharePath: `/event/${event.id}`, savedItem: savedEvent, commentContent: { type: "event", event, seller } };
  const handleLike = () => {
    toggleLike("event", event.id, event);
    toggleSaved([savedEvent]);
  };

  const handleRepost = () => {
    const regrown = isRegrown(`event:${event.id}`);
    toggleEngagementRegrow("event", event.id);
    toggleRegrow(
      `event:${event.id}`,
      regrown ? "🌱 Regrow removed" : "🎉 Event regrown successfully",
      event,
    );
  };


  return (
    <div className="px-4 pt-3 pb-3">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <button onClick={openSeller} className="shrink-0">
            <ProfileAvatar profile={seller} size="w-8 h-8" className="hover:opacity-80 transition-opacity" />
          </button>
          <div className="flex flex-col">
            <div className="flex min-w-0 max-w-full items-center gap-1 overflow-hidden whitespace-nowrap">
              <button
                onClick={openSeller}
                className="min-w-0 truncate text-left text-[14px] font-semibold text-identity hover:underline"
              >
                {seller?.name}
              </button>
              <OfficialBadge accountId={event.sellerId} />
              <FoundingMemberBadge sellerId={event.sellerId} iconOnly />
              <span className="shrink-0 text-[14px] text-[#B56576]">in {displayPostClassification("Event")}</span>
            </div>
            <span className="text-[12px] text-soft">
              {formatEventDate(event.date)}
              {formatRelativeTime(event.createdAt) && ` · Posted ${formatRelativeTime(event.createdAt)}`}
            </span>
            <EventAttendanceCount eventId={event.id} />
          </div>
          <TrustSafetyActions contentType="event" contentId={event.id} reportedUserId={event.sellerId} hideItem={{ contentType: "event", contentId: event.id }} compact />
        </div>
      </div>
      <DistanceLabel content={event} className="mt-1" />

      <button
        onClick={openEvent}
        className="relative w-full aspect-square overflow-hidden mt-2"
      >
        {event.image
          ? <img
              src={event.image}
              alt={event.title}
              className="w-full h-full object-cover hover:opacity-90 transition-opacity"
            />
          : <div className="flex h-full w-full items-center justify-center bg-brand-soft text-brand"><Store aria-hidden="true" className="h-16 w-16" strokeWidth={1.3} /></div>}
        <span className="absolute right-2 top-2 rounded-full bg-positive-soft px-2 py-1 text-[12px] font-medium text-positive-ink shadow-sm">
          {eventStatus(event)}
        </span>
      </button>

      <button onClick={openEvent} className="text-left mt-2">
        <h3 className="text-[16px] font-semibold tracking-[-0.32px]">
          {event.title}
        </h3>
      </button>

      <p className="whitespace-pre-wrap text-[14px] leading-[140%] mt-1">{event.description}</p>

      <div className="flex flex-col gap-1 mt-2">
        <EventMeta label="Category" value={event.type} />
        <EventMeta label="Date" value={formatEventDate(event.date)} />
        <EventMeta
          label="Time"
          value={`${formatEventTime(event.startTime)} – ${formatEventTime(event.endTime)}`}
        />
        <EventMeta label="Location" value={formatLocation(event)} />
      </div>

      <div className="mt-3">
        <EngagementRow
          likes={likes}
          comments={engagement.comments}
          reposts={reposts}
          shares={shares}
          liked={engagement.liked}
          reposted={engagement.regrown}
          onLike={handleLike}
          onComment={() => onComment({ type: "event", event, seller })}
          onRepost={handleRepost}
          onShare={() => onShare(menuContent, () => incrementShares("event", event.id))}
        />
      </div>
    </div>
  );
}

function EventMeta({ label, value }) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-[14px] text-soft w-[70px] shrink-0">
        {label}
      </span>
      <span className="text-[14px] font-medium flex-1">{value}</span>
    </div>
  );
}

function PostMediaGallery({ media, onOpen, promotion }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef(null);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return undefined;
    const handleScroll = () => {
      const index = Math.round(container.scrollLeft / Math.max(1, container.clientWidth * 0.85));
      setActiveIndex((current) => current === index ? current : index);
    };
    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, [media.length]);

  if (!media.length) return null;
  return (
    <div>
      <div ref={scrollRef} className={media.length > 1 ? "flex gap-1 overflow-x-auto no-scrollbar" : "relative"}>
        {media.map((item, index) => {
          const className = media.length > 1 ? "relative aspect-square w-[85%] shrink-0 overflow-hidden rounded" : "relative w-full aspect-square overflow-hidden rounded";
          if (item.kind === "video") {
            return <div key={`${item.url}-${index}`} className={className}><video src={item.url} controls playsInline className="h-full w-full object-cover" /><PromotionBadge promotion={index === 0 ? promotion : null} className="absolute left-2 top-2" /></div>;
          }
          if (item.kind === "audio") {
            return <div key={`${item.url}-${index}`} className="flex min-h-24 min-w-[85%] items-center rounded bg-subtle p-3"><audio src={item.url} controls className="w-full" /></div>;
          }
          return <button key={`${item.url}-${index}`} type="button" onClick={onOpen} className={className}><img src={item.url} alt="" className="h-full w-full object-cover transition-opacity hover:opacity-90" />{index === 0 && <PromotionBadge promotion={promotion} className="absolute left-2 top-2" />}</button>;
        })}
      </div>
      {media.length > 1 && (
        <div className="mt-2 flex justify-center gap-1.5" aria-label={`${activeIndex + 1} of ${media.length}`}>
          {media.map((_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`Go to image ${index + 1}`}
              onClick={() => {
                if (scrollRef.current) {
                  scrollRef.current.scrollTo({ left: index * scrollRef.current.clientWidth * 0.85, behavior: "smooth" });
                }
              }}
              className={`h-1.5 w-1.5 rounded-full transition-colors ${index === activeIndex ? "bg-brand" : "bg-line"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Post({ post, stacked, onOpenDetail, onComment, onShare }) {
  const navigate = useNavigate();
  const openDetail = onOpenDetail ?? ((path, state) => navigate(path, { state }));
  const { promotionsForProduct } = usePromotions();
  const { toggleSaved } = useSavedItems();
  const { isRegrown, toggleRegrow } = useRegrow();
  const { getPostEngagement, togglePostLike, incrementPostShares, togglePostRegrow } = useEngagement();
  const { settings: buyerProfile } = useBuyerSettings();
  const { listings } = useListings();
  const isOfficialAccount = useOfficialAccountCheck();
  const [isCaptionExpanded, setIsCaptionExpanded] = useState(false);
  const engagement = getPostEngagement(post);
  const resolvedSeller = useResolvedSeller(post.sellerId ?? post.authorId);
  const seller = resolvedSeller ?? sellers[post.sellerId] ?? Object.values(sellers).find((item) => item.id === post.sellerId);
  const postAvatar = seller?.avatar ?? (post.authorId === currentUser.id ? buyerProfile.avatar : "");
  const sellerName = seller?.name ?? post.name;
  const officialAnnouncement = isOfficialAccount(post.sellerId ?? post.authorId);
  const reposts = engagement.regrows;
  const likes = engagement.likes;
  const comments = engagement.comments;
  const shares = engagement.shares;
  const captionMaxLength = 150;
  const shouldTruncateCaption = post.body && post.body.length > captionMaxLength;
  const truncatedCaption = shouldTruncateCaption && !isCaptionExpanded
    ? post.body.slice(0, captionMaxLength).trim() + "..."
    : post.body;
  const promotion = post.productId ? promotionsForProduct(post.productId)[0] : null;
  const product = post.productId
    ? products.find((item) => item.id === post.productId) ?? listings.find((item) => item.id === post.productId)
    : null;
  const postMedia = post.media?.length
    ? post.media.map((item) => typeof item === "string" ? { url: item, kind: "image" } : { ...item, kind: item.kind ?? item.type?.split("/")[0] ?? "image" })
    : (post.images?.length ? post.images : post.image ? [post.image] : []).map((url) => ({ url, kind: "image" }));
  const savedPost = {
    id: `post:${post.id}`,
    type: "post",
    sourceId: post.id,
    name: post.body,
    storeName: sellerName,
    storeImage: postAvatar,
    image: post.image,
    description: post.body,
    feedTab: stacked ? "Your Community" : "Following",
    post,
  };
  const savedPromotion = promotion
    ? {
        id: `promotion:${promotion.id}`,
        type: "promotion",
        sourceId: promotion.id,
        name: promotion.title,
        storeName: post.name,
        storeImage: postAvatar,
        image: post.image,
        description: promotion.title,
        promotion,
        productId: post.productId,
      }
    : null;
  const menuContent = { id: `post:${post.id}`, type: "post", title: post.body, name: post.body, sellerId: post.sellerId, productId: post.productId, sharePath: post.productId ? `/product/${post.productId}` : "/", savedItems: [savedPost, ...(savedPromotion ? [savedPromotion] : [])], commentContent: { type: "post", post } };

  const handleSave = () => {
    togglePostLike(post.id, post);
    toggleSaved([savedPost, ...(savedPromotion ? [savedPromotion] : [])]);
  };

  const handleRepost = () => {
    const regrowId = `post:${post.id}`;
    const regrown = isRegrown(regrowId);
    const message = promotion
      ? "🔥 Promotion regrown successfully"
      : post.productId
        ? "🛍 Product regrown successfully"
        : "🌱 Post regrown successfully";
    togglePostRegrow(post.id);
    toggleRegrow(regrowId, regrown ? "🌱 Regrow removed" : message, post);
  };

  const handleSellerClick = () => {
    if (seller) {
      navigate(`/seller/${seller.id}`);
    }
  };

  const handleImageClick = () => {
    openDetail(`/post/${post.id}`);
  };

  const avatar = (
    <button onClick={handleSellerClick} className="shrink-0">
      <ProfileAvatar profile={{ avatar: postAvatar, name: post.name }} size="w-8 h-8" className="hover:opacity-80 transition-opacity" />
    </button>
  );

  const meta = (
    <div className="flex flex-col">
      <div className="flex min-w-0 max-w-full items-center gap-1 overflow-hidden whitespace-nowrap">
        <button
          onClick={handleSellerClick}
          className="min-w-0 truncate text-left text-[14px] font-semibold text-identity hover:underline"
        >
          {sellerName}
        </button>
        <OfficialBadge accountId={post.sellerId ?? post.authorId} />
        {officialAnnouncement && <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">Official</span>}
        <FoundingMemberBadge sellerId={post.sellerId} iconOnly />
        <span className="shrink-0 text-[14px] text-[#B56576]">in {displayPostClassification(post.classification)}</span>
      </div>
      <DistanceLabel content={post} className="mt-0.5" />
      <span className="text-[12px] text-soft">{formatRelativeTime(post.createdAt) || post.time}</span>
    </div>
  );

  const imageSection = (
    <>
      <PostMediaGallery media={postMedia} onOpen={handleImageClick} promotion={promotion} />
      {product && <VacationBadge sellerId={product.sellerId} />}
    </>
  );

  const actionSection = (
    <EngagementRow
      likes={likes}
      comments={comments}
      reposts={reposts}
      shares={shares}
      liked={engagement.liked}
      reposted={engagement.regrows > 0}
      onLike={handleSave}
      onComment={() => onComment({ type: "post", post })}
      onRepost={handleRepost}
      onShare={() => onShare(menuContent, () => incrementPostShares(post.id))}
      showNonCommentCounts={false}
    />
  );

  const captionSection = (
    <>
      {likes > 0 && (
        <div className="text-[14px] font-semibold text-ink">{likes} {likes === 1 ? "like" : "likes"}</div>
      )}
      <div className="mt-1 whitespace-pre-wrap text-left text-[14px] leading-[140%]">
        {shouldTruncateCaption && !isCaptionExpanded ? (
          <>
            {truncatedCaption}
            <button
              type="button"
              onClick={() => setIsCaptionExpanded(true)}
              className="ml-1 text-soft hover:text-body"
            >
              more
            </button>
          </>
        ) : (
          <>
            {post.body}
            {shouldTruncateCaption && isCaptionExpanded && (
              <button
                type="button"
                onClick={() => setIsCaptionExpanded(false)}
                className="ml-1 text-soft hover:text-body"
              >
                less
              </button>
            )}
          </>
        )}
      </div>
    </>
  );

  const attachedListingSection = product ? <AttachedListingCard product={product} onOpenDetail={openDetail} /> : null;

  if (stacked) {
    return (
      <div>
        <div className="px-4 pt-3 pb-2">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              {avatar}
              {meta}
            </div>
            <TrustSafetyActions contentType="post" contentId={post.id} reportedUserId={post.authorId ?? post.sellerId} blockUserId={post.authorId ?? post.sellerId} hideItem={{ contentType: "post", contentId: post.id }} compact />
          </div>
        </div>
        {imageSection}
        <div className="px-4 pt-2 pb-3">
          {actionSection}
          <div className="mt-2">
            {captionSection}
          </div>
          {attachedListingSection && <div className="mt-3">{attachedListingSection}</div>}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="px-4 pt-3 pb-2 flex gap-3">
        {avatar}
        <div className="flex flex-col flex-1">
          <div className="flex items-start justify-between">
            {meta}
            <TrustSafetyActions contentType="post" contentId={post.id} reportedUserId={post.authorId ?? post.sellerId} blockUserId={post.authorId ?? post.sellerId} hideItem={{ contentType: "post", contentId: post.id }} compact />
          </div>
        </div>
      </div>
      {imageSection}
      <div className="px-4 pt-2 pb-3">
        {actionSection}
        <div className="mt-2">
          {captionSection}
        </div>
        {attachedListingSection && <div className="mt-3">{attachedListingSection}</div>}
      </div>
    </div>
  );
}

function EngagementRow({
  likes,
  comments,
  reposts,
  shares,
  liked,
  reposted,
  onLike,
  onComment,
  onRepost,
  onShare,
  showNonCommentCounts = true,
}) {
  return (
    <div className="flex items-center gap-11">
      <IconCount label={showNonCommentCounts ? likes : null} onClick={onLike} ariaLabel="Like" active={liked}>
        <path
          d="M17.37 3.84a4.13 4.13 0 0 0-6.49-.5L10 4.22l-.88-.88a4.13 4.13 0 0 0-6.13 5.5l.63.88L10 17.19l6.48-6.48.63-.88a4.13 4.13 0 0 0 .26-6.49Z"
          stroke={liked ? "#098863" : "currentColor"}
          fill={liked ? "#098863" : "none"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </IconCount>
      <IconCount label={comments} onClick={onComment} ariaLabel="Comment">
        <path
          d="M17.5 12.5a1.67 1.67 0 0 1-1.67 1.67H5.83L2.5 17.5V4.17A1.67 1.67 0 0 1 4.17 2.5h11.66a1.67 1.67 0 0 1 1.67 1.67v8.33Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </IconCount>
      <IconCount label={showNonCommentCounts ? reposts : null} onClick={onRepost} ariaLabel="Regrow" active={reposted}>
        <path
          d="M5.83 7.5 2.5 4.17 5.83.83M2.5 4.17h11.67a3.33 3.33 0 0 1 3.33 3.33v1.67M14.17 12.5l3.33 3.33-3.33 3.34M17.5 15.83H5.83A3.33 3.33 0 0 1 2.5 12.5v-1.66"
          stroke={reposted ? "#098863" : "currentColor"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </IconCount>
      <IconCount label={showNonCommentCounts ? shares : null} onClick={onShare} ariaLabel="Share">
        <path
          d="M18.33 1.67 9.17 10.83M9.17 10.83 1.67 7.5l16.66-5.83-5.83 16.66-3.33-7.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </IconCount>
    </div>
  );
}

function IconCount({ children, label, onClick, ariaLabel, active }) {
  const content = (
    <>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-ink">
        {children}
      </svg>
      {label !== null && <span className="text-[14px] font-medium">{label}</span>}
    </>
  );

  if (!onClick) {
    return <div className="flex items-center gap-2">{content}</div>;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={active}
      className="flex items-center gap-2"
    >
      {content}
    </button>
  );
}

export function Notifications() {
  const location = useLocation();
  const navigate = useNavigate();
  const edgeStartRef = useRef(null);
  const tabContentRef = useRef(null);
  const notificationScrollRef = useRef(null);
  const savedNotificationState = readNavigationState("notifications", { activeTab: 0, scrollTop: 0, tabScrollLeft: 0 });
  const [activeTab, setActiveTab] = useState(savedNotificationState.activeTab);
  const [likedComments, setLikedComments] = useState(() => new Set());
  const [commentLikeCounts, setCommentLikeCounts] = useState({});
  const { user: authUser } = useAuth();
  const currentUserId = authUser?.id ?? currentUser.id;
  const fromTab = location.state?.fromTab === "Your Community" ? "Your Community" : "Following";

  useEffect(() => {
    if (notificationScrollRef.current) notificationScrollRef.current.scrollTop = savedNotificationState.scrollTop;
    if (tabContentRef.current) tabContentRef.current.scrollLeft = savedNotificationState.tabScrollLeft;
    const saveState = () => writeNavigationState("notifications", { activeTab, scrollTop: notificationScrollRef.current?.scrollTop ?? 0, tabScrollLeft: tabContentRef.current?.scrollLeft ?? 0 });
    const scrollElement = notificationScrollRef.current;
    const tabElement = tabContentRef.current;
    scrollElement?.addEventListener("scroll", saveState, { passive: true });
    tabElement?.addEventListener("scroll", saveState, { passive: true });
    return () => {
      saveState();
      scrollElement?.removeEventListener("scroll", saveState);
      tabElement?.removeEventListener("scroll", saveState);
    };
  }, [activeTab]);

  const goBackToFeed = () => navigate("/", { state: { tab: fromTab } });
  const handlePointerUp = (event) => {
    if (edgeStartRef.current !== null && edgeStartRef.current < 30 && event.clientX - edgeStartRef.current > 50) goBackToFeed();
    edgeStartRef.current = null;
  };
  const handleTabChange = (index) => {
    setActiveTab(index);
    writeNavigationState("notifications", { activeTab: index, scrollTop: notificationScrollRef.current?.scrollTop ?? 0, tabScrollLeft: index * (tabContentRef.current?.clientWidth ?? 0) });
    tabContentRef.current?.scrollTo({
      left: index * tabContentRef.current.clientWidth,
      behavior: "smooth",
    });
  };
  const handleTabScroll = (event) => {
    const index = Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth);
    if (index !== activeTab) {
      setActiveTab(index);
      writeNavigationState("notifications", { activeTab: index, scrollTop: notificationScrollRef.current?.scrollTop ?? 0, tabScrollLeft: event.currentTarget.scrollLeft });
    }
  };
  const { orderNotifications } = useOrders();
  const { posts } = usePosts();
  const notificationLists = [
    [...orderNotifications, ...notificationsHighlights],
    notificationsFollowers,
  ];

  const toggleCommentLike = async (notification) => {
    const notificationId = notification.id;
    const wasLiked = likedComments.has(notificationId);
    const nextLiked = !wasLiked;
    setLikedComments((current) => {
      const next = new Set(current);
      if (nextLiked) next.add(notificationId);
      else next.delete(notificationId);
      return next;
    });
    setCommentLikeCounts((current) => ({
      ...current,
      [notificationId]: Math.max(0, (current[notificationId] ?? notification.commentLikes ?? 0) + (nextLiked ? 1 : -1)),
    }));

    if (!authUser?.id) return;
    try {
      await persistCommentLike({
        commentId: notification.commentId,
        userId: authUser.id,
        commentOwnerId: notification.commentOwnerId ?? currentUserId,
        actorUsername: authUser.user_metadata?.username ?? authUser.email,
        actorAvatarUrl: currentUser.avatar,
        postId: notification.postId,
        quote: notification.quote,
        thumbnailUrl: notification.thumbnailUrl ?? notification.thumb,
      });
    } catch (error) {
      setLikedComments((current) => {
        const next = new Set(current);
        if (wasLiked) next.add(notificationId);
        else next.delete(notificationId);
        return next;
      });
      setCommentLikeCounts((current) => ({
        ...current,
        [notificationId]: Math.max(0, (current[notificationId] ?? notification.commentLikes ?? 0) + (wasLiked ? 1 : -1)),
      }));
    }
  };

  const handleProfileClick = (notification) => {
    const actorUserId = notification.actorUserId ?? notification.actor_user_id ?? notification.actor_id ?? notification.user_id;
    if (!actorUserId) return;
    navigate(`/profile/${encodeURIComponent(actorUserId)}`, {
      state: {
        actorUsername: notification.actorUsername ?? notification.actor_username ?? notification.name,
        actorAvatar: notification.avatar ?? notification.actor_avatar_url,
      },
    });
  };

  const handleViewClick = (notification) => {
    const isCommentNotification = (
      /comment|reply|mention/i.test(notification.notificationType ?? "")
      || /comment|reply|mention/i.test(notification.action ?? "")
    );
    const loadedPost = notification.postId == null
      ? null
      : posts.find((item) => String(item.id) === String(notification.postId));
    const productThumbnail = notification.productId
      ? products.find((product) => product.id === notification.productId)?.image
      : undefined;
    const thumbnailReference = notification.thumbnailUrl ?? notification.thumb ?? productThumbnail;

    if (notification.postId != null) {
      if (!loadedPost) {
        return;
      }
      if (thumbnailReference && !imageReferenceMatches(loadedPost.image, thumbnailReference)) {
        return;
      }
      navigate(`/post/${notification.postId}`, {
        state: {
          notificationId: notification.id,
          storedPostId: notification.postId,
          notificationThumbnail: thumbnailReference,
          ...(isCommentNotification ? {
            commentId: notification.commentId,
            replyId: notification.replyId,
            notificationType: notification.notificationType,
            focusReply: true,
          } : {}),
        },
      });
    } else if (isCommentNotification) {
      return;
    } else if (notification.type === "order") {
      navigate(`/orders/${encodeURIComponent(notification.orderId ?? "")}`);
    } else if (notification.productId) {
      navigate(`/product/${notification.productId}`);
    } else if (notification.actorUserId) {
      handleProfileClick(notification);
    } else if (notification.type === "store" || notification.type === "follow" || notification.type === "profile") {
      return;
    } else if (notification.type === "event") {
      navigate(`/event/${notification.eventId}`);
    } else if (notification.type === "product") {
      navigate(`/product/${notification.productId}`);
    }
  };

  return (
    <div
      className="flex h-full flex-col touch-pan-y"
      onPointerDown={(event) => {
        if (event.clientX < 30) edgeStartRef.current = event.clientX;
      }}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => { edgeStartRef.current = null; }}
    >
      <Header title="Notifications" onBack={goBackToFeed} />
      <div ref={notificationScrollRef} className="overflow-y-auto flex-1 no-scrollbar">
        <div className="sticky top-0 z-10 flex justify-center gap-2 bg-surface pt-6 pb-4">
          {["Highlights", "Followers"].map((label, index) => (
            <button
              key={label}
              type="button"
              onClick={() => handleTabChange(index)}
              className={`rounded-full border px-3.5 py-1.5 text-[14px] font-medium ${
                activeTab === index
                  ? "border-transparent bg-brand text-white"
                  : "border-line bg-surface text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="w-full max-w-full overflow-hidden">
          <div
            ref={tabContentRef}
            onScroll={handleTabScroll}
            className="flex w-full max-w-full snap-x snap-mandatory overflow-x-auto no-scrollbar"
          >
            {notificationLists.map((notifications, index) => (
              <div key={index} className="box-border w-full min-w-full max-w-full shrink-0 snap-start">
                {notifications.length === 0 ? (
                  <div className="px-4 py-12 text-center">
                    <p className="text-[18px] font-semibold">No notifications yet.</p>
                    <p className="mt-2 text-[14px] text-soft">We'll keep you updated when something happens.</p>
                  </div>
                ) : (
                <div className="flex flex-col">
        {notifications.map((n) => {
          const productThumb = n.productId
            ? products.find((product) => product.id === n.productId)?.image
            : undefined;
          const thumbnail = n.thumb ?? productThumb;
          const actorUserId = n.actorUserId ?? n.actor_user_id ?? n.actor_id ?? n.user_id;
          const isProfileNotification = Boolean(actorUserId);
          const isCommentNotification = n.commentId != null && (
            /comment|reply|mention/i.test(n.notificationType ?? "")
            || /comment|reply|mention/i.test(n.action ?? "")
          );
          const isPostNotification = n.postId !== undefined;
          const isProductLikeNotification = Boolean(n.productId) && (
            /liked your product/i.test(n.action ?? "")
            || n.notificationType === "product_like"
          );

          return (
            <div
              key={n.id}
              className="flex items-start gap-3 border-b border-black/5 px-4 py-4"
            >
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => handleProfileClick(n)}
                  disabled={!actorUserId}
                  aria-label={`View ${n.name} profile`}
                  className="rounded-full disabled:cursor-default"
                >
                  <ProfileAvatar profile={{ avatar: n.avatar, name: n.name }} size="h-12 w-12" className="transition-opacity hover:opacity-80" />
                </button>
                <span className="pointer-events-none absolute left-0 top-8 h-1.5 w-1.5 rounded-full bg-brand" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-1">
                  <button
                    type="button"
                    onClick={() => handleProfileClick(n)}
                    disabled={!actorUserId}
                    className="text-[14px] font-medium text-identity hover:underline disabled:cursor-default disabled:no-underline"
                  >
                    {n.name}
                  </button>
                  <OfficialBadge accountId={actorUserId} />
                  <span className="text-[14px] text-ink/50">{formatRelativeTime(n.createdAt) || n.time}</span>
                </div>
                <div className="mt-0.5 text-[14px] leading-5 text-ink/60">{n.action}</div>
                {n.quote && (
                  <>
                    <button
                      type="button"
                      onClick={() => isCommentNotification && handleViewClick(n)}
                      className={`mt-1 flex max-w-full items-center gap-2.5 text-left ${isCommentNotification ? "cursor-pointer" : "cursor-default"}`}
                    >
                      <span className="h-5 w-[3px] shrink-0 rounded bg-line" />
                      <span className="truncate text-[14px] text-soft">{n.quote}</span>
                    </button>
                    {isCommentNotification && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                        <button
                          type="button"
                          aria-label={likedComments.has(n.id) ? "Unlike comment" : "Like comment"}
                          onClick={() => toggleCommentLike(n)}
                          className={`flex min-h-8 items-center gap-1 px-1 text-[17px] transition-transform active:scale-125 ${likedComments.has(n.id) ? "text-brand" : "text-ink/60"}`}
                        >
                          <span aria-hidden="true">{likedComments.has(n.id) ? "♥" : "♡"}</span>
                          {(commentLikeCounts[n.id] ?? n.commentLikes ?? 0) > 0 && <span>{commentLikeCounts[n.id] ?? n.commentLikes}</span>}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleViewClick(n)}
                          className="min-h-8 px-1 text-ink/60"
                        >
                          Reply
                        </button>
                      </div>
                    )}
                  </>
                )}
                {(isProfileNotification || isPostNotification || n.type === "order") && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium text-brand">
                    {isProfileNotification && (
                      <button
                        type="button"
                        onClick={() => handleProfileClick(n)}
                        className="min-h-8 px-1 text-left"
                      >
                        View Profile
                      </button>
                    )}
                    {isPostNotification && !isProductLikeNotification && (
                      <button
                        type="button"
                        onClick={() => handleViewClick(n)}
                        className="min-h-8 px-1 text-left"
                      >
                        View Post
                      </button>
                    )}
                    {n.type === "order" && (
                      <>
                        <button type="button" onClick={() => handleViewClick(n)} className="min-h-8 px-1 text-left">View Order</button>
                        {n.sellerId && <button type="button" onClick={() => navigate(`/seller/${n.sellerId}`)} className="min-h-8 px-1 text-left">View Store</button>}
                      </>
                    )}
                  </div>
                )}
              </div>
              {thumbnail && (n.type === "product" || n.type === "event" || n.type === "order") && (
                <button
                  type="button"
                  onClick={() => handleViewClick(n)}
                  className="shrink-0"
                  aria-label={`Open ${n.type}`}
                >
                  <img
                    src={thumbnail}
                    alt=""
                    className="h-12 w-12 rounded object-cover"
                  />
                </button>
              )}
            </div>
          );
                })}
                </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
