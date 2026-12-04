// Official Grolo accounts are driven solely by profiles.is_official, so any
// account flagged in the database automatically gets official-account behavior
// (badge shown, no location or distance indicators).
export function isOfficialAccount(profile) {
  return Boolean(profile?.isOfficial ?? profile?.is_official);
}

export function ownerAccountId(content) {
  return content?.sellerId ?? content?.authorId ?? content?.userId ?? content?.id ?? null;
}
