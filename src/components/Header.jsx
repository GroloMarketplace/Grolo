import { ChevronLeft, Menu, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useBuyerSettings } from "../context/BuyerSettingsContext";
import { useProfileMode } from "../context/ProfileModeContext";
import { useSellerSettings } from "../context/SellerSettingsContext";
import { useAuthPrompt } from "../context/AuthPromptContext";

const ACTION_CLASS = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-brand-soft text-brand shadow-[0_2px_8px_rgba(31,90,69,0.08)] transition-colors hover:bg-brand-soft active:bg-line";

function HeaderAction({ label, onClick, children, className = "" }) {
  return <button type="button" onClick={onClick} aria-label={label} className={`${ACTION_CLASS} ${className}`}>{children}</button>;
}

export default function Header({ title, titleContent, onBack, onMenu, right, postButton, shareButton, hideProfile = false }) {
  const navigate = useNavigate();
  const { settings: buyerSettings } = useBuyerSettings();
  const { profileMode } = useProfileMode();
  const { getSellerProfile } = useSellerSettings();
  const { requireAuth } = useAuthPrompt();
  const avatar = profileMode === "seller" ? getSellerProfile("current-user").avatar : buyerSettings.avatar;
  const leftAction = onBack
    ? <HeaderAction label="Back" onClick={onBack}><ChevronLeft className="h-5 w-5" strokeWidth={2.2} /></HeaderAction>
    : onMenu
      ? <HeaderAction label="Menu" onClick={onMenu}><Menu className="h-5 w-5" strokeWidth={2.1} /></HeaderAction>
      : <span className="h-10 w-10 shrink-0" aria-hidden="true" />;

  return (
    <header className="grid h-16 grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2 border-b border-line bg-surface px-4">
      <div>{leftAction}</div>
      {(title || titleContent) && <div className={`min-w-0 whitespace-nowrap text-center text-[19px] font-semibold tracking-[-0.3px] text-ink ${titleContent ? "overflow-visible" : "overflow-hidden"}`}>{titleContent ?? title}</div>}
      {!title && !titleContent && <div aria-hidden="true" />}
      <div className="flex items-center justify-end gap-2">
        {postButton}
        {shareButton}
        {right ?? (!hideProfile && (
          <HeaderAction label="Open Account Settings" onClick={() => requireAuth(() => navigate("/account-settings"), "manage your account")} className="overflow-hidden p-0">
            {avatar ? <img src={avatar} alt="Profile" className="h-full w-full object-cover" /> : <UserRound className="h-[18px] w-[18px]" strokeWidth={2} />}
          </HeaderAction>
        ))}
      </div>
    </header>
  );
}
