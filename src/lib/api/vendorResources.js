import { isSupabaseConfigured, supabase } from "../supabaseClient";
import { createId } from "../../utils/createId";
import { IMAGE_BUCKET } from "../imageStorage";

export const RESOURCE_TYPES = [
  { value: "pdf", label: "PDF", extensions: ["pdf"], mime: "application/pdf" },
  { value: "image", label: "Image", extensions: ["png", "jpg", "jpeg"], mime: /^image\// },
  { value: "docx", label: "Word Document", extensions: ["docx"], mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
];

const RESOURCE_SELECT = `
  *,
  profiles!uploaded_by(display_name, username, shop_name, avatar_url)
`;

const MAX_FILE_SIZE = 20 * 1024 * 1024;

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error("Supabase is not configured.");
  }
}

function normalizeResource(row) {
  if (!row) return null;
  const uploader = row.profiles ?? null;
  return {
    ...row,
    uploadedByProfile: uploader
      ? {
          ...uploader,
          avatar: uploader.avatar_url ?? uploader.avatar ?? null,
          name: uploader.display_name || uploader.username || "Community Member",
        }
      : null,
  };
}

function validateResourceFile(file) {
  if (!file) throw new Error("Please choose a file.");
  const extension = file.name.split(".").pop()?.toLowerCase();
  const allowed = RESOURCE_TYPES.some((type) => type.extensions.includes(extension));
  if (!allowed) {
    throw new Error("Please choose a PDF, PNG, JPG, JPEG, or DOCX file.");
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error("Files must be 20 MB or smaller.");
  }
  return file;
}

export function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function uploadResourceFile({ file, userId, communityId }) {
  requireSupabase();
  validateResourceFile(file);
  const extension = file.name.split(".").pop().toLowerCase();
  const path = `${userId}/resources/${communityId}/${createId("resource")}.${extension}`;
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, file, {
    cacheControl: "31536000",
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path);
  return { url: data.publicUrl, path };
}

export async function listCommunityResources(communityId) {
  requireSupabase();
  const { data, error } = await supabase
    .from("market_community_resources")
    .select(RESOURCE_SELECT)
    .eq("community_id", communityId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizeResource);
}

export async function createResource({ communityId, marketId, title, description, file }) {
  requireSupabase();
  const user = (await supabase.auth.getUser()).data.user;
  if (!user) throw new Error("You must be signed in.");
  const trimmedTitle = title?.trim();
  if (!trimmedTitle) throw new Error("Please enter a title.");
  const uploaded = await uploadResourceFile({ file, userId: user.id, communityId });
  const { data, error } = await supabase
    .from("market_community_resources")
    .insert({
      community_id: communityId,
      market_id: marketId,
      uploaded_by: user.id,
      title: trimmedTitle,
      description: description?.trim() ?? "",
      file_name: file.name,
      file_url: uploaded.url,
      file_path: uploaded.path,
      file_type: file.type || file.name.split(".").pop().toLowerCase(),
      file_size: file.size,
    })
    .select(RESOURCE_SELECT)
    .single();
  if (error) {
    await supabase.storage.from(IMAGE_BUCKET).remove([uploaded.path]).catch(() => {});
    throw error;
  }
  return normalizeResource(data);
}

export async function updateResource({ resourceId, title, description }) {
  requireSupabase();
  const trimmedTitle = title?.trim();
  if (!trimmedTitle) throw new Error("Please enter a title.");
  const { data, error } = await supabase
    .from("market_community_resources")
    .update({ title: trimmedTitle, description: description?.trim() ?? "", updated_at: new Date().toISOString() })
    .eq("id", resourceId)
    .select(RESOURCE_SELECT)
    .single();
  if (error) throw error;
  return normalizeResource(data);
}

export async function markResourcesRead(resourceIds) {
  requireSupabase();
  if (!resourceIds.length) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase
    .from("market_resource_reads")
    .upsert(
      resourceIds.map((resourceId) => ({ resource_id: resourceId, user_id: user.id })),
      { onConflict: "resource_id,user_id", ignoreDuplicates: true },
    );
  if (error) throw error;
}

export async function deleteResource({ resourceId, filePath }) {
  requireSupabase();
  const { error } = await supabase
    .from("market_community_resources")
    .delete()
    .eq("id", resourceId);
  if (error) throw error;
  if (filePath) {
    await supabase.storage.from(IMAGE_BUCKET).remove([filePath]).catch(() => {});
  }
}
