import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import ProfileAvatar from "../components/ProfileAvatar";
import { getPendingOrganizerVerifications, reviewOrganizerVerification } from "../lib/api/organizerVerification";

function formatSubmittedAt(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
}

export default function VerificationRequests() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actingId, setActingId] = useState(null);

  const loadRequests = useCallback(() => {
    setLoading(true);
    getPendingOrganizerVerifications()
      .then(setRequests)
      .catch((loadError) => setError(loadError.message || "Verification requests could not be loaded."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadRequests(); }, [loadRequests]);

  const review = async (request, approved) => {
    setActingId(request.id);
    setError("");
    try {
      await reviewOrganizerVerification(request.id, approved);
      setRequests((current) => current.filter((item) => item.id !== request.id));
    } catch (reviewError) {
      setError(reviewError.message || "The verification request could not be updated.");
    } finally {
      setActingId(null);
    }
  };

  return (
    <MobileScreenLayout>
      <Header title="Verification Requests" onBack={() => navigate("/admin-centre")} />
      <div className="flex-1 overflow-y-auto px-4 py-5 no-scrollbar">
        <p className="mb-4 text-[13px] leading-[140%] text-body">Review pending organizer verification requests. Approving marks the organizer as verified; rejecting returns them to unverified so they can submit again.</p>
        {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700">{error}</div>}
        {loading && <p className="py-10 text-center text-[14px] text-soft">Loading requests...</p>}
        {!loading && requests.length === 0 && <p className="py-10 text-center text-[14px] text-soft">No pending verification requests.</p>}
        <div className="flex flex-col gap-3">
          {requests.map((request) => (
            <article key={request.id} className="rounded-xl border border-line p-4">
              <div className="flex items-start gap-3">
                <ProfileAvatar profile={{ avatar: request.avatar_url, name: request.organizer_name || request.display_name }} size="h-12 w-12" className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{request.organizer_organization_name || "Unnamed organization"}</p>
                  <p className="mt-0.5 text-[13px] text-body">{request.organizer_name || request.display_name || request.username || "Organizer"}</p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-[11px] font-medium text-amber-800">Pending</span>
              </div>
              <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
                <div className="flex gap-2"><dt className="w-28 shrink-0 text-soft">Contact Email</dt><dd className="min-w-0 break-all">{request.organizer_contact_email || "—"}</dd></div>
                <div className="flex gap-2"><dt className="w-28 shrink-0 text-soft">Organization URL</dt><dd className="min-w-0 break-all">{request.organizer_url ? <a href={request.organizer_url} target="_blank" rel="noreferrer" className="text-brand underline">{request.organizer_url}</a> : "—"}</dd></div>
                <div className="flex gap-2"><dt className="w-28 shrink-0 text-soft">Submitted</dt><dd>{formatSubmittedAt(request.verification_submitted_at)}</dd></div>
              </dl>
              <div className="mt-4 flex gap-2">
                <button type="button" disabled={actingId === request.id} onClick={() => review(request, true)} className="flex-1 rounded-lg bg-brand py-2.5 text-[14px] font-medium text-white disabled:opacity-50">Approve</button>
                <button type="button" disabled={actingId === request.id} onClick={() => review(request, false)} className="flex-1 rounded-lg border border-red-500 py-2.5 text-[14px] font-medium text-red-600 disabled:opacity-50">Reject</button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
