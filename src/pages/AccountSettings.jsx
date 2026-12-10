import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import ProfileSwitcher from "../components/ProfileSwitcher";
import Sidebar from "../components/Sidebar";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useOrders } from "../context/OrderContext";
import { usePaymentMethods } from "../context/PaymentMethodsContext";
import { useSellerSettings } from "../context/SellerSettingsContext";
import { useBuyerSettings } from "../context/BuyerSettingsContext";
import { useAuth } from "../context/AuthContext";
import { uploadImage, removeImage } from "../lib/imageStorage";
import { useProfileMode } from "../context/ProfileModeContext";
import { useSidebar } from "../hooks/useSidebar";
import { buyerActions } from "../data/communityStatus";
import { products } from "../data/mockData";
import FoundingMemberBadge from "../components/FoundingMemberBadge";
import { ReputationStatusPill } from "../components/ReputationSummary";
import { useFollow } from "../context/FollowContext";
import { LOCATION_RADIUS_OPTIONS, discoveryRadiusLabel } from "../utils/locationRadius";
import { formatLocation, friendlyLocation } from "../data/locations";
import { useReputationSnapshot } from "../hooks/useReputationRead";
import LocationAutocomplete from "../components/LocationAutocomplete";
import { SaveButton, SaveToast, useSaveFeedback } from "../components/SaveFeedback";
import { requestNativePushPermission } from "../lib/pushNotifications";
import { useTheme } from "../context/ThemeContext";
import { OrganizerActivationCard } from "./OrganizerHub";

const SELLER_ID = "current-user";
const seller = { rating: 0 };
const defaultDescription = "Tell customers about your store, what you sell, and what makes it special.";

export default function AccountSettings() {
  const { profileMode } = useProfileMode();
  return profileMode === "buyer" ? <BuyerAccountSettings /> : <SellerAccountSettings />;
}

function SellerAccountSettings() {
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const { isSidebarOpen, closeSidebar } = useSidebar();
  const { sellerOrders } = useOrders();
  const { user, profile: authProfile } = useAuth();
  const showOrganizerHub = !(authProfile?.organizer_enabled && authProfile?.verification_status === "verified");
  const reputationSnapshot = useReputationSnapshot(user?.id ?? "current-user");
  const { getFollowerCount } = useFollow();
  const { getPaymentMethods, updatePaymentMethods, updateFulfillment } = usePaymentMethods();
  const { getSellerProfile, updateSellerProfile } = useSellerSettings();
  const profile = getSellerProfile(SELLER_ID);
  const paymentSettings = getPaymentMethods(SELLER_ID);
  const [name, setName] = useState(profile.name);
  const [description, setDescription] = useState(profile.description || "");
  const [location, setLocation] = useState(profile.location || "");
  const [locationDetails, setLocationDetails] = useState(null);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [banner, setBanner] = useState(profile.banner);
  const [methods, setMethods] = useState(paymentSettings.methods);
  const [eTransferEmail, setETransferEmail] = useState(paymentSettings.eTransferEmail);
  const [fulfillmentMethods, setFulfillmentMethods] = useState(paymentSettings.fulfillmentMethods);
  const [pickupLocation, setPickupLocation] = useState(paymentSettings.pickupLocation);
  const [pickupNotes, setPickupNotes] = useState(paymentSettings.pickupNotes);
  const [deliveryRadius, setDeliveryRadius] = useState(paymentSettings.deliveryRadius);
  const [deliveryFee, setDeliveryFee] = useState(paymentSettings.deliveryFee);
  const [notifications, setNotifications] = useState(profile.notifications);
  const [businessLinks, setBusinessLinks] = useState({
    website: profile.website ?? "",
    instagram: profile.instagram ?? "",
    facebook: profile.facebook ?? "",
    tiktok: profile.tiktok ?? "",
    youtube: profile.youtube ?? "",
    etsy: profile.etsy ?? "",
  });
  const [vacationMode, setVacationMode] = useState(profile.vacationMode ?? false);
  const [vacationMessage, setVacationMessage] = useState(profile.vacationMessage ?? "");
  const [returnDate, setReturnDate] = useState(profile.returnDate ?? "");
  const { status: saveStatus, errorMessage: saveError, lastSavedAt, runSave } = useSaveFeedback();
  const [pushPermissionStatus, setPushPermissionStatus] = useState("");

  useEffect(() => {
    setName(profile.name);
    setDescription(profile.description || "");
    setLocation(profile.location || "");
    setPickupLocation(profile.pickupLocation || paymentSettings.pickupLocation || "");
    setLocationDetails(profile.neighborhood || profile.city || profile.location ? { location: profile.location, neighborhood: profile.neighborhood, city: profile.city, province: profile.province, country: profile.country, postalCode: profile.postalCode, latitude: profile.latitude, longitude: profile.longitude } : null);
    setAvatar(profile.avatar);
    setBanner(profile.banner);
    setNotifications(profile.notifications);
    setBusinessLinks({
      website: profile.website ?? "",
      instagram: profile.instagram ?? "",
      facebook: profile.facebook ?? "",
      tiktok: profile.tiktok ?? "",
      youtube: profile.youtube ?? "",
      etsy: profile.etsy ?? "",
    });
    setVacationMode(profile.vacationMode ?? false);
    setVacationMessage(profile.vacationMessage ?? "");
    setReturnDate(profile.returnDate ?? "");
  }, [profile]);
  const [uploadError, setUploadError] = useState("");
  const [uploadWarning, setUploadWarning] = useState("");
  const [uploadProgress, setUploadProgress] = useState(null);
  const orders = sellerOrders(SELLER_ID);
  const snapshot = {
    followers: getFollowerCount(SELLER_ID),
    listings: products.filter((product) => product.sellerId === SELLER_ID).length,
    rating: seller.rating,
    productsSold: orders.reduce((total, order) => total + order.quantity, 0),
  };

  const toggleValue = (values, value) => values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];

  const handleFile = async (event, setValue, kind) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const isBanner = kind === "banner";
    setUploadError("");
    setUploadWarning("");
    setUploadProgress({ progress: 0, stage: "Preparing image", kind });
    try {
      const previewUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(previewUrl);
        if (isBanner) {
          const warnings = [];
          if (image.width < 1500 || image.height < 500) warnings.push("For best quality, use at least 1500 × 500 px.");
          if (Math.abs((image.width / image.height) - 3) / 3 > 0.2) warnings.push("This image may be cropped to fit the 3:1 banner ratio.");
          setUploadWarning(warnings.join(" "));
        } else if (image.width < 800 || image.height < 800) {
          setUploadWarning("For a sharp profile picture, use at least 800 × 800 px.");
        }
      };
      image.onerror = () => URL.revokeObjectURL(previewUrl);
      image.src = previewUrl;
      const { url } = await uploadImage(file, { userId: user.id, kind, onProgress: setUploadProgress });
      setValue(url);
      setUploadProgress(null);
    } catch (error) {
      setUploadProgress(null);
      setUploadError(error.message || "We couldn't upload that image. Please try again.");
    }
  };

  const handleSave = () => runSave(async () => {
    if (uploadError) throw new Error(uploadError);
    const previousAvatar = profile.avatar;
    const previousBanner = profile.banner;
    await updateSellerProfile(SELLER_ID, {
      name,
      description,
      pickupLocation,
      location: formatLocation(locationDetails) || location,
      neighborhood: locationDetails?.neighborhood,
      city: locationDetails?.city,
      province: locationDetails?.province,
      country: locationDetails?.country,
      postalCode: locationDetails?.postalCode,
      latitude: locationDetails?.latitude,
      longitude: locationDetails?.longitude,
      avatar,
      banner,
      notifications,
      vacationMode,
      vacationMessage,
      returnDate,
      ...businessLinks,
    });
    if (previousAvatar && previousAvatar !== avatar) await removeImage(previousAvatar, user.id).catch((error) => console.error("Unable to remove previous avatar", error));
    if (previousBanner && previousBanner !== banner) await removeImage(previousBanner, user.id).catch((error) => console.error("Unable to remove previous banner", error));
    updatePaymentMethods(SELLER_ID, methods, eTransferEmail);
    updateFulfillment(SELLER_ID, fulfillmentMethods, deliveryFee, deliveryRadius, pickupLocation, pickupNotes);
  });

  return (
    <>
      <MobileScreenLayout>
        <Header
          titleContent={<ProfileSwitcher />}
          onBack={() => routeLocation.state?.fromSellerMenu
            ? navigate("/shop", { state: { openSellerMenu: true } })
            : navigate(-1)}
        />
        <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
          <div className="flex flex-col gap-5 pb-6">
            <Section title="Store Profile">
              <div className="flex items-center gap-4">
                {avatar ? <img src={avatar} alt={name} className="h-20 w-20 rounded-full object-cover" /> : <div className="h-20 w-20 rounded-full bg-brand-soft" />}
                <div className="flex flex-col gap-2">
                  <span className="text-[14px] font-medium">Profile Picture</span>
                  <div className="text-[11px] leading-[140%] text-soft">Recommended: 800 × 800 px<br />Automatically optimized · Up to 10 MB source<br />JPG, PNG, WEBP</div><FileButton label="Change Profile Picture" accept="image/jpeg,image/png,image/webp" onChange={(event) => handleFile(event, setAvatar, "avatar")} />{uploadProgress?.kind === "avatar" && <UploadProgress {...uploadProgress} />}
                </div>
              </div>
              <div className="mt-4 flex items-center gap-3">
                {banner ? <img src={banner} alt="Store banner" className="h-20 flex-1 rounded-lg object-cover" /> : <div className="h-20 flex-1 rounded-lg bg-brand-soft" />}
                <div className="flex flex-col items-start gap-2"><div className="text-[11px] leading-[140%] text-soft">Recommended Banner Size<br /><span className="font-medium text-body">1500 × 500 px</span><br />Maximum Size: 5 MB<br />JPG, PNG, WEBP<br />Choose a wide image that represents your business.</div><FileButton label="Upload / Change Store Banner" accept="image/jpeg,image/png,image/webp" onChange={(event) => handleFile(event, setBanner, "banner")} />{uploadProgress?.kind === "banner" && <UploadProgress {...uploadProgress} />}</div>
              </div>
              {uploadWarning && <p className="mt-3 text-[12px] text-amber-700">{uploadWarning}</p>}
              {uploadError && <p role="alert" className="mt-3 text-[12px] text-red-600">{uploadError}</p>}
            </Section>

            <Section title="Store Information">
              <Field label="Shop Name" value={name} onChange={setName} />
              <label className="flex flex-col gap-2 text-[14px] font-medium">
                Store Description
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder={defaultDescription} rows={4} className="resize-none rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
              </label>
              <LocationAutocomplete label="Primary Location" value={location} location={locationDetails} onChange={(value) => { setLocationDetails(value); setLocation(friendlyLocation(value)); }} placeholder="Search neighborhood, city, or postal code" />
            </Section>

            <Section title="Business Links">
              <p className="text-[12px] text-soft">Optional links shown on your store profile. Leave blank to hide.</p>
              <Field label="Website" value={businessLinks.website} onChange={(value) => setBusinessLinks((current) => ({ ...current, website: value }))} placeholder="https://" />
              <Field label="Instagram" value={businessLinks.instagram} onChange={(value) => setBusinessLinks((current) => ({ ...current, instagram: value }))} placeholder="@yourbusiness" />
              <Field label="Facebook" value={businessLinks.facebook} onChange={(value) => setBusinessLinks((current) => ({ ...current, facebook: value }))} placeholder="Page name or URL" />
              <Field label="TikTok" value={businessLinks.tiktok} onChange={(value) => setBusinessLinks((current) => ({ ...current, tiktok: value }))} placeholder="@yourbusiness" />
              <Field label="YouTube" value={businessLinks.youtube} onChange={(value) => setBusinessLinks((current) => ({ ...current, youtube: value }))} placeholder="Channel name or URL" />
              <Field label="Etsy" value={businessLinks.etsy} onChange={(value) => setBusinessLinks((current) => ({ ...current, etsy: value }))} placeholder="Shop name or URL" />
            </Section>

            <Section title="Seller Status">
              <div className="flex items-center gap-3 rounded-lg bg-brand-soft p-3">
                <ReputationStatusPill status={reputationSnapshot?.sellerStatus ?? { currentStatus: "new_seller" }} audience="seller" onClick={() => navigate("/seller-statuses")} />
                <FoundingMemberBadge sellerId={SELLER_ID} ownerId={user?.id} foundingMember={profile.foundingMember} />
                <div><div className="text-[12px] text-soft">Read-only seller status</div></div>
                <button type="button" onClick={() => navigate(`/founding-member/${encodeURIComponent(user?.id ?? SELLER_ID)}`)} className="ml-auto text-[12px] font-medium text-brand">View Benefits <span aria-hidden="true">›</span></button>
              </div>
            </Section>


            <Section title="Vacation Mode">
              <div className="flex items-center justify-between rounded-lg bg-brand-soft p-3"><div><div className="text-[14px] font-medium">Vacation Mode</div><div className="text-[12px] text-soft">Pause new orders while keeping your store visible</div></div><button type="button" role="switch" aria-checked={vacationMode} onClick={() => setVacationMode((current) => !current)} className={`relative h-7 w-12 rounded-full transition-colors ${vacationMode ? "bg-brand" : "bg-line"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-surface shadow transition-transform ${vacationMode ? "translate-x-6" : "translate-x-1"}`} /></button></div>
              {vacationMode && <><label className="flex flex-col gap-2 text-[14px] font-medium">Vacation Message<textarea value={vacationMessage} onChange={(event) => setVacationMessage(event.target.value)} placeholder="Let customers know when you'll be back or how they can reach you." rows={4} className="resize-none rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" /></label><Field label="Return Date" type="date" value={returnDate} onChange={setReturnDate} /></>}
            </Section>

            <Section title="Payment Methods">
              <Checkbox label="Cash" checked={methods.includes("cash")} onChange={() => setMethods(toggleValue(methods, "cash"))} />
              <Checkbox label="E-Transfer" checked={methods.includes("etransfer")} onChange={() => setMethods(toggleValue(methods, "etransfer"))} />
              {methods.includes("etransfer") && <Field label="E-Transfer Email" type="email" value={eTransferEmail} onChange={setETransferEmail} />}
              <Checkbox label="Credit / Debit" checked={methods.includes("creditdebit")} onChange={() => setMethods(toggleValue(methods, "creditdebit"))} />
            </Section>

            <Section title="Fulfillment Settings">
              <Checkbox label="Pickup" checked={fulfillmentMethods.includes("pickup")} onChange={() => setFulfillmentMethods(toggleValue(fulfillmentMethods, "pickup"))} />
              {fulfillmentMethods.includes("pickup") && <><Field label="Pickup Address" value={pickupLocation} onChange={setPickupLocation} /><Field label="Pickup Notes" value={pickupNotes} placeholder="Example: Text when arriving, booth #12, ring side doorbell." onChange={setPickupNotes} /></>}
              <Checkbox label="Delivery" checked={fulfillmentMethods.includes("delivery")} onChange={() => setFulfillmentMethods(toggleValue(fulfillmentMethods, "delivery"))} />
              {fulfillmentMethods.includes("delivery") && <div className="grid grid-cols-2 gap-3"><Field label="Delivery Radius" type="number" suffix="km" value={deliveryRadius} onChange={setDeliveryRadius} /><Field label="Delivery Fee" type="number" prefix="$" step="0.01" value={deliveryFee} onChange={setDeliveryFee} /></div>}
            </Section>

            <Section title="Store Snapshot">
              <div className="grid grid-cols-2 gap-3">{[["Followers", snapshot.followers], ["Listings", snapshot.listings], ["Average Rating", snapshot.rating], ["Products Sold", snapshot.productsSold]].map(([label, value]) => <div key={label} className="rounded-lg bg-brand-soft p-3"><div className="text-[20px] font-semibold text-brand">{value}</div><div className="text-[12px] text-soft">{label}</div></div>)}</div>
            </Section>

            <Section title="Notifications">
              {[["newOrders", "New Orders"], ["newMessages", "New Messages"], ["newFollowers", "New Followers"], ["reviews", "Reviews"], ["eventInteractions", "Event Interactions"]].map(([key, label]) => <Checkbox key={key} label={label} checked={notifications[key]} onChange={() => setNotifications((current) => ({ ...current, [key]: !current[key] }))} />)}
              <PushPermissionButton status={pushPermissionStatus} onStatusChange={setPushPermissionStatus} />
            </Section>

            {showOrganizerHub && <Section title="Organizer Hub">
              <OrganizerActivationCard compact />
            </Section>}

            <AppearanceSection />

            <div className="flex flex-col gap-2">
              <SaveButton status={saveStatus} onClick={handleSave} className="w-full rounded-lg bg-brand py-3 text-[16px] font-medium text-white" />
            </div>
          </div>
        </div>
      </MobileScreenLayout>
      <Sidebar isOpen={isSidebarOpen} onClose={closeSidebar} />
      <SaveToast status={saveStatus} errorMessage={saveError} lastSavedAt={lastSavedAt} />
    </>
  );
}

function BuyerAccountSettings() {
  const navigate = useNavigate();
  const { canSeller } = useProfileMode();
  const { user, profile } = useAuth();
  const showOrganizerHub = !(profile?.organizer_enabled && profile?.verification_status === "verified");
  const { isSidebarOpen, closeSidebar } = useSidebar();
  const { settings, updateSettings, refreshLocation } = useBuyerSettings();
  const [displayName, setDisplayName] = useState(settings.displayName);
  const [bio, setBio] = useState(settings.bio);
  const [location, setLocation] = useState(settings.location);
  const [locationDetails, setLocationDetails] = useState(null);
  const [locationRadius, setLocationRadius] = useState(settings.locationRadius ?? 25);
  const [avatar, setAvatar] = useState(settings.avatar);
  const [notifications, setNotifications] = useState(settings.notifications);
  const [showLocationPublicly, setShowLocationPublicly] = useState(settings.showLocationPublicly);
  const [locationStatus, setLocationStatus] = useState("");
  const [profileUploadProgress, setProfileUploadProgress] = useState(null);
  const { status: saveStatus, errorMessage: saveError, lastSavedAt, runSave } = useSaveFeedback();
  const [pushPermissionStatus, setPushPermissionStatus] = useState("");
  const reputationSnapshot = useReputationSnapshot(user?.id ?? "current-user");
  const buyerReputationMetrics = reputationSnapshot?.buyerStatus?.metrics ?? {};
  const status = reputationSnapshot?.buyerStatus ?? { currentStatus: "new_buyer" };
  const buyerSnapshot = {
    businessesSupported: reputationSnapshot?.communityImpact?.metrics?.businessesSupported ?? buyerActions.businessesSupported,
    reviewsWritten: buyerReputationMetrics.buyerReviewCount ?? buyerActions.reviewsWritten,
    eventsAttended: buyerReputationMetrics.eventsAttended ?? buyerActions.eventsAttended,
    tradesCompleted: buyerActions.tradesCompleted,
  };

  useEffect(() => {
    setDisplayName(settings.displayName);
    setBio(settings.bio);
    setLocation(settings.location);
    setLocationDetails(settings.neighborhood || settings.city || settings.location ? { location: settings.location, neighborhood: settings.neighborhood, city: settings.city, province: settings.province, country: settings.country, postalCode: settings.postalCode, latitude: settings.latitude, longitude: settings.longitude } : null);
    setLocationRadius(settings.locationRadius ?? 25);
    setAvatar(settings.avatar);
    setNotifications(settings.notifications);
    setShowLocationPublicly(settings.showLocationPublicly);
  }, [settings]);

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setLocationStatus("");
    setProfileUploadProgress({ progress: 0, stage: "Preparing profile picture" });
    try {
      const { url } = await uploadImage(file, { userId: user.id, kind: "avatar", onProgress: setProfileUploadProgress });
      setAvatar(url);
      setProfileUploadProgress(null);
    } catch (error) {
      setProfileUploadProgress(null);
      setLocationStatus(error.message || "We couldn't upload that image. Please try again.");
    }
  };

  const handleRefreshLocation = async () => {
    setLocationStatus("Refreshing location…");
    const result = await refreshLocation();
    setLocationStatus(result.ok ? "Location updated" : result.error || "Location unavailable");
  };

  const handleSave = () => runSave(async () => {
    const previousAvatar = settings.avatar;
    await updateSettings({ displayName, bio, location: formatLocation(locationDetails) || location, neighborhood: locationDetails?.neighborhood, city: locationDetails?.city, province: locationDetails?.province, country: locationDetails?.country, postalCode: locationDetails?.postalCode, latitude: locationDetails?.latitude, longitude: locationDetails?.longitude, locationRadius, avatar, notifications, showLocationPublicly });
    if (previousAvatar && previousAvatar !== avatar) await removeImage(previousAvatar, user.id).catch((error) => console.error("Unable to remove previous avatar", error));
  });

  return (
    <>
      <MobileScreenLayout>
        <Header titleContent={<ProfileSwitcher />} onBack={() => navigate(-1)} />
        <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
          <div className="flex flex-col gap-5 pb-6">
            <Section title="Profile">
              <div className="flex items-center gap-4">
                {avatar ? <img src={avatar} alt={displayName} className="h-20 w-20 rounded-full object-cover" /> : <div className="h-20 w-20 rounded-full bg-brand-soft" />}
                <div className="flex flex-col gap-2"><span className="text-[14px] font-medium">Profile Picture</span><FileButton label="Change Profile Picture" accept="image/*" onChange={handleFile} />{profileUploadProgress && <UploadProgress {...profileUploadProgress} />}</div>
              </div>
            </Section>

            <Section title="Basic Information">
              <Field label="Display Name" value={displayName} onChange={setDisplayName} />
              <label className="flex flex-col gap-2 text-[14px] font-medium">Bio (optional)<textarea value={bio} onChange={(event) => setBio(event.target.value)} rows={3} className="resize-none rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" /></label>
              <LocationAutocomplete label="Location (optional)" value={location} location={locationDetails} onChange={(value) => { setLocationDetails(value); setLocation(friendlyLocation(value)); }} placeholder="Search neighborhood, city, or postal code" />
            </Section>

            <Section title="Discovery Settings">
              <div className="rounded-lg bg-brand-soft p-3">
                <div className="text-[14px] font-medium">Location Access</div>
                <div className="mt-1 text-[13px] text-body">{settings.locationPermission === "enabled" ? "Enabled" : "Disabled"}</div>
                <div className="mt-3 text-[14px] font-medium">Current Community</div>
                <div className="mt-1 text-[13px] text-body">{formatLocation({ city: settings.city, province: settings.province, country: settings.country, location }) || "Not set"}</div>
                {settings.locationPermission !== "enabled" && (
                  <p className="mt-2 text-[12px] text-soft">Location access disabled. Enable location services for more accurate local discovery.</p>
                )}
                <button type="button" onClick={handleRefreshLocation} className="mt-3 rounded-lg border border-brand px-3 py-2 text-[13px] font-medium text-brand">Refresh My Location</button>
                {locationStatus && <p className="mt-2 text-[12px] text-brand">{locationStatus}</p>}
              </div>
              <div>
                <div className="text-[14px] font-medium">Discovery Radius</div>
                <p className="mt-1 text-[12px] text-soft">Choose how far from your location you'd like to discover businesses, listings, services, events, promotions, and community activity.</p>
                <select value={String(locationRadius)} onChange={(event) => setLocationRadius(event.target.value === "Infinity" ? Infinity : Number(event.target.value))} className="mt-3 w-full rounded-lg border border-line px-3 py-3 text-[14px] outline-none focus:border-brand">
                  {LOCATION_RADIUS_OPTIONS.map((radius) => <option key={String(radius)} value={String(radius)}>{discoveryRadiusLabel(radius)}</option>)}
                </select>
              </div>
            </Section>

            {!canSeller && <Section title="Sell with Grolo">
              <div className="rounded-lg bg-brand-soft p-4">
                <div className="text-[14px] font-medium">Ready to share what you do?</div>
                <div className="mt-1 text-[12px] text-soft">Open a store to unlock your seller profile, listings, orders, and dashboard.</div>
                <button type="button" onClick={() => navigate("/open-store")} className="mt-3 rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">Open a Store</button>
              </div>
            </Section>}

            <Section title="Buyer Status">
              <div className="flex items-center gap-3 rounded-lg bg-brand-soft p-3">
                <ReputationStatusPill status={status} />
                <div><div className="text-[12px] font-medium text-brand">Buyer Status</div></div>
                <button type="button" onClick={() => navigate("/community-impact")} className="ml-auto text-[12px] font-medium text-brand">View Progress <span aria-hidden="true">›</span></button>
              </div>
            </Section>

            <Section title="Profile Snapshot">
              <div className="grid grid-cols-2 gap-3">{[["Businesses Supported", buyerSnapshot.businessesSupported], ["Reviews Written", buyerSnapshot.reviewsWritten], ["Events Attended", buyerSnapshot.eventsAttended], ["Completed Trades", buyerSnapshot.tradesCompleted]].map(([label, value]) => <div key={label} className="rounded-lg bg-brand-soft p-3"><div className="text-[20px] font-semibold text-brand">{value}</div><div className="text-[12px] text-soft">{label}</div></div>)}</div>
            </Section>

            <Section title="Notification Settings">
              {[['newMessages', 'New Messages'], ['newFollowers', 'New Followers'], ['productUpdates', 'Product Updates'], ['eventUpdates', 'Event Updates'], ['tradeRequests', 'Trade Requests'], ['orderUpdates', 'Order Updates'], ['communityActivity', 'Community Activity']].map(([key, label]) => <Checkbox key={key} label={label} checked={notifications[key]} onChange={() => setNotifications((current) => ({ ...current, [key]: !current[key] }))} />)}
              <PushPermissionButton status={pushPermissionStatus} onStatusChange={setPushPermissionStatus} />
            </Section>

            <Section title="Privacy & Safety">
              <button type="button" onClick={() => navigate("/blocked-users")} className="flex w-full items-center justify-between rounded-lg bg-brand-soft p-3 text-left text-[14px] font-medium text-brand">Blocked Users <span aria-hidden="true">›</span></button>
            </Section>

            <Section title="Privacy">
              <Checkbox label="Show Location Publicly" checked={showLocationPublicly} onChange={() => setShowLocationPublicly((current) => !current)} />
            </Section>

            <Section title="Privacy & Safety">
              <button type="button" onClick={() => navigate("/blocked-users")} className="flex w-full items-center justify-between rounded-lg bg-brand-soft p-3 text-left text-[14px] font-medium text-brand">Blocked Users <span aria-hidden="true">›</span></button>
            </Section>

            {showOrganizerHub && <Section title="Organizer Hub">
              <OrganizerActivationCard compact />
            </Section>}

            <AppearanceSection />

            <div className="flex flex-col gap-2"><SaveButton status={saveStatus} onClick={handleSave} className="w-full rounded-lg bg-brand py-3 text-[16px] font-medium text-white" /></div>
          </div>
        </div>
      </MobileScreenLayout>
      <Sidebar isOpen={isSidebarOpen} onClose={closeSidebar} mode="buyer" />
      <SaveToast status={saveStatus} errorMessage={saveError} lastSavedAt={lastSavedAt} />
    </>
  );
}

function Section({ title, children }) {
  return <section className="rounded-lg border border-line bg-surface p-4"><h2 className="mb-4 text-[17px] font-semibold">{title}</h2><div className="flex flex-col gap-4">{children}</div></section>;
}

function Field({ label, value, onChange, type = "text", placeholder, prefix, suffix, step }) {
  return <label className="flex flex-col gap-2 text-[14px] font-medium">{label}<div className="relative"><span className={prefix ? "absolute left-3 top-1/2 -translate-y-1/2 text-soft" : "hidden"}>{prefix}</span><input type={type} value={value} onChange={(event) => onChange(type === "number" ? event.target.value : event.target.value)} placeholder={placeholder} step={step} className={`w-full rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand ${prefix ? "pl-7" : ""} ${suffix ? "pr-10" : ""}`} />{suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-soft">{suffix}</span>}</div></label>;
}

function PushPermissionButton({ status, onStatusChange }) {
  const request = async () => {
    const permission = await requestNativePushPermission({ openSettingsOnDenied: true });
    onStatusChange(permission === "granted" ? "Notifications enabled" : permission === "denied" ? "Notifications are disabled. Enable them in system settings." : "Push notifications are available in the mobile app.");
  };
  return <div className="mt-3 rounded-lg bg-brand-soft p-3"><div className="flex items-center justify-between gap-3"><div><div className="text-[13px] font-medium">Push notifications</div><div className="text-[11px] text-soft">Receive alerts even when Grolo is closed.</div></div><button type="button" onClick={request} className="rounded-lg border border-brand px-3 py-2 text-[12px] font-medium text-brand">Enable</button></div>{status && <p className="mt-2 text-[11px] text-body">{status}</p>}</div>;
}

const APPEARANCE_OPTIONS = [
  ["light", "Light", "Always use the light theme"],
  ["dark", "Dark", "Always use the dark theme"],
  ["system", "Use Device Setting", "Match your device's appearance setting"],
];

function AppearanceSection() {
  const { theme, setTheme } = useTheme();
  return (
    <Section title="Appearance">
      <p className="text-[12px] text-soft">Choose how Grolo looks on this device.</p>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Appearance">
        {APPEARANCE_OPTIONS.map(([value, label, description]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value}
            onClick={() => setTheme(value)}
            className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-colors ${theme === value ? "border-brand bg-brand-soft" : "border-line bg-surface"}`}
          >
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${theme === value ? "border-brand" : "border-line-strong"}`}>
              {theme === value && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}
            </span>
            <span>
              <span className="block text-[14px] font-medium">{label}</span>
              <span className="block text-[12px] text-soft">{description}</span>
            </span>
          </button>
        ))}
      </div>
    </Section>
  );
}

function Checkbox({ label, checked, onChange }) {
  return <label className="flex items-center gap-3 text-[14px] font-medium"><input type="checkbox" checked={checked} onChange={onChange} className="h-4 w-4 accent-brand" />{label}</label>;
}

function FileButton({ label, accept, onChange }) {
  return <label className="inline-flex cursor-pointer rounded-lg border border-brand px-3 py-2 text-center text-[12px] font-medium text-brand"><input type="file" accept={accept} onChange={onChange} className="hidden" />{label}</label>;
}

function UploadProgress({ progress, stage }) {
  return <div className="w-full max-w-[240px] text-center text-[11px] text-soft"><div className="mb-1 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progress}%` }} /></div>{stage}</div>;
}
