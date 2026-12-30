"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const STORAGE_KEY = "riverwood-admin-sidebar-collapsed";
const COLLAPSE_EVENT = "riverwood-admin-sidebar-change";

function readCollapsedPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeCollapsed(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => undefined;
  const handler = () => onStoreChange();
  window.addEventListener(COLLAPSE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(COLLAPSE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

function writeCollapsedPreference(value: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
    window.dispatchEvent(new Event(COLLAPSE_EVENT));
  } catch {
    /* ignore */
  }
}

type AdminShellContextValue = {
  sidebarCollapsed: boolean;
  sidebarMobileOpen: boolean;
  setSidebarCollapsed: (value: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setSidebarMobileOpen: (value: boolean) => void;
  toggleSidebarMobile: () => void;
};

const AdminShellContext = createContext<AdminShellContextValue | null>(null);

export function AdminShellProvider({ children }: { children: ReactNode }) {
  const sidebarCollapsed = useSyncExternalStore(
    subscribeCollapsed,
    readCollapsedPreference,
    () => false
  );
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);

  const setSidebarCollapsed = useCallback((value: boolean) => {
    writeCollapsedPreference(value);
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    writeCollapsedPreference(!readCollapsedPreference());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 768px) and (max-width: 1023px)");
    const apply = () => {
      if (mq.matches) writeCollapsedPreference(true);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!sidebarMobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSidebarMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [sidebarMobileOpen]);

  const value = useMemo(
    () => ({
      sidebarCollapsed,
      sidebarMobileOpen,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      setSidebarMobileOpen,
      toggleSidebarMobile: () => setSidebarMobileOpen((v) => !v),
    }),
    [sidebarCollapsed, sidebarMobileOpen, setSidebarCollapsed, toggleSidebarCollapsed]
  );

  return <AdminShellContext.Provider value={value}>{children}</AdminShellContext.Provider>;
}

export function useAdminShell() {
  const ctx = useContext(AdminShellContext);
  if (!ctx) throw new Error("useAdminShell must be used within AdminShellProvider");
  return ctx;
}