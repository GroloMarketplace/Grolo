import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Store } from "lucide-react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { getMyCommunities } from "../lib/api/vendorCommunities";
import { getMyApplications } from "../lib/api/marketApplications";

function formatFee(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? `$${amount.toFixed(2)}` : "";
}
import { useCommunityUnreadCounts } from "../hooks/useCommunityUnreadCounts";

const ROLE_BADGES = {
  organizer: { label: "Organizer", className: "bg-green-100 text-green-800" },
  vendor: { label: "Approved Vendor", className: "bg-green-100 text-green-800" },
};

const APPLICATION_BADGES = {
  pending: { label: "Application Pending", className: "bg-amber-100 text-amber-800" },
  waitlisted: { label: "Waitlisted", className: "bg-orange-100 text-orange-800" },
  declined: { label: "Application Declined", className: "bg-red-100 text-red-700" },
  withdrawn: { label: "Withdrawn", className: "bg-subtle text-soft" },
  approved: { label: "Approved Vendor", className: "bg-green-100 text-green-800" },
};

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function MyVendorCommunities() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [communities, setCommunities] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { byCommunity: unreadByCommunity, byMarket: unreadByMarket } = useCommunityUnreadCounts();

  useEffect(() => {
    if (!user?.id) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    const load = () => {
      Promise.all([
        getMyCommunities(user.id).catch(() => []),
        getMyApplications(user.id).catch(() => []),
      ])
        .then(([communityRows, applicationRows]) => {
          if (cancelled) return;
          setCommunities(communityRows);
          setApplications(applicationRows);
          setError("");
        })
        .catch((loadError) => { if (!cancelled) setError(loadError?.message || "Market activity could not be loaded."); })
        .finally(() => { if (!cancelled) setLoading(false); });
    };
    load();
    if (!isSupabaseConfigured) return () => { cancelled = true; };
    const channel = supabase
      .channel(`my-vendor-communities:${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_members", filter: `user_id=eq.${user.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_communities" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_applications", filter: `vendor_id=eq.${user.id}` }, load)
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, [user?.id]);

  // Applications on markets where the user already has a community membership
  // are represented by the community card instead.
  const memberMarketIds = new Set(communities.map((community) => community.marketId).filter(Boolean));
  const applicationCards = applications.filter((application) => !memberMarketIds.has(application.marketId));
  const isEmpty = communities.length === 0 && applicationCards.length === 0;
  const isVerifiedOrganizer = Boolean(profile?.organizer_enabled && profile?.verification_status === "verified");
  const organizerCommunities = communities.filter((community) => community.role === "organizer");
  const vendorCommunities = communities.filter((community) => community.role !== "organizer");
  const showOrganizerSection = isVerifiedOrganizer || organizerCommunities.length > 0;

  const renderCommunityCard = (community) => {
    const unread = unreadByCommunity[community.id];
    const unreadTotal = (unread?.announcements ?? 0) + (unread?.resources ?? 0) + (unread?.updates ?? 0);
    const badge = ROLE_BADGES[community.role] ?? ROLE_BADGES.vendor;
    return (
      <button
        key={community.id}
        type="button"
        onClick={() => navigate(
          community.role === "organizer" && community.marketId
            ? `/markets/${community.marketId}/applications`
            : `/vendor-community/${community.id}`,
        )}
        className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 text-left"
      >
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><Store className="h-5 w-5" strokeWidth={1.5} /></div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{community.name}</p>
          {community.marketTitle && <p className="mt-0.5 truncate text-[12px] text-soft">{community.marketTitle}</p>}
        </div>
        {unreadTotal > 0 && (
          <span className="shrink-0 rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-semibold text-white">{unreadTotal > 99 ? "99+" : unreadTotal}</span>
        )}
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${badge.className}`}>{badge.label}</span>
      </button>
    );
  };

  return (
    <MobileScreenLayout>
      <Header title="My Vendor Communities" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5 pb-8">
        {loading && <p className="py-10 text-center text-[14px] text-soft">Loading market activity...</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}
        {!loading && isEmpty && (
          <div className="rounded-lg border border-line bg-surface p-6 text-center">
            <Store className="mx-auto h-8 w-8 text-soft" strokeWidth={1.5} />
            <p className="mt-3 text-[14px] font-medium">No market activity yet.</p>
            <p className="mt-1 text-[13px] text-soft">Apply to a market or organize one to see it here.</p>
            <button type="button" onClick={() => navigate("/markets")} className="mt-4 rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">Find Markets</button>
          </div>
        )}
        {showOrganizerSection && (
          <section className="mb-4 rounded-xl border border-line bg-surface p-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-brand">Market Organizer</p>
            <p className="mt-1 text-[14px] text-body">Manage your markets and vendor communities.</p>
            <button
              type="button"
              onClick={() => navigate("/markets/new")}
              className="mt-3 flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white"
            >
              <Plus className="h-4 w-4" /> Create Market
            </button>
          </section>
        )}

        {organizerCommunities.length > 0 && (
          <>
            <h2 className="mb-2 text-[12px] font-bold uppercase tracking-[0.12em] text-soft">My Markets</h2>
            <div className="mb-4 flex flex-col gap-3">
              {organizerCommunities.map(renderCommunityCard)}
            </div>
          </>
        )}

        <div className="flex flex-col gap-3">
          {vendorCommunities.map(renderCommunityCard)}
          {applicationCards.map((application) => {
            const paymentDue = application.status === "approved" && application.paymentStatus === "unpaid";
            const badge = paymentDue
              ? { label: "Payment Required", className: "bg-amber-100 text-amber-800" }
              : APPLICATION_BADGES[application.status] ?? APPLICATION_BADGES.pending;
            const updateCount = unreadByMarket[application.marketId] ?? 0;
            const fee = formatFee(application.marketBoothFee);
            return (
              <div
                key={application.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/market/${application.marketId}`)}
                onKeyDown={(event) => { if (event.key === "Enter") navigate(`/market/${application.marketId}`); }}
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface p-4 text-left"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-subtle text-soft"><Store className="h-5 w-5" strokeWidth={1.5} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{application.marketTitle || "Market"}</p>
                  <p className="mt-0.5 truncate text-[12px] text-soft">
                    {paymentDue && fee ? `Vendor Fee ${fee}` : `Submitted ${formatDate(application.createdAt)}`}{application.category ? ` · ${application.category}` : ""}
                  </p>
                </div>
                {updateCount > 0 && (
                  <span className="shrink-0 rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-semibold text-white">{updateCount > 99 ? "99+" : updateCount}</span>
                )}
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${badge.className}`}>{badge.label}</span>
                {paymentDue && (
                  <button
                    type="button"
                    onClick={(event) => { event.stopPropagation(); navigate(`/market/${application.marketId}`); }}
                    className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-[12px] font-medium text-white"
                  >
                    Pay Now
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
