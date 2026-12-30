import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type AdminEmptyStateProps = {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
};

export function AdminEmptyState({ icon: Icon, title, description, action }: AdminEmptyStateProps) {
  return (
    <div className="admin-empty-state py-14 text-center">
      <div className="admin-empty-icon mb-3 mx-auto">
        <Icon className="h-5 w-5" />
      </div>
      <p className="font-semibold text-sm" style={{ color: "var(--ops-text)" }}>
        {title}
      </p>
      {description ? (
        <p className="text-sm mt-1 max-w-md mx-auto" style={{ color: "var(--ops-muted)" }}>
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}