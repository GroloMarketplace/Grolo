import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import Sidebar from "../components/Sidebar";
import ProfileSwitcher from "../components/ProfileSwitcher";
import { useSidebar } from "../hooks/useSidebar";
import { useListings } from "../context/ListingContext";
import { getListings } from "../lib/api/listings";
import { isSupabaseConfigured } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import SellerListingCard from "../components/SellerListingCard";
import { useOrders } from "../context/OrderContext";
import { formatEventDate, formatEventTime, useEvents } from "../context/EventContext";
import { useFollow } from "../context/FollowContext";
import { usePaymentMethods } from "../context/PaymentMethodsContext";
import OutlineIcon from "../components/OutlineIcon";
import { useSellerSettings } from "../context/SellerSettingsContext";
import { useProfileMode } from "../context/ProfileModeContext";
import { usePosts } from "../context/PostContext";
import { useEngagement } from "../context/EngagementContext";
import { useReviews } from "../context/ReviewContext";
import SellerProfileShareModal from "../components/SellerProfileShareModal";
import ShareProfileButton from "../components/ShareProfileButton";
import OfficialBadge from "../components/OfficialBadge";
import { isOfficialAccount } from "../utils/officialAccounts";
import ConfirmationModal from "../components/ConfirmationModal";
import { useReputationSnapshot } from "../hooks/useReputationRead";
import { groupListingsBySubcategory, isListingActive, isListingOutOfStock, isServiceListing, listingCategoryLabel, serviceStatusFor } from "../utils/listingDisplay";
import ReputationSummary from "../components/ReputationSummary";
import LocationAutocomplete from "../components/LocationAutocomplete";
import { formatLocation, friendlyLocation } from "../data/locations";
import { SaveButton, SaveToast, useSaveFeedback } from "../components/SaveFeedback";
import { contentTimestamp } from "../utils/feedRanking";
import BusinessLinks from "../components/BusinessLinks";

export default function ShopHome() {
  const { isSidebarOpen, openSidebar, closeSidebar } = useSidebar();
  const routeLocation = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (routeLocation.state?.openSellerMenu) {
      openSidebar();
      navigate(routeLocation.pathname, { replace: true, state: null });
    }
  }, [routeLocation, openSidebar, navigate]);
  const { user } = useAuth();
  const seller = { id: user?.id ?? "current-user" };
  const { storeOpenedAt } = useProfileMode();
  const { getSellerProfile, updateSellerProfile } = useSellerSettings();
  const sellerProfile = getSellerProfile(seller.id);
  const profileSellerId = sellerProfile.id ?? seller.id;
  const officialAccount = isOfficialAccount(sellerProfile);
  const { listings, archivedListings, removeListing, permanentlyDeleteListing } = useListings();
  useEffect(() => {
    let cancelled = false;
    const currentSellerId = user?.id ?? seller.id;
    setProfileListings(null);
    if (!currentSellerId || !isSupabaseConfigured) return () => { cancelled = true; };
    getListings({ sellerId: currentSellerId, includeArchived: true })
      .then((nextListings) => {
        if (cancelled) return;
        const activeListings = nextListings.filter((listing) => ["active", "published"].includes(String(listing.status ?? "").toLowerCase()));
        setProfileListings(activeListings);
      })
      .catch((error) => {
        if (!cancelled) console.error("Unable to load seller dashboard listings", { currentUserId: user?.id ?? null, sellerId: currentSellerId, error });
      });
    return () => { cancelled = true; };
  }, [seller.id, user?.id]);
  const [profileListings, setProfileListings] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [deleteRequest, setDeleteRequest] = useState(null);
  const [toastMessage, setToastMessage] = useState("");
  const { status: saveStatus, errorMessage: saveError, lastSavedAt, runSave } = useSaveFeedback();
  const [storeName, setStoreName] = useState(sellerProfile.name);
  const [location, setLocation] = useState(sellerProfile.location);
  const [locationDetails, setLocationDetails] = useState(sellerProfile.neighborhood || sellerProfile.city || sellerProfile.location ? { location: sellerProfile.location, neighborhood: sellerProfile.neighborhood, city: sellerProfile.city, province: sellerProfile.province, country: sellerProfile.country, postalCode: sellerProfile.postalCode, latitude: sellerProfile.latitude, longitude: sellerProfile.longitude } : null);
  const [description, setDescription] = useState(sellerProfile.description);
  
  const { getPaymentMethods, updatePaymentMethods, updateFulfillment } = usePaymentMethods();
  const [paymentMethods, setPaymentMethods] = useState(() => getPaymentMethods(seller.id).methods);
  const [fulfillmentMethods, setFulfillmentMethods] = useState(() => getPaymentMethods(seller.id).fulfillmentMethods);
  const [deliveryFee, setDeliveryFee] = useState(() => getPaymentMethods(seller.id).deliveryFee);
  const [deliveryRadius, setDeliveryRadius] = useState(() => getPaymentMethods(seller.id).deliveryRadius);
  const [pickupLocation, setPickupLocation] = useState(() => getPaymentMethods(seller.id).pickupLocation);
  const [pickupNotes, setPickupNotes] = useState(() => getPaymentMethods(seller.id).pickupNotes);
  const { sellerOrders, markSellerOrdersSeen } = useOrders();
  const { upcomingEvents, removeEvent } = useEvents();

  useEffect(() => {
    markSellerOrdersSeen(seller.id);
  }, [markSellerOrdersSeen, seller.id]);
  const { posts } = usePosts();
  const { getPostEngagement } = useEngagement();
  const { sellerRating } = useReviews();
  const { getFollowerCount } = useFollow();
  const reputationSnapshot = useReputationSnapshot(user?.id ?? "current-user");
  const createdBySeller = useCallback((item) => {
    const createdAt = typeof item.createdAt === "number" ? item.createdAt : Date.parse(item.createdAt);
    return !Number.isNaN(createdAt) && createdAt >= storeOpenedAt;
  }, [storeOpenedAt]);
  const sellerOrderRows = useMemo(
    () => sellerOrders(seller.id),
    [seller.id, sellerOrders],
  );
  const storeOrders = useMemo(
    () => sellerOrderRows.filter(createdBySeller),
    [createdBySeller, sellerOrderRows],
  );
  const sellerProducts = (profileListings ?? listings).filter((p) => String(p.sellerId ?? p.seller_id ?? "") === String(seller.id ?? "") || p.shop === sellerProfile.name);

  const orderCounts = [
    { label: "New", count: storeOrders.filter((o) => ["New", "Seller Notified", "Order Placed"].includes(o.status)).length },
    { label: "Preparing", count: storeOrders.filter((o) => ["In Progress", "Preparing"].includes(o.status)).length },
    { label: "Ready", count: storeOrders.filter((o) => o.status === "Ready for Pickup").length },
  ];
  const activeSellerProducts = sellerProducts.filter(isListingActive);
  const outOfStockSellerProducts = sellerProducts.filter(isListingOutOfStock);
  const unavailableServiceProducts = sellerProducts.filter((product) => isServiceListing(product) && serviceStatusFor(product) === "Temporarily Not Accepting New Clients");
  const lowStockSellerProducts = sellerProducts.filter((product) => !isServiceListing(product) && !isListingOutOfStock(product) && Number(product.quantityAvailable) <= 5);
  const sellerPosts = posts
    .filter((post) => post.sellerId === seller.id && createdBySeller(post))
    .sort((first, second) => contentTimestamp(second) - contentTimestamp(first));
  const [managedPosts, setManagedPosts] = useState(sellerPosts);
  // Events are read straight from EventContext (which persists to localStorage)
  // rather than kept in local component state, so edits/deletes made through
  // the native Event Editor and elsewhere are always reflected immediately.
  const sellerEvents = upcomingEvents(seller.id).filter(createdBySeller);
  const [activeTab, setActiveTab] = useState(0);
  const contentRef = useRef(null);

  useEffect(() => {
    if (routeLocation.state?.activeTab === "Listings") setActiveTab(0);
    if (routeLocation.state?.activeTab === "Events") setActiveTab(2);
    if (routeLocation.state?.eventUpdated) showToast("Event Updated — Your event has been successfully updated.");
  }, [routeLocation.state?.activeTab, routeLocation.state?.eventUpdated]);
  const tabs = ["Listings", "Posts", "Events"];
  const localSellerRating = sellerRating(seller.id);

  const showToast = (message) => {
    setToastMessage(message);
    window.setTimeout(() => setToastMessage(""), 2400);
  };

  const handleDeleteListing = async (productId) => {
    try {
      const result = await removeListing(productId);
      showToast(result?.archived ? "Listing archived" : "Listing deleted");
    } catch (error) {
      showToast(error.message || "Unable to delete listing");
    }
  };

  const handleRestoreListing = (productId) => {
    navigate(`/edit-listing/${productId}`);
  };

  const handlePermanentDeleteListing = async (productId) => {
    try {
      await permanentlyDeleteListing(productId);
      showToast("Listing permanently deleted");
    } catch (error) {
      showToast(error.message || "Unable to permanently delete listing");
    }
  };

  const handleEditStore = () => {
    setIsEditing(true);
  };

  const handleSaveStore = () => runSave(async () => {
    await updateSellerProfile(seller.id, { name: storeName, pickupLocation, location: formatLocation(locationDetails) || location, neighborhood: locationDetails?.neighborhood, city: locationDetails?.city, province: locationDetails?.province, country: locationDetails?.country, postalCode: locationDetails?.postalCode, latitude: locationDetails?.latitude, longitude: locationDetails?.longitude, description });
    updatePaymentMethods(seller.id, paymentMethods);
    updateFulfillment(seller.id, fulfillmentMethods, deliveryFee, deliveryRadius, pickupLocation, pickupNotes);
    setIsEditing(false);
  });

  const handleCancelEdit = () => {
    const settings = getPaymentMethods(seller.id);
    setPaymentMethods(settings.methods);
    setFulfillmentMethods(settings.fulfillmentMethods);
    setDeliveryFee(settings.deliveryFee);
    setDeliveryRadius(settings.deliveryRadius);
    setPickupLocation(settings.pickupLocation);
    setPickupNotes(settings.pickupNotes);
    setIsEditing(false);
  };

  const handleCreatePost = () => {
    navigate("/create-post");
  };

  const handleTabChange = (index) => {
    setActiveTab(index);
    contentRef.current?.scrollTo({
      left: index * contentRef.current.clientWidth,
      behavior: "smooth",
    });
  };

  const handleContentScroll = (event) => {
    const index = Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth);
    if (index !== activeTab) setActiveTab(index);
  };

  const handleEditPost = (post) => {
    const body = window.prompt("Edit post", post.body);
    if (body?.trim()) {
      setManagedPosts((current) => current.map((item) => item.id === post.id ? { ...item, body: body.trim() } : item));
    }
  };

  const handleDeletePost = (postId) => {
    setDeleteRequest({ type: "post", id: postId });
  };

  const handleEditEvent = (event) => {
    navigate(`/edit-event/${event.id}`);
  };

  const handleDeleteEvent = (eventId) => {
    setDeleteRequest({ type: "event", id: eventId });
  };

  const confirmDelete = () => {
    if (deleteRequest?.type === "post") {
      setManagedPosts((current) => current.filter((post) => post.id !== deleteRequest.id));
      showToast("Post deleted");
    }
    if (deleteRequest?.type === "event") {
      removeEvent(deleteRequest.id);
      showToast("Event deleted");
    }
    setDeleteRequest(null);
  };

  return (
    <>
      <MobileScreenLayout>
        <div className="flex flex-col min-h-full">
          <Header
            titleContent={<ProfileSwitcher />}
            onMenu={openSidebar}
            shareButton={<ShareProfileButton onClick={() => setIsShareModalOpen(true)} />}
          />
          <div className="overflow-y-auto flex-1 no-scrollbar">
            {/* Banner */}
            <div className="h-[136px] relative">
              <img
                src={sellerProfile.banner}
                alt={`${storeName} banner`}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Profile Info */}
            <div className="px-4 -mt-8 relative z-10">
              <div className="bg-surface rounded-lg p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <img
                    src={sellerProfile.avatar}
                    alt={storeName}
                    className="w-16 h-16 rounded-full object-cover border-2 border-white shadow"
                  />
                  <div className="flex-1">
                    {isEditing ? (
                      <input
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        className="text-[20px] font-semibold w-full outline-none border-b border-line pb-1"
                      />
                    ) : (
                      <h1 className="flex items-center gap-1.5 text-[20px] font-semibold">{storeName}<OfficialBadge accountId={seller?.id ?? user?.id} /></h1>
                    )}

                    {isEditing ? (
                      <LocationAutocomplete label="Store location" value={location} location={locationDetails} onChange={(value) => { setLocationDetails(value); setLocation(friendlyLocation(value)); }} placeholder="Search neighborhood, city, or postal code" />
                    ) : !officialAccount && (
                      <p className="flex items-center gap-1 text-[13px] text-soft"><OutlineIcon name="location" size={14} />{formatLocation(locationDetails) || location}</p>
                    )}
                    <FulfillmentType methods={fulfillmentMethods} />
                  </div>
                </div>

                {isEditing ? (
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="text-[14px] mt-3 leading-[140%] w-full outline-none border border-line rounded-lg p-2 resize-none"
                    rows={3}
                  />
                ) : (
                  <p className="whitespace-pre-wrap text-[14px] mt-3 leading-[140%]">{description}</p>
                )}

                {isEditing && (
                  <div className="mt-4 rounded-lg border border-line p-3">
                    <div className="mb-2 text-[14px] font-medium">Accepted Payment Methods</div>
                    {[{ id: "cash", label: "Cash" }, { id: "etransfer", label: "E-Transfer" }, { id: "creditdebit", label: "Credit / Debit" }].map((method) => (
                      <label key={method.id} className="flex items-center gap-3 py-1.5 text-[14px]">
                        <input
                          type="checkbox"
                          checked={paymentMethods.includes(method.id)}
                          onChange={() => setPaymentMethods((current) => current.includes(method.id) ? current.filter((item) => item !== method.id) : [...current, method.id])}
                          className="h-4 w-4 accent-brand"
                        />
                        {method.label}
                      </label>
                    ))}
                    <div className="mt-3 border-t border-line pt-3">
                      <div className="mb-2 text-[14px] font-medium">Fulfillment Preferences</div>
                      {[{ id: "pickup", label: "Pickup" }, { id: "delivery", label: "Delivery" }].map((method) => (
                        <label key={method.id} className="flex items-center gap-3 py-1.5 text-[14px]">
                          <input
                            type="checkbox"
                            checked={fulfillmentMethods.includes(method.id)}
                            onChange={() => setFulfillmentMethods((current) => current.includes(method.id) ? (current.length === 1 ? current : current.filter((item) => item !== method.id)) : [...current, method.id])}
                            className="h-4 w-4 accent-brand"
                          />
                          {method.label}
                        </label>
                      ))}
                      {fulfillmentMethods.includes("delivery") && (
                        <div className="mt-2 flex gap-2">
                          <label className="flex-1 text-[12px] text-soft">Delivery fee<input type="number" min="0" step="0.01" value={deliveryFee} onChange={(event) => setDeliveryFee(event.target.value)} className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-[14px] text-ink outline-none focus:border-brand" /></label>
                          <label className="flex-1 text-[12px] text-soft">Radius (km)<input type="number" min="0" value={deliveryRadius} onChange={(event) => setDeliveryRadius(event.target.value)} className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-[14px] text-ink outline-none focus:border-brand" /></label>
                        </div>
                      )}
                      {fulfillmentMethods.includes("pickup") && (
                        <div className="mt-2 flex flex-col gap-2">
                          <label className="text-[12px] text-soft">Pickup Location<input value={pickupLocation} onChange={(event) => setPickupLocation(event.target.value)} className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-[14px] text-ink outline-none focus:border-brand" /></label>
                          <label className="text-[12px] text-soft">Pickup Notes<input value={pickupNotes} onChange={(event) => setPickupNotes(event.target.value)} placeholder="Optional pickup instructions" className="mt-1 w-full rounded-lg border border-line px-2 py-2 text-[14px] text-ink outline-none focus:border-brand" /></label>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {!isEditing && <BusinessLinks profile={sellerProfile} className="mt-3" />}

                {!isEditing && <PaymentMethodsList methods={getPaymentMethods(seller.id).methods} />}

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
                    <span className="text-[14px] font-semibold">{localSellerRating.average}</span>
                  </div>
                  <button
                    onClick={() => navigate("/my-shop/reviews")}
                    className="text-[14px] text-soft hover:text-brand"
                  >
                    ({localSellerRating.count} reviews)
                  </button>
                  <span className="text-[14px] text-soft">•</span>
                  <span className="text-[14px] text-soft">{getFollowerCount(profileSellerId)} followers</span>
                </div>

                {/* Action Buttons */}
                {isEditing ? (
                  <div className="flex gap-2 mt-4">
                    <SaveButton
                      status={saveStatus}
                      onClick={handleSaveStore}
                      className="flex-1 bg-brand text-white py-2.5 rounded-lg text-[14px] font-medium"
                    />
                    <button
                      onClick={handleCancelEdit}
                      className="flex-1 border border-line-strong text-ink py-2.5 rounded-lg text-[14px] font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 flex justify-center">
                    <button
                      onClick={handleEditStore}
                      className="w-full max-w-[220px] rounded-lg bg-brand py-2.5 text-[14px] font-medium text-white"
                    >
                      Edit Store
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Incoming Orders */}
            <div className="mt-4 px-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[18px] font-semibold">Incoming Orders</h2>
                <button
                  onClick={() => navigate("/my-shop/orders")}
                  className="text-[14px] text-brand font-medium"
                >
                  Manage Orders
                </button>
              </div>
              <div className="flex gap-2">
                {orderCounts.map((item) => (
                  <button
                    key={item.label}
                    onClick={() => navigate("/my-shop/orders")}
                    className="flex-1 rounded-lg border border-line py-3 flex flex-col items-center gap-1"
                  >
                    <span className="text-[20px] font-semibold text-identity">
                      {item.count}
                    </span>
                    <span className="text-[12px] text-soft">{item.label}</span>
                  </button>
                ))}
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
                      {activeTab === index && <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-brand" />}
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
                <ShopListingsTab sellerId={seller.id} products={activeSellerProducts} lowStockProducts={lowStockSellerProducts} outOfStockProducts={outOfStockSellerProducts} unavailableServiceProducts={unavailableServiceProducts} archivedProducts={archivedListings.filter((product) => String(product.sellerId ?? "") === String(seller.id ?? ""))} hasOrderHistory={(product) => storeOrders.some((order) => order.productId === product.id || order.orderItems?.some((item) => item.productId === product.id || item.listingId === product.databaseId))} navigate={navigate} onDelete={handleDeleteListing} onRestore={handleRestoreListing} onPermanentDelete={handlePermanentDeleteListing} />
                <ShopPostsTab posts={managedPosts} getPostEngagement={getPostEngagement} navigate={navigate} onEdit={handleEditPost} onDelete={handleDeletePost} onCreate={handleCreatePost} />
                <ShopEventsTab events={sellerEvents} navigate={navigate} onEdit={handleEditEvent} onDelete={handleDeleteEvent} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </MobileScreenLayout>
      <Sidebar isOpen={isSidebarOpen} onClose={closeSidebar} />
      {isShareModalOpen && <SellerProfileShareModal seller={seller} profile={{ ...sellerProfile, name: storeName, description }} onClose={() => setIsShareModalOpen(false)} />}
      {deleteRequest && <ConfirmationModal title={`Delete ${deleteRequest.type === "post" ? "Post" : "Event"}?`} message={`Are you sure you want to delete this ${deleteRequest.type}? This action cannot be undone.`} confirmLabel={`Delete ${deleteRequest.type === "post" ? "Post" : "Event"}`} onCancel={() => setDeleteRequest(null)} onConfirm={confirmDelete} />}
      {toastMessage && <div role="status" className="fixed bottom-6 left-1/2 z-[110] -translate-x-1/2 rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-white shadow-lg">{toastMessage}</div>}
      <SaveToast status={saveStatus} errorMessage={saveError} lastSavedAt={lastSavedAt} />
    </>
  );
}

function FulfillmentType({ methods = [] }) {
  const pickup = methods.includes("pickup");
  const delivery = methods.includes("delivery");
  if (!pickup && !delivery) return null;
  const label = pickup && delivery ? "Pickup & Delivery" : pickup ? "Pickup Only" : "Delivery Available";
  return <p className="mt-1 flex items-center gap-1 text-[13px] text-body"><OutlineIcon name={delivery && !pickup ? "sales" : "home"} size={15} />{label}</p>;
}

function PaymentMethodsList({ methods }) {
  const labels = [
    methods.includes("cash") && "Cash · Pay at pickup",
    methods.includes("etransfer") && "E-Transfer",
    methods.includes("creditdebit") && "Credit / Debit",
  ].filter(Boolean);
  return (
    <div className="mt-4 rounded-lg bg-brand-soft p-3">
      <div className="text-[12px] font-medium text-soft">Accepted Payment Methods</div>
      {labels.length > 0 && <div className="mt-1 text-[13px] text-body">{labels.join(" · ")}</div>}
    </div>
  );
}

function ShopTabPanel({ children }) {
  return <div className="box-border w-full min-w-full max-w-full shrink-0 snap-start px-4 py-4">{children}</div>;
}

function ShopEmptyTab({ children }) {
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

function ShopListingsTab({ sellerId, products, lowStockProducts, outOfStockProducts, unavailableServiceProducts, archivedProducts, hasOrderHistory, navigate, onDelete, onRestore, onPermanentDelete }) {
  const categoryGroups = groupListingsByCategory(products);
  return (
    <ShopTabPanel>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[18px] font-semibold">Listings</h2>
        <button type="button" onClick={() => navigate("/create-listing")} className="text-[14px] font-medium text-brand">+ New Listing</button>
      </div>
      {products.length === 0 ? <ShopEmptyTab>No listings yet. Create your first listing to start selling on Grolo.</ShopEmptyTab> : categoryGroups.map(([category, categoryProducts]) => {
        const { subcategories, ungrouped } = groupListingsBySubcategory(categoryProducts);
        const renderRow = (items) => <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">{items.map((product) => <SellerListingCard key={product.id} product={product} hasOrderHistory={hasOrderHistory(product)} onDelete={onDelete} />)}</div>;
        return <section key={category} className="mb-5 last:mb-0"><button type="button" onClick={() => navigate(`/seller/${encodeURIComponent(sellerId)}/category/${encodeURIComponent(category)}`)} className="mb-3 flex w-full items-center justify-between text-left"><h2 className="text-[16px] font-semibold">{category} ({categoryProducts.length})</h2><span aria-hidden="true" className="text-[20px] text-soft">›</span></button>{subcategories.map((group) => <div key={group.name} className="mb-3"><h3 className="mb-2 text-[14px] font-semibold text-body">{group.name} ({group.products.length})</h3>{renderRow(group.products)}</div>)}{ungrouped.length > 0 && renderRow(ungrouped)}</section>;
      })}
      {lowStockProducts.length > 0 && <section className="mt-6 border-t border-black/5 pt-4"><h2 className="mb-3 text-[18px] font-semibold">Low Stock</h2><p className="mb-3 text-[13px] text-warning-ink">These listings have five or fewer items remaining.</p><div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">{lowStockProducts.map((product) => <SellerListingCard key={product.id} product={product} hasOrderHistory={hasOrderHistory(product)} onDelete={onDelete} />)}</div></section>}
      {unavailableServiceProducts.length > 0 && <section className="mt-6 border-t border-black/5 pt-4"><h2 className="mb-3 text-[18px] font-semibold">Unavailable Services</h2><div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">{unavailableServiceProducts.map((product) => <SellerListingCard key={product.id} product={product} hasOrderHistory={hasOrderHistory(product)} onDelete={onDelete} />)}</div></section>}
      {outOfStockProducts.length > 0 && <section className="mt-6 border-t border-black/5 pt-4"><button type="button" onClick={() => navigate(`/seller/${encodeURIComponent(sellerId)}/category/Out%20of%20Stock`)} className="mb-3 flex w-full items-center justify-between text-left"><h2 className="text-[18px] font-semibold">Out of Stock ({outOfStockProducts.length})</h2><span aria-hidden="true" className="text-[20px] text-soft">›</span></button><div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">{outOfStockProducts.map((product) => <SellerListingCard key={product.id} product={product} hasOrderHistory={hasOrderHistory(product)} onDelete={onDelete} />)}</div></section>}
      {archivedProducts.length > 0 && <section className="mt-6 border-t border-black/5 pt-4"><h2 className="mb-3 text-[18px] font-semibold">Archived Listings</h2><p className="mb-3 text-[13px] text-soft">Listings with previous orders are retained here for historical records.</p><div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">{archivedProducts.map((product) => <SellerListingCard key={product.id} product={product} archived onRestore={onRestore} onPermanentDelete={onPermanentDelete} />)}</div></section>}
    </ShopTabPanel>
  );
}

function getPostMedia(post) {
  const media = post.media?.length
    ? post.media.map((item) => typeof item === "string" ? item : item.url).filter(Boolean)
    : post.images?.length ? post.images.filter(Boolean) : post.image ? [post.image] : [];
  const images = media.filter((url) => /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i.test(url) || url.startsWith("data:image/"));
  return images.length ? images : media;
}

function ShopPostsTab({ posts, getPostEngagement, navigate, onEdit, onDelete, onCreate }) {
  const [menuPostId, setMenuPostId] = useState(null);
  const postItems = posts.map((post) => ({ post, media: getPostMedia(post) }));
  return (
    <ShopTabPanel>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-[18px] font-semibold">Posts</h2><button type="button" onClick={onCreate} className="text-[14px] font-medium text-brand">+ New Post</button></div>
      {menuPostId && <button type="button" aria-hidden="true" tabIndex={-1} onClick={() => setMenuPostId(null)} className="fixed inset-0 z-10 cursor-default" />}
      {postItems.length === 0 ? <ShopEmptyTab>No posts yet. Share an update with your community.</ShopEmptyTab> : (
        <div className="grid w-full min-w-0 grid-cols-3 gap-1">
          {postItems.map(({ post, media }) => {
            const engagement = getPostEngagement(post);
            const menuOpen = menuPostId === post.id;
            return (
              <div key={post.id} className="group relative aspect-square overflow-hidden rounded-sm bg-subtle">
                <button type="button" onClick={() => navigate(`/post/${post.id}`)} className="block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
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
                <button
                  type="button"
                  aria-label="Post options"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuPostId(menuOpen ? null : post.id)}
                  className="absolute right-1 top-1 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-[13px] font-bold leading-none text-white"
                >
                  ⋯
                </button>
                {menuOpen && (
                  <div className="absolute right-1 top-8 z-20 w-28 overflow-hidden rounded-lg border border-line bg-surface shadow-md">
                    <button type="button" onClick={() => { setMenuPostId(null); onEdit(post); }} className="block w-full px-3 py-2 text-left text-[13px] font-medium hover:bg-brand-soft">Edit</button>
                    <button type="button" onClick={() => { setMenuPostId(null); onDelete(post.id); }} className="block w-full px-3 py-2 text-left text-[13px] font-medium text-red-500 hover:bg-red-50">Delete</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ShopTabPanel>
  );
}

function ShopEventsTab({ events, navigate, onEdit, onDelete }) {
  return (
    <ShopTabPanel>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-[18px] font-semibold">Events</h2><button type="button" onClick={() => navigate("/create-event")} className="text-[14px] font-medium text-brand">+ New Event</button></div>
      {events.length === 0 ? <ShopEmptyTab>No events yet. Host your first community event.</ShopEmptyTab> : <div className="flex w-full min-w-0 flex-col gap-4">{events.map((event) => <div key={event.id} className="rounded-lg border border-line p-3"><div className="flex gap-3"><img src={event.image} alt={event.title} className="h-16 w-16 shrink-0 rounded-lg object-cover" /><div className="min-w-0 flex-1"><p className="text-[14px] font-semibold">{event.title}</p><p className="text-[12px] text-soft">{event.type}</p><p className="text-[12px] text-soft">{formatEventDate(event.date)} · {formatEventTime(event.startTime)} – {formatEventTime(event.endTime)}</p><p className="text-[12px] text-soft">{formatLocation(event)}</p></div></div><div className="mt-3 flex gap-2"><button type="button" onClick={() => onEdit(event)} className="flex-1 rounded border border-brand py-1 text-[12px] font-medium text-brand">Edit</button><button type="button" onClick={() => onDelete(event.id)} className="flex-1 rounded border border-red-500 py-1 text-[12px] font-medium text-red-500">Delete</button></div></div>)}</div>}
    </ShopTabPanel>
  );
}

function ShopRegrowsTab({ products, posts, events, isRegrown }) {
  const items = [
    ...posts.map((post) => ({ id: `post:${post.id}`, title: post.body, image: post.image, type: "Post" })),
    ...events.map((event) => ({ id: `event:${event.id}`, title: event.title, image: event.image, type: "Event" })),
    ...products.map((product) => ({ id: `listing:${product.id}`, title: product.name, image: product.image, type: "Listing" })),
  ].filter((item) => isRegrown(item.id));

  return (
    <ShopTabPanel>
      <h2 className="mb-3 text-[18px] font-semibold">Regrows</h2>
      {items.length === 0 ? <ShopEmptyTab>No regrows yet. Regrown community content will appear here.</ShopEmptyTab> : <div className="grid w-full min-w-0 grid-cols-2 gap-3">{items.map((item) => <div key={item.id} className="rounded-lg border border-line p-2">{item.image ? <img src={item.image} alt="" className="aspect-square w-full rounded object-cover" /> : <div className="flex aspect-square items-center justify-center rounded bg-brand-soft text-brand">Community</div>}<span className="mt-2 block text-[12px] font-medium text-brand">{item.type}</span><p className="mt-1 line-clamp-2 text-[14px]">{item.title}</p></div>)}</div>}
    </ShopTabPanel>
  );
}
