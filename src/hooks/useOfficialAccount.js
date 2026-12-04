import { useSellerSettings } from "../context/SellerSettingsContext";
import { isOfficialAccount, ownerAccountId } from "../utils/officialAccounts";

// Returns a checker that accepts an account id, a profile, or a piece of
// content (listing, post, event, store) and reports whether its owner is an
// official account.
export function useOfficialAccountCheck() {
  const { getSellerProfile } = useSellerSettings();
  return (accountOrContent) => {
    if (!accountOrContent) return false;
    if (typeof accountOrContent !== "object") return isOfficialAccount(getSellerProfile(accountOrContent));
    if (isOfficialAccount(accountOrContent)) return true;
    const accountId = ownerAccountId(accountOrContent);
    return Boolean(accountId && isOfficialAccount(getSellerProfile(accountId)));
  };
}
