import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { MARKET_STATUS_LABELS, getMyMarkets } from "../lib/api/markets";

const VERIFICATION_STATUS = {
  unverified: { label: "Unverified Organizer", dot: "bg-soft", description: "Verification helps vendors identify legitimate market organizers and builds trust within the Grolo community." },
  pending: { label: "Verification Pending", dot: "bg-amber-400", description: "Your verification request has been submitted for review." },
  verified: { label: "Verified Organizer", dot: "bg-green-500", description: "Your organization has been verified by Grolo." },
};

export function OrganizerStatusCard() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const status = VERIFICATION_STATUS[profile?.verification_status] ?? VERIFICATION_STATUS.unverified;
  const pending = profile?.verification_status === "pending";
  const verified = profile?.verification_status === "verified";

  return (
    <div className="rounded-lg bg-brand-soft p-4">
      <div className="text-[14px] font-medium">Organizer Status</div>
      <div className="mt-2 flex items-center gap-2">
        <span className={`h-3 w-3 rounded-full ${status.dot}`} aria-hidden="true" />
        <span className="text-[14px] font-semibold">{status.label}</span>
      </div>
      <p className="mt-2 text-[12px] leading-[140%] text-soft">{status.description}</p>
      {!pending && !verified && (
        <button type="button" onClick={() => navigate("/organizer-verification")} className="mt-3 rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">Get Verified</button>
      )}
    </div>
  );
}

const FUTURE_FEATURES = [
  "Review Vendor Applications",
  "Vendor Payments",
];

export function useOrganizerStatus() {
  const { profile } = useAuth();
  return Boolean(profile?.organizer_enabled);
}

export function OrganizerActivationCard({ compact = false }) {
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState("");
  const enabled = Boolean(profile?.organizer_enabled);

  const activate = async () => {
    if (!user?.id) return;
    setActivating(true);
    setError("");
    try {
      if (isSupabaseConfigured) {
        const { error: updateError } = await supabase
          .from("profiles")
          .update({ organizer_enabled: true })
          .eq("id", user.id);
        if (updateError) throw updateError;
        await refreshProfile(user.id);
      }
      navigate("/organizer-hub");
    } catch (err) {
      setError(err?.message || "We couldn't activate Organizer Hub. Please try again.");
    } finally {
      setActivating(false);
    }
  };

  if (enabled) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg bg-brand-soft p-3">
        <div>
          <div className="text-[14px] font-medium">Organizer Hub</div>
          <div className="text-[12px] text-soft">Active on your account</div>
        </div>
        <button type="button" onClick={() => navigate("/organizer-hub")} className="rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">Open Hub</button>
      </div>
    );
  }

  return (
    <div className={`rounded-lg bg-brand-soft ${compact ? "p-3" : "p-4"}`}>
      <div className="text-[14px] font-medium">Become a Market Organizer</div>
      <div className="mt-1 text-[12px] text-soft">Manage vendor markets, review applications, and grow your local community.</div>
      <button type="button" disabled={activating} onClick={activate} className="mt-3 rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white disabled:opacity-50">
        {activating ? "Activating…" : "Activate Organizer Hub"}
      </button>
      {error && <p role="alert" className="mt-2 text-[12px] text-red-600">{error}</p>}
    </div>
  );
}

function MyMarketsSection() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [markets, setMarkets] = useState([]);
  const [loading, setLoading] = useState(true);
  const verificationStatus = profile?.verification_status ?? "unverified";
  const verified = verificationStatus === "verified";

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    getMyMarkets(user.id)
      .then((rows) => { if (!cancelled) setMarkets(rows); })
      .catch((error) => console.error("Unable to load markets", error))
      .finally(() => { if (!cancelled) setLoading(false); });
    const channel = supabase
      .channel(`organizer-markets:${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "markets", filter: `organizer_id=eq.${user.id}` }, () => {
        getMyMarkets(user.id).then((rows) => { if (!cancelled) setMarkets(rows); }).catch(() => {});
      })
      .subscribe();
    return () => { cancelled = true; channel.unsubscribe(); };
  }, [user?.id]);

  const marketDates = (market) => [market.startDate, market.endDate].filter(Boolean).join(" – ");

  return (
    <section className="rounded-lg border border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[17px] font-semibold">My Markets</h2>
        <button type="button" onClick={() => navigate("/markets")} className="text-[12px] font-medium text-brand">Browse Markets <span aria-hidden="true">›</span></button>
      </div>

      {verified ? (
        <button type="button" onClick={() => navigate("/markets/new")} className="mb-4 w-full rounded-lg bg-brand py-2.5 text-[14px] font-medium text-white">Create Market</button>
      ) : (
        <p className="mb-4 rounded-lg bg-brand-soft p-3 text-[12px] text-body">
          {verificationStatus === "pending" ? "Your verification request is currently under review." : "Verification is required before creating markets."}
        </p>
      )}

      {loading && <p className="py-4 text-center text-[13px] text-soft">Loading markets...</p>}
      {!loading && markets.length === 0 && <p className="py-4 text-center text-[13px] text-soft">You haven't created any markets yet.</p>}
      <div className="flex flex-col gap-3">
        {markets.map((market) => (
          <div key={market.id} className="rounded-lg border border-line p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{market.title}</p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${market.status === "published" ? "bg-green-100 text-green-800" : "bg-subtle text-soft"}`}>{MARKET_STATUS_LABELS[market.status] ?? market.status}</span>
            </div>
            <p className="mt-1 text-[12px] text-soft">{[market.location, marketDates(market)].filter(Boolean).join(" · ") || "Details pending"}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => navigate(`/market/${market.id}`)} className="flex-1 rounded-lg border border-brand py-1.5 text-[12px] font-medium text-brand">View</button>
              <button type="button" onClick={() => navigate(`/markets/${market.id}/edit`)} className="flex-1 rounded-lg border border-line py-1.5 text-[12px] font-medium text-body">Edit</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function OrganizerHub() {
  const navigate = useNavigate();
  const enabled = useOrganizerStatus();

  return (
    <MobileScreenLayout>
      <Header title="Organizer Hub" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        <div className="flex flex-col gap-5 pb-6">
          <section className="rounded-lg border border-line bg-surface p-4">
            <OrganizerStatusCard />
          </section>

          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="text-[17px] font-semibold">Welcome to Organizer Hub.</h2>
            <p className="mt-2 text-[13px] leading-[140%] text-body">
              Organizer Hub is where you'll manage vendor markets and grow your local community. These tools are on the way — here's what's coming.
            </p>
          </section>

          {!enabled && (
            <section className="rounded-lg border border-line bg-surface p-4">
              <h2 className="mb-3 text-[17px] font-semibold">Get Started</h2>
              <OrganizerActivationCard />
            </section>
          )}

          {enabled && <MyMarketsSection />}

          {enabled && (
            <section className="rounded-lg border border-line bg-surface p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[17px] font-semibold">Vendor Communities</h2>
                  <p className="mt-1 text-[13px] text-soft">Share announcements with the approved vendors in your markets.</p>
                </div>
                <button type="button" onClick={() => navigate("/my-vendor-communities")} className="shrink-0 rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">Open</button>
              </div>
            </section>
          )}

          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="mb-3 text-[17px] font-semibold">Coming Soon</h2>
            <ul className="flex flex-col gap-3">
              {FUTURE_FEATURES.map((feature) => (
                <li key={feature} className="flex items-center justify-between rounded-lg bg-brand-soft p-3">
                  <span className="text-[14px] font-medium">{feature}</span>
                  <span className="rounded-full bg-surface px-2 py-1 text-[11px] font-medium text-soft">Coming soon</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </MobileScreenLayout>
  );
}
