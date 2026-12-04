const SELLER_PROFILE_FIELDS = {
  name: "shop_name",
  description: "store_description",
  avatar: "avatar_url",
  banner: "banner_url",
  vacationMode: "vacation_mode",
  vacationMessage: "vacation_message",
  returnDate: "return_date",
  pickupLocation: "store_location",
  socialLinks: "social_links",
  instagram: "instagram_handle",
  facebook: "facebook_handle",
  x: "x_handle",
  tiktok: "tiktok_handle",
  youtube: "youtube_handle",
  etsy: "etsy_handle",
  website: "seller_website",
  phone: "seller_phone",
  email: "seller_email",
};

const CLEARABLE_PROFILE_FIELDS = new Set([
  "socialLinks",
  "instagram",
  "facebook",
  "x",
  "tiktok",
  "youtube",
  "etsy",
  "website",
  "phone",
  "email",
]);

export function sellerProfileUpdates(updates) {
  const next = {};
  Object.entries(SELLER_PROFILE_FIELDS).forEach(([key, column]) => {
    const value = updates[key];
    if (value === undefined || value === null) return;
    const hasValue = typeof value !== "string" || value.trim() !== "";
    if (hasValue || CLEARABLE_PROFILE_FIELDS.has(key)) next[column] = value;
  });
  if (updates.notifications !== undefined) next.seller_notifications = updates.notifications;
  return next;
}

export function hasRepairableStoreProfile(profile) {
  return Boolean(profile?.shop_name?.trim() && profile?.store_opened_at);
}

export function withoutSellerActivationFields(profile) {
  const next = { ...profile };
  delete next.seller_status;
  delete next.store_onboarding_status;
  delete next.store_opened_at;
  return next;
}
