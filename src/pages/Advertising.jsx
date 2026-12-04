import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { COMMUNITY_SPOTLIGHT_PLAN, useAdvertising } from "../context/AdvertisingContext";
import { addCalendarDays, calendarDaysUntil, isCampaignActive } from "../utils/campaignDuration";

const STATUS_STYLES = {
  Trial: "bg-positive-soft text-positive-ink",
  Active: "bg-brand text-white",
  Pending: "bg-warning-soft text-warning-ink",
  Expired: "bg-subtle text-soft",
};

function formatDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function getTrialStatus(ads, now = Date.now()) {
  const trialAd = [...ads].reverse().find((ad) => ad.trialStartedAt || ad.status === "Trial");
  if (!trialAd) return null;
  const startedAt = trialAd.trialStartedAt || trialAd.startsAt;
  if (!startedAt) return null;
  const expiresAt = trialAd.trialEndsAt || addCalendarDays(startedAt, COMMUNITY_SPOTLIGHT_PLAN.trialDays);
  const daysUntilExpiry = calendarDaysUntil(expiresAt, now);
  return {
    startedAt,
    expiresAt,
    isActive: trialAd.status !== "Expired" && daysUntilExpiry >= 0,
    daysRemaining: Math.max(0, daysUntilExpiry),
  };
}

export default function Advertising() {
  const navigate = useNavigate();
  const location = useLocation();
  const { ads, cancelAd } = useAdvertising();
  const [trialActivation, setTrialActivation] = useState(null);
  const [now, setNow] = useState(Date.now());
  const trialStatus = getTrialStatus(ads, now);
  const activeCampaigns = ads.filter((ad) => isCampaignActive(ad, now));

  useEffect(() => {
    if (!location.state?.trialActivated) return;
    setTrialActivation(location.state.trialActivated);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state?.trialActivated, navigate]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <MobileScreenLayout>
      <Header title="Advertising" onBack={() => navigate("/shop", { state: { openSellerMenu: true } })} />
      <div className="flex-1 overflow-y-auto no-scrollbar">
        <div className="flex flex-col gap-5 px-4 py-5">
          <section className="rounded-2xl border border-brand bg-gradient-to-br from-brand-soft via-surface to-brand-soft p-5 shadow-[0_6px_18px_rgba(31,90,69,0.08)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-brand">Community Spotlight</p>
                <h2 className="mt-1 text-[24px] font-semibold tracking-[-0.5px] text-ink">Get discovered by local shoppers.</h2>
              </div>
              <span className="shrink-0 rounded-full bg-positive-soft px-2.5 py-1 text-[11px] font-semibold text-positive-ink">One plan</span>
            </div>
            <p className="mt-3 text-[14px] leading-[140%] text-body">Feature your store, products, and events throughout Grolo to attract more local customers.</p>
            <div className="mt-5 border-y border-brand/30 py-4">
              <p className="text-[16px] font-semibold text-ink">{COMMUNITY_SPOTLIGHT_PLAN.trialLabel}</p>
              <p className="mt-1 text-[13px] text-body">No credit card required.</p>
              <p className="text-[13px] text-body">No automatic renewal.</p>
              <p className="mt-2 text-[13px] font-semibold text-brand">Continue for {COMMUNITY_SPOTLIGHT_PLAN.priceLabel} after your trial if you'd like.</p>
            </div>
            <div className="mt-4">
              <p className="text-[13px] font-semibold text-ink">Included benefits</p>
              <ul className="mt-2 grid gap-2 text-[13px] text-body">
                {COMMUNITY_SPOTLIGHT_PLAN.benefits.map((benefit) => <li key={benefit} className="flex gap-2"><span aria-hidden="true" className="font-semibold text-brand">✓</span><span>{benefit}</span></li>)}
              </ul>
            </div>
            <button
              type="button"
              disabled={trialStatus?.isActive}
              onClick={() => { if (!trialStatus?.isActive) navigate("/my-shop/advertising/create"); }}
              className={`mt-5 w-full rounded-xl py-3 text-[14px] font-semibold text-white shadow-[0_4px_10px_rgba(9,136,99,0.2)] transition-colors ${trialStatus?.isActive ? "cursor-not-allowed bg-[#79A68A] opacity-75" : "bg-brand hover:bg-brand-hover"}`}
            >
              {trialStatus?.isActive ? `Trial Active • ${trialStatus.daysRemaining} Days Remaining` : "Start Free Trial"}
            </button>
          </section>

          {trialStatus && <TrialStatusCard trial={trialStatus} onUpgrade={() => navigate("/my-shop/advertising/create")} />}
          <section className="rounded-xl border border-brand/30 bg-surface p-4">
            <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-brand">Community Spotlight Status</p>
            <p className="mt-1 text-[16px] font-semibold text-ink">{activeCampaigns.length ? `${activeCampaigns.length} of 1 active campaigns` : "No active Community Spotlight campaign"}</p>
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[18px] font-semibold">Current Ads</h2>
              <span className="text-[12px] text-soft">{ads.length} total</span>
            </div>
            <div className="flex flex-col gap-3">
              {ads.length === 0 ? (
                <div className="rounded-lg border border-line px-4 py-6 text-center text-[14px] text-soft">No Community Spotlight ads yet.</div>
              ) : ads.map((ad) => (
                <article key={ad.id} className="rounded-lg border border-line p-3">
                  <div className="flex gap-3">
                    <img src={ad.image} alt={ad.title} className="h-20 w-20 shrink-0 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-[15px] font-semibold">{ad.title}</h3>
                        <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${STATUS_STYLES[ad.status] ?? STATUS_STYLES.Pending}`}>{ad.status}</span>
                      </div>
                      <p className="mt-1 text-[12px] text-brand">Community Spotlight • {ad.type}</p>
                      <p className="mt-1 text-[12px] text-soft">{ad.startsAt} – {ad.endsAt}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => navigate(`/my-shop/advertising/create?adId=${ad.id}`)} className="flex-1 rounded-lg border border-brand py-2 text-[13px] font-medium text-brand">Edit</button>
                    <button type="button" onClick={() => cancelAd(ad.id)} disabled={ad.status === "Expired"} className="flex-1 rounded-lg border border-line py-2 text-[13px] font-medium text-soft disabled:opacity-50">Cancel</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      </div>
      {trialActivation && <TrialActivatedModal trial={trialActivation} onClose={() => setTrialActivation(null)} />}
    </MobileScreenLayout>
  );
}

function TrialStatusCard({ trial, onUpgrade }) {
  if (!trial.isActive) {
    return (
      <section className="rounded-xl border border-line bg-subtle p-4">
        <p className="text-[16px] font-semibold text-body">Trial Expired</p>
        <p className="mt-1 text-[13px] text-soft">Community Spotlight is inactive.</p>
        <button type="button" onClick={onUpgrade} className="mt-3 text-[13px] font-semibold text-brand">Upgrade for {COMMUNITY_SPOTLIGHT_PLAN.priceLabel} to continue promoting.</button>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-brand/30 bg-brand-soft p-4">
      <p className="text-[16px] font-semibold text-brand">✅ Free Trial Active</p>
      <div className="mt-3 grid grid-cols-2 gap-3 text-[13px]">
        <div><p className="text-soft">Started:</p><p className="mt-0.5 font-semibold text-ink">{formatDate(trial.startedAt)}</p></div>
        <div><p className="text-soft">Expires:</p><p className="mt-0.5 font-semibold text-ink">{formatDate(trial.expiresAt)}</p></div>
      </div>
      <p className="mt-3 text-[14px] font-semibold text-brand">{trial.daysRemaining} {trial.daysRemaining === 1 ? "day" : "days"} remaining</p>
      <p className="mt-1 text-[12px] text-soft">No automatic renewal</p>
    </section>
  );
}

function TrialActivatedModal({ trial, onClose }) {
  const trialStatus = getTrialStatus([trial]);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="trial-activated-title">
      <section className="w-full max-w-[360px] rounded-2xl bg-surface p-5 shadow-2xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">Community Spotlight</p>
        <h2 id="trial-activated-title" className="mt-1 text-[22px] font-semibold text-ink">Community Spotlight Activated</h2>
        <div className="mt-4 grid gap-3 rounded-xl bg-brand-soft p-4 text-[13px]">
          <div className="flex justify-between gap-3"><span className="text-soft">Trial started</span><strong>{formatDate(trialStatus.startedAt)}</strong></div>
          <div className="flex justify-between gap-3"><span className="text-soft">Trial expires</span><strong>{formatDate(trialStatus.expiresAt)}</strong></div>
          <div className="flex justify-between gap-3"><span className="text-soft">Duration remaining</span><strong>{trialStatus.daysRemaining} days</strong></div>
        </div>
        <p className="mt-4 rounded-lg border border-brand/30 px-3 py-2 text-[13px] font-semibold text-brand">No automatic renewal</p>
        <button type="button" onClick={onClose} className="mt-5 w-full rounded-xl bg-brand py-3 text-[14px] font-semibold text-white">Done</button>
      </section>
    </div>
  );
}
