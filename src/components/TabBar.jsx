import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { readNavigationState, writeNavigationState } from "../hooks/navigationState";
import { useProfileMode } from "../context/ProfileModeContext";
import { useCart } from "../context/CartContext";
import { useListings } from "../context/ListingContext";
import { getActiveCartTotalQuantity } from "../utils/cartGrouping";
import { useMessages } from "../context/MessageContext";
import { useOrders } from "../context/OrderContext";
import { useAuth } from "../context/AuthContext";
import { useAuthPrompt } from "../context/AuthPromptContext";

const tabs = [
  {
    to: "/",
    label: "Home",
    icon: (active) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12.594 1.994c-.346-.283-.843-.283-1.189 0L1.343 10.244a1.1 1.1 0 0 0-.288 1.34c.133.373.487.622.883.622h1.457l.745 8.142c.074.804.748 1.42 1.556 1.42h3.49c.345 0 .625-.28.625-.625v-4.803c0-1.875 1.53-1.875 1.875-1.875h.625c.345 0 1.875 0 1.875 1.875v4.803c0 .345.28.625.625.625h3.49c.808 0 1.483-.616 1.556-1.42l.745-8.142h1.457c.396 0 .75-.25.883-.622a1.1 1.1 0 0 0-.288-1.34L12.594 1.994Z"
          fill="none"
          stroke={active ? "#098863" : "currentColor"}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: "/search",
    label: "Search",
    icon: (active) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M21 21l-4.35-4.35M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z"
          stroke={active ? "#098863" : "currentColor"}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    to: "/messages",
    label: "Messages",
    icon: (active) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M4 20a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4Zm8-7L4 8v10h16V8l-8 5Zm0-2 8-5H4l8 5Z"
          fill={active ? "#098863" : "currentColor"}
        />
      </svg>
    ),
  },
  {
    to: "/cart",
    label: "Cart",
    icon: (active) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M22.56 3c.7 0 1.18.7.94 1.35-.15.39-.52.65-.94.65h-.86a.5.5 0 0 0-.48.36l-3.16 10.93a1 1 0 0 1-.96.71H5.28a1 1 0 0 1-.92-.61L.58 7.39A1 1 0 0 1 1.5 6h13.99a1 1 0 0 1 .96 1.27A1 1 0 0 1 15.49 8H3.76a.5.5 0 0 0-.46.69L5.82 14.7a.5.5 0 0 0 .46.3h9.72a.5.5 0 0 0 .48-.36l3.1-10.91A1 1 0 0 1 20.56 3h2ZM8.5 18a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm5 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z"
          fill={active ? "#098863" : "currentColor"}
        />
      </svg>
    ),
  },
  {
    to: "/shop",
    label: "Profile",
    icon: (active) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"
          fill="none"
          stroke={active ? "#098863" : "currentColor"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx="12"
          cy="7"
          r="4"
          fill="none"
          stroke={active ? "#098863" : "currentColor"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
];

export default function TabBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { profileMode } = useProfileMode();
  const { user, isAuthenticated } = useAuth();
  const { promptAuth } = useAuthPrompt();
  const { getNewSellerOrderCount, markSellerOrdersSeen } = useOrders();
  const { items } = useCart();
  const { listings } = useListings();
  const { unreadCount: unreadMessageCount } = useMessages();
  const totalQuantity = getActiveCartTotalQuantity(items, listings);
  const profileType = profileMode === "seller" ? "seller" : "buyer";
  const profilePath = profileType === "seller" ? "/shop" : "/profile";
  const newSellerOrderCount = profileType === "seller" ? getNewSellerOrderCount(user?.id) : 0;
  const isSearchRoute = location.pathname === "/search";
  const savedSearchState = readNavigationState("search", {});
  const searchPath = isSearchRoute
    ? { pathname: "/search", state: { resetSearch: true } }
    : savedSearchState.currentProductId
      ? { pathname: `/product/${savedSearchState.currentProductId}`, state: { fromSearch: true } }
      : savedSearchState.currentRoutePath
        ? { pathname: savedSearchState.currentRoutePath, state: { fromSearch: true } }
        : savedSearchState.currentRoute === "featured"
          ? { pathname: "/featured", state: { fromSearch: true } }
          : "/search";
  const handleProfileClick = (event) => {
    if (!isAuthenticated) {
      event.preventDefault();
      promptAuth("view your profile");
      return;
    }
    if (profileType === "seller") markSellerOrdersSeen(user?.id);
  };
  const handleMessagesClick = (event) => {
    if (isAuthenticated) return;
    event.preventDefault();
    promptAuth("message sellers");
  };
  const handleSearchClick = (event) => {
    if (isSearchRoute) {
      writeNavigationState("search", { tab: "Local", query: "", scrollTop: 0 });
      return;
    }
    if (!savedSearchState.currentProductId) return;
    event.preventDefault();
    const previousSearchPath = savedSearchState.currentRoutePath ?? (savedSearchState.currentRoute === "featured" ? "/featured" : "/search");
    navigate(previousSearchPath, { replace: true, state: { fromSearch: true } });
    navigate(`/product/${savedSearchState.currentProductId}`, { state: { fromSearch: true } });
  };

  return (
    <div className="absolute bottom-0 left-0 right-0 bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-0.5px_0_0_rgba(0,0,0,0.1)]">
      <div className="flex h-[64px]">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to === "/shop" ? profilePath : tab.to === "/" ? { pathname: "/", state: { tab: "Your Community" } } : tab.to === "/search" ? searchPath : tab.to}
            onClick={tab.to === "/shop" ? handleProfileClick : tab.to === "/search" ? handleSearchClick : tab.to === "/messages" ? handleMessagesClick : undefined}
            end={tab.to === "/"}
            className="flex-1 flex items-center justify-center"
          >
            {({ isActive }) => (
              <span className="relative">
                {tab.icon(isActive)}
                {tab.to === "/cart" && totalQuantity > 0 && (
                  <span className="absolute -right-2 -top-2 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold leading-4 text-white">
                    {totalQuantity}
                  </span>
                )}
                {tab.to === "/messages" && unreadMessageCount > 0 && (
                  <span aria-label={`${unreadMessageCount} unread messages`} className="absolute -right-2 -top-2 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-[#C85A3F] px-1 text-[10px] font-semibold leading-4 text-white">
                    {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
                  </span>
                )}
                {tab.to === "/shop" && newSellerOrderCount > 0 && (
                  <span aria-label={`${newSellerOrderCount} new orders`} className="absolute -right-2 -top-2 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-[#C85A3F] px-1 text-[10px] font-semibold leading-4 text-white">
                    {newSellerOrderCount > 99 ? "99+" : newSellerOrderCount}
                  </span>
                )}
              </span>
            )}
          </NavLink>
        ))}
      </div>
      <div className="flex justify-center pb-2" />
    </div>
  );
}
