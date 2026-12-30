import type { LucideIcon } from "lucide-react";

type AdminMetricCardProps = {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
};

export function AdminMetricCard({ label, value, hint, icon: Icon }: AdminMetricCardProps) {
  return (
    <div className="admin-metric-card">
      <div className="admin-metric-card-icon" aria-hidden>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="admin-metric-card-label">{label}</p>
        <p className="admin-metric-card-value">{value}</p>
        {hint ? <p className="admin-metric-card-hint">{hint}</p> : null}
      </div>
    </div>
  );
}