import { SeasonalRateEditorPage } from "@/components/admin/dynamic-pricing/SeasonalRateEditorPage";

export default async function EditSeasonalRateRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SeasonalRateEditorPage seasonId={id} />;
}
