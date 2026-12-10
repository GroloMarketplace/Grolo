import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function OrganizerVerification() {
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const [form, setForm] = useState({
    organizationName: profile?.organizer_organization_name ?? "",
    organizerName: profile?.organizer_name ?? "",
    contactEmail: profile?.organizer_contact_email ?? "",
    organizationUrl: profile?.organizer_url ?? "",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const setField = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const verificationStatus = profile?.verification_status ?? "unverified";
  const locked = verificationStatus === "pending" || verificationStatus === "verified";

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (locked) return setError("Your verification request has already been submitted.");
    const organizationName = form.organizationName.trim();
    const organizerName = form.organizerName.trim();
    const contactEmail = form.contactEmail.trim();
    const organizationUrl = form.organizationUrl.trim();
    if (!organizationName) return setError("Organization name is required.");
    if (!organizerName) return setError("Organizer name is required.");
    if (!EMAIL_PATTERN.test(contactEmail)) return setError("Enter a valid contact email.");
    if (!organizationUrl) return setError("A website or social media URL is required.");
    if (!user?.id || !isSupabaseConfigured) return setError("You must be signed in to submit a verification request.");

    setSubmitting(true);
    try {
      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          organizer_organization_name: organizationName,
          organizer_name: organizerName,
          organizer_contact_email: contactEmail,
          organizer_url: organizationUrl,
          verification_status: "pending",
          verification_submitted_at: new Date().toISOString(),
        })
        .eq("id", user.id);
      if (updateError) throw updateError;
      await refreshProfile(user.id);
      navigate("/organizer-hub");
    } catch (err) {
      setError(err?.message || "We couldn't submit your verification request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MobileScreenLayout>
      <Header title="Get Verified" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        <form onSubmit={handleSubmit} className="flex flex-col gap-5 pb-6">
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="text-[17px] font-semibold">Organizer Verification</h2>
            <p className="mt-2 text-[13px] leading-[140%] text-body">
              Tell us about your organization so we can verify you're a legitimate market organizer. Verification helps vendors identify trusted organizers and builds confidence in the Grolo community.
            </p>
          </section>

          {locked ? (
            <section className="rounded-lg border border-line bg-surface p-4">
              <div className="flex items-center gap-2">
                <span className={`h-3 w-3 rounded-full ${verificationStatus === "verified" ? "bg-green-500" : "bg-amber-400"}`} aria-hidden="true" />
                <h2 className="text-[17px] font-semibold">{verificationStatus === "verified" ? "Verified Organizer" : "Verification Pending"}</h2>
              </div>
              <p className="mt-2 text-[13px] leading-[140%] text-body">
                {verificationStatus === "verified"
                  ? "Your organization has been verified by Grolo."
                  : "Your verification request has been submitted for review. We'll let you know once a decision has been made."}
              </p>
              <button type="button" onClick={() => navigate("/organizer-hub")} className="mt-4 w-full rounded-lg bg-brand py-3 text-[16px] font-medium text-white">Back to Organizer Hub</button>
            </section>
          ) : (
          <section className="rounded-lg border border-line bg-surface p-4">
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-2 text-[14px] font-medium">
                Organization Name
                <input type="text" value={form.organizationName} onChange={setField("organizationName")} placeholder="e.g. Riverside Farmers Market" className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
              </label>
              <label className="flex flex-col gap-2 text-[14px] font-medium">
                Organizer Name
                <input type="text" value={form.organizerName} onChange={setField("organizerName")} placeholder="Your full name" className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
              </label>
              <label className="flex flex-col gap-2 text-[14px] font-medium">
                Contact Email
                <input type="email" value={form.contactEmail} onChange={setField("contactEmail")} placeholder="you@example.com" className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
              </label>
              <label className="flex flex-col gap-2 text-[14px] font-medium">
                Website or Social Media URL
                <input type="url" value={form.organizationUrl} onChange={setField("organizationUrl")} placeholder="https://…" className="rounded-lg border border-line px-3 py-3 text-[14px] font-normal outline-none focus:border-brand" />
              </label>
            </div>
          </section>
          )}

          {!locked && error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}

          {!locked && <button type="submit" disabled={submitting} className="w-full rounded-lg bg-brand py-3 text-[16px] font-medium text-white disabled:opacity-50">
            {submitting ? "Submitting…" : "Submit Verification Request"}
          </button>}
          {!locked && <p className="text-center text-[12px] text-soft">Our team will review your request and update your status.</p>}
        </form>
      </div>
    </MobileScreenLayout>
  );
}
