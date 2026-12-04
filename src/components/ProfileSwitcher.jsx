import { Check, ChevronDown, Store, UserRound } from "lucide-react";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useBuyerSettings } from "../context/BuyerSettingsContext";
import { useProfileMode } from "../context/ProfileModeContext";
import { useSellerSettings } from "../context/SellerSettingsContext";

export default function ProfileSwitcher() {
  const location = useLocation();
  const navigate = useNavigate();
  const { profileMode, setProfileMode, canSeller } = useProfileMode();
  const { settings: buyerSettings } = useBuyerSettings();
  const { getSellerProfile } = useSellerSettings();
  const [open, setOpen] = useState(false);
  const isBuyerPath = location.pathname === "/profile" || location.pathname === "/buyer-profile";
  const isSeller = !isBuyerPath && (profileMode === "seller" || location.pathname === "/shop" || location.pathname === "/seller-profile");
  const storeName = getSellerProfile("current-user").name?.trim();
  const username = buyerSettings.username?.trim() || buyerSettings.displayName?.trim() || storeName || "Your Profile";
  const ModeIcon = isSeller ? Store : UserRound;

  const switchProfile = (mode) => {
    if (!setProfileMode(mode)) return;
    setOpen(false);
    navigate(mode === "buyer" ? "/profile" : "/shop");
  };

  return (
    <div className="relative inline-flex min-w-0">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex min-w-0 max-w-full items-center justify-center gap-1.5 text-[20px] font-semibold tracking-[-0.4px] text-ink"
        aria-label={`Switch profile mode, currently ${isSeller ? "Seller" : "Buyer"}`}
        aria-expanded={open}
      >
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${isSeller ? "bg-brand-soft text-brand" : "bg-brand-soft text-brand"}`}>
          <ModeIcon aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        </span>
        <span className="min-w-0 truncate">{username}</span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-brand transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
      </button>
      {open && (
        <div className="absolute left-1/2 top-10 z-50 min-w-[210px] -translate-x-1/2 rounded-2xl border border-brand/30 bg-surface p-2 text-left shadow-[0_8px_24px_rgba(31,90,69,0.14)]">
          <ProfileOption icon={UserRound} active={!isSeller} label="Buyer Profile" onClick={() => switchProfile("buyer")} />
          {canSeller && <ProfileOption icon={Store} active={isSeller} label="Seller Profile" onClick={() => switchProfile("seller")} />}
        </div>
      )}
    </div>
  );
}

function ProfileOption({ icon: Icon, label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] transition-colors ${active ? "bg-brand-soft font-semibold text-brand" : "text-ink hover:bg-brand-soft"}`}
    >
      <span className={`flex h-8 w-8 items-center justify-center rounded-full ${active ? "bg-surface text-brand" : "bg-brand-soft text-soft"}`}>
        <Icon aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
      </span>
      <span className="flex-1">{label}</span>
      {active && <Check aria-hidden="true" className="h-4 w-4 text-brand" strokeWidth={2.5} />}
    </button>
  );
}
