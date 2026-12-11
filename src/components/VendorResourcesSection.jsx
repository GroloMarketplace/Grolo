import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileImage, FileText, File as FileIcon, Pencil, Trash2, Upload } from "lucide-react";
import ProfileAvatar from "./ProfileAvatar";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import {
  createResource,
  deleteResource,
  formatFileSize,
  listCommunityResources,
  markResourcesRead,
  updateResource,
} from "../lib/api/vendorResources";

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function displayName(profile) {
  return profile?.display_name || profile?.username || "Community Member";
}

function fileIcon(resource) {
  const type = (resource.file_type || "").toLowerCase();
  const name = (resource.file_name || "").toLowerCase();
  if (type.includes("image") || /\.(png|jpe?g)$/.test(name)) return FileImage;
  if (type.includes("pdf") || name.endsWith(".pdf")) return FileText;
  return FileIcon;
}

export default function VendorResourcesSection({ communityId, marketId, isOrganizer, onRead }) {
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const markedReadRef = useRef(new Set());

  useEffect(() => {
    if (loading || resources.length === 0) return;
    const unreadIds = resources.map((resource) => resource.id).filter((id) => !markedReadRef.current.has(id));
    if (unreadIds.length === 0) return;
    unreadIds.forEach((id) => markedReadRef.current.add(id));
    markResourcesRead(unreadIds)
      .then(() => onRead?.())
      .catch((readError) => console.error("Unable to mark resources read", readError));
  }, [loading, resources, onRead]);

  const load = useCallback(async () => {
    try {
      setResources(await listCommunityResources(communityId));
    } catch (loadError) {
      setError(loadError?.message || "Resources could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [communityId]);

  useEffect(() => {
    setLoading(true);
    load();
    if (!isSupabaseConfigured) return undefined;
    const channel = supabase
      .channel(`vendor-community-resources:${communityId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "market_community_resources", filter: `community_id=eq.${communityId}` }, () => { load().catch(() => {}); })
      .subscribe();
    return () => channel.unsubscribe();
  }, [communityId, load]);

  const upload = async () => {
    if (!title.trim() || !file || uploading) return;
    setUploading(true);
    setError("");
    try {
      await createResource({ communityId, marketId, title, description, file });
      setTitle("");
      setDescription("");
      setFile(null);
      await load();
    } catch (uploadError) {
      setError(uploadError?.message || "Resource could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const startEdit = (resource) => {
    setEditingId(resource.id);
    setEditTitle(resource.title);
    setEditDescription(resource.description ?? "");
  };

  const saveEdit = async () => {
    if (!editTitle.trim() || savingEdit) return;
    setSavingEdit(true);
    setError("");
    try {
      await updateResource({ resourceId: editingId, title: editTitle, description: editDescription });
      setEditingId(null);
      await load();
    } catch (editError) {
      setError(editError?.message || "Resource could not be updated.");
    } finally {
      setSavingEdit(false);
    }
  };

  const remove = async (resource) => {
    try {
      await deleteResource({ resourceId: resource.id, filePath: resource.file_path });
      await load();
    } catch (deleteError) {
      setError(deleteError?.message || "Resource could not be deleted.");
    }
  };

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-[16px] font-semibold">Resources</h2>
        <p className="mt-0.5 text-[12px] text-soft">Vendor information packages, maps, and instructions from the organizer.</p>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}

      {isOrganizer && (
        <div className="rounded-lg border border-line bg-surface p-4">
          <h3 className="text-[15px] font-semibold">Upload Resource</h3>
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Resource title (e.g. Vendor Information Package)"
            className="mt-3 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-[14px] outline-none focus:border-brand"
          />
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Description (optional)"
            rows={2}
            className="mt-2 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2.5 text-[14px] outline-none focus:border-brand"
          />
          <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2.5 text-[13px] text-soft">
            <Upload className="h-4 w-4" />
            {file ? file.name : "Choose file — PDF, PNG, JPG, or DOCX (max 20 MB)"}
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.docx"
              className="hidden"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <button
            type="button"
            disabled={!title.trim() || !file || uploading}
            onClick={upload}
            className="mt-3 w-full rounded-lg bg-brand py-2.5 text-[14px] font-medium text-white disabled:opacity-50"
          >
            {uploading ? "Uploading..." : "Upload Resource"}
          </button>
        </div>
      )}

      {loading ? (
        <p className="py-6 text-center text-[13px] text-soft">Loading resources...</p>
      ) : resources.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-center text-[13px] text-soft">No resources uploaded yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {resources.map((resource) => {
            const Icon = fileIcon(resource);
            const editing = editingId === resource.id;
            return (
              <article key={resource.id} className="rounded-lg border border-line bg-surface p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    <Icon className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <div className="min-w-0 flex-1">
                    {editing ? (
                      <>
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(event) => setEditTitle(event.target.value)}
                          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-[14px] outline-none focus:border-brand"
                        />
                        <textarea
                          value={editDescription}
                          onChange={(event) => setEditDescription(event.target.value)}
                          rows={2}
                          className="mt-2 w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-[13px] outline-none focus:border-brand"
                        />
                        <div className="mt-2 flex gap-2">
                          <button type="button" onClick={saveEdit} disabled={!editTitle.trim() || savingEdit} className="rounded-lg bg-brand px-3 py-1.5 text-[12px] font-medium text-white disabled:opacity-50">{savingEdit ? "Saving..." : "Save"}</button>
                          <button type="button" onClick={() => setEditingId(null)} className="rounded-lg border border-line px-3 py-1.5 text-[12px] font-medium text-body">Cancel</button>
                        </div>
                      </>
                    ) : (
                      <>
                        <h3 className="truncate text-[14px] font-semibold">{resource.title}</h3>
                        {resource.description && <p className="mt-0.5 text-[12px] leading-[140%] text-body">{resource.description}</p>}
                        <p className="mt-1 text-[11px] text-soft">
                          {resource.file_name}
                          {resource.file_size ? ` · ${formatFileSize(resource.file_size)}` : ""}
                          {` · ${formatDate(resource.created_at)}`}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-soft">
                          <ProfileAvatar profile={resource.uploadedByProfile} size="w-4 h-4" />
                          {displayName(resource.uploadedByProfile)}
                        </p>
                      </>
                    )}
                  </div>
                  {!editing && (
                    <div className="flex shrink-0 items-center gap-1">
                      <a
                        href={resource.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 text-[12px] font-medium text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                      {isOrganizer && (
                        <>
                          <button type="button" onClick={() => startEdit(resource)} aria-label="Edit resource" className="rounded-lg p-1.5 text-soft hover:bg-subtle"><Pencil className="h-4 w-4" /></button>
                          <button type="button" onClick={() => remove(resource)} aria-label="Delete resource" className="rounded-lg p-1.5 text-soft hover:bg-subtle"><Trash2 className="h-4 w-4" /></button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
