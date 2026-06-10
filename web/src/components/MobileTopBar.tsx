'use client';

import Link from 'next/link';
import ThemeToggle from './ThemeToggle';
import { useSidebar } from './SidebarProvider';

export default function MobileTopBar() {
  const { setMobileOpen } = useSidebar();
  return (
    <header className="md:hidden sticky top-0 z-30 h-12 shrink-0 flex items-center gap-3 px-4 border-b border-border bg-surface/80 backdrop-blur-2xl">
      <button
        type="button"
        aria-label="Open navigation"
        onClick={() => setMobileOpen(true)}
        className="flex flex-col justify-center gap-[5px] w-8 h-8 rounded-md hover:bg-surface-2/60 transition-colors px-1.5"
      >
        <span className="block h-0.5 rounded-full bg-fg-muted" />
        <span className="block h-0.5 rounded-full bg-fg-muted" />
        <span className="block h-0.5 rounded-full bg-fg-muted" />
      </button>
      <Link href="/" className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-accent/15 border border-accent/25 flex items-center justify-center">
          <span className="text-accent text-xs font-bold font-serif">Q</span>
        </div>
        <span className="font-serif font-semibold text-base tracking-tight text-fg leading-none">
          qa<span className="text-accent font-normal">runner</span>
        </span>
      </Link>
      <div className="ml-auto">
        <ThemeToggle />
      </div>
    </header>
  );
}
