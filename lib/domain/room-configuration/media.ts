import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";

export type NormalizedMediaItem = {
  id: string;
  url: string;
  cloudinaryPublicId?: string;
  category?: string;
  caption?: string;
  altText?: string;
  position: number;
  isCover: boolean;
  linkedBedroomId?: string;
  linkedBathroomId?: string;
};

function mediaIdFromUrl(url: string, index: number): string {
  return `media_${index}_${url.slice(-24).replace(/[^a-z0-9]/gi, "")}`;
}

export function normalizeRoomMedia(
  media: RoomWizardFormValues["media"],
  images: string[]
): NormalizedMediaItem[] {
  if (media?.length) {
    const sorted = [...media].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const coverUrl = sorted.find((m) => m.isCover)?.url;
    const ordered = coverUrl
      ? [sorted.find((m) => m.url === coverUrl)!, ...sorted.filter((m) => m.url !== coverUrl)]
      : sorted;
    return ordered.map((item, index) => ({
      id: item.url ? mediaIdFromUrl(item.url, index) : `media_${index}`,
      url: item.url,
      category: item.category,
      caption: item.caption,
      altText: item.alt,
      position: index,
      isCover: index === 0,
      linkedBedroomId: item.linkedBedroomId,
      linkedBathroomId: item.linkedBathroomId,
    }));
  }

  return images.map((url, index) => ({
    id: mediaIdFromUrl(url, index),
    url,
    position: index,
    isCover: index === 0,
    altText: `Room photo ${index + 1}`,
  }));
}

export function imagesFromNormalizedMedia(items: NormalizedMediaItem[]): string[] {
  const cover = items.find((m) => m.isCover);
  const rest = items.filter((m) => !m.isCover).sort((a, b) => a.position - b.position);
  return cover ? [cover.url, ...rest.map((m) => m.url)] : items.sort((a, b) => a.position - b.position).map((m) => m.url);
}

export function assertSingleCover(items: NormalizedMediaItem[]): boolean {
  return items.filter((m) => m.isCover).length <= 1;
}