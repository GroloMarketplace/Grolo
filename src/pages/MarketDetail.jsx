import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Store } from "lucide-react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { getMarket, MARKET_STATUS_LABELS } from "../lib/api/markets";
import { ACTIVE_APPLICATION_STATUSES, APPLICATION_STATUS_LABELS, getMyApplicationForMarket } from "../lib/api/marketApplications";

const STATUS_STYLES = {
  draft: "bg-subtle text-soft",
  published: "bg-green-100 text-green-800",
  closed: "bg-subtle text-soft",
};

function formatDate(value) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

export default function MarketDetail() {
  const navigate = useNavigate();
  const { marketId } = useParams();
  const { user } = useAuth();
  const [market, setMarket] = useState(null);
  const [organizer, setOrganizer] = useState(null);
  const [application, setApplication] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getMarket(marketId)
      .then(async (data) => {
        if (cancelled) return;
        if (!data || (data.status === "draft" && data.organizerId !== user?.id)) {
          setError("Market not found.");
          setLoading(false);
          return;
        }
        setMarket(data);
        if (user?.id && data.status === "published") {
          getMyApplicationForMarket(data.id, user.id)
            .then((app) => { if (!cancelled) setApplication(app); })
            .catch(() => {});
        }
        if (isSupabaseConfigured && data.organizerId) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("id, display_name, username, organizer_name, organizer_organization_name, avatar_url, verification_status")
            .eq("id", data.organizerId)
            .maybeSingle();
          if (!cancelled) setOrganizer(profile ?? null);
        }
        if (!cancelled) setLoading(false);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError?.message || "Market could not be loaded.");
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [marketId, user?.id]);

  if (loading) {
    return <MobileScreenLayout><Header title="Market" onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }

  if (error || !market) {
    return (
      <MobileScreenLayout>
        <Header title="Market" onBack={() => navigate(-1)} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[14px] text-body">{error || "Market not found."}</p>
          <button type="button" onClick={() => navigate("/markets")} className="rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">Browse Markets</button>
        </div>
      </MobileScreenLayout>
    );
  }

  const organizerName = organizer?.organizer_name || organizer?.display_name || organizer?.username || "Market Organizer";
  const verified = organizer?.verification_status === "verified";
  const isOwner = market.organizerId === user?.id;
  const dates = [formatDate(market.startDate), formatDate(market.endDate)].filter(Boolean);

  return (
    <MobileScreenLayout>
      <Header title="Market" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
        <div className="relative h-56 w-full bg-brand-soft">
          {market.coverImageUrl
            ? <img src={market.coverImageUrl} alt={market.title} className="h-full w-full object-cover" />
            : <div className="flex h-full w-full items-center justify-center text-brand"><Store aria-hidden="true" className="h-16 w-16" strokeWidth={1.3} /></div>}
          <span className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLES[market.status] ?? STATUS_STYLES.draft}`}>{MARKET_STATUS_LABELS[market.status] ?? market.status}</span>
        </div>
        <div className="flex flex-col gap-5 px-4 py-5 pb-8">
          <section>
            <h1 className="text-[22px] font-semibold tracking-[-0.3px]">{market.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {verified && <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand">✓ Verified Organizer</span>}
              {market.location && <span className="text-[13px] text-soft">{market.location}</span>}
            </div>
            <p className="mt-3 text-[13px] text-body">Organized by <span className="font-medium text-ink">{organizerName}</span></p>
          </section>

          {market.description && (
            <section className="rounded-lg border border-line bg-surface p-4">
              <p className="whitespace-pre-wrap text-[14px] leading-[150%] text-body">{market.description}</p>
            </section>
          )}

          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="mb-3 text-[15px] font-semibold">Details</h2>
            <dl className="flex flex-col gap-2.5 text-[13px]">
              {dates.length > 0 && <div className="flex justify-between gap-3"><dt className="text-soft">Dates</dt><dd className="text-right font-medium">{dates.join(" – ")}</dd></div>}
              {formatDate(market.applicationDeadline) && <div className="flex justify-between gap-3"><dt className="text-soft">Application Deadline</dt><dd className="text-right font-medium">{formatDate(market.applicationDeadline)}</dd></div>}
              {market.vendorCapacity != null && <div className="flex justify-between gap-3"><dt className="text-soft">Vendor Capacity</dt><dd className="text-right font-medium">{market.vendorCapacity} vendors</dd></div>}
            </dl>
            {market.acceptedCategories.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {market.acceptedCategories.map((category) => <span key={category} className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand">{category}</span>)}
              </div>
            )}
          </section>

          {isOwner ? (
            <button type="button" onClick={() => navigate(`/markets/${market.id}/applications`)} className="w-full rounded-lg bg-brand py-3 text-[15px] font-medium text-white">View Applications</button>
          ) : market.status === "published" ? (
            application && ACTIVE_APPLICATION_STATUSES.includes(application.status) ? (
              <section className="rounded-lg border border-line p-4 text-center">
                <p className="text-[14px] font-medium">Your application: {APPLICATION_STATUS_LABELS[application.status]}</p>
                <button type="button" onClick={() => navigate("/my-market-applications")} className="mt-3 w-full rounded-lg border border-brand py-2.5 text-[14px] font-medium text-brand">My Market Applications</button>
              </section>
            ) : (
              <button type="button" onClick={() => navigate(`/market/${market.id}/apply`)} className="w-full rounded-lg bg-brand py-3 text-[15px] font-medium text-white">Apply as Vendor</button>
            )
          ) : null}

          {isOwner && market.status === "draft" && (
            <button type="button" onClick={() => navigate(`/markets/${market.id}/edit`)} className="w-full rounded-lg border border-brand py-3 text-[14px] font-medium text-brand">Edit Market</button>
          )}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
