"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown, LogOut, ExternalLink } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import {
  adminNavigationGroups,
  adminUtilityLinks,
  filterActiveNav,
  isNavItemActive,
  type AdminNavItem,
} from "@/lib/admin/navigation";
import { useAdminShell } from "@/components/admin/shell/AdminShellContext";

function childIsActive(pathname: string, searchParams: URLSearchParams, href: string): boolean {
  const [path, query] = href.split("?");
  if (pathname !== path) return false;
  if (!query) return !searchParams.toString();
  const expected = new URLSearchParams(query);
  for (const [key, value] of expected.entries()) {
    if (searchParams.get(key) !== value) return false;
  }
  return true;
}

function NavChildLink({
  item,
  pathname,
  searchParams,
  collapsed,
  onNavigate,
}: {
  item: AdminNavItem;
  pathname: string;
  searchParams: URLSearchParams;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  if (!item.href) return null;
  const active = childIsActive(pathname, searchParams, item.href);
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={`admin-nav-sublink ${active ? "is-active" : ""}`}
      title={collapsed ? item.label : undefined}
    >
      <Icon className="h-4 w-4 shrink-0 opacity-80" />
      {!collapsed ? <span className="truncate">{item.label}</span> : null}
    </Link>
  );
}

export function AdminSidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();
  const { sidebarCollapsed, sidebarMobileOpen, setSidebarMobileOpen } = useAdminShell();
  /** Mobile drawer always shows labels; desktop collapse is independent. */
  const navCollapsed = sidebarCollapsed && !sidebarMobileOpen;
  const groups = useMemo(() => filterActiveNav(adminNavigationGroups), []);

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

  const isSectionOpen = (item: AdminNavItem) => {
    if (Object.prototype.hasOwnProperty.call(openSections, item.id)) {
      return openSections[item.id];
    }
    return isNavItemActive(pathname, item);
  };

  const userEmail = user?.email || "";
  const userInitial = userEmail ? userEmail.charAt(0).toUpperCase() : "A";

  const closeMobile = () => setSidebarMobileOpen(false);

  const toggleSection = (id: string) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <>
      {sidebarMobileOpen ? (
        <button
          type="button"
          className="admin-sidebar-backdrop md:hidden"
          aria-label="Close navigation"
          onClick={closeMobile}
        />
      ) : null}

      <aside
        role="navigation"
        className={[
          "admin-ops-sidebar",
          navCollapsed ? "is-collapsed" : "",
          sidebarMobileOpen ? "is-mobile-open is-expanded-overlay" : "",
        ].join(" ")}
        aria-label="Administration navigation"
      >
        <div className="admin-ops-sidebar-inner">
          <Link href="/admin" className="admin-ops-brand" onClick={closeMobile}>
            <div className="admin-ops-brand-mark">R</div>
            {!navCollapsed ? (
              <div className="min-w-0">
                <p className="admin-ops-brand-title">Riverwood Villa</p>
                <p className="admin-ops-brand-sub">Property management</p>
              </div>
            ) : null}
          </Link>

          <nav className="admin-ops-nav flex-1 overflow-y-auto">
            {groups.map((group) => (
              <div key={group.id} className="admin-ops-nav-group">
                {!navCollapsed ? <p className="admin-ops-nav-group-label">{group.label}</p> : null}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const hasChildren = Boolean(item.children?.length);
                  const parentActive = isNavItemActive(pathname, item);

                  if (!hasChildren && item.href) {
                    const active = pathname === item.href || (item.href !== "/admin" && pathname.startsWith(item.href));
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={closeMobile}
                        className={`admin-nav-link ops ${active ? "is-active" : ""}`}
                        title={navCollapsed ? item.label : undefined}
                      >
                        <span className="admin-nav-link-icon">
                          <Icon className="w-4 h-4" />
                        </span>
                        {!navCollapsed ? <span className="truncate">{item.label}</span> : null}
                      </Link>
                    );
                  }

                  const open = isSectionOpen(item);

                  return (
                    <div key={item.id} className="admin-ops-nav-parent">
                      <button
                        type="button"
                        className={`admin-nav-link ops w-full ${parentActive ? "is-active" : ""}`}
                        onClick={() => (!navCollapsed ? toggleSection(item.id) : undefined)}
                        title={navCollapsed ? item.label : undefined}
                        aria-expanded={open}
                      >
                        <span className="admin-nav-link-icon">
                          <Icon className="w-4 h-4" />
                        </span>
                        {!navCollapsed ? (
                          <>
                            <span className="truncate flex-1 text-left">{item.label}</span>
                            <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
                          </>
                        ) : null}
                      </button>
                      {!navCollapsed && open ? (
                        <div className="admin-ops-nav-children">
                          {item.children?.map((child) => (
                            <NavChildLink
                              key={child.id}
                              item={child}
                              pathname={pathname}
                              searchParams={searchParams}
                              collapsed={navCollapsed}
                              onNavigate={closeMobile}
                            />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="admin-ops-sidebar-footer">
            {adminUtilityLinks.map((link) => {
              const Icon = link.icon;
              return (
                <a
                  key={link.id}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="admin-nav-link ops"
                  title={navCollapsed ? link.label : undefined}
                >
                  <span className="admin-nav-link-icon">
                    <Icon className="w-4 h-4" />
                  </span>
                  {!navCollapsed ? <span className="truncate">{link.label}</span> : null}
                  {!navCollapsed ? <ExternalLink className="h-3 w-3 opacity-50 ml-auto" /> : null}
                </a>
              );
            })}

            <div className="admin-sidebar-user ops">
              <div className="admin-topbar-avatar">{userInitial}</div>
              {!navCollapsed ? (
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate" style={{ color: "var(--ops-nav-text)" }}>
                    {userEmail || "Administrator"}
                  </p>
                  <p className="text-[0.68rem] uppercase tracking-wide opacity-70">Administrator</p>
                </div>
              ) : null}
            </div>

            <button type="button" onClick={() => logout()} className="admin-nav-link ops is-danger w-full">
              <span className="admin-nav-link-icon">
                <LogOut className="w-4 h-4" />
              </span>
              {!navCollapsed ? <span>Sign out</span> : null}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}