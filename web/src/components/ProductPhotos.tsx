import { useRef, useState } from "react";
import {
  deleteProductImage,
  reorderProductImages,
  replaceProductImage,
  setPrimaryProductImage,
  uploadProductImages,
} from "../api/products";
import { apiErrorMessage, resolveAssetUrl } from "../api/client";
import type { ProductImage } from "../types";
import { ACCEPTED_IMAGE_TYPES, shrinkImage } from "../utils/imageResize";
import { Icon } from "./ui";

const MAX_PHOTOS = 8;

function getOrdinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Product Photos Manager:
 * - Multi-image upload (1st, 2nd, 3rd, 4th, etc.)
 * - Reorder-wise controls (← Move Left, → Move Right, Make Cover #1)
 * - Remove particular image (Delete confirmation)
 * - Update/Replace particular image
 */
export default function ProductPhotos({
  productId,
  images,
  onChange,
  canEdit = true,
  compact = false,
}: {
  productId: number;
  images: ProductImage[];
  onChange: (images: ProductImage[]) => void;
  canEdit?: boolean;
  compact?: boolean;
}) {
  const addRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  // Maintain sequence: Primary is #1, followed by sort_order / id
  const sorted = [...images].sort(
    (a, b) =>
      Number(b.is_primary) - Number(a.is_primary) ||
      a.sort_order - b.sort_order ||
      a.id - b.id
  );
  const room = MAX_PHOTOS - images.length;

  async function add(list: FileList | File[] | null) {
    const files = Array.from(list || []).filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    setError(null);
    if (files.length > room) {
      setError(
        room > 0
          ? `You can add ${room} more photo${room === 1 ? "" : "s"} (max ${MAX_PHOTOS}).`
          : `This product already has ${MAX_PHOTOS} photos.`
      );
      return;
    }
    setBusy(`Uploading ${files.length} photo${files.length > 1 ? "s" : ""}…`);
    try {
      const small = await Promise.all(files.map((f) => shrinkImage(f)));
      const res = await uploadProductImages(productId, small);
      const newImages = [...images, ...(res.data.data ?? [])];
      onChange(newImages);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not upload the photo"));
    } finally {
      setBusy(null);
      if (addRef.current) addRef.current.value = "";
    }
  }

  async function replace(file: File | undefined) {
    if (!file || replacing === null) return;
    setError(null);
    setBusy("Replacing photo…");
    try {
      const res = await replaceProductImage(replacing, await shrinkImage(file));
      const updated = res.data.data;
      if (updated) {
        onChange(
          images.map((im) => (im.id === updated.id ? { ...im, url: updated.url } : im))
        );
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Could not replace the photo"));
    } finally {
      setBusy(null);
      setReplacing(null);
      if (replaceRef.current) replaceRef.current.value = "";
    }
  }

  async function movePhoto(fromIdx: number, toIdx: number) {
    if (toIdx < 0 || toIdx >= sorted.length || fromIdx === toIdx) return;
    setError(null);

    const reordered = [...sorted];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);

    // The 1st photo in the sequence is designated as primary
    const updated = reordered.map((img, idx) => ({
      ...img,
      is_primary: idx === 0,
      sort_order: idx,
    }));

    onChange(updated);
    setBusy("Updating photo order…");

    try {
      if (updated[0].id !== sorted[0]?.id) {
        await setPrimaryProductImage(updated[0].id);
      }
      const res = await reorderProductImages(
        productId,
        updated.map((x) => x.id)
      );
      if (res.data?.data) {
        onChange(res.data.data);
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save photo order"));
      onChange(images);
    } finally {
      setBusy(null);
    }
  }

  async function makeCover(im: ProductImage) {
    const currentIdx = sorted.findIndex((x) => x.id === im.id);
    if (currentIdx === 0) return;
    await movePhoto(currentIdx, 0);
  }

  async function remove(im: ProductImage, idx: number) {
    const positionLabel = idx === 0 ? "1st (Cover)" : getOrdinal(idx + 1);
    if (!confirm(`Delete ${positionLabel} photo? This cannot be undone.`)) return;
    setError(null);
    setBusy("Deleting…");
    try {
      await deleteProductImage(im.id);
      const rest = images.filter((x) => x.id !== im.id);
      // Promote the next photo when the cover is deleted
      if (im.is_primary && rest.length && !rest.some((x) => x.is_primary)) {
        const next = [...rest].sort(
          (a, b) => a.sort_order - b.sort_order || a.id - b.id
        )[0];
        onChange(rest.map((x) => ({ ...x, is_primary: x.id === next.id })));
      } else {
        onChange(rest);
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Could not delete the photo"));
    } finally {
      setBusy(null);
    }
  }

  const tile = compact ? "w-28 h-36" : "w-32 h-44 sm:w-36 sm:h-48";

  return (
    <div
      onDragOver={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDrag(false);
        add(e.dataTransfer.files);
      }}
      className={`rounded-2xl transition p-2 ${
        drag ? "ring-2 ring-emerald-500 bg-emerald-50/50" : ""
      }`}
    >
      {/* Photo Grid with sequence order */}
      <div className="flex flex-wrap gap-3.5">
        {sorted.map((im, idx) => {
          const ordinal = getOrdinal(idx + 1);
          const isCover = idx === 0 || im.is_primary;

          return (
            <div
              key={im.id}
              className={`group relative ${tile} flex flex-col rounded-2xl overflow-hidden bg-white ring-1 transition-all duration-150 shadow-2xs hover:shadow-md ${
                isCover
                  ? "ring-2 ring-emerald-600 bg-emerald-50/20"
                  : "ring-slate-200 hover:ring-slate-300"
              }`}
            >
              {/* Top Bar: Sequence Order Badge & Actions */}
              <div className="absolute inset-x-0 top-0 p-1.5 flex items-center justify-between z-10 bg-gradient-to-b from-black/60 to-transparent">
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-2xs ${
                    isCover
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-900/80 text-white backdrop-blur-xs"
                  }`}
                  title={isCover ? "1st photo (Cover shown to buyers)" : `${ordinal} photo in gallery`}
                >
                  {isCover ? "1st · Cover" : `${ordinal}`}
                </span>

                <div className="flex items-center gap-1">
                  {!isCover && canEdit && (
                    <button
                      type="button"
                      title={`Promote ${ordinal} to 1st (Cover)`}
                      aria-label={`Promote ${ordinal} to 1st (Cover)`}
                      disabled={!!busy}
                      onClick={() => makeCover(im)}
                      className="px-1.5 py-0.5 rounded-md bg-white/90 hover:bg-emerald-600 hover:text-white text-slate-800 text-[9.5px] font-bold shadow-2xs transition active:scale-90 disabled:opacity-50 cursor-pointer"
                    >
                      ★ 1st
                    </button>
                  )}

                  {canEdit && (
                    <button
                      type="button"
                      title={`Delete ${ordinal} photo`}
                      aria-label={`Delete ${ordinal} photo`}
                      disabled={!!busy}
                      onClick={() => remove(im, idx)}
                      className="w-5 h-5 rounded-md bg-white/90 hover:bg-rose-600 hover:text-white text-slate-700 flex items-center justify-center text-[10px] font-bold shadow-2xs transition active:scale-90 disabled:opacity-50 cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {/* Center Image */}
              <div className="flex-1 w-full bg-slate-50 flex items-center justify-center overflow-hidden p-1">
                <img decoding="async"
                  src={resolveAssetUrl(im.url) || ""}
                  alt={`Product photo ${ordinal}`}
                  className="w-full h-full object-contain transition duration-200 group-hover:scale-105"
                  loading="lazy"
                />
              </div>

              {/* Bottom Bar: Reorder Controls (← / →), Replace (🔄) and Cover Button */}
              {canEdit && (
                <div className="p-1.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between gap-1 text-slate-700">
                  {/* Move Left (←) */}
                  <button
                    type="button"
                    title={idx > 0 ? `Move ${ordinal} to ${getOrdinal(idx)}` : "Already 1st photo"}
                    disabled={!!busy || idx === 0}
                    onClick={() => movePhoto(idx, idx - 1)}
                    className="w-6 h-6 rounded-md bg-white hover:bg-emerald-50 hover:text-emerald-700 border border-slate-200 disabled:opacity-30 disabled:hover:bg-white flex items-center justify-center text-xs font-black transition active:scale-90"
                  >
                    ←
                  </button>

                  {/* Replace Photo (🔄) */}
                  <button
                    type="button"
                    title={`Replace ${ordinal} photo with a new image`}
                    aria-label={`Replace ${ordinal} photo`}
                    disabled={!!busy}
                    onClick={() => {
                      setReplacing(im.id);
                      replaceRef.current?.click();
                    }}
                    className="h-6 px-1.5 rounded-md bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-200 disabled:opacity-40 flex items-center justify-center gap-0.5 text-[10.5px] font-bold transition active:scale-90"
                  >
                    <Icon name="refresh" className="w-3 h-3" />
                    {!compact && <span className="text-[9.5px]">Replace</span>}
                  </button>

                  {/* Move Right (→) */}
                  <button
                    type="button"
                    title={
                      idx < sorted.length - 1
                        ? `Move ${ordinal} to ${getOrdinal(idx + 2)}`
                        : "Already last photo"
                    }
                    disabled={!!busy || idx >= sorted.length - 1}
                    onClick={() => movePhoto(idx, idx + 1)}
                    className="w-6 h-6 rounded-md bg-white hover:bg-emerald-50 hover:text-emerald-700 border border-slate-200 disabled:opacity-30 disabled:hover:bg-white flex items-center justify-center text-xs font-black transition active:scale-90"
                  >
                    →
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {/* Add Photo Button Tile */}
        {canEdit && room > 0 && (
          <button
            type="button"
            onClick={() => addRef.current?.click()}
            disabled={!!busy}
            className={`${tile} rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/40 text-slate-500 hover:text-emerald-700 flex flex-col items-center justify-center gap-1.5 transition disabled:opacity-50 group cursor-pointer shadow-2xs`}
          >
            <div className="w-8 h-8 rounded-full bg-slate-100 group-hover:bg-emerald-100 flex items-center justify-center text-slate-600 group-hover:text-emerald-700 transition">
              <Icon name="plus" className="w-4 h-4" />
            </div>
            <span className="text-[12px] font-bold">Add Photo</span>
            <span className="text-[10px] text-slate-400 font-medium">
              {sorted.length > 0
                ? `Add as ${getOrdinal(sorted.length + 1)}`
                : "Add 1st photo"}
            </span>
          </button>
        )}

        {!canEdit && sorted.length === 0 && (
          <div className="text-[13px] text-slate-400 p-4">No photos uploaded yet.</div>
        )}
      </div>

      {/* Helper text & busy/error state */}
      <div className="mt-2.5 min-h-[20px] text-[11.5px] flex items-center justify-between gap-3 flex-wrap">
        {busy ? (
          <span className="inline-flex items-center gap-2 text-emerald-700 font-bold">
            <span className="w-3.5 h-3.5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />{" "}
            {busy}
          </span>
        ) : error ? (
          <span className="inline-flex items-center gap-1.5 text-rose-600 font-medium">
            <Icon name="alert" className="w-3.5 h-3.5" /> {error}
          </span>
        ) : canEdit ? (
          <div className="flex items-center gap-2 text-slate-500 text-[11.5px] flex-wrap">
            <span className="font-bold text-slate-700">💡 Order Controls:</span>
            <span>
              Use <strong>←</strong> and <strong>→</strong> to reorder photos (1st, 2nd, 3rd, 4th). The <strong>1st</strong> photo serves as the Cover on marketplace & catalog cards.
            </span>
          </div>
        ) : null}

        {canEdit && (
          <span className="text-slate-400 font-mono text-[11px] shrink-0">
            {images.length} / {MAX_PHOTOS} photos
          </span>
        )}
      </div>

      {/* Hidden file inputs */}
      <input
        ref={addRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        multiple
        className="hidden"
        onChange={(e) => add(e.target.files)}
      />
      <input
        ref={replaceRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        className="hidden"
        onChange={(e) => replace(e.target.files?.[0])}
      />
    </div>
  );
}
