"use client";

import Link from "next/link";
import Image from "next/image";
import { AlertTriangle, CheckCircle2, Circle, ExternalLink } from "lucide-react";
import { buildSleepingArrangementSummary } from "@/lib/domain/room-configuration/beds";
import { resolveBathroomCount } from "@/lib/domain/room-configuration/counts";
import { resolveRoomAmenities } from "@/lib/domain/room-configuration/amenities";
import { normalizeRoomMedia } from "@/lib/domain/room-configuration/media";
import {
  evaluatePublicationEligibilityReport,
  type PublicationIssue,
} from "@/lib/domain/room-configuration/publication";
import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";

export function ReviewAndPublishStep({
  values,
  roomId,
  onEditStep,
}: {
  values: RoomWizardFormValues;
  roomId?: string;
  onEditStep: (step: number) => void;
}) {
  const eligibility = evaluatePublicationEligibilityReport(values);
  const bathrooms = resolveBathroomCount(values);
  const amenities = resolveRoomAmenities({ amenityIds: values.amenityIds, amenities: values.amenities });
  const media = normalizeRoomMedia(values.media, values.images);
  const cover = media.find((m) => m.isCover);
  const sleeping = buildSleepingArrangementSummary(values);

  const sections: { id: string; title: string; step: number; body: React.ReactNode }[] = [
    {
      id: "identity",
      title: "Room identity",
      step: 1,
      body: (
        <ul className="room-wizard-review-list">
          <li>Public name: {values.name}</li>
          <li>Internal name: {values.internalName || values.name}</li>
          <li>Accommodation type: {values.roomType || "—"}</li>
          <li>Category: {values.category || "—"}</li>
          <li>Size: {values.sizeValue ? `${values.sizeValue} ${values.sizeUnit ?? "sqm"}` : "—"}</li>
          <li>URL: /{values.slug}</li>
          <li>Views: {(values.roomViews ?? []).join(", ") || "—"}</li>
        </ul>
      ),
    },
    {
      id: "sleeping",
      title: "Sleeping arrangements",
      step: 2,
      body: (
        <div className="space-y-2">
          {sleeping.map((line) => (
            <pre key={line} className="room-wizard-review-pre whitespace-pre-wrap">{line}</pre>
          ))}
          <p>
            Extra beds: {values.bedConfiguration.extraBedAvailable ? `Yes (${values.bedConfiguration.extraBedQty ?? 1})` : "No"}
          </p>
          <p>Baby cots: {values.bedConfiguration.babyCotAvailable ? `Yes (${values.bedConfiguration.babyCotQty ?? 1})` : "No"}</p>
        </div>
      ),
    },
    {
      id: "occupancy",
      title: "Occupancy",
      step: 2,
      body: (
        <ul className="room-wizard-review-list">
          <li>Maximum guests: {values.maxGuests}</li>
          <li>Adults: {values.maxAdults ?? values.maxGuests}</li>
          <li>Children: {values.maxChildren ?? 0}</li>
          <li>Infants: {values.maxInfants ?? 0}</li>
        </ul>
      ),
    },
    {
      id: "bathrooms",
      title: "Bathrooms",
      step: 3,
      body: (
        <ul className="room-wizard-review-list">
          <li>Count: {bathrooms}</li>
          {(values.bathroomConfigurations ?? []).map((row, index) => (
            <li key={index}>
              {row.name || `Bathroom ${index + 1}`} — {row.bathroomType}
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: "amenities",
      title: "Amenities",
      step: 4,
      body: (
        <p>
          {amenities.length} selected —{" "}
          {amenities
            .slice(0, 6)
            .map((a) => a.label)
            .join(", ")}
          {amenities.length > 6 ? "…" : ""}
        </p>
      ),
    },
    {
      id: "photos",
      title: "Photos",
      step: 5,
      body: (
        <div className="flex items-center gap-3">
          {cover ? (
            <div className="relative h-16 w-24 overflow-hidden rounded-md">
              <Image src={cover.url} alt="" fill className="object-cover" unoptimized />
            </div>
          ) : null}
          <p>{media.length} photos</p>
        </div>
      ),
    },
    {
      id: "physical",
      title: "Physical rooms",
      step: 6,
      body: (
        <ul className="room-wizard-review-list">
          <li>Planned units: {values.physicalRooms.length}</li>
          <li>Numbers: {values.physicalRooms.map((r) => r.roomNumber).filter(Boolean).join(", ") || "—"}</li>
        </ul>
      ),
    },
    {
      id: "pricing",
      title: "Pricing and policies",
      step: 7,
      body: (
        <ul className="room-wizard-review-list">
          <li>
            Base rate: {values.pricePerNight != null ? `${values.currency} ${values.pricePerNight}` : "Not set"}
          </li>
          <li>Min stay: {values.minStayNights ?? "—"} nights</li>
          <li>Max stay: {values.maxStayNights ?? "—"} nights</li>
          <li>Smoking: {values.smokingPolicy.replace(/_/g, " ")}</li>
        </ul>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {roomId && (
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/rooms/${roomId}/preview`} className="admin-secondary-button" target="_blank">
            <ExternalLink className="h-4 w-4" /> Preview as Guest
          </Link>
        </div>
      )}

      <section>
        <h3 className="room-wizard-subtitle">Publication checklist</h3>
        <ul className="room-wizard-checklist">
          {eligibility.checklist.map((item) => (
            <li key={item.id} className={item.status === "complete" ? "is-ok" : "is-missing"}>
              {item.status === "complete" ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
              <button type="button" className="room-wizard-link" onClick={() => onEditStep(item.wizardStep)}>
                {item.label} — {item.status === "complete" ? "Complete" : "Needs attention"}
              </button>
            </li>
          ))}
        </ul>
        {eligibility.blockingIssues.map((issue) => (
          <IssueBanner key={issue.id} issue={issue} onEditStep={onEditStep} />
        ))}
        {eligibility.legacyWarnings.map((issue) => (
          <IssueBanner key={issue.id} issue={issue} onEditStep={onEditStep} />
        ))}
        {eligibility.recommendations.map((issue) => (
          <IssueBanner key={issue.id} issue={issue} onEditStep={onEditStep} />
        ))}
        <p className="room-wizard-hint">
          {eligibility.canPublish
            ? "Required items are complete. Publishing makes this listing visible when eligible."
            : "Resolve every blocker before publishing. Draft saves remain available."}
        </p>
      </section>

      {sections.map((section) => (
        <section key={section.id} className="room-wizard-review-section admin-ops-card p-4">
          <div className="room-wizard-section-head">
            <h3 className="room-wizard-subtitle">{section.title}</h3>
            <button type="button" className="room-wizard-link" onClick={() => onEditStep(section.step)}>
              Edit
            </button>
          </div>
          {section.body}
        </section>
      ))}
    </div>
  );
}

function IssueBanner({ issue, onEditStep }: { issue: PublicationIssue; onEditStep: (step: number) => void }) {
  const tone =
    issue.severity === "blocker" || issue.severity === "inventory" || issue.severity === "required"
      ? "is-error"
      : issue.severity === "warning" || issue.severity === "legacy" || issue.severity === "recommendation"
        ? "is-warning"
        : "";
  return (
    <div className={`room-wizard-banner ${tone}`}>
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <div className="min-w-0">
        <p>{issue.message}</p>
        <p className="text-xs opacity-80">{issue.explanation}</p>
        <p className="text-xs">{issue.correctiveAction}</p>
      </div>
      <button type="button" className="room-wizard-link ml-auto" onClick={() => onEditStep(issue.wizardStep)}>
        Go to step
      </button>
    </div>
  );
}
