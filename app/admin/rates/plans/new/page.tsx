import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { RatePlanWizard } from "@/components/admin/rate-plans/RatePlanWizard";

export default function NewRatePlanPage() {
  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title="Create Rate Plan"
        subtitle="Configure a commercial offer. Templates never invent owner prices or activate public sales."
        backHref="/admin/rates/plans"
        backLabel="Back to rate plans"
      />
      <RatePlanWizard mode="create" />
    </div>
  );
}
