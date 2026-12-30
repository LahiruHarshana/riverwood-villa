"use client";

import { Suspense } from "react";
import { ManualBookingPage } from "@/components/admin/reservations/ManualBookingPage";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";

export default function NewReservationPage() {
  return (
    <Suspense fallback={<AdminLoadingSkeleton variant="table" rows={8} />}>
      <ManualBookingPage />
    </Suspense>
  );
}
