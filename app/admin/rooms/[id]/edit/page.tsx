"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import RoomWizard from "@/components/admin/room-wizard/RoomWizard";
import { createEmptyRoomWizardValues } from "@/components/admin/room-wizard/RoomWizard";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { getRoomById, type Room } from "@/lib/firestore/rooms";
import { loadWizard } from "@/lib/admin/room-wizard-client";
import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";
import { Spinner } from "@/components/ui/Spinner";
import { BedDouble } from "lucide-react";

type LoadedRoom = {
  initialValues: RoomWizardFormValues;
  lifecycleStatus: string;
  roomId: string;
  lastSavedAt?: string;
};

/** Maps a legacy Firestore room onto wizard values when no wizard draft exists yet. */
function legacyRoomToWizardValues(room: Room): RoomWizardFormValues {
  const base = createEmptyRoomWizardValues();
  const images = room.images ?? [];
  return {
    ...base,
    name: room.name,
    slug: room.slug,
    description: room.description ?? "",
    shortDescription: room.shortDescription ?? "",
    pricePerNight: room.pricePerNight,
    currency: room.currency === "LKR" ? "LKR" : "USD",
    maxGuests: room.maxGuests || 2,
    bedrooms: room.bedrooms || 1,
    bathrooms: room.bathrooms || 1,
    amenities: room.amenities ?? [],
    images,
    media: images.map((url, index) => ({ url, isCover: index === 0, sortOrder: index })),
    wizardStep: 1,
  };
}

export default function EditRoomPage() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string;

  const [loaded, setLoaded] = useState<LoadedRoom | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    const load = async () => {
      try {
        // Preferred: the wizard draft endpoint (includes version and merged draft state).
        const wizard = await loadWizard(id);
        if (!cancelled) {
          setLoaded({
            roomId: wizard.roomId,
            lifecycleStatus: wizard.lifecycleStatus,
            initialValues: { ...wizard.merged, version: wizard.version },
            lastSavedAt: wizard.lastSavedAt,
          });
        }
        return;
      } catch {
        // Fall through to the legacy room lookup below.
      }

      try {
        const room = await getRoomById(id);
        if (!room) {
          if (!cancelled) router.push("/admin/rooms");
          return;
        }
        if (!cancelled) {
          setLoaded({
            roomId: id,
            lifecycleStatus: room.isAvailable ? "published" : "draft",
            initialValues: legacyRoomToWizardValues(room),
          });
        }
      } catch (error) {
        console.error("Failed to fetch room:", error);
      }
    };

    load().finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [id, router]);

  if (loading) {
    return (
      <div className="admin-loading">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className="admin-empty-state py-24 text-center admin-fade-in">
        <div className="admin-empty-icon mb-4">
          <BedDouble className="h-6 w-6" />
        </div>
        <p className="font-semibold" style={{ color: "var(--ra-ink-strong)" }}>Room not found</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl admin-fade-in">
      <AdminPageHeader
        kicker="Inventory"
        title="Edit Room Type"
        subtitle="Update room information, beds, photos, pricing, and publication settings."
        backHref="/admin/rooms"
        backLabel="Back to room types"
      />
      <RoomWizard
        mode="edit"
        roomId={loaded.roomId}
        initialValues={loaded.initialValues}
        lifecycleStatus={loaded.lifecycleStatus}
        lastSavedAt={loaded.lastSavedAt}
      />
    </div>
  );
}
