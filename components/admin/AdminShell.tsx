"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { AuthProvider } from "@/hooks/useAuth";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminTopBar } from "@/components/admin/AdminTopBar";
import { AdminShellProvider, useAdminShell } from "@/components/admin/shell/AdminShellContext";

function AdminChrome({ children }: { children: React.ReactNode }) {
  const { sidebarCollapsed } = useAdminShell();

  return (
    <div
      className="admin-app admin-ops-app min-h-screen admin-ops-layout"
      data-sidebar-collapsed={sidebarCollapsed ? "true" : "false"}
    >
      <Suspense fallback={null}>
        <AdminSidebar />
      </Suspense>
      <div className="admin-ops-main">
        <AdminTopBar />
        <div className="admin-content ops">
          <div className="admin-page-wrapper">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === "/admin/login";

  if (isLoginPage) {
    return (
      <AuthProvider>
        <div className="admin-app admin-ops-login-canvas min-h-screen">{children}</div>
      </AuthProvider>
    );
  }

  return (
    <AuthProvider>
      <AdminShellProvider>
        <AdminChrome>{children}</AdminChrome>
      </AdminShellProvider>
    </AuthProvider>
  );
}