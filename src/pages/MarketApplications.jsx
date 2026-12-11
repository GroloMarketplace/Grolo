import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Download, Search } from "lucide-react";
import Header from "../components/Header";
import MobileScreenLayout from "../components/MobileScreenLayout";
import ProfileAvatar from "../components/ProfileAvatar";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import { getMarket } from "../lib/api/markets";
import { APPLICATION_STATUS_LABELS, PAYMENT_STATUS_LABELS, getMarketApplications, isVendorParticipant, recordMarketApplicationPayment, reviewMarketApplication, updateVendorRosterNote } from "../lib/api/marketApplications";
import { getCommunityByMarket } from "../lib/api/vendorCommunities";
import BoothAssignmentsPanel from "../components/BoothAssignmentsPanel";

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-green-100 text-green-800",
  waitlisted: "bg-blue-100 text-blue-800",
  declined: "bg-red-100 text-red-700",
  withdrawn: "bg-subtle text-soft",
};

const REVIEW_ACTIONS = [
  ["approved", "Approve", "bg-brand text-white"],
  ["waitlisted", "Waitlist", "border border-brand text-brand"],
  ["declined", "Decline", "border border-red-500 text-red-600"],
];

function formatFee(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? `$${amount.toFixed(2)}` : "";
}

// Organizer-facing status badge: approved vendors split into
// Payment Required vs Approved Vendor based on payment_status.
function statusBadge(application) {
  if (application.status === "approved") {
    if (application.paymentStatus === "unpaid") return { label: "Payment Required", className: "bg-amber-100 text-amber-800" };
    if (application.paymentStatus === "refunded") return { label: "Refunded", className: "bg-subtle text-soft" };
    return { label: "Approved Vendor", className: "bg-green-100 text-green-800" };
  }
  if (application.status === "pending") return { label: "Pending Review", className: STATUS_STYLES.pending };
  return { label: APPLICATION_STATUS_LABELS[application.status] ?? application.status, className: STATUS_STYLES[application.status] ?? STATUS_STYLES.pending };
}

const TABS = ["Applications", "Approved Vendors", "Booth Assignments", "Announcements"];

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function csvEscape(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function vendorDisplayName(vendor) {
  return vendor.shop_name || vendor.display_name || vendor.username || "Vendor";
}

function VendorNoteEditor({ application, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(application.organizerNotes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const updated = await updateVendorRosterNote(application.id, draft);
      onSaved(application.id, updated?.organizerNotes ?? draft.trim());
      setEditing(false);
    } catch (saveError) {
      setError(saveError?.message || "Note could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <div className="mt-3 rounded-lg bg-subtle p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-soft">Organizer Note</p>
          <button type="button" onClick={() => { setDraft(application.organizerNotes ?? ""); setEditing(true); }} className="text-[12px] font-medium text-brand">{application.organizerNotes ? "Edit" : "Add note"}</button>
        </div>
        <p className="mt-1 whitespace-pre-wrap text-[13px] text-body">{application.organizerNotes || "No notes yet."}</p>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-brand/40 bg-subtle p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-soft">Organizer Note</p>
      <textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={2}
        placeholder="Private note — only you can see this."
        className="mt-2 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-[13px] outline-none focus:border-brand"
      />
      {error && <p className="mt-1 text-[12px] text-red-600">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={saving} onClick={save} className="flex-1 rounded-lg bg-brand py-2 text-[12px] font-medium text-white disabled:opacity-50">{saving ? "Saving…" : "Save Note"}</button>
        <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-line px-3 py-2 text-[12px] font-medium text-body">Cancel</button>
      </div>
    </div>
  );
}

function ApprovedVendorsPanel({ applications, vendorProfiles, market, onNoteSaved }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [exportStatus, setExportStatus] = useState("");

  // The roster lists official participants: approved AND paid (or fee-free).
  const approved = useMemo(() => applications.filter(isVendorParticipant), [applications]);
  const counts = useMemo(() => ({
    received: applications.length,
    paymentRequired: applications.filter((application) => application.status === "approved" && application.paymentStatus === "unpaid").length,
    paidVendors: approved.length,
    waitlisted: applications.filter((application) => application.status === "waitlisted").length,
    declined: applications.filter((application) => application.status === "declined").length,
  }), [applications, approved]);

  const categories = useMemo(() => [...new Set(approved.map((application) => application.category).filter(Boolean))].sort(), [approved]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return approved.filter((application) => {
      const vendor = vendorProfiles[application.vendorId] ?? {};
      if (category && application.category !== category) return false;
      if (!term) return true;
      return [vendorDisplayName(vendor), vendor.display_name, vendor.username, vendor.shop_name, application.category]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [approved, vendorProfiles, search, category]);

  const exportCsv = () => {
    setExportStatus("");
    try {
      const header = ["Store Name", "Vendor Name", "Contact Email", "Category", "Application Status", "Payment Status", "Approval Date"];
      const rows = filtered.map((application) => {
        const vendor = vendorProfiles[application.vendorId] ?? {};
        return [
          vendor.shop_name ?? "",
          vendor.display_name || vendor.username || "",
          application.contactEmail || vendor.seller_email || "",
          application.category ?? "",
          APPLICATION_STATUS_LABELS[application.status] ?? application.status,
          PAYMENT_STATUS_LABELS[application.paymentStatus] ?? application.paymentStatus ?? "",
          formatDate(application.approvedAt || application.updatedAt),
        ];
      });
      const csv = [header, ...rows].map((row) => row.map(csvEscape).join(",")).join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${(market?.title ?? "market").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-vendors.csv`;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportStatus(`Vendor list exported — ${rows.length} vendor${rows.length === 1 ? "" : "s"}.`);
      window.setTimeout(() => setExportStatus(""), 4000);
    } catch (exportError) {
      console.error("Vendor list export failed", exportError);
      setExportStatus(exportError?.message || "Export failed. Please try again.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border border-line bg-surface p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Approved Vendors</h2>
          <p className="text-[13px] text-soft">
            {counts.paidVendors}{market?.vendorCapacity != null ? ` / ${market.vendorCapacity}` : ""} vendor spaces filled
          </p>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-subtle p-2.5"><dt className="text-[10px] font-medium uppercase tracking-wide text-soft">Received</dt><dd className="mt-0.5 text-[18px] font-semibold">{counts.received}</dd></div>
          <div className="rounded-lg bg-subtle p-2.5"><dt className="text-[10px] font-medium uppercase tracking-wide text-soft">Payment Required</dt><dd className="mt-0.5 text-[18px] font-semibold">{counts.paymentRequired}</dd></div>
          <div className="rounded-lg bg-subtle p-2.5"><dt className="text-[10px] font-medium uppercase tracking-wide text-soft">Paid Vendors</dt><dd className="mt-0.5 text-[18px] font-semibold">{counts.paidVendors}</dd></div>
          <div className="rounded-lg bg-subtle p-2.5"><dt className="text-[10px] font-medium uppercase tracking-wide text-soft">Waitlisted</dt><dd className="mt-0.5 text-[18px] font-semibold">{counts.waitlisted}</dd></div>
          <div className="rounded-lg bg-subtle p-2.5"><dt className="text-[10px] font-medium uppercase tracking-wide text-soft">Declined</dt><dd className="mt-0.5 text-[18px] font-semibold">{counts.declined}</dd></div>
        </dl>
      </section>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-soft" />
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search vendor" className="w-full rounded-lg border border-line bg-surface py-3 pl-9 pr-3 text-[14px] outline-none focus:border-brand" />
      </div>

      {categories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          <button type="button" onClick={() => setCategory("")} className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-medium ${category === "" ? "border-brand bg-brand text-white" : "border-line bg-surface text-body"}`}>All</button>
          {categories.map((item) => (
            <button key={item} type="button" onClick={() => setCategory(category === item ? "" : item)} className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-medium ${category === item ? "border-brand bg-brand text-white" : "border-line bg-surface text-body"}`}>{item}</button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={exportCsv}
        disabled={filtered.length === 0}
        title={filtered.length === 0 ? "No approved vendors to export" : undefined}
        className="flex items-center justify-center gap-2 rounded-lg border border-brand py-2.5 text-[13px] font-medium text-brand disabled:opacity-50"
      >
        <Download className="h-4 w-4" /> Export Vendor List
      </button>
      {filtered.length === 0 && approved.length > 0 && (
        <p className="-mt-2 text-center text-[11px] text-soft">No vendors match the current filters.</p>
      )}
      {exportStatus && (
        <p role="status" className={`-mt-2 text-center text-[12px] ${exportStatus.startsWith("Export failed") ? "text-red-600" : "text-brand"}`}>{exportStatus}</p>
      )}

      {filtered.length === 0 && <p className="py-8 text-center text-[14px] text-soft">{approved.length === 0 ? "No paid vendors yet — approved vendors appear here once payment is complete." : "No vendors match your filters."}</p>}

      <div className="flex flex-col gap-3">
        {filtered.map((application) => {
          const vendor = vendorProfiles[application.vendorId] ?? {};
          const storeName = vendor.shop_name || vendorDisplayName(vendor);
          return (
            <article key={application.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex items-start gap-3">
                <ProfileAvatar profile={{ avatar: vendor.avatar_url, name: storeName }} size="h-12 w-12" className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{storeName}</p>
                  <p className="truncate text-[12px] text-soft">{vendor.display_name || vendor.username || "Vendor"}</p>
                </div>
                <span className="shrink-0 rounded-full bg-green-100 px-2 py-1 text-[11px] font-medium text-green-800">Approved Vendor</span>
              </div>
              <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
                {application.category && <div className="flex gap-2"><dt className="w-28 shrink-0 text-soft">Category</dt><dd>{application.category}</dd></div>}
                {vendor.store_description && <div className="flex gap-2"><dt className="w-28 shrink-0 text-soft">Store</dt><dd className="min-w-0 flex-1 whitespace-pre-wrap">{vendor.store_description}</dd></div>}
                <div className="flex gap-2"><dt className="w-28 shrink-0 text-soft">Applied</dt><dd>{formatDate(application.createdAt)}</dd></div>
                <div className="flex gap-2"><dt className="w-28 shrink-0 text-soft">Approved</dt><dd>{formatDate(application.approvedAt || application.updatedAt)}</dd></div>
                <div className="flex gap-2"><dt className="w-28 shrink-0 text-soft">Payment</dt><dd>{PAYMENT_STATUS_LABELS[application.paymentStatus] ?? application.paymentStatus}{application.paymentStatus === "paid" && application.paidAt ? ` · ${formatDate(application.paidAt)}` : ""}</dd></div>
              </dl>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => navigate(`/profile/${application.vendorId}`)} className="flex-1 rounded-lg border border-line py-1.5 text-[12px] font-medium text-body">View Profile</button>
                <button type="button" onClick={() => navigate(`/seller/${application.vendorId}`)} className="flex-1 rounded-lg border border-line py-1.5 text-[12px] font-medium text-body">View Store</button>
              </div>
              <VendorNoteEditor application={application} onSaved={onNoteSaved} />
            </article>
          );
        })}
      </div>
    </div>
  );
}

export default function MarketApplications() {
  const navigate = useNavigate();
  const { marketId } = useParams();
  const { user } = useAuth();
  const [market, setMarket] = useState(null);
  const [applications, setApplications] = useState([]);
  const [vendorProfiles, setVendorProfiles] = useState({});
  const [community, setCommunity] = useState(null);
  const [tab, setTab] = useState("Applications");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actingId, setActingId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [marketData, rows] = await Promise.all([getMarket(marketId), getMarketApplications(marketId)]);
      setMarket(marketData);
      setApplications(rows);
      setError("");
      const vendorIds = [...new Set(rows.map((row) => row.vendorId).filter(Boolean))];
      if (vendorIds.length && isSupabaseConfigured) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, display_name, username, shop_name, store_description, avatar_url, seller_email, instagram_handle, facebook_handle, tiktok_handle, youtube_handle, etsy_handle, seller_website")
          .in("id", vendorIds);
        setVendorProfiles(Object.fromEntries((profiles ?? []).map((profile) => [profile.id, profile])));
      }
      getCommunityByMarket(marketId)
        .then((communityData) => setCommunity(communityData))
        .catch(() => {});
    } catch (loadError) {
      setError(loadError?.message || "Applications could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [marketId]);

  useEffect(() => {
    setLoading(true);
    load();
    if (!isSupabaseConfigured) return undefined;
    const channel = supabase
      .channel(`market-applications:${marketId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_applications", filter: `market_id=eq.${marketId}` }, () => load())
      .subscribe();
    return () => { channel.unsubscribe(); };
  }, [marketId, load]);

  const review = async (application, status) => {
    setActingId(application.id);
    setError("");
    try {
      const updated = await reviewMarketApplication(application.id, status);
      setApplications((current) => current.map((item) => item.id === application.id ? { ...item, status: updated?.status ?? status, paymentStatus: updated?.paymentStatus ?? item.paymentStatus, approvedAt: updated?.approvedAt ?? item.approvedAt } : item));
    } catch (reviewError) {
      setError(reviewError?.message || "The application could not be updated.");
    } finally {
      setActingId(null);
    }
  };

  const markPaid = async (application) => {
    setActingId(application.id);
    setError("");
    try {
      const updated = await recordMarketApplicationPayment(application.id);
      setApplications((current) => current.map((item) => item.id === application.id ? { ...item, paymentStatus: updated?.paymentStatus ?? "paid", paidAt: updated?.paidAt ?? item.paidAt } : item));
    } catch (payError) {
      setError(payError?.message || "The payment could not be recorded.");
    } finally {
      setActingId(null);
    }
  };

  const handleNoteSaved = (applicationId, notes) => {
    setApplications((current) => current.map((item) => item.id === applicationId ? { ...item, organizerNotes: notes } : item));
  };

  const isOwner = market?.organizerId === user?.id;

  if (loading) {
    return <MobileScreenLayout><Header title="Market" onBack={() => navigate(-1)} /><div className="flex flex-1 items-center justify-center text-[14px] text-soft">Loading...</div></MobileScreenLayout>;
  }

  if (!market || !isOwner) {
    return (
      <MobileScreenLayout>
        <Header title="Market" onBack={() => navigate(-1)} />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-[14px] text-body">{error || "Management tools are only visible to the market organizer."}</p>
          <button type="button" onClick={() => navigate(`/market/${marketId}`)} className="rounded-lg bg-brand px-4 py-2 text-[13px] font-medium text-white">View Market</button>
        </div>
      </MobileScreenLayout>
    );
  }

  return (
    <MobileScreenLayout>
      <Header title={market.title} onBack={() => navigate(`/market/${marketId}`)} />
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
        <div className="flex gap-2 overflow-x-auto border-b border-line px-4 py-3 no-scrollbar">
          {TABS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                if (item === "Announcements") {
                  if (community) navigate(`/vendor-community/${community.id}`);
                  else setError("The vendor community has not been created yet.");
                  return;
                }
                setTab(item);
              }}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium ${tab === item ? "bg-brand text-white" : "bg-subtle text-ink"}`}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="px-4 py-5">
          {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}

          {tab === "Applications" && (
            <>
              <p className="mb-4 text-[12px] text-soft">{applications.length} application{applications.length === 1 ? "" : "s"}</p>
              {applications.length === 0 && <p className="py-10 text-center text-[14px] text-soft">No vendor applications yet.</p>}
              <div className="flex flex-col gap-3 pb-6">
                {applications.map((application) => {
                  const vendor = vendorProfiles[application.vendorId] ?? {};
                  const vendorName = vendorDisplayName(vendor);
                  const reviewable = !["withdrawn", "declined"].includes(application.status);
                  const badge = statusBadge(application);
                  const paymentDue = application.status === "approved" && application.paymentStatus === "unpaid";
                  return (
                    <article key={application.id} className="rounded-xl border border-line bg-surface p-4">
                      <div className="flex items-start gap-3">
                        <ProfileAvatar profile={{ avatar: vendor.avatar_url, name: vendorName }} size="h-12 w-12" className="shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold">{vendorName}</p>
                          {vendor.shop_name && vendor.shop_name !== vendorName && <p className="truncate text-[12px] text-soft">{vendor.display_name || vendor.username}</p>}
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${badge.className}`}>{badge.label}</span>
                      </div>
                      <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
                        {application.category && <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Category</dt><dd>{application.category}</dd></div>}
                        {application.contactEmail && <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Contact</dt><dd className="min-w-0 flex-1 truncate">{application.contactEmail}</dd></div>}
                        {application.message && <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Message</dt><dd className="min-w-0 flex-1 whitespace-pre-wrap">{application.message}</dd></div>}
                        {application.organizerNotes && <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Notes</dt><dd className="min-w-0 flex-1 whitespace-pre-wrap">{application.organizerNotes}</dd></div>}
                        <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Submitted</dt><dd>{formatDate(application.createdAt)}</dd></div>
                        {application.status === "approved" && (
                          <div className="flex gap-2"><dt className="w-24 shrink-0 text-soft">Payment</dt><dd>{PAYMENT_STATUS_LABELS[application.paymentStatus] ?? application.paymentStatus}{application.paymentStatus === "unpaid" && Number(market?.boothFee) > 0 ? ` · ${formatFee(market.boothFee)} due` : ""}</dd></div>
                        )}
                      </dl>
                      <div className="mt-3 flex gap-2">
                        <button type="button" onClick={() => navigate(`/profile/${application.vendorId}`)} className="flex-1 rounded-lg border border-line py-1.5 text-[12px] font-medium text-body">View Vendor Profile</button>
                        <button type="button" onClick={() => navigate(`/seller/${application.vendorId}`)} className="flex-1 rounded-lg border border-line py-1.5 text-[12px] font-medium text-body">View Store</button>
                      </div>
                      {reviewable && (
                        <div className="mt-2 flex gap-2">
                          {REVIEW_ACTIONS.map(([status, label, styles]) => (
                            <button key={status} type="button" disabled={actingId === application.id || application.status === status} onClick={() => review(application, status)} className={`flex-1 rounded-lg py-2 text-[13px] font-medium disabled:opacity-50 ${styles}`}>{label}</button>
                          ))}
                        </div>
                      )}
                      {paymentDue && (
                        <button
                          type="button"
                          disabled={actingId === application.id}
                          onClick={() => markPaid(application)}
                          className="mt-2 w-full rounded-lg border border-brand py-2 text-[13px] font-medium text-brand disabled:opacity-50"
                        >
                          {actingId === application.id ? "Recording…" : `Mark as Paid${Number(market?.boothFee) > 0 ? ` — ${formatFee(market.boothFee)}` : ""}`}
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </>
          )}

          {tab === "Approved Vendors" && (
            <ApprovedVendorsPanel applications={applications} vendorProfiles={vendorProfiles} market={market} onNoteSaved={handleNoteSaved} />
          )}

          {tab === "Booth Assignments" && (
            <BoothAssignmentsPanel market={market} applications={applications} vendorProfiles={vendorProfiles} />
          )}
        </div>
      </div>
    </MobileScreenLayout>
  );
}
