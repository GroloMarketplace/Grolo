import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Store } from "lucide-react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { getMarket, MARKET_STATUS_LABELS } from "../lib/api/markets";
import { ACTIVE_APPLICATION_STATUSES, APPLICATION_STATUS_LABELS, getMyApplicationForMarket, isVendorParticipant } from "../lib/api/marketApplications";
import { getMarketSchedule } from "../lib/api/marketSchedule";
import { getCommunityByMarket, markCommunityUpdatesRead } from "../lib/api/vendorCommunities";

const STATUS_STYLES = {
  draft: "bg-subtle text-soft",
  published: "bg-green-100 text-green-800",
  closed: "bg-subtle text-soft",
};

function formatTime(value) {
  if (!value) return "";
  const [hours, minutes] = value.split(":").map(Number);
  if (!Number.isFinite(hours)) return value;
  const suffix = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${String(minutes ?? 0).padStart(2, "0")} ${suffix}`;
}

function formatScheduleDate(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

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
  const [community, setCommunity] = useState(null);
  const [payNotice, setPayNotice] = useState(false);
  const [metrics, setMetrics] = useState(null);
  const [scheduleDays, setScheduleDays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isOwner = market?.organizerId === user?.id;

  // Viewing the market clears any unread status updates addressed to this user
  // (e.g. waitlisted/declined applicants who can't open the community).
  useEffect(() => {
    if (!market?.id || !user?.id || isOwner) return;
    markCommunityUpdatesRead(market.id).catch(() => {});
  }, [market?.id, user?.id, isOwner]);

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
        getMarketSchedule(data.id)
          .then((days) => { if (!cancelled) setScheduleDays(days); })
          .catch(() => {});
        if (user?.id && data.status === "published") {
          getMyApplicationForMarket(data.id, user.id)
            .then(async (app) => {
              if (cancelled) return;
              setApplication(app);
              if (app && isVendorParticipant(app)) {
                getCommunityByMarket(data.id)
                  .then((communityData) => { if (!cancelled) setCommunity(communityData); })
                  .catch(() => {});
              }
            })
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

  useEffect(() => {
    if (!isOwner || !market?.id || !isSupabaseConfigured) return undefined;
    let cancelled = false;
    const loadMetrics = async () => {
      const { data, error: metricsError } = await supabase
        .from("market_applications")
        .select("status, payment_status")
        .eq("market_id", market.id);
      if (cancelled || metricsError) return;
      const counts = { received: 0, paymentRequired: 0, paidVendors: 0, waitlisted: 0, declined: 0 };
      for (const row of data ?? []) {
        counts.received += 1;
        if (row.status === "approved" && row.payment_status === "unpaid") counts.paymentRequired += 1;
        else if (row.status === "approved" && ["paid", "not_required"].includes(row.payment_status ?? "not_required")) counts.paidVendors += 1;
        else if (row.status === "waitlisted") counts.waitlisted += 1;
        else if (row.status === "declined") counts.declined += 1;
      }
      setMetrics(counts);
    };
    loadMetrics();
    const channel = supabase
      .channel(`market-metrics:${market.id}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_applications", filter: `market_id=eq.${market.id}` }, loadMetrics)
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, [isOwner, market?.id]);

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
  const scheduleGroups = scheduleDays.reduce((groups, day) => {
    (groups[day.date] ??= []).push(day);
    return groups;
  }, {});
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
              {scheduleDays.length > 0
                ? <div className="flex justify-between gap-3"><dt className="text-soft">Schedule</dt><dd className="text-right font-medium">{scheduleDays.length} market {scheduleDays.length === 1 ? "day" : "days"}</dd></div>
                : dates.length > 0 && <div className="flex justify-between gap-3"><dt className="text-soft">Dates</dt><dd className="text-right font-medium">{dates.join(" – ")}</dd></div>}
              {formatDate(market.applicationDeadline) && <div className="flex justify-between gap-3"><dt className="text-soft">Application Deadline</dt><dd className="text-right font-medium">{formatDate(market.applicationDeadline)}</dd></div>}
              {market.vendorCapacity != null && <div className="flex justify-between gap-3"><dt className="text-soft">Vendor Capacity</dt><dd className="text-right font-medium">{market.vendorCapacity} vendors</dd></div>}
              <div className="flex justify-between gap-3"><dt className="text-soft">Booth Fee</dt><dd className="text-right font-medium">{Number(market.boothFee) > 0 ? `$${Number(market.boothFee).toFixed(2)}` : "Free Vendor Participation"}</dd></div>
            </dl>
            {Number(market.boothFee) > 0 && <p className="mt-3 rounded-lg bg-brand-soft p-3 text-[12px] leading-[140%] text-body">Online vendor payments coming soon. Additional processing and platform fees may apply.</p>}
            {market.acceptedCategories.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {market.acceptedCategories.map((category) => <span key={category} className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand">{category}</span>)}
              </div>
            )}
          </section>

          {scheduleDays.length > 0 && (
            <section className="rounded-lg border border-line bg-surface p-4">
              <h2 className="mb-3 text-[15px] font-semibold">Market Schedule</h2>
              <ul className="flex flex-col gap-3">
                {Object.entries(scheduleGroups).map(([date, days]) => (
                  <li key={date}>
                    <p className="text-[13px] font-medium text-ink">{formatScheduleDate(date)}</p>
                    <p className="mt-0.5 text-[12px] text-soft">
                      {days.map((day) => `${formatTime(day.startTime)} – ${formatTime(day.endTime)}`).join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {isOwner && metrics && (
            <section className="rounded-lg border border-line bg-surface p-4">
              <h2 className="mb-3 text-[15px] font-semibold">Application Overview</h2>
              <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-subtle p-3"><dt className="text-[11px] font-medium uppercase tracking-wide text-soft">Applications Received</dt><dd className="mt-1 text-[20px] font-semibold">{metrics.received}</dd></div>
                <div className="rounded-lg bg-subtle p-3"><dt className="text-[11px] font-medium uppercase tracking-wide text-soft">Payment Required</dt><dd className="mt-1 text-[20px] font-semibold">{metrics.paymentRequired}</dd></div>
                <div className="rounded-lg bg-subtle p-3"><dt className="text-[11px] font-medium uppercase tracking-wide text-soft">Paid Vendors</dt><dd className="mt-1 text-[20px] font-semibold">{metrics.paidVendors}{market.vendorCapacity != null ? <span className="text-[13px] font-normal text-soft"> / {market.vendorCapacity}</span> : null}</dd></div>
                <div className="rounded-lg bg-subtle p-3"><dt className="text-[11px] font-medium uppercase tracking-wide text-soft">Waitlisted</dt><dd className="mt-1 text-[20px] font-semibold">{metrics.waitlisted}</dd></div>
                <div className="rounded-lg bg-subtle p-3"><dt className="text-[11px] font-medium uppercase tracking-wide text-soft">Declined</dt><dd className="mt-1 text-[20px] font-semibold">{metrics.declined}</dd></div>
              </dl>
            </section>
          )}

          {isOwner ? (
            <button type="button" onClick={() => navigate(`/markets/${market.id}/applications`)} className="w-full rounded-lg bg-brand py-3 text-[15px] font-medium text-white">View Applications</button>
          ) : market.status === "published" ? (
            application && application.status === "approved" && application.paymentStatus === "unpaid" ? (
              <section className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                <p className="text-[11px] font-medium uppercase tracking-wide text-amber-700">Payment Required</p>
                <p className="mt-1 text-[16px] font-semibold">Vendor Fee {Number(market.boothFee) > 0 ? `$${Number(market.boothFee).toFixed(2)}` : ""}</p>
                <p className="mt-1 text-[13px] text-body">Your application was approved. Pay the vendor fee to unlock your community, group chat, resources, and booth assignment.</p>
                {market.paymentInstructions && (
                  <p className="mt-2 whitespace-pre-wrap rounded-lg bg-surface p-3 text-[12px] leading-[140%] text-body">{market.paymentInstructions}</p>
                )}
                <button type="button" onClick={() => setPayNotice(true)} className="mt-3 w-full rounded-lg bg-brand py-2.5 text-[14px] font-medium text-white">Pay Now</button>
                {payNotice && <p className="mt-2 text-center text-[12px] text-soft">Online checkout is coming soon — please use the payment instructions above or contact the organizer.</p>}
                <button type="button" onClick={() => navigate("/my-vendor-communities")} className="mt-2 w-full rounded-lg border border-brand py-2.5 text-[14px] font-medium text-brand">My Vendor Communities</button>
              </section>
            ) : application && isVendorParticipant(application) ? (
              <section className="rounded-lg border border-line p-4 text-center">
                <p className="text-[14px] font-medium">You're an approved vendor{application.paymentStatus === "paid" ? " — payment confirmed" : ""}.</p>
                {community && (
                  <button type="button" onClick={() => navigate(`/vendor-community/${community.id}`)} className="mt-3 w-full rounded-lg bg-brand py-2.5 text-[14px] font-medium text-white">Open Vendor Community</button>
                )}
                <button type="button" onClick={() => navigate("/my-vendor-communities")} className="mt-2 w-full rounded-lg border border-brand py-2.5 text-[14px] font-medium text-brand">My Vendor Communities</button>
              </section>
            ) : application && ACTIVE_APPLICATION_STATUSES.includes(application.status) ? (
              <section className="rounded-lg border border-line p-4 text-center">
                <p className="text-[14px] font-medium">Your application: {application.status === "pending" ? "Pending Review" : APPLICATION_STATUS_LABELS[application.status]}</p>
                <button type="button" onClick={() => navigate("/my-vendor-communities")} className="mt-3 w-full rounded-lg border border-brand py-2.5 text-[14px] font-medium text-brand">My Vendor Communities</button>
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
