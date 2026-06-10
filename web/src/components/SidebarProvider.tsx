'use client';

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { usePathname } from 'next/navigation';

interface SidebarContextValue {
  collapsed: boolean;
  toggle: () => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

const STORAGE_KEY = 'qa-runner-rail';
const COLLAPSED_CLASS = 'rail-collapsed';

export function SidebarProvider({ children }: { children: ReactNode }) {
  // The pre-hydration RAIL_INIT_SCRIPT already applied `rail-collapsed` to <html>,
  // and the rail width is driven by that class — so first paint is correct even
  // before this state syncs on mount.
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setCollapsed(document.documentElement.classList.contains(COLLAPSED_CLASS));
  }, []);

  // The drawer is per-visit UI state — close it on navigation
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggle = (): void => {
    setCollapsed((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle(COLLAPSED_CLASS, next);
      localStorage.setItem(STORAGE_KEY, next ? 'collapsed' : 'expanded');
      return next;
    });
  };

  return (
    <SidebarContext.Provider value={{ collapsed, toggle, mobileOpen, setMobileOpen }}>
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar(): SidebarContextValue {
  const ctx = useContext(SidebarContext);
  if (!ctx) throw new Error('useSidebar must be used inside SidebarProvider');
  return ctx;
}

/**
 * Inline script injected into <head> to apply the stored rail state before
 * React hydrates — same no-flash pattern as THEME_INIT_SCRIPT.
 */
export const RAIL_INIT_SCRIPT = `
(function() {
  try {
    if (localStorage.getItem('${STORAGE_KEY}') === 'collapsed') {
      document.documentElement.classList.add('${COLLAPSED_CLASS}');
    }
  } catch (e) {}
})();
`;
