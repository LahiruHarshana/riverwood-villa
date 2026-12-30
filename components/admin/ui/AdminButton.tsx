import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "@/components/ui/Spinner";
function mergeClass(...parts: Array<string | undefined>) {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";

type AdminButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  loading?: boolean;
  icon?: ReactNode;
};

const variantClass: Record<Variant, string> = {
  primary: "admin-btn admin-btn-primary",
  secondary: "admin-btn admin-btn-secondary",
  ghost: "admin-btn admin-btn-ghost",
  danger: "admin-btn admin-btn-danger",
};

export function AdminButton({
  variant = "primary",
  loading,
  disabled,
  icon,
  children,
  className,
  ...props
}: AdminButtonProps) {
  return (
    <button
      type="button"
      className={mergeClass(variantClass[variant], className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Spinner size="sm" /> : icon}
      {children ? <span>{children}</span> : null}
    </button>
  );
}