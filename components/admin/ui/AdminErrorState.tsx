import { AlertTriangle } from "lucide-react";
import { AdminButton } from "./AdminButton";

type AdminErrorStateProps = {
  title?: string;
  message?: string;
  onRetry?: () => void;
};

export function AdminErrorState({
  title = "Something went wrong",
  message = "We could not load this data. Please try again.",
  onRetry,
}: AdminErrorStateProps) {
  return (
    <div className="admin-empty-state py-16 text-center">
      <div
        className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-lg"
        style={{ background: "var(--ops-danger-soft)", color: "var(--ops-danger)" }}
      >
        <AlertTriangle className="h-5 w-5" />
      </div>
      <p className="font-semibold" style={{ color: "var(--ops-text)" }}>
        {title}
      </p>
      <p className="text-sm mt-1" style={{ color: "var(--ops-muted)" }}>
        {message}
      </p>
      {onRetry ? (
        <div className="mt-4">
          <AdminButton variant="secondary" onClick={onRetry}>
            Retry
          </AdminButton>
        </div>
      ) : null}
    </div>
  );
}