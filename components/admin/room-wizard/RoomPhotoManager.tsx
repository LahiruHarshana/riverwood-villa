"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  ImageIcon,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { CldUploadWidget } from "next-cloudinary";
import { PHOTO_CATEGORIES, type RoomWizardFormValues } from "@/lib/validation/room-wizard";
import { normalizeRoomMedia, type NormalizedMediaItem } from "@/lib/domain/room-configuration/media";

type MediaRow = RoomWizardFormValues["media"][number];

export function RoomPhotoManager({
  images,
  media,
  roomName,
  onChange,
  fixtureMediaEnabled,
  fixtureMediaUrls = [],
}: {
  images: string[];
  media: MediaRow[];
  roomName?: string;
  onChange: (images: string[], media: MediaRow[]) => void;
  /** Development/test only. Production builds compile this control out. */
  fixtureMediaEnabled?: boolean;
  fixtureMediaUrls?: string[];
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fixtureIndex = useRef(0);
  const normalized = normalizeRoomMedia(media, images);
  const allowFixtureMedia = process.env.NODE_ENV !== "production" && Boolean(fixtureMediaEnabled);

  const commit = (items: NormalizedMediaItem[]) => {
    const nextMedia: MediaRow[] = items.map((item) => ({
      id: item.id,
      url: item.url,
      alt: item.altText,
      caption: item.caption,
      category: item.category,
      isCover: item.isCover,
      sortOrder: item.position,
      linkedBedroomId: item.linkedBedroomId,
      linkedBathroomId: item.linkedBathroomId,
    }));
    onChange(
      items.sort((a, b) => a.position - b.position).map((i) => i.url),
      nextMedia
    );
  };

  const addUrl = (url: string) => {
    const next = [
      ...normalized,
      {
        id: `media_${normalized.length}`,
        url,
        position: normalized.length,
        isCover: normalized.length === 0,
        altText: roomName ? `${roomName} photo ${normalized.length + 1}` : undefined,
      } satisfies NormalizedMediaItem,
    ];
    commit(next);
  };

  const move = (index: number, delta: number) => {
    const items = [...normalized];
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const [row] = items.splice(index, 1);
    items.splice(target, 0, row);
    commit(items.map((item, position) => ({ ...item, position, isCover: position === 0 })));
  };

  const setCover = (index: number) => {
    commit(normalized.map((item, position) => ({ ...item, position, isCover: position === index })));
  };

  const remove = (index: number) => {
    const items = normalized.filter((_, i) => i !== index).map((item, position) => ({
      ...item,
      position,
      isCover: position === 0,
    }));
    commit(items);
  };

  const updateMeta = (index: number, patch: Partial<MediaRow>) => {
    const items = normalized.map((item, position) => {
      if (position !== index) return item;
      return {
        ...item,
        altText: patch.alt ?? item.altText,
        caption: patch.caption ?? item.caption,
        category: patch.category ?? item.category,
      };
    });
    commit(items);
  };

  const categoryCounts = PHOTO_CATEGORIES.map((category) => ({
    category,
    count: normalized.filter((m) => m.category === category).length,
  })).filter((row) => row.count > 0);

  return (
    <div className="space-y-4" data-testid="room-photo-manager">
      <div className="room-wizard-section-head">
        <div>
          <p className="room-wizard-hint">
            {normalized.length} photo{normalized.length === 1 ? "" : "s"}
            {normalized[0] ? ` · Cover selected` : " · Cover required for publication"}
          </p>
          {categoryCounts.length > 0 && (
            <p className="room-wizard-hint text-xs">
              {categoryCounts.map((c) => `${c.category} (${c.count})`).join(" · ")}
            </p>
          )}
        </div>
        {allowFixtureMedia && fixtureMediaUrls.length > 0 ? (
          <button
            type="button"
            className="admin-secondary-button"
            data-testid="add-e2e-fixture-photo"
            onClick={() => {
              const url = fixtureMediaUrls[fixtureIndex.current % fixtureMediaUrls.length];
              fixtureIndex.current += 1;
              addUrl(url);
            }}
          >
            <Upload className="h-4 w-4" /> Add test photo
          </button>
        ) : (
          <CldUploadWidget
            uploadPreset="unsigned_preset"
            onSuccess={(result) => {
              if (typeof result.info === "object" && result.info !== null) {
                const info = result.info as { secure_url?: string };
                if (info.secure_url) addUrl(info.secure_url);
              }
            }}
            options={{ multiple: true, maxFiles: 8, sources: ["local", "url"] }}
          >
            {({ open }) => (
              <button type="button" className="admin-secondary-button" onClick={() => open?.()}>
                <Upload className="h-4 w-4" /> Upload photos
              </button>
            )}
          </CldUploadWidget>
        )}
      </div>

      {normalized.length === 0 ? (
        <p className="room-wizard-empty flex items-center gap-2">
          <ImageIcon className="h-4 w-4" /> Add bright, well-lit photos of the bedroom, bathroom, and views.
        </p>
      ) : (
        <div className="admin-upload-grid md:grid-cols-3">
          {normalized.map((item, index) => (
            <article key={item.id} className="room-wizard-photo-card">
              <MotionThumb url={item.url} alt={item.altText ?? "Room photo"} onPreview={() => setPreviewUrl(item.url)} />
              <div className="room-wizard-photo-meta space-y-2 p-2">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" className={`room-wizard-link ${item.isCover ? "font-semibold" : ""}`} onClick={() => setCover(index)}>
                    <Star className="inline h-3.5 w-3.5" /> {item.isCover ? "Cover photo" : "Set cover"}
                  </button>
                  <div className="flex gap-1">
                    <button type="button" aria-label="Move left" className="room-wizard-icon-btn" onClick={() => move(index, -1)}>
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Move right" className="room-wizard-icon-btn" onClick={() => move(index, 1)}>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Remove photo" className="room-wizard-icon-btn" onClick={() => remove(index)}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <select
                  className="admin-input text-xs"
                  value={item.category ?? ""}
                  onChange={(e) => updateMeta(index, { category: e.target.value })}
                >
                  <option value="">Category</option>
                  {PHOTO_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <input
                  className="admin-input text-xs"
                  placeholder="Caption"
                  value={media[index]?.caption ?? ""}
                  onChange={(e) => updateMeta(index, { caption: e.target.value })}
                />
                <input
                  className="admin-input text-xs"
                  placeholder="Alt text"
                  value={media[index]?.alt ?? item.altText ?? ""}
                  onChange={(e) => updateMeta(index, { alt: e.target.value })}
                />
              </div>
            </article>
          ))}
        </div>
      )}

      {previewUrl && (
        <div className="room-wizard-photo-lightbox" role="dialog" aria-modal="true">
          <button type="button" className="admin-secondary-button" onClick={() => setPreviewUrl(null)}>
            Close preview
          </button>
          <div className="relative mt-3 aspect-video w-full max-h-[70vh]">
            <Image src={previewUrl} alt="Fullscreen preview" fill className="object-contain" unoptimized />
          </div>
        </div>
      )}
    </div>
  );
}

function MotionThumb({ url, alt, onPreview }: { url: string; alt: string; onPreview: () => void }) {
  const localAsset = url.startsWith("/");
  return (
    <div className="admin-upload-thumb group relative aspect-[4/3]" data-testid="room-photo-thumb">
      <Image
        src={url}
        alt={alt}
        fill
        className="object-cover"
        sizes="240px"
        unoptimized={localAsset || url.startsWith("https://res.cloudinary.com/demo")}
      />
      <button
        type="button"
        className="absolute bottom-2 right-2 rounded-md bg-black/60 p-1 text-white"
        aria-label="Fullscreen preview"
        onClick={onPreview}
      >
        <Expand className="h-4 w-4" />
      </button>
    </div>
  );
}