"use client";

import { Suspense } from "react";
import { ReservationTimelinePage } from "@/components/admin/reservations/ReservationTimelinePage";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";

export default function ReservationCalendarRoute() {
  return (
    <Suspense fallback={<AdminLoadingSkeleton variant="table" rows={8} />}>
      <ReservationTimelinePage />
    </Suspense>
  );
}
