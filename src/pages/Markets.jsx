import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Store } from "lucide-react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { MARKET_CATEGORIES, getMarkets } from "../lib/api/markets";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";

function formatDate(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function Markets({ embedded = false }) {
  const navigate = useNavigate();
  const [markets, setMarkets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [upcomingOnly, setUpcomingOnly] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      getMarkets({ status: "published" })
        .then((rows) => { if (!cancelled) { setMarkets(rows); setError(""); } })
        .catch((loadError) => { if (!cancelled) setError(loadError?.message || "Markets could not be loaded."); })
        .finally(() => { if (!cancelled) setLoading(false); });
    };
    load();
    if (!isSupabaseConfigured) return () => { cancelled = true; };
    const channel = supabase
      .channel(`markets-discovery:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "markets" }, load)
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return markets.filter((market) => {
      if (term && !`${market.title} ${market.location ?? ""}`.toLowerCase().includes(term)) return false;
      if (category && !market.acceptedCategories.includes(category)) return false;
      if (upcomingOnly) {
        const relevantDate = market.endDate || market.startDate;
        if (relevantDate && relevantDate < today) return false;
      }
      return true;
    });
  }, [markets, search, category, upcomingOnly, today]);

  const body = (
    <>
      <div className="flex flex-col gap-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-soft" />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search markets or locations" className="w-full rounded-lg border border-line bg-surface py-3 pl-9 pr-3 text-[14px] outline-none focus:border-brand" />
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          <button type="button" onClick={() => setCategory("")} className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-medium ${category === "" ? "border-brand bg-brand text-white" : "border-line bg-surface text-body"}`}>All</button>
          {MARKET_CATEGORIES.map((item) => (
            <button key={item} type="button" onClick={() => setCategory(category === item ? "" : item)} className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-medium ${category === item ? "border-brand bg-brand text-white" : "border-line bg-surface text-body"}`}>{item}</button>
          ))}
        </div>
        <label className="flex items-center gap-3 text-[14px] font-medium">
          <input type="checkbox" checked={upcomingOnly} onChange={(event) => setUpcomingOnly(event.target.checked)} className="h-4 w-4 accent-brand" />
          Upcoming markets only
        </label>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}
      {loading && <p className="py-10 text-center text-[14px] text-soft">Loading markets...</p>}
      {!loading && filtered.length === 0 && <p className="py-10 text-center text-[14px] text-soft">{markets.length === 0 ? "No published markets yet." : "No markets match your filters."}</p>}

      <div className="mt-4 flex flex-col gap-3 pb-6">
        {filtered.map((market) => {
          const dates = [formatDate(market.startDate), formatDate(market.endDate)].filter(Boolean).join(" – ");
          return (
            <button key={market.id} type="button" onClick={() => navigate(`/market/${market.id}`)} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-brand-soft">
                {market.coverImageUrl
                  ? <img src={market.coverImageUrl} alt={market.title} className="h-full w-full object-cover" />
                  : <div className="flex h-full w-full items-center justify-center text-brand"><Store className="h-6 w-6" strokeWidth={1.5} /></div>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{market.title}</p>
                {market.location && <p className="mt-0.5 truncate text-[12px] text-soft">{market.location}</p>}
                {dates && <p className="mt-0.5 text-[12px] text-soft">{dates}</p>}
                {market.acceptedCategories.length > 0 && <p className="mt-1 truncate text-[11px] text-brand">{market.acceptedCategories.join(", ")}</p>}
              </div>
              <span aria-hidden="true" className="shrink-0 text-brand">›</span>
            </button>
          );
        })}
      </div>
    </>
  );

  if (embedded) return <div className="px-4 py-4">{body}</div>;

  return (
    <MobileScreenLayout>
      <Header title="Markets" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        {body}
      </div>
    </MobileScreenLayout>
  );
}
