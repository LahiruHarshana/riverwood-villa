import { reservationStatusLabel, reservationStatusVariant } from "@/lib/admin/status";

type AdminStatusBadgeProps = {
  status: string;
  label?: string;
  dot?: boolean;
};

function publicationVariant(status: string): string {
  switch (status) {
    case "published":
    case "active":
      return "success";
    case "draft":
      return "warning";
    case "unpublished":
    case "inactive":
    case "archived":
      return "neutral";
    default:
      return reservationStatusVariant(status);
  }
}

export function AdminStatusBadge({ status, label, dot }: AdminStatusBadgeProps) {
  const variant = publicationVariant(status);
  const text = label ?? reservationStatusLabel(status);

  return (
    <span className={`admin-status-badge is-${variant}`}>
      {dot ? <span className="admin-status-dot" aria-hidden /> : null}
      <span>{text}</span>
    </span>
  );
}