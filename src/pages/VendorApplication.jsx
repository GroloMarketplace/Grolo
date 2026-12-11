import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import ProfileAvatar from "../components/ProfileAvatar";
import { useAuth } from "../context/AuthContext";
import { useSellerSettings } from "../context/SellerSettingsContext";
import { getMarket, MARKET_CATEGORIES } from "../lib/api/markets";
import { ACTIVE_APPLICATION_STATUSES, getMyApplicationForMarket, submitMarketApplication } from "../lib/api/marketApplications";

export default function VendorApplication() {
  const navigate = useNavigate();
  const { marketId } = useParams();
  const { user } = useAuth();
  const { getSellerProfile } = useSellerSettings();
  const sellerProfile = getSellerProfile("current-user");
  const [market, setMarket] = useState(null);
  const [existing, setExisting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [message, setMessage] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getMarket(marketId),
      user?.id ? getMyApplicationForMarket(marketId, user.id) : Promise.resolve(null),
    ])
      .then(([marketData, application]) => {
        if (cancelled) return;
        setMarket(marketData);
        setExisting(application);
        setLoading(false);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError?.message || "This market could not be loaded.");
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [marketId, user?.id]);

  useEffect(() => {
    if (!emailTouched) setContactEmail(sellerProfile.email || user?.email || "");
  }, [sellerProfile.email, user?.email, emailTouched]);

  const activeApplication = existing && ACTIVE_APPLICATION_STATUSES.includes(existing.status) ? existing : null;
  const socialLinks = [sellerProfile.website, sellerProfile.instagram, sellerProfile.facebook, sellerProfile.tiktok, sellerProfile.youtube, sellerProfile.etsy].filter(Boolean);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (!category) return setError("Select a product category.");
    if (!contactEmail.trim()) return setError("Enter a contact email so the organizer can reach you.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) return setError("Please enter a valid contact email.");
    if (!message.trim()) return setError("Tell the organizer why you'd be a good fit for this market.");
    setSubmitting(true);
    try {
      await submitMarketApplication({ marketId, category, message: message.trim(), notes: notes.trim() || null, contactEmail: contactEmail.trim() });
      navigate("/my-market-applications");
    } catch (submitError) {
      setError(submitError?.message || "Your application could not be submitted.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <MobileScreenLayout><Header title="Apply as Vendor" onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }

  if (!market || market.status !== "published") {
    return (
      <MobileScreenLayout>
        <Header title="Apply as Vendor" onBack={() => navigate(-1)} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[14px] text-body">{error || "This market is not open for applications."}</p>
          <button type="button" onClick={() => navigate(`/market/${marketId}`)} className="rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">View Market</button>
        </div>
      </MobileScreenLayout>
    );
  }

  return (
    <MobileScreenLayout>
      <Header title="Apply as Vendor" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        <div className="flex flex-col gap-5 pb-6">
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="text-[17px] font-semibold">{market.title}</h2>
            {market.location && <p className="mt-1 text-[12px] text-soft">{market.location}</p>}
          </section>

          {activeApplication ? (
            <section className="rounded-lg border border-line bg-surface p-4 text-center">
              <p className="text-[15px] font-semibold">Application {activeApplication.status === "pending" ? "Submitted" : activeApplication.status}</p>
              <p className="mt-2 text-[13px] text-body">You already have an active application for this market. Track it in My Market Applications.</p>
              <button type="button" onClick={() => navigate("/my-market-applications")} className="mt-4 w-full rounded-lg bg-brand py-3 text-[14px] font-medium text-white">View My Applications</button>
            </section>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              <section className="rounded-lg border border-line bg-surface p-4">
                <h2 className="mb-3 text-[17px] font-semibold">Your Store Profile</h2>
                <div className="flex items-center gap-3">
                  <ProfileAvatar profile={{ avatar: sellerProfile.avatar, name: sellerProfile.name }} size="h-14 w-14" />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold">{sellerProfile.name || "Your store"}</p>
                    {sellerProfile.description && <p className="mt-0.5 line-clamp-2 text-[12px] text-soft">{sellerProfile.description}</p>}
                  </div>
                </div>
                {socialLinks.length > 0 && <p className="mt-3 text-[12px] text-soft">Links: {socialLinks.join(" · ")}</p>}
                <p className="mt-2 text-[11px] text-soft">This information comes from your Grolo store profile.</p>
              </section>

              <section className="rounded-lg border border-line bg-surface p-4">
                <div className="flex flex-col gap-4">
                  <div>
                    <span className="text-[14px] font-medium">Product Category</span>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {MARKET_CATEGORIES.map((item) => (
                        <button key={item} type="button" onClick={() => setCategory(category === item ? "" : item)} className={`rounded-full border px-3 py-1.5 text-[13px] font-medium ${category === item ? "border-brand bg-brand text-white" : "border-line bg-surface text-body"}`}>{item}</button>
                      ))}
                    </div>
                  </div>
                  <label className="flex flex-col gap-2 text-[14px] font-medium">
                    Contact Email *
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(event) => { setEmailTouched(true); setContactEmail(event.target.value); }}
                      placeholder="you@example.com"
                      className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand"
                    />
                    <span className="text-[11px] font-normal text-soft">This email will be shared with market organizers for market communications.</span>
                  </label>
                  <label className="flex flex-col gap-2 text-[14px] font-medium">
                    Why would you be a good fit for this market?
                    <textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={4} placeholder="Tell the organizer about your products and why they belong at this market." className="resize-none rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
                  </label>
                  <label className="flex flex-col gap-2 text-[14px] font-medium">
                    Additional Notes (optional)
                    <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} placeholder="Anything else the organizer should know." className="resize-none rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
                  </label>
                </div>
              </section>

              {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}

              <button type="submit" disabled={submitting} className="w-full rounded-lg bg-brand py-3 text-[16px] font-medium text-white disabled:opacity-50">
                {submitting ? "Submitting…" : "Submit Application"}
              </button>
            </form>
          )}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
