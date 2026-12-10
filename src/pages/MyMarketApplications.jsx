import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { APPLICATION_STATUS_LABELS, ACTIVE_APPLICATION_STATUSES, getMyApplications, withdrawMarketApplication } from "../lib/api/marketApplications";

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-green-100 text-green-800",
  waitlisted: "bg-blue-100 text-blue-800",
  declined: "bg-red-100 text-red-700",
  withdrawn: "bg-subtle text-soft",
};

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function MyMarketApplications() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [withdrawingId, setWithdrawingId] = useState(null);

  const load = useCallback(() => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    getMyApplications(user.id)
      .then(setApplications)
      .catch((loadError) => setError(loadError?.message || "Applications could not be loaded."))
      .finally(() => setLoading(false));
  }, [user?.id]);

  useEffect(() => {
    setLoading(true);
    load();
    if (!user?.id || !isSupabaseConfigured) return undefined;
    const channel = supabase
      .channel(`my-market-applications:${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_applications", filter: `vendor_id=eq.${user.id}` }, load)
      .subscribe();
    return () => { channel.unsubscribe(); };
  }, [user?.id, load]);

  const withdraw = async (application) => {
    setWithdrawingId(application.id);
    setError("");
    try {
      const updated = await withdrawMarketApplication(application.id);
      setApplications((current) => current.map((item) => item.id === application.id ? { ...item, status: updated?.status ?? "withdrawn" } : item));
    } catch (withdrawError) {
      setError(withdrawError?.message || "The application could not be withdrawn.");
    } finally {
      setWithdrawingId(null);
    }
  };

  return (
    <MobileScreenLayout>
      <Header title="My Market Applications" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}
        {loading && <p className="py-10 text-center text-[14px] text-soft">Loading applications...</p>}
        {!loading && applications.length === 0 && (
          <div className="py-10 text-center">
            <p className="text-[14px] text-soft">You haven't applied to any markets yet.</p>
            <button type="button" onClick={() => navigate("/markets")} className="mt-4 rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">Browse Markets</button>
          </div>
        )}
        <div className="flex flex-col gap-3 pb-6">
          {applications.map((application) => {
            const canWithdraw = ACTIVE_APPLICATION_STATUSES.includes(application.status);
            return (
              <article key={application.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button type="button" onClick={() => navigate(`/market/${application.marketId}`)} className="truncate text-left text-[15px] font-semibold text-identity hover:underline">
                      {application.marketTitle || "Market"}
                    </button>
                    <p className="mt-0.5 text-[12px] text-soft">Submitted {formatDate(application.createdAt)}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${STATUS_STYLES[application.status] ?? STATUS_STYLES.pending}`}>{APPLICATION_STATUS_LABELS[application.status] ?? application.status}</span>
                </div>
                {application.category && <p className="mt-2 text-[12px] text-body">Category: {application.category}</p>}
                {canWithdraw && (
                  <button type="button" disabled={withdrawingId === application.id} onClick={() => withdraw(application)} className="mt-3 w-full rounded-lg border border-line py-2 text-[13px] font-medium text-soft disabled:opacity-50">
                    {withdrawingId === application.id ? "Withdrawing…" : "Withdraw Application"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
