import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { ActivityCard } from "./BuyerProfile";
import { communityPosts, followingPosts, sellers, messages } from "../data/mockData";
import { useListings } from "../context/ListingContext";
import { getListings } from "../lib/api/listings";
import { isSupabaseConfigured } from "../lib/supabaseClient";
import { useFollow } from "../context/FollowContext";
import { useAuthPrompt } from "../context/AuthPromptContext";
import { useReviews } from "../context/ReviewContext";
import {
  formatEventDate,
  formatEventTime,
  useEvents,
} from "../context/EventContext";
import { usePaymentMethods } from "../context/PaymentMethodsContext";
import { usePosts } from "../context/PostContext";
import OutlineIcon from "../components/OutlineIcon";
import { formatLocation } from "../data/locations";
import { useSellerSettings } from "../context/SellerSettingsContext";
import { useAuth } from "../context/AuthContext";
import { readNavigationState, writeNavigationState } from "../hooks/navigationState";
import { formatListingPrice, groupListingsBySubcategory, isListingActive, isListingOutOfStock, isServiceListing, listingCategoryLabel, serviceStatusFor } from "../utils/listingDisplay";
import ServiceCategoryLabel from "../components/ServiceCategoryLabel";
import SellerProfileShareModal from "../components/SellerProfileShareModal";
import ShareProfileButton from "../components/ShareProfileButton";
import OfficialBadge from "../components/OfficialBadge";
import DistanceLabel from "../components/DistanceLabel";
import { isOfficialAccount } from "../utils/officialAccounts";
import { useReputationSnapshot } from "../hooks/useReputationRead";
import ReputationSummary from "../components/ReputationSummary";
import TrustSafetyActions from "../components/TrustSafetyActions";
import UnavailableAccount from "../components/UnavailableAccount";
import { useBlockedAccount } from "../hooks/useBlockedAccount";
import { useTrustSafety } from "../context/TrustSafetyContext";
import { useResolvedSellerState } from "../hooks/useEntityResolution";
import { contentTimestamp } from "../utils/feedRanking";
import { useEngagement } from "../context/EngagementContext";
import BusinessLinks from "../components/BusinessLinks";

function isCanonicalSellerId(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export default function SellerProfile() {
  const { sellerId } = useParams();
  const navigate = useNavigate();
  const { isFollowing, toggleFollow, getFollowerCount, followedSellers, followsLoaded } = useFollow();
  const { user } = useAuth();
  const { requireAuth } = useAuthPrompt();
  const { sellerRating } = useReviews();
  const { upcomingEvents } = useEvents();
  const { getPaymentMethods } = usePaymentMethods();
  const { posts } = usePosts();
  const { getSellerProfile } = useSellerSettings();
  const { listings } = useListings();
  const [profileListings, setProfileListings] = useState(null);
  const sellerResolution = useResolvedSellerState(sellerId);
  const resolvedSeller = sellerResolution.data;
  const legacySellerEntry = sellers[sellerId];
  const seller = resolvedSeller ?? legacySellerEntry ?? { id: sellerId, name: "Seller" };
  const sellerLoading = sellerResolution.status === "loading" && !legacySellerEntry;
  const sellerNotFound = (sellerResolution.status === "resolved" || sellerResolution.status === "error") && !resolvedSeller && !legacySellerEntry;
  useEffect(() => {
    console.info("[SellerProfile] route parameter", { sellerId });
  }, [sellerId]);
  useEffect(() => {
    if (sellerNotFound) console.warn("[SellerProfile] seller not found", { sellerId, status: sellerResolution.status, error: sellerResolution.error });
  }, [sellerNotFound, sellerId, sellerResolution.status, sellerResolution.error]);
  const profileSellerId = isCanonicalSellerId(resolvedSeller?.id)
    ? resolvedSeller.id
    : isCanonicalSellerId(sellerId) ? sellerId : null;
  const sellerProfile = getSellerProfile(profileSellerId ?? seller.id);
  const blocked = useBlockedAccount(seller.id);
  const { lastBlockedUserId } = useTrustSafety();
  const reputationSnapshot = useReputationSnapshot(seller.id);
  const sellerPaymentMethods = getPaymentMethods(seller.id);
  const sellerOpenedAt = typeof sellerProfile.storeOpenedAt === "number" ? sellerProfile.storeOpenedAt : Date.parse(sellerProfile.storeOpenedAt ?? "");
  const createdBySeller = (item) => {
    const createdAt = typeof item.createdAt === "number" ? item.createdAt : Date.parse(item.createdAt);
    return !Number.isNaN(createdAt) && (!Number.isFinite(sellerOpenedAt) || createdAt >= sellerOpenedAt);
  };
  const sellerEvents = upcomingEvents(seller.id).filter(createdBySeller);
  const sellerRatingData = sellerRating(seller.id);
  const { average, count } = sellerRatingData;
  useEffect(() => {
    let cancelled = false;
    const viewedSellerId = seller.id;
    setProfileListings(null);
    if (!viewedSellerId || !isSupabaseConfigured) return () => { cancelled = true; };
    getListings({ sellerId: viewedSellerId })
      .then((nextListings) => {
        if (cancelled) return;
        setProfileListings(nextListings);
      })
      .catch((error) => {
        if (!cancelled) console.error("Unable to load seller profile listings", { profileId: sellerId, sellerId: viewedSellerId, error });
      });
    return () => { cancelled = true; };
  }, [seller.id, sellerId]);
  const sellerProducts = (profileListings ?? listings).filter((p) => String(p.sellerId ?? p.seller_id ?? "") === String(seller.id) || p.shop === sellerProfile.name || p.shop === seller.name);
  useEffect(() => {
    if (!followsLoaded) return;
  }, [followedSellers, followsLoaded, getFollowerCount, isFollowing, profileSellerId, sellerId, user?.id]);

  useEffect(() => {
    const followerCount = profileSellerId ? getFollowerCount(profileSellerId) : 0;
  }, [followedSellers, getFollowerCount, isFollowing, profileSellerId, resolvedSeller, seller.id, sellerId, user?.id]);
  const sellerPosts = [...followingPosts, ...communityPosts, ...posts].filter(
    (post, index, allPosts) =>
      String(post.sellerId) === String(seller.id) && createdBySeller(post) && allPosts.findIndex((item) => item.id === post.id) === index,
  ).sort((first, second) => contentTimestamp(second) - contentTimestamp(first));
  const savedProfileState = readNavigationState(`seller-profile-${seller.id}`, { activeTab: 0, scrollTop: 0, tabScrollLeft: 0 });
  const [activeTab, setActiveTab] = useState(savedProfileState.activeTab);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const pageScrollRef = useRef(null);
  const contentRef = useRef(null);

  useEffect(() => {
    if (pageScrollRef.current) pageScrollRef.current.scrollTop = savedProfileState.scrollTop;
    if (contentRef.current) contentRef.current.scrollLeft = savedProfileState.tabScrollLeft;
    const saveState = () => writeNavigationState(`seller-profile-${seller.id}`, { activeTab, scrollTop: pageScrollRef.current?.scrollTop ?? 0, tabScrollLeft: contentRef.current?.scrollLeft ?? 0 });
    const pageScroll = pageScrollRef.current;
    const tabScroll = contentRef.current;
    pageScroll?.addEventListener("scroll", saveState, { passive: true });
    tabScroll?.addEventListener("scroll", saveState, { passive: true });
    return () => {
      saveState();
      pageScroll?.removeEventListener("scroll", saveState);
      tabScroll?.removeEventListener("scroll", saveState);
    };
  }, [activeTab, seller.id]);

  if (sellerLoading) {
    return (
      <MobileScreenLayout>
        <Header onBack={() => navigate(-1)} />
        <div className="flex flex-1 items-center justify-center">
          <p className="text-[14px] text-soft">Loading profile…</p>
        </div>
      </MobileScreenLayout>
    );
  }

  if (sellerNotFound) {
    return (
      <MobileScreenLayout>
        <Header onBack={() => navigate(-1)} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[18px] font-semibold">Seller Not Found</p>
          <p className="text-[13px] text-soft">This seller profile isn&apos;t available. The link may be incorrect or the account may no longer exist.</p>
          <button type="button" onClick={() => navigate("/")} className="mt-2 rounded-lg bg-brand px-5 py-2.5 text-[14px] font-medium text-white">Back to Home</button>
        </div>
      </MobileScreenLayout>
    );
  }

  if (blocked) return <UnavailableAccount onBack={() => navigate(-1)} message={String(lastBlockedUserId) === String(seller.id) ? "Account blocked successfully." : undefined} />;

  const tabs = ["Listings", "Posts", "Events"];

  const handleTabChange = (index) => {
    setActiveTab(index);
    writeNavigationState(`seller-profile-${seller.id}`, { activeTab: index, scrollTop: pageScrollRef.current?.scrollTop ?? 0, tabScrollLeft: index * (contentRef.current?.clientWidth ?? 0) });
    contentRef.current?.scrollTo({
      left: index * contentRef.current.clientWidth,
      behavior: "smooth",
    });
  };

  const handleContentScroll = (event) => {
    const index = Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth);
    if (index !== activeTab) {
      setActiveTab(index);
      writeNavigationState(`seller-profile-${seller.id}`, { activeTab: index, scrollTop: pageScrollRef.current?.scrollTop ?? 0, tabScrollLeft: event.currentTarget.scrollLeft });
    }
  };

  const handleMessageClick = () => {
    if (!requireAuth(null, "message sellers")) return;
    // Check if conversation already exists with this seller
    const existingConversation = messages.find((m) => m.sellerId === sellerId);
    
    if (existingConversation) {
      // Open existing conversation
      navigate(`/messages/${existingConversation.id}`);
    } else {
      // Create new conversation and navigate to it
      // Use the seller ID until a conversation is persisted.
      navigate(`/messages/${sellerId}`);
    }
  };

  return (
    <MobileScreenLayout>
      <Header onBack={() => navigate(-1)} shareButton={<ShareProfileButton onClick={() => setIsShareModalOpen(true)} />} right={<TrustSafetyActions contentType="user" contentId={seller.id} reportedUserId={seller.id} blockUserId={seller.id} compact />} />
      <div ref={pageScrollRef} className="overflow-y-auto flex-1 no-scrollbar">
        {sellerProfile.vacationMode && <div className="mx-4 mt-4 mb-4 rounded-lg border border-[#F5A623] bg-warning-soft p-3"><div className="text-[14px] font-semibold text-[#8A4B08]">🟠 Store Temporarily Closed</div><p className="mt-1 whitespace-pre-wrap text-[13px] text-[#8A4B08]">{sellerProfile.vacationMessage || "This seller is currently not accepting orders."}</p>{sellerProfile.returnDate && <p className="mt-1 text-[12px] text-[#8A4B08]">Returning {new Date(`${sellerProfile.returnDate}T00:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p>}</div>}
        {/* Banner */}
        <div className="h-[136px] relative">
          <img
            src={sellerProfile.banner}
            alt={`${sellerProfile.name} banner`}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Profile Info */}
        <div className="px-4 -mt-8 relative z-10">
          <div className="bg-surface rounded-lg p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <img
                src={sellerProfile.avatar}
                alt={sellerProfile.name}
                className="w-16 h-16 rounded-full object-cover border-2 border-white shadow"
              />
              <div className="flex-1">
                <h1 className="flex items-center gap-1.5 text-[20px] font-semibold">{sellerProfile.name}<OfficialBadge accountId={seller?.id ?? sellerProfile.id} /></h1>

                {!isOfficialAccount(sellerProfile) && (
                  <>
                    <p className="mt-0.5 flex items-center gap-1 text-[13px] text-soft"><OutlineIcon name="location" size={14} />{formatLocation(sellerProfile)}</p>
                    <DistanceLabel content={sellerProfile} accountId={seller.id} />
                  </>
                )}
                <FulfillmentAvailability methods={sellerPaymentMethods.fulfillmentMethods} />
              </div>
            </div>

            <p className="whitespace-pre-wrap text-[14px] mt-3 leading-[140%]">{sellerProfile.description}</p>
            <BusinessLinks profile={sellerProfile} className="mt-3" />
            <PaymentMethodsList paymentSettings={sellerPaymentMethods} />

            <ReputationSummary snapshot={reputationSnapshot} audience="seller" sellerId={seller.id} foundingMember={sellerProfile.foundingMember} memberSince={sellerProfile.createdAt} storeCreatedAt={sellerProfile.storeOpenedAt} includeFoundingMember={false} runtimeDiagnostic className="mt-3" />

            {/* Rating */}
            <div className="flex items-center gap-2 mt-3">
              <div className="flex items-center gap-1">
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
                  <path
                    d="M10 1.67 12.58 6.88l5.75.84-4.16 4.06.98 5.73L10 14.81l-5.15 2.71.98-5.73L1.67 7.73l5.75-.84L10 1.67Z"
                    fill="#FFC107"
                    stroke="#FFC107"
                    strokeWidth="1"
                  />
                </svg>
                <span className="text-[14px] font-semibold">{average}</span>
              </div>
              <button type="button" onClick={() => navigate("/my-shop/reviews")} className="text-[14px] text-soft hover:text-brand">({count} reviews)</button>
              <span className="text-[14px] text-soft">•</span>
              <span className="flex items-center gap-1 text-[14px] text-soft"><OutlineIcon name="users" size={14} />{getFollowerCount(profileSellerId)} followers</span>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => {
                  if (profileSellerId) toggleFollow(profileSellerId);
                }}
                disabled={!profileSellerId}
                className={`flex-1 py-2.5 rounded-lg text-[14px] font-medium ${
                  isFollowing(profileSellerId)
                    ? "bg-brand text-white"
                    : "bg-brand text-white"
                }`}
              >
                {isFollowing(profileSellerId) ? "Following" : "Follow Store"}
              </button>
              <button 
                onClick={handleMessageClick}
                className="flex-1 border border-brand text-brand py-2.5 rounded-lg text-[14px] font-medium"
              >
                Message
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <div className="sticky top-0 z-20 border-y border-line bg-surface">
            <div className="flex">
              {tabs.map((tab, index) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => handleTabChange(index)}
                  className={`relative flex-1 py-3 text-[14px] font-semibold ${
                    activeTab === index ? "text-brand" : "text-ink/40"
                  }`}
                >
                  {tab}
                  {activeTab === index && (
                    <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-brand" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full max-w-full overflow-hidden">
            <div
              ref={contentRef}
              onScroll={handleContentScroll}
              className="flex w-full max-w-full snap-x snap-mandatory overflow-x-auto no-scrollbar"
            >
            <ListingsTab sellerId={seller.id} products={sellerProducts} navigate={navigate} />
            <PostsTab posts={sellerPosts} navigate={navigate} />
            <EventsTab events={sellerEvents} navigate={navigate} profile={sellerProfile} />
            </div>
          </div>
        </div>
      </div>
      {isShareModalOpen && <SellerProfileShareModal seller={seller} profile={sellerProfile} onClose={() => setIsShareModalOpen(false)} />}
    </MobileScreenLayout>
  );
}

function FulfillmentAvailability({ methods }) {
  const pickup = methods.includes("pickup");
  const delivery = methods.includes("delivery");
  const label = pickup && delivery ? "Pickup & Local Delivery" : pickup ? "Pickup Only" : "Delivery Only";
  return <p className="mt-1 flex items-center gap-1 text-[14px] text-ink"><span className="text-brand"><OutlineIcon name={delivery && !pickup ? "sales" : "home"} size={16} /></span> {label}</p>;
}

function PaymentMethodsList({ paymentSettings }) {
  const { methods } = paymentSettings;
  return (
    <div className="mt-3 rounded-lg bg-brand-soft p-3">
      <div className="text-[12px] font-medium text-soft">Accepted Payment Methods</div>
      {methods.includes("cash") && <div className="mt-1 text-[13px] text-body">Cash · Pay at pickup</div>}
      {methods.includes("etransfer") && <div className="mt-1 text-[13px] text-body">E-Transfer Available</div>}
      {methods.includes("creditdebit") && <div className="mt-1 text-[13px] text-body">Credit / Debit Accepted</div>}
    </div>
  );
}

function TabPanel({ children }) {
  return <div className="box-border w-full min-w-full max-w-full shrink-0 snap-start px-4 py-4">{children}</div>;
}

function EmptyTab({ children }) {
  return <div className="py-10 text-center text-[14px] text-soft">{children}</div>;
}

function groupListingsByCategory(products) {
  const groups = new Map();
  products.forEach((product) => {
    const category = listingCategoryLabel(product);
    groups.set(category, [...(groups.get(category) ?? []), product]);
  });
  return [...groups.entries()];
}

function ListingsTab({ sellerId, products, navigate }) {
  const activeProducts = products.filter(isListingActive);
  const outOfStockProducts = products.filter(isListingOutOfStock);
  const unavailableServices = products.filter((product) => isServiceListing(product) && serviceStatusFor(product) === "Temporarily Not Accepting New Clients");
  const categoryGroups = groupListingsByCategory(activeProducts);

  return (
    <TabPanel>
      {categoryGroups.length === 0 ? <EmptyTab>No active listings</EmptyTab> : categoryGroups.map(([category, categoryProducts]) => (
        <ListingSection key={category} title={category} count={categoryProducts.length} products={categoryProducts} navigate={navigate} onCategory={() => navigate(`/seller/${encodeURIComponent(sellerId)}/category/${encodeURIComponent(category)}`)} />
      ))}
      {unavailableServices.length > 0 && <ListingSection title="Unavailable Services" count={unavailableServices.length} products={unavailableServices} navigate={navigate} onCategory={() => navigate(`/seller/${encodeURIComponent(sellerId)}/category/Unavailable%20Services`)} />}
      {outOfStockProducts.length > 0 && (
        <section className="mt-6 border-t border-black/5 pt-4">
          <button type="button" onClick={() => navigate(`/seller/${encodeURIComponent(sellerId)}/category/Out%20of%20Stock`)} className="mb-3 flex w-full items-center justify-between text-left"><h2 className="text-[16px] font-semibold">Out of Stock ({outOfStockProducts.length})</h2><span aria-hidden="true" className="text-[20px] text-soft">›</span></button>
          <div className="grid w-full min-w-0 grid-cols-2 gap-3">
            {outOfStockProducts.map((product) => (
              <button key={product.id} type="button" onClick={() => navigate(`/product/${product.id}`)} className="rounded-lg border border-line p-3 text-left">
                <div className="relative">
                  <img src={product.image} alt={product.name} className="aspect-square w-full rounded-lg object-cover" />
                  <span className="absolute left-2 top-2 rounded-full bg-soft px-2 py-0.5 text-[10px] font-semibold uppercase text-white">Sold Out</span>
                </div>
                <ServiceCategoryLabel listing={product} className="mt-2 block" />
                <span className="mt-1 block text-[14px] font-medium">{product.name}</span>
                <span className="mt-0.5 block text-[16px] font-semibold text-price">{formatListingPrice(product)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </TabPanel>
  );
}

function ListingSection({ title, count, products, navigate, onCategory }) {
  const { subcategories, ungrouped } = groupListingsBySubcategory(products);
  const renderGrid = (items) => (
    <div className="grid w-full min-w-0 grid-cols-2 gap-3">
      {items.map((product) => {
        return (
          <button key={product.id} type="button" onClick={() => navigate(`/product/${product.id}`)} className="text-left">
            <div className="relative">
              <img src={product.image} alt={product.name} className="aspect-square w-full rounded-lg object-cover" />
            </div>
            <ServiceCategoryLabel listing={product} className="mt-2 block" />
            <span className="mt-1 block text-[14px] font-medium">{product.name}</span>
            <span className="mt-0.5 block text-[16px] font-semibold text-price">{formatListingPrice(product)}</span>
          </button>
        );
      })}
    </div>
  );
  return (
    <section>
      <button type="button" onClick={onCategory} className="mb-3 flex w-full items-center justify-between text-left">
        <h2 className="text-[16px] font-semibold">{title} ({count})</h2>
        <span aria-hidden="true" className="text-[20px] text-soft">›</span>
      </button>
      {products.length === 0 ? (
        <EmptyTab>No active listings</EmptyTab>
      ) : (
        <>
          {subcategories.map((group) => (
            <div key={group.name} className="mb-4 last:mb-0">
              <h3 className="mb-2 text-[14px] font-semibold text-body">{group.name} ({group.products.length})</h3>
              {renderGrid(group.products)}
            </div>
          ))}
          {renderGrid(ungrouped)}
        </>
      )}
    </section>
  );
}

function getPostMedia(post) {
  const media = post.media?.length
    ? post.media.map((item) => typeof item === "string" ? item : item.url).filter(Boolean)
    : post.images?.length ? post.images.filter(Boolean) : post.image ? [post.image] : [];
  const images = media.filter((url) => /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i.test(url) || url.startsWith("data:image/"));
  return images.length ? images : media;
}

function PostsTab({ posts, navigate }) {
  const { getPostEngagement } = useEngagement();
  const postItems = posts.map((post) => ({ post, media: getPostMedia(post) }));
  return (
    <TabPanel>
      {postItems.length === 0 ? <EmptyTab>No posts yet</EmptyTab> : (
        <div className="grid w-full min-w-0 grid-cols-3 gap-1">
          {postItems.map(({ post, media }) => {
            const engagement = getPostEngagement(post);
            return (
              <button key={post.id} type="button" onClick={() => navigate(`/post/${post.id}`)} className="group relative aspect-square overflow-hidden rounded-sm bg-subtle text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2">
                {media.length > 0 ? (
                  <img src={media[0]} alt={post.body || post.name || "Post"} className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105 group-active:scale-105" loading="lazy" />
                ) : (
                  <div className="flex h-full w-full flex-col justify-between bg-brand-soft p-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-brand">Text post</span>
                    <p className="line-clamp-3 text-[11px] leading-snug text-body">{post.body || post.name || "Community update"}</p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1.5 pt-6 text-[10px] font-medium text-white">
                  <span>❤️ {engagement.likes}</span>
                  <span>💬 {engagement.comments}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </TabPanel>
  );
}

function EventsTab({ events, navigate, profile }) {
  return (
    <TabPanel>
      {events.length === 0 ? (
        <EmptyTab>No upcoming events</EmptyTab>
      ) : (
        <div className="flex w-full min-w-0 flex-col gap-4">
          {events.map((event) => (
            <ActivityCard
              key={event.id}
              activity={{
                id: event.id,
                type: "event",
                label: event.title,
                timestamp: `${formatEventDate(event.date)} · ${formatEventTime(event.startTime)} · ${formatLocation(event)}`,
                event,
              }}
              navigate={navigate}
              profile={profile}
            />
          ))}
        </div>
      )}
    </TabPanel>
  );
}
