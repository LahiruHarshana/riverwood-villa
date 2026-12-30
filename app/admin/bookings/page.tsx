"use client";

import { Suspense } from "react";
import { ReservationsListPage } from "@/components/admin/ReservationsListPage";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";

export default function BookingsPage() {
  return (
    <Suspense fallback={<AdminLoadingSkeleton variant="table" rows={8} />}>
      <ReservationsListPage />
    </Suspense>
  );
}