import { Navigate, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import { useAuth } from "../context/AuthContext";
import { useAdminPendingCount } from "../hooks/useAdminPendingCount";

const ADMIN_TOOLS = [
  {
    key: "verification",
    title: "Organizer Verification Requests",
    description: "Review pending market organizer verification requests",
    path: "/admin/verification-requests",
    countKey: "pendingVerifications",
  },
  {
    key: "moderation",
    title: "Trust & Safety Moderation",
    description: "Review reports and moderate harmful content",
    path: "/admin/moderation",
    countKey: "openReports",
  },
];

const COMING_SOON_TOOLS = [
  { title: "User Reports", description: "Cross-tool report management" },
  { title: "Market Reviews", description: "Review market and vendor listings" },
  { title: "Payment Disputes", description: "Resolve organizer payment issues" },
];

export default function AdminCentre() {
  const navigate = useNavigate();
  const { profile, loading, profileStatus } = useAuth();
  const { pendingVerifications, openReports, error: countsError } = useAdminPendingCount();
  const counts = { pendingVerifications, openReports };

  if (loading || profileStatus === "loading" || profileStatus === "unknown") {
    return <MobileScreenLayout><Header title="Admin Centre" onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }
  if (!profile?.is_admin) return <Navigate to="/" replace />;

  return (
    <MobileScreenLayout>
      <Header title="Admin Centre" onBack={() => navigate(-1)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-4 py-5">
        <p className="mb-4 text-[13px] leading-[140%] text-body">Administrative tools for the Grolo marketplace.</p>
        {countsError && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{countsError}</p>}
        <div className="flex flex-col gap-3">
          {ADMIN_TOOLS.map((tool) => {
            const count = counts[tool.countKey] ?? 0;
            return (
              <button key={tool.key} type="button" onClick={() => navigate(tool.path)} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 text-left">
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-[15px] font-semibold">
                    {tool.title}
                    {count > 0 && <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-white">{count}</span>}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-soft">{tool.description}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-brand">›</span>
              </button>
            );
          })}
        </div>
        <h2 className="mb-3 mt-6 text-[12px] font-bold uppercase tracking-[0.12em] text-soft">Coming Soon</h2>
        <div className="flex flex-col gap-3">
          {COMING_SOON_TOOLS.map((tool) => (
            <div key={tool.title} className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-line p-4 opacity-60">
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">{tool.title}</span>
                <span className="mt-0.5 block text-[12px] text-soft">{tool.description}</span>
              </span>
              <span className="shrink-0 rounded-full bg-subtle px-2 py-0.5 text-[11px] font-medium text-soft">Coming soon</span>
            </div>
          ))}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
