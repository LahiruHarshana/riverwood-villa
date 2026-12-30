import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";

interface BookingStatusBadgeProps {
  status: string;
  dot?: boolean;
}

export function BookingStatusBadge({ status, dot }: BookingStatusBadgeProps) {
  return <AdminStatusBadge status={status} dot={dot} />;
}
