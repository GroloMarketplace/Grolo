import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import {
  createMarketBooth,
  deleteMarketBooth,
  getMarketBooths,
  updateMarketBooth,
} from "../lib/api/marketBooths";
import { isVendorParticipant } from "../lib/api/marketApplications";

function vendorLabel(application, vendorProfiles) {
  const vendor = vendorProfiles[application.vendorId] ?? {};
  return vendor.shop_name || vendor.display_name || vendor.username || "Vendor";
}

export default function BoothAssignmentsPanel({ market, applications, vendorProfiles }) {
  const [booths, setBooths] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [boothName, setBoothName] = useState("");
  const [boothNotes, setBoothNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [savingId, setSavingId] = useState(null);

  // Only official participants (approved + paid) can hold a booth.
  const approvedApplications = useMemo(
    () => applications.filter(isVendorParticipant),
    [applications],
  );

  const load = useCallback(async () => {
    try {
      setBooths(await getMarketBooths(market.id));
      setError("");
    } catch (loadError) {
      setError(loadError?.message || "Booths could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [market.id]);

  useEffect(() => {
    setLoading(true);
    load();
    if (!isSupabaseConfigured || !market.id) return undefined;
    const channel = supabase
      .channel(`market-booths:${market.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_booths", filter: `market_id=eq.${market.id}` }, () => load().catch(() => {}))
      .subscribe();
    return () => channel.unsubscribe();
  }, [market.id, load]);

  const createBooth = async () => {
    if (!boothName.trim() || creating) return;
    setCreating(true);
    setError("");
    try {
      await createMarketBooth({ marketId: market.id, boothName, notes: boothNotes });
      setBoothName("");
      setBoothNotes("");
      await load();
    } catch (createError) {
      setError(createError?.message || "Booth could not be created.");
    } finally {
      setCreating(false);
    }
  };

  const assignVendor = async (booth, vendorId) => {
    setSavingId(booth.id);
    setError("");
    try {
      await updateMarketBooth({ boothId: booth.id, assignedVendorId: vendorId || null });
      await load();
    } catch (assignError) {
      setError(assignError?.message || "Assignment could not be saved.");
    } finally {
      setSavingId(null);
    }
  };

  const saveNotes = async (booth) => {
    setSavingId(booth.id);
    setError("");
    try {
      await updateMarketBooth({ boothId: booth.id, notes: booth.notes });
      await load();
    } catch (notesError) {
      setError(notesError?.message || "Notes could not be saved.");
    } finally {
      setSavingId(null);
    }
  };

  const removeBooth = async (booth) => {
    try {
      await deleteMarketBooth(booth.id);
      await load();
    } catch (deleteError) {
      setError(deleteError?.message || "Booth could not be deleted.");
    }
  };

  const assignedCount = booths.filter((booth) => booth.assignedVendorId).length;
  const capacity = market?.vendorCapacity != null ? Number(market.vendorCapacity) : null;
  const unassignedCount = capacity != null ? Math.max(0, capacity - assignedCount) : null;
  const vendorOptions = approvedApplications.map((application) => ({
    id: application.vendorId,
    label: vendorLabel(application, vendorProfiles),
  }));
  // Ensure a currently-assigned vendor always appears even if no longer approved.
  for (const booth of booths) {
    if (booth.assignedVendorId && !vendorOptions.some((option) => option.id === booth.assignedVendorId)) {
      vendorOptions.push({ id: booth.assignedVendorId, label: booth.assignedVendor?.name ?? "Vendor" });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border border-line bg-surface p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Booth Assignments</h2>
          <p className="text-[13px] text-soft">
            {assignedCount}{capacity != null ? ` / ${capacity}` : ""} Assigned
          </p>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
          <div className="rounded-lg bg-subtle p-2.5"><dt className="text-[10px] font-medium uppercase tracking-wide text-soft">Assigned Vendors</dt><dd className="mt-0.5 text-[18px] font-semibold">{assignedCount}{capacity != null ? ` / ${capacity}` : ""}</dd></div>
          <div className="rounded-lg bg-subtle p-2.5"><dt className="text-[10px] font-medium uppercase tracking-wide text-soft">Unassigned Vendors</dt><dd className="mt-0.5 text-[18px] font-semibold">{unassignedCount ?? "—"}{unassignedCount != null ? " Remaining" : ""}</dd></div>
        </dl>
      </section>

      <section className="rounded-lg border border-line bg-surface p-4">
        <h3 className="text-[14px] font-semibold">Add Booth</h3>
        <div className="mt-3 flex flex-col gap-2">
          <input
            type="text"
            value={boothName}
            onChange={(event) => setBoothName(event.target.value)}
            placeholder="Booth name (e.g. A1, B2)"
            className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-[14px] outline-none focus:border-brand"
          />
          <input
            type="text"
            value={boothNotes}
            onChange={(event) => setBoothNotes(event.target.value)}
            placeholder="Notes (optional — e.g. Corner Booth, Requires Power)"
            className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-[13px] outline-none focus:border-brand"
          />
          <button
            type="button"
            disabled={!boothName.trim() || creating}
            onClick={createBooth}
            className="flex items-center justify-center gap-2 rounded-lg bg-brand py-2.5 text-[13px] font-medium text-white disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> {creating ? "Adding..." : "Add Booth"}
          </button>
        </div>
      </section>

      {loading ? (
        <p className="py-6 text-center text-[13px] text-soft">Loading booths...</p>
      ) : booths.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-center text-[13px] text-soft">No booths created yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {booths.map((booth) => (
            <article key={booth.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">Booth {booth.boothName}</p>
                  {booth.assignedVendor ? (
                    <p className="mt-0.5 truncate text-[12px] text-soft">{booth.assignedVendor.name}</p>
                  ) : (
                    <p className="mt-0.5 text-[12px] text-soft">Unassigned</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => removeBooth(booth)}
                  aria-label={`Delete booth ${booth.boothName}`}
                  className="shrink-0 rounded-lg p-1.5 text-soft hover:bg-subtle"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <label className="mt-3 block text-[11px] font-medium uppercase tracking-wide text-soft">
                Assigned Vendor
                <select
                  value={booth.assignedVendorId ?? ""}
                  disabled={savingId === booth.id || approvedApplications.length === 0}
                  onChange={(event) => assignVendor(booth, event.target.value)}
                  className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-[13px] outline-none focus:border-brand disabled:opacity-50"
                >
                  <option value="">— Unassigned —</option>
                  {vendorOptions.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
              </label>
              {approvedApplications.length === 0 && (
                <p className="mt-1 text-[11px] text-soft">Approve vendors and confirm payment before assigning booths.</p>
              )}

              <input
                type="text"
                defaultValue={booth.notes}
                key={`${booth.id}:${booth.updatedAt ?? ""}`}
                onBlur={(event) => {
                  if (event.target.value !== booth.notes) {
                    booth.notes = event.target.value;
                    saveNotes(booth);
                  }
                }}
                placeholder="Notes (e.g. Corner Booth, Requires Power)"
                className="mt-2 w-full rounded-lg border border-line bg-subtle px-3 py-2 text-[12px] outline-none focus:border-brand"
              />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
