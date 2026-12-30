import { RatePlanDetailPage } from "@/components/admin/rate-plans/RatePlanDetailPage";

export default async function RatePlanDetailRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RatePlanDetailPage planId={id} />;
}
