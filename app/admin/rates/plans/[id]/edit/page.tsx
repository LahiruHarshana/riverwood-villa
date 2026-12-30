import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { RatePlanWizard } from "@/components/admin/rate-plans/RatePlanWizard";

export default async function EditRatePlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Rates & Availability"
        title="Edit Rate Plan"
        subtitle="Update commercial configuration. Public booking remains disabled."
        backHref={`/admin/rates/plans/${id}`}
        backLabel="Back to rate plan"
      />
      <RatePlanWizard mode="edit" planId={id} />
    </div>
  );
}
