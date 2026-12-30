import { Suspense } from "react";
import { PricingPreviewPage } from "@/components/admin/rate-plans/PricingPreviewPage";

export default function RatesPreviewRoute() {
  return (
    <Suspense fallback={<p>Loading pricing preview…</p>}>
      <PricingPreviewPage />
    </Suspense>
  );
}
