"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { resolveRoomAmenities } from "@/lib/domain/room-configuration/amenities";
import { buildSleepingArrangementSummary } from "@/lib/domain/room-configuration/beds";
import { resolveBathroomCount, resolveBedroomCount } from "@/lib/domain/room-configuration/counts";
import { normalizeRoomMedia } from "@/lib/domain/room-configuration/media";
import { loadWizard } from "@/lib/admin/room-wizard-client";
import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";

export default function RoomDraftPreviewPage() {
  const params = useParams();
  const roomId = params?.id as string;
  const [values, setValues] = useState<RoomWizardFormValues | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!roomId) return;
    loadWizard(roomId)
      .then((data) => setValues(data.merged))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Failed to load draft"));
  }, [roomId]);

  if (error) {
    return <p className="p-8 text-red-700">{error}</p>;
  }

  if (!values) {
    return (
      <div className="admin-loading">
        <Spinner size="lg" />
      </div>
    );
  }

  const media = normalizeRoomMedia(values.media, values.images);
  const cover = media.find((m) => m.isCover)?.url ?? values.images[0];
  const amenities = resolveRoomAmenities({ amenityIds: values.amenityIds, amenities: values.amenities });
  const sleeping = buildSleepingArrangementSummary(values);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8 admin-fade-in">
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Draft Preview — Not publicly visible. Booking is disabled on this screen.
      </div>
      <AdminPageHeader
        kicker="Inventory"
        title={values.name}
        subtitle="Administrator guest preview"
        backHref={`/admin/rooms/${roomId}/edit`}
        backLabel="Return to wizard"
        actions={
          <Link href={`/admin/rooms/${roomId}/edit`} className="admin-secondary-button">
            Continue editing
          </Link>
        }
      />

      {cover ? (
        <div className="relative aspect-[16/9] overflow-hidden rounded-xl">
          <Image src={cover} alt={values.name} fill className="object-cover" unoptimized />
        </div>
      ) : null}

      <section className="admin-ops-card space-y-3 p-6">
        <p className="text-sm uppercase tracking-wide text-slate-500">From {values.pricePerNight != null ? `${values.currency} ${values.pricePerNight} / night` : "rate not set"}</p>
        <h2 className="text-2xl font-semibold">{values.name}</h2>
        <p>{values.description}</p>
        <p className="text-sm text-slate-600">
          {values.sizeValue ? `${values.sizeValue} ${values.sizeUnit}` : ""} · up to {values.maxGuests} guests ·{" "}
          {resolveBedroomCount(values)} bedrooms · {resolveBathroomCount(values)} bathrooms
        </p>
      </section>

      <section className="admin-ops-card p-6">
        <h3 className="font-semibold mb-2">Sleeping arrangements</h3>
        {sleeping.map((line) => (
          <pre key={line} className="whitespace-pre-wrap text-sm">{line}</pre>
        ))}
      </section>

      <section className="admin-ops-card p-6">
        <h3 className="font-semibold mb-2">Amenities</h3>
        <ul className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
          {amenities.map((item) => (
            <li key={item.key}>{item.label}</li>
          ))}
        </ul>
      </section>

      {media.length > 1 && (
        <section className="admin-ops-card p-6">
          <h3 className="font-semibold mb-3">Gallery</h3>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {media.map((item) => (
              <div key={item.id} className="relative aspect-square overflow-hidden rounded-lg">
                <Image src={item.url} alt={item.altText ?? ""} fill className="object-cover" unoptimized />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}