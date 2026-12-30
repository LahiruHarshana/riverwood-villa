type AdminLoadingSkeletonProps = {
  rows?: number;
  variant?: "table" | "metrics";
};

export function AdminLoadingSkeleton({ rows = 5, variant = "table" }: AdminLoadingSkeletonProps) {
  if (variant === "metrics") {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="admin-skeleton admin-metric-card h-[88px]" />
        ))}
      </div>
    );
  }

  return (
    <div className="admin-ops-card p-4 space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="admin-skeleton h-[52px] w-full rounded-lg" />
      ))}
    </div>
  );
}