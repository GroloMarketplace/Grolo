import { Component, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BadgeCheck, Store } from "lucide-react";
import { getMarkets } from "../lib/api/markets";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { isWithinDiscoveryRadius } from "../utils/locationRadius";

const DEFAULT_LIMIT = 3;

function formatDate(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function marketDates(market) {
  const start = formatDate(market.startDate);
  const end = formatDate(market.endDate);
  if (start && end && start !== end) return `${start} – ${end}`;
  return start || end;
}

function applicationsOpen(market, today) {
  if (!market.applicationDeadline) return true;
  return market.applicationDeadline >= today;
}

class MarketsSectionBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("UpcomingMarketsSection render error", error, errorInfo);
  }

  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

export default function UpcomingMarketsSection(props) {
  return (
    <MarketsSectionBoundary>
      <UpcomingMarketsSectionInner {...props} />
    </MarketsSectionBoundary>
  );
}

function UpcomingMarketsSectionInner({ location, radius, limit = DEFAULT_LIMIT }) {
  const navigate = useNavigate();
  const [markets, setMarkets] = useState([]);
  const [organizers, setOrganizers] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const rows = await getMarkets({ status: "published" });
        if (cancelled) return;
        setMarkets(rows);
        const organizerIds = [...new Set(rows.map((market) => market.organizerId).filter(Boolean))];
        if (isSupabaseConfigured && organizerIds.length > 0) {
          const { data } = await supabase
            .from("profiles")
            .select("id, display_name, username, organizer_name, verification_status")
            .in("id", organizerIds);
          if (!cancelled && data) {
            setOrganizers(Object.fromEntries(data.map((profile) => [profile.id, profile])));
          }
        }
      } catch (error) {
        console.error("Unable to load upcoming markets", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    if (!isSupabaseConfigured) return () => { cancelled = true; };
    const channel = supabase
      .channel(`feed-upcoming-markets:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "markets" }, load)
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = useMemo(() => {
    return markets
      .filter((market) => {
        if (!market.startDate || market.startDate < today) return false;
        if (market.endDate && market.endDate < today) return false;
        return isWithinDiscoveryRadius(market, location, radius);
      })
      .sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""))
      .slice(0, limit);
  }, [markets, location, radius, today, limit]);

  if (loading) return null;
  if (upcoming.length === 0) {
    return (
      <section className="border-b border-line px-4 py-4">
        <h2 className="text-[16px] font-semibold">Upcoming Markets Near You</h2>
        <p className="mt-1 text-[13px] text-soft">Discover local markets, vendor events, and community shopping experiences.</p>
        <div className="mt-3 rounded-xl border border-line bg-subtle p-4 text-center">
          <p className="text-[14px] text-body">No upcoming markets in your area yet.</p>
          <button type="button" onClick={() => navigate("/markets")} className="mt-3 rounded-lg bg-brand px-4 py-2 text-[13px] font-semibold text-white">Browse All Markets</button>
        </div>
      </section>
    );
  }

  return (
    <section className="border-b border-line px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold">Upcoming Markets Near You</h2>
          <p className="mt-1 text-[13px] text-soft">Discover local markets, vendor events, and community shopping experiences.</p>
        </div>
        <button type="button" onClick={() => navigate("/markets")} className="shrink-0 text-[13px] font-semibold text-brand">View All</button>
      </div>
      <div className="mt-3 flex flex-col gap-3">
        {upcoming.map((market) => {
          const organizer = organizers[market.organizerId];
          const organizerName = organizer?.organizer_name || organizer?.display_name || organizer?.username || "Market Organizer";
          const verified = organizer?.verification_status === "verified";
          const dates = marketDates(market);
          const open = applicationsOpen(market, today);
          return (
            <article key={market.id} className="overflow-hidden rounded-xl border border-line bg-surface">
              <button type="button" onClick={() => navigate(`/market/${market.id}`)} className="block w-full text-left">
                <div className="relative aspect-[16/9] w-full bg-brand-soft">
                  {market.coverImageUrl
                    ? <img src={market.coverImageUrl} alt={market.title} className="h-full w-full object-cover" loading="lazy" />
                    : <div className="flex h-full w-full items-center justify-center text-brand"><Store className="h-10 w-10" strokeWidth={1.3} /></div>}
                </div>
                <div className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{market.title}</h3>
                    {open && <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">Applications Open</span>}
                  </div>
                  {market.location && <p className="mt-0.5 truncate text-[12px] text-soft">{market.location}</p>}
                  {dates && <p className="mt-0.5 text-[12px] text-soft">{dates}</p>}
                  <p className="mt-1 flex items-center gap-1 text-[12px] text-body">
                    <span className="truncate">Organized by {organizerName}</span>
                    {verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-brand" aria-label="Verified organizer" />}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-soft">
                    {market.vendorCapacity != null && <span>Capacity: {market.vendorCapacity} vendors</span>}
                    {market.applicationDeadline && <span>Deadline: {formatDate(market.applicationDeadline)}</span>}
                  </div>
                </div>
              </button>
              <div className="border-t border-line px-3 py-2">
                <button type="button" onClick={() => navigate(`/market/${market.id}`)} className="w-full rounded-lg bg-brand py-2 text-[13px] font-semibold text-white">View Market</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
