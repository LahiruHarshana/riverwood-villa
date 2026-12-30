import { RoomUnitDetailPage } from "@/components/admin/physical-rooms/RoomUnitDetailPage";

type PageProps = { params: Promise<{ unitId: string }> };

export default async function PhysicalRoomDetailRoute({ params }: PageProps) {
  const { unitId } = await params;
  return <RoomUnitDetailPage unitId={unitId} />;
}