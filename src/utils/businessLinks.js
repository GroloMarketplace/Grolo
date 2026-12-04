export const BUSINESS_LINK_PLATFORMS = [
  { key: "website", label: "Website", field: "website" },
  { key: "instagram", label: "Instagram", field: "instagram" },
  { key: "facebook", label: "Facebook", field: "facebook" },
  { key: "tiktok", label: "TikTok", field: "tiktok" },
  { key: "youtube", label: "YouTube", field: "youtube" },
  { key: "etsy", label: "Etsy", field: "etsy" },
];

const PLATFORM_BASE_URLS = {
  instagram: "https://instagram.com/",
  facebook: "https://facebook.com/",
  tiktok: "https://tiktok.com/@",
  youtube: "https://youtube.com/",
  etsy: "https://etsy.com/",
};

export function normalizeBusinessLink(platform, value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (platform === "website") return `https://${raw.replace(/^\/+/, "")}`;
  const base = PLATFORM_BASE_URLS[platform];
  if (!base) return "";
  const handle = raw.replace(/^@+/, "").replace(/\/+$/, "");
  return handle ? `${base}${handle}` : "";
}

export function businessLinksForProfile(profile) {
  if (!profile) return [];
  return BUSINESS_LINK_PLATFORMS
    .map((platform) => ({
      ...platform,
      url: normalizeBusinessLink(platform.key, profile[platform.field]),
    }))
    .filter((link) => link.url);
}
