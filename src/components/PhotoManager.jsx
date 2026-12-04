import { useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { uploadImage } from "../lib/imageStorage";

const MAX_PHOTOS = 5;

export default function PhotoManager({ photos, onChange, label = "Photos" }) {
  const { user } = useAuth();
  const fileInput = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const full = photos.length >= MAX_PHOTOS;

  const handleFiles = async (event) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const room = MAX_PHOTOS - photos.length;
    if (!files.length || room <= 0) return;
    setUploadError("");
    setUploading(true);
    try {
      const uploaded = await Promise.all(
        files.slice(0, room).map((file) => uploadImage(file, { userId: user?.id, kind: "listing", folder: "listings" })),
      );
      onChange([...photos, ...uploaded.map(({ url }) => url)]);
    } catch (error) {
      setUploadError(error.message || "Unable to upload photos. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const move = (from, to) => {
    if (to < 0 || to >= photos.length) return;
    const next = [...photos];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
  };

  const remove = (index) => {
    onChange(photos.filter((_, i) => i !== index));
  };

  const makeCover = (index) => move(index, 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-[14px] font-medium">{label}</label>
        <span className="text-[12px] text-soft">
          {photos.length}/{MAX_PHOTOS}
        </span>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={handleFiles}
        className="hidden"
      />

      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        disabled={full || uploading}
        className="w-full px-4 py-8 rounded-lg border-2 border-dashed border-line flex flex-col items-center justify-center gap-2 bg-subtle disabled:opacity-50"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-soft">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points="17 8 12 3 7 8" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="12" y1="3" x2="12" y2="15" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="text-[14px] text-soft">
          {uploading ? "Uploading photos…" : full ? `Photo limit reached (${MAX_PHOTOS})` : "Upload photos"}
        </span>
      </button>
      {uploadError && <p role="alert" className="mt-2 text-[12px] text-red-600">{uploadError}</p>}

      {photos.length > 0 && (
        <div className="flex flex-col gap-2 mt-3">
          <p className="text-[12px] text-soft">
            The first photo is the cover image.
          </p>
          {photos.map((photo, index) => (
            <div
              key={photo}
              className="flex items-center gap-3 rounded-lg border border-line p-2"
            >
              <div className="relative shrink-0">
                <img
                  src={photo}
                  alt={`Listing photo ${index + 1}`}
                  className="w-16 h-16 rounded-lg object-cover"
                />
                {index === 0 && (
                  <span className="absolute left-1 top-1 px-1.5 py-0.5 rounded-full bg-positive-soft text-positive-ink text-[10px] font-medium">
                    Cover
                  </span>
                )}
              </div>

              <div className="flex-1 flex flex-col gap-1">
                <span className="text-[12px] text-soft">
                  Photo {index + 1}
                </span>
                {index !== 0 && (
                  <button
                    type="button"
                    onClick={() => makeCover(index)}
                    className="w-fit text-[12px] text-brand font-medium"
                  >
                    Make cover
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="Move photo up"
                  onClick={() => move(index, index - 1)}
                  disabled={index === 0}
                  className="w-8 h-8 rounded-lg border border-line flex items-center justify-center disabled:opacity-40"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-ink">
                    <path d="M4 10l4-4 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Move photo down"
                  onClick={() => move(index, index + 1)}
                  disabled={index === photos.length - 1}
                  className="w-8 h-8 rounded-lg border border-line flex items-center justify-center disabled:opacity-40"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-ink">
                    <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Remove photo"
                  onClick={() => remove(index)}
                  className="w-8 h-8 rounded-lg border border-line flex items-center justify-center"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-ink">
                    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
