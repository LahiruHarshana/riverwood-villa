import type { ReactNode } from "react";

type AdminCardProps = {
  children: ReactNode;
  className?: string;
  padding?: "none" | "sm" | "md";
};

export function AdminCard({ children, className, padding = "md" }: AdminCardProps) {
  const pad = padding === "none" ? "" : padding === "sm" ? "p-4" : "p-5 md:p-6";
  return <div className={`admin-ops-card ${pad} ${className ?? ""}`.trim()}>{children}</div>;
}