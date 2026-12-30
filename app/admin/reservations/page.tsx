"use client";

import { Suspense } from "react";
import { ReservationsListPage } from "@/components/admin/ReservationsListPage";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";

/** Alias route for reservation terminology; shares list implementation with /admin/bookings. */
export default function ReservationsPage() {
  return (
    <Suspense fallback={<AdminLoadingSkeleton variant="table" rows={8} />}>
      <ReservationsListPage />
    </Suspense>
  );
}