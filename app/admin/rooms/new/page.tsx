"use client";

import RoomWizard from "@/components/admin/room-wizard/RoomWizard";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";

export default function NewRoomPage() {
  return (
    <div className="mx-auto max-w-6xl admin-fade-in">
      <AdminPageHeader
        kicker="Inventory"
        title="Add Room Type"
        subtitle="Create room information, beds, photos, pricing, and publication settings."
        backHref="/admin/rooms"
        backLabel="Back to room types"
      />
      <RoomWizard mode="create" />
    </div>
  );
}
