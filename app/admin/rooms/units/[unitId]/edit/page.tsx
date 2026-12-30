"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RoomUnitForm } from "@/components/admin/physical-rooms/RoomUnitForm";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import type { SerializedRoomUnit } from "@/components/admin/physical-rooms/types";

export default function EditPhysicalRoomPage() {
  const params = useParams<{ unitId: string }>();
  const [unit, setUnit] = useState<SerializedRoomUnit | null>(null);

  useEffect(() => {
    void (async () => {
      const response = await fetch(`/api/admin/room-units/${params.unitId}`, { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { unit: SerializedRoomUnit };
      setUnit(data.unit);
    })();
  }, [params.unitId]);

  if (!unit) return <AdminLoadingSkeleton variant="table" rows={4} />;
  return <RoomUnitForm mode="edit" initial={unit} />;
}