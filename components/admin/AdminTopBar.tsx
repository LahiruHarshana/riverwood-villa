"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, ExternalLink, Menu, PanelLeftClose, PanelLeft } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { getAdminBreadcrumbs, getAdminDocumentTitle } from "@/lib/admin/breadcrumbs";
import { DEFAULT_PROPERTY_TIMEZONE } from "@/lib/services/stay-dates";
import { useAdminShell } from "@/components/admin/shell/AdminShellContext";

export function AdminTopBar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { sidebarCollapsed, toggleSidebarCollapsed, toggleSidebarMobile } = useAdminShell();
  const crumbs = getAdminBreadcrumbs(pathname);
  const pageTitle = getAdminDocumentTitle(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const propertyDate = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        timeZone: DEFAULT_PROPERTY_TIMEZONE,
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date()),
    []
  );

  useEffect(() => {
    const onDoc = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const userEmail = user?.email || "Administrator";
  const userInitial = userEmail.charAt(0).toUpperCase();

  return (
    <header className="admin-ops-topbar">
      <div className="admin-ops-topbar-inner">
        <div className="admin-ops-topbar-left min-w-0">
          <button
            type="button"
            className="admin-ops-icon-btn md:hidden"
            onClick={toggleSidebarMobile}
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <button
            type="button"
            className="admin-ops-icon-btn hidden md:inline-flex"
            onClick={toggleSidebarCollapsed}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>

          <div className="min-w-0">
            <nav className="admin-breadcrumb ops" aria-label="Breadcrumb">
              {crumbs.map((crumb, index) => {
                const isLast = index === crumbs.length - 1;
                return (
                  <span key={`${crumb.label}-${index}`} className="admin-breadcrumb-item">
                    {index > 0 ? <ChevronRight className="admin-breadcrumb-separator" aria-hidden /> : null}
                    {crumb.href && !isLast ? <Link href={crumb.href}>{crumb.label}</Link> : <span>{crumb.label}</span>}
                  </span>
                );
              })}
            </nav>
            <p className="admin-ops-topbar-title" aria-hidden="true">
              {pageTitle}
            </p>
          </div>
        </div>

        <div className="admin-ops-topbar-right">
          <span className="admin-ops-property-date hidden sm:inline">{propertyDate}</span>
          <a href="/" target="_blank" rel="noopener noreferrer" className="admin-ops-topbar-link hidden lg:inline-flex">
            View website
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              className="admin-ops-profile-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
            >
              <span className="admin-topbar-avatar">{userInitial}</span>
              <span className="hidden md:inline max-w-[10rem] truncate text-sm font-medium">{userEmail}</span>
            </button>
            {menuOpen ? (
              <div className="admin-ops-dropdown" role="menu">
                <p className="admin-ops-dropdown-label">{userEmail}</p>
                <a href="/" target="_blank" rel="noopener noreferrer" className="admin-ops-dropdown-item lg:hidden" role="menuitem">
                  View website
                </a>
                <button
                  type="button"
                  className="admin-ops-dropdown-item"
                  role="menuitem"
                  onClick={() => logout()}
                >
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}