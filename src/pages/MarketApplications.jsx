import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import ProfileAvatar from "../components/ProfileAvatar";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { getMarket } from "../lib/api/markets";
import { APPLICATION_STATUS_LABELS, getMarketApplications, reviewMarketApplication } from "../lib/api/marketApplications";

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-green-100 text-green-800",
  waitlisted: "bg-blue-100 text-blue-800",
  declined: "bg-red-100 text-red-700",
  withdrawn: "bg-subtle text-soft",
};

const REVIEW_ACTIONS = [
  ["approved", "Approve", "bg-brand text-white"],
  ["waitlisted", "Waitlist", "border border-brand text-brand"],
  ["declined", "Decline", "border border-red-500 text-red-600"],
];

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function MarketApplications() {
  const navigate = useNavigate();
  const { marketId } = useParams();
  const { user } = useAuth();
  const [market, setMarket] = useState(null);
  const [applications, setApplications] = useState([]);
  const [vendorProfiles, setVendorProfiles] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actingId, setActingId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [marketData, rows] = await Promise.all([getMarket(marketId), getMarketApplications(marketId)]);
      setMarket(marketData);
      setApplications(rows);
      setError("");
      const vendorIds = [...new Set(rows.map((row) => row.vendorId).filter(Boolean))];
      if (vendorIds.length && isSupabaseConfigured) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, display_name, username, shop_name, store_description, avatar_url, instagram_handle, facebook_handle, tiktok_handle, youtube_handle, etsy_handle, seller_website")
          .in("id", vendorIds);
        setVendorProfiles(Object.fromEntries((profiles ?? []).map((profile) => [profile.id, profile])));
      }
    } catch (loadError) {
      setError(loadError?.message || "Applications could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [marketId]);

  useEffect(() => {
    setLoading(true);
    load();
    if (!isSupabaseConfigured) return undefined;
    const channel = supabase
      .channel(`market-applications:${marketId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_applications", filter: `market_id=eq.${marketId}` }, () => load())
      .subscribe();
    return () => { channel.unsubscribe(); };
  }, [marketId, load]);

  const review = async (application, status) => {
    setActingId(application.id);
    setError("");
    try {
      const updated = await reviewMarketApplication(application.id, status);
      setApplications((current) => current.map((item) => item.id === application.id ? { ...item, status: updated?.status ?? status } : item));
    } catch (reviewError) {
      setError(reviewError?.message || "The application could not be updated.");
    } finally {
      setActingId(null);
    }
  };

  const isOwner = market?.organizerId === user?.id;

  if (loading) {
    return <MobileScreenLayout><Header title="Applications" onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }

  if (!market || !isOwner) {
    return (
      <MobileScreenLayout>
        <Header title="Applications" onBack={() => navigate(-1)} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[14px] text-body">{error || "Applications are only visible to the market organizer."}</p>
          <button type="button" onClick={() => navigate(`/market/${marketId}`)} className="rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">View Market</button>
        </div>
      </MobileScreenLayout>
    );
  }

  return (
    <MobileScreenLayout>
      <Header title="Applications" onBack={() => navigate(`/market/${marketId}`)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        <section className="mb-4 rounded-lg border border-line bg-surface p-4">
          <h2 className="text-[17px] font-semibold">{market.title}</h2>
          <p className="mt-1 text-[12px] text-soft">{applications.length} application{applications.length === 1 ? "" : "s"}</p>
        </section>
        {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}
        {!loading && applications.length === 0 && <p className="py-10 text-center text-[14px] text-soft">No vendor applications yet.</p>}
        <div className="flex flex-col gap-3 pb-6">
          {applications.map((application) => {
            const vendor = vendorProfiles[application.vendorId] ?? {};
            const vendorName = vendor.shop_name || vendor.display_name || vendor.username || "Vendor";
            const reviewable = !["withdrawn", "declined"].includes(application.status);
            return (
              <article key={application.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex items-start gap-3">
                  <ProfileAvatar profile={{ avatar: vendor.avatar_url, name: vendorName }} size="h-12 w-12" className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">{vendorName}</p>
                    {vendor.shop_name && vendor.shop_name !== vendorName && <p className="truncate text-[12px] text-soft">{vendor.display_name || vendor.username}</p>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${STATUS_STYLES[application.status] ?? STATUS_STYLES.pending}`}>{APPLICATION_STATUS_LABELS[application.status] ?? application.status}</span>
                </div>
                <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
                  {application.category && <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Category</dt><dd>{application.category}</dd></div>}
                  {application.message && <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Message</dt><dd className="min-w-0 flex-1 whitespace-pre-wrap">{application.message}</dd></div>}
                  {application.organizerNotes && <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Notes</dt><dd className="min-w-0 flex-1 whitespace-pre-wrap">{application.organizerNotes}</dd></div>}
                  <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Submitted</dt><dd>{formatDate(application.createdAt)}</dd></div>
                </dl>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => navigate(`/profile/${application.vendorId}`)} className="flex-1 rounded-lg border border-line py-1.5 text-[12px] font-medium text-body">View Vendor Profile</button>
                  <button type="button" onClick={() => navigate(`/seller/${application.vendorId}`)} className="flex-1 rounded-lg border border-line py-1.5 text-[12px] font-medium text-body">View Store</button>
                </div>
                {reviewable && (
                  <div className="mt-2 flex gap-2">
                    {REVIEW_ACTIONS.map(([status, label, styles]) => (
                      <button key={status} type="button" disabled={actingId === application.id || application.status === status} onClick={() => review(application, status)} className={`flex-1 rounded-lg py-2 text-[13px] font-medium disabled:opacity-50 ${styles}`}>{label}</button>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
