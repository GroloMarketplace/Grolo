import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useProfileMode } from "../context/ProfileModeContext";
import { useBuyerSettings } from "../context/BuyerSettingsContext";
import { useSellerSettings } from "../context/SellerSettingsContext";
import ProfileAvatar from "./ProfileAvatar";
import { useAdminPendingCount } from "../hooks/useAdminPendingCount";
import { useMyVendorCommunityCount } from "../hooks/useMyVendorCommunityCount";
import { useCommunityUnreadCounts } from "../hooks/useCommunityUnreadCounts";

export default function Sidebar({ isOpen, onClose, mode = "seller" }) {
  const navigate = useNavigate();
  const [deleteStep, setDeleteStep] = useState(0);
  const [deleteText, setDeleteText] = useState("");
  const { signOut, profile } = useAuth();
  const { total: adminPendingCount } = useAdminPendingCount();
  const vendorCommunityCount = useMyVendorCommunityCount();
  const { total: unreadCommunityContent } = useCommunityUnreadCounts();
  const { canSeller, setProfileMode } = useProfileMode();
  const { settings: buyerSettings } = useBuyerSettings();
  const { getSellerProfile } = useSellerSettings();
  const avatar = mode === "seller" ? getSellerProfile("current-user").avatar : buyerSettings.avatar;

  const handleMenuClick = (action) => {
    onClose();
    action();
  };

  const sellerItems = [
    ["Store Orders", "/my-shop/orders"],
    ["Insights", "/insights"],
    ["Find Markets", "/markets"],
  ];
  const buyerItems = [
    ["Saved Items", "/saved"],
    ["Community Impact", "/community-impact"],
    ["Find Markets", "/markets"],
  ];
  const items = mode === "buyer" ? [...buyerItems] : [...sellerItems];
  if (vendorCommunityCount > 0) items.push(["My Vendor Communities", "/my-vendor-communities", unreadCommunityContent]);
  if (profile?.is_admin) items.push(["Admin Centre", "/admin-centre", adminPendingCount]);
  items.push(["Account Settings", "/account-settings"]);

  return (
    <>
      {isOpen && <div className="absolute inset-0 z-40 h-full bg-black/50" onClick={onClose} />}
      <div className={`absolute bottom-0 left-0 top-0 z-50 h-full w-64 transform bg-surface shadow-lg transition-transform duration-300 ease-in-out ${isOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-full flex-col overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="mb-6 flex shrink-0 items-center gap-3 border-b border-line pb-4">
            <ProfileAvatar profile={{ avatar, name: mode === "buyer" ? "Buyer Profile" : "My Shop" }} size="h-12 w-12" />
            <div><div className="text-[16px] font-semibold">{mode === "buyer" ? "Buyer Profile" : "My Shop"}</div><div className="text-[12px] text-soft">{mode === "buyer" ? "Buyer Account" : "Seller Account"}</div></div>
          </div>
          <h2 className="mb-6 shrink-0 text-xl font-semibold">Menu</h2>
          <nav className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto no-scrollbar">
            {items.map(([label, path, badgeCount]) => <button key={label} onClick={() => handleMenuClick(() => navigate(path, mode === "seller" ? { state: { fromSellerMenu: true } } : undefined))} className="flex shrink-0 items-center justify-between rounded-lg px-4 py-3 text-left transition-colors duration-200 hover:bg-brand hover:text-white">{label}{badgeCount > 0 && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-semibold text-white">{badgeCount > 99 ? "99+" : badgeCount}</span>}</button>)}
            {mode === "buyer" && (canSeller ? <button onClick={() => handleMenuClick(() => { setProfileMode("seller"); navigate("/shop"); })} className="shrink-0 rounded-lg px-4 py-3 text-left transition-colors duration-200 hover:bg-brand hover:text-white">Switch to Seller Profile</button> : <button onClick={() => handleMenuClick(() => navigate("/open-store"))} className="shrink-0 rounded-lg bg-brand px-4 py-3 text-left font-medium text-white transition-colors duration-200 hover:bg-brand-hover">Open a Store</button>)}
          </nav>
          <div className="mt-3 shrink-0 border-t border-line pt-3">
            <button onClick={() => handleMenuClick(() => { signOut(); navigate("/signin"); })} className="w-full rounded-lg px-4 py-3 text-left transition-colors duration-200 hover:bg-brand hover:text-white">Logout</button>
            <button type="button" onClick={() => handleMenuClick(() => { setDeleteText(""); setDeleteStep(1); })} className="mt-1 flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left text-red-600 hover:text-red-700">
              <TrashIcon />
              <span>Delete Account</span>
            </button>
          </div>
        </div>
      </div>
      {deleteStep > 0 && <DeleteAccountModal step={deleteStep} confirmation={deleteText} onConfirmationChange={setDeleteText} onClose={() => setDeleteStep(0)} onContinue={() => setDeleteStep(2)} onDelete={async () => { localStorage.clear(); sessionStorage.setItem("grolo-account-deleted", "true"); await signOut(); window.location.assign("/signin"); }} />}
    </>
  );
}

function DeleteAccountModal({ step, confirmation, onConfirmationChange, onClose, onContinue, onDelete }) {
  if (step === 2) {
    return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title"><section className="w-full max-w-[360px] rounded-2xl bg-surface p-5 shadow-2xl"><h2 id="delete-confirm-title" className="text-[20px] font-semibold">Are You Sure?</h2><p className="mt-3 text-[13px] leading-[150%] text-body">This action is permanent and cannot be reversed.</p><label className="mt-4 flex flex-col gap-2 text-[13px] font-medium">Type <span className="font-bold tracking-wider">DELETE</span><input autoFocus value={confirmation} onChange={(event) => onConfirmationChange(event.target.value)} className="rounded-lg border border-line px-3 py-3 outline-none focus:border-red-500" /></label><div className="mt-5 flex gap-3"><button type="button" onClick={onClose} className="flex-1 rounded-lg border border-line py-3 text-[14px] font-medium">Cancel</button><button type="button" disabled={confirmation !== "DELETE"} onClick={onDelete} className="flex-1 rounded-lg bg-red-600 py-3 text-[14px] font-medium text-white disabled:cursor-not-allowed disabled:opacity-40">Permanently Delete</button></div></section></div>;
  }

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-account-title"><section className="max-h-[90vh] w-full max-w-[380px] overflow-y-auto rounded-2xl bg-surface p-5 shadow-2xl"><h2 id="delete-account-title" className="text-[20px] font-semibold">We're Sorry to See You Go</h2><p className="mt-3 text-[13px] leading-[150%] text-body">Thank you for being part of the Grolo community.</p><p className="mt-3 text-[13px] font-medium">Deleting your account will permanently remove:</p><ul className="mt-2 list-disc space-y-1 pl-5 text-[12px] text-body"><li>Your profile</li><li>Messages</li><li>Followers and following</li><li>Saved items</li><li>Activity history</li><li>Reviews</li><li>Trust &amp; Reputation progress</li><li>Store profile, listings, events, promotions, and seller statistics if you have a store</li></ul><p className="mt-3 text-[12px] font-semibold text-red-600">This action cannot be undone.</p><div className="mt-5 flex gap-3"><button type="button" onClick={onClose} className="flex-1 rounded-lg border border-line py-3 text-[14px] font-medium">Keep My Account</button><button type="button" onClick={onContinue} className="flex-1 rounded-lg bg-red-600 py-3 text-[14px] font-medium text-white">Delete Account</button></div></section></div>;
}

function TrashIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
