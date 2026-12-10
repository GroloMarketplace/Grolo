import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useAuth } from "../context/AuthContext";
import { MARKET_CATEGORIES, createMarket, getMarket, updateMarket } from "../lib/api/markets";
import { uploadImage } from "../lib/imageStorage";

const EMPTY_FORM = {
  title: "",
  description: "",
  coverImageUrl: "",
  location: "",
  startDate: "",
  endDate: "",
  applicationDeadline: "",
  vendorCapacity: "",
  acceptedCategories: [],
};

export default function MarketEditor() {
  const navigate = useNavigate();
  const { marketId } = useParams();
  const { user, profile } = useAuth();
  const isEdit = Boolean(marketId);
  const [form, setForm] = useState(EMPTY_FORM);
  const [status, setStatus] = useState("draft");
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const verified = profile?.verification_status === "verified";

  useEffect(() => {
    if (!isEdit || !user?.id) return;
    let cancelled = false;
    getMarket(marketId)
      .then((market) => {
        if (cancelled) return;
        if (!market || market.organizerId !== user.id) {
          setError("Market not found.");
          setLoading(false);
          return;
        }
        setForm({
          title: market.title,
          description: market.description,
          coverImageUrl: market.coverImageUrl,
          location: market.location,
          startDate: market.startDate,
          endDate: market.endDate,
          applicationDeadline: market.applicationDeadline,
          vendorCapacity: market.vendorCapacity ?? "",
          acceptedCategories: market.acceptedCategories,
        });
        setStatus(market.status);
        setLoading(false);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError?.message || "Market could not be loaded.");
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [isEdit, marketId, user?.id]);

  const setField = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const toggleCategory = (category) => {
    setForm((current) => ({
      ...current,
      acceptedCategories: current.acceptedCategories.includes(category)
        ? current.acceptedCategories.filter((item) => item !== category)
        : [...current.acceptedCategories, category],
    }));
  };

  const handleCoverUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user?.id) return;
    setError("");
    setUploading(true);
    try {
      const { url } = await uploadImage(file, { userId: user.id, kind: "market" });
      setForm((current) => ({ ...current, coverImageUrl: url }));
    } catch (uploadError) {
      setError(uploadError?.message || "We couldn't upload that image. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const validate = () => {
    if (!form.title.trim()) return "Market name is required.";
    if (form.startDate && form.endDate && form.endDate < form.startDate) return "End date must be on or after the start date.";
    if (form.applicationDeadline && form.startDate && form.applicationDeadline > form.startDate) return "Application deadline must be on or before the start date.";
    if (form.vendorCapacity !== "" && (!Number.isInteger(Number(form.vendorCapacity)) || Number(form.vendorCapacity) < 1)) return "Vendor capacity must be a whole number of at least 1.";
    return "";
  };

  const save = async (nextStatus) => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = { ...form, organizerId: user.id, status: nextStatus };
      if (isEdit) await updateMarket(marketId, payload);
      else await createMarket(payload);
      navigate("/organizer-hub");
    } catch (saveError) {
      setError(saveError?.message || "The market could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  if (!verified && !isEdit) {
    return (
      <MobileScreenLayout>
        <Header title="Create Market" onBack={() => navigate(-1)} />
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <p className="text-[14px] text-body">{profile?.verification_status === "pending" ? "Your verification request is currently under review." : "Verification is required before creating markets."}</p>
        </div>
      </MobileScreenLayout>
    );
  }

  if (loading) {
    return <MobileScreenLayout><Header title={isEdit ? "Edit Market" : "Create Market"} onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }

  return (
    <MobileScreenLayout>
      <Header title={isEdit ? "Edit Market" : "Create Market"} onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        <div className="flex flex-col gap-5 pb-6">
          <section className="rounded-lg border border-line bg-surface p-4">
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-2 text-[14px] font-medium">
                Market Name
                <input type="text" value={form.title} onChange={setField("title")} placeholder="e.g. Riverside Night Market" className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
              </label>
              <label className="flex flex-col gap-2 text-[14px] font-medium">
                Description
                <textarea value={form.description} onChange={setField("description")} rows={4} placeholder="Tell vendors and shoppers what makes your market special." className="resize-none rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
              </label>
              <div>
                <span className="text-[14px] font-medium">Cover Image</span>
                {form.coverImageUrl && <img src={form.coverImageUrl} alt="Market cover" className="mt-2 h-32 w-full rounded-lg object-cover" />}
                <label className="mt-2 inline-flex cursor-pointer rounded-lg border border-brand px-3 py-2 text-[12px] font-medium text-brand">
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleCoverUpload} className="hidden" />
                  {uploading ? "Uploading…" : form.coverImageUrl ? "Change Cover Image" : "Upload Cover Image"}
                </label>
              </div>
              <label className="flex flex-col gap-2 text-[14px] font-medium">
                Location
                <input type="text" value={form.location} onChange={setField("location")} placeholder="e.g. Riverside Park, Portland" className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
              </label>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="mb-4 text-[17px] font-semibold">Schedule &amp; Capacity</h2>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-2 text-[14px] font-medium">Start Date<input type="date" value={form.startDate} onChange={setField("startDate")} className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" /></label>
                <label className="flex flex-col gap-2 text-[14px] font-medium">End Date<input type="date" value={form.endDate} onChange={setField("endDate")} className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" /></label>
              </div>
              <label className="flex flex-col gap-2 text-[14px] font-medium">Application Deadline<input type="date" value={form.applicationDeadline} onChange={setField("applicationDeadline")} className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" /></label>
              <label className="flex flex-col gap-2 text-[14px] font-medium">Vendor Capacity<input type="number" min="1" value={form.vendorCapacity} onChange={setField("vendorCapacity")} placeholder="e.g. 40" className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" /></label>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="mb-2 text-[17px] font-semibold">Accepted Vendor Categories</h2>
            <p className="mb-4 text-[12px] text-soft">Select all categories your market welcomes.</p>
            <div className="flex flex-wrap gap-2">
              {MARKET_CATEGORIES.map((category) => {
                const selected = form.acceptedCategories.includes(category);
                return (
                  <button key={category} type="button" onClick={() => toggleCategory(category)} className={`rounded-full border px-3 py-1.5 text-[13px] font-medium ${selected ? "border-brand bg-brand text-white" : "border-line bg-surface text-body"}`}>{category}</button>
                );
              })}
            </div>
          </section>

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}

          <div className="flex flex-col gap-2">
            {status !== "closed" && <button type="button" disabled={saving || uploading} onClick={() => save("published")} className="w-full rounded-lg bg-brand py-3 text-[16px] font-medium text-white disabled:opacity-50">{saving ? "Saving…" : isEdit ? "Save & Publish" : "Create & Publish Market"}</button>}
            {status !== "published" && <button type="button" disabled={saving || uploading} onClick={() => save("draft")} className="w-full rounded-lg border border-brand py-3 text-[16px] font-medium text-brand disabled:opacity-50">{saving ? "Saving…" : "Save as Draft"}</button>}
            {isEdit && status === "published" && <button type="button" disabled={saving} onClick={() => save("closed")} className="w-full rounded-lg border border-line py-3 text-[14px] font-medium text-soft disabled:opacity-50">Close Market</button>}
            {isEdit && status === "closed" && <button type="button" disabled={saving} onClick={() => save("published")} className="w-full rounded-lg border border-line py-3 text-[14px] font-medium text-soft disabled:opacity-50">Reopen Market</button>}
          </div>
        </div>
      </div>
    </MobileScreenLayout>
  );
}
