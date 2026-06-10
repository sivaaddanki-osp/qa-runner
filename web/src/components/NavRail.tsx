'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ThemeToggle from './ThemeToggle';
import { useSidebar } from './SidebarProvider';

const NAV_ITEMS = [
  { href: '/run', label: 'Run', icon: '▶' },
  { href: '/results', label: 'Results', icon: '▤' },
  { href: '/recorder', label: 'Recorder', icon: '⏺' },
  { href: '/inspector', label: 'Inspector', icon: '◎' },
  { href: '/settings', label: 'Settings', icon: '⚙' },
];

function NavLinks({ collapsed }: { collapsed: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1 px-2 py-3 flex-1">
      {NAV_ITEMS.map((item) => {
        const active = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={collapsed ? item.label : undefined}
            className={`relative flex items-center gap-3 h-10 rounded-[10px] px-2.5 text-label font-medium tracking-tight
              whitespace-nowrap overflow-hidden transition-all ease-premium ${
                active
                  ? 'text-accent bg-accent-soft/70'
                  : 'text-fg-muted hover:text-fg hover:bg-surface-2/60'
              }`}
          >
            {active && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-accent" />
            )}
            <span
              className={`text-base leading-none w-5 text-center shrink-0 ${active ? 'text-accent' : 'text-fg-subtle'}`}
            >
              {item.icon}
            </span>
            <span
              className={`transition-opacity duration-150 ${
                collapsed ? 'opacity-0 w-0' : 'opacity-100'
              } [html.rail-collapsed_&]:opacity-0 [html.rail-collapsed_&]:w-0`}
            >
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function LogoBlock({ collapsed }: { collapsed: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-3 px-3 h-14 shrink-0 group overflow-hidden">
      <div className="w-8 h-8 shrink-0 rounded-lg bg-accent/15 border border-accent/25 flex items-center justify-center group-hover:bg-accent/25 transition-colors">
        <span className="text-accent text-sm font-bold font-serif">Q</span>
      </div>
      <span
        className={`font-serif font-semibold text-lg tracking-tight text-fg leading-none whitespace-nowrap transition-opacity duration-150 ${
          collapsed ? 'opacity-0 w-0' : 'opacity-100'
        } [html.rail-collapsed_&]:opacity-0 [html.rail-collapsed_&]:w-0`}
      >
        qa<span className="text-accent font-normal">runner</span>
      </span>
    </Link>
  );
}

export default function NavRail() {
  const { collapsed, toggle, mobileOpen, setMobileOpen } = useSidebar();

  return (
    <>
      {/* Desktop rail */}
      <aside
        className="hidden md:flex flex-col shrink-0 h-dvh sticky top-0 z-40 border-r border-border bg-surface
          transition-[width] duration-200 ease-premium motion-reduce:transition-none
          w-60 [html.rail-collapsed_&]:w-14"
      >
        <LogoBlock collapsed={collapsed} />
        <NavLinks collapsed={collapsed} />
        <div className="flex flex-col gap-1 px-2 pb-3 border-t border-border pt-3">
          <div className={`flex items-center ${collapsed ? 'justify-center' : 'px-1'}`}>
            <ThemeToggle />
          </div>
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            className="flex items-center gap-3 h-9 rounded-md px-2.5 text-sm text-fg-muted hover:text-fg hover:bg-surface-2/50 transition-colors whitespace-nowrap overflow-hidden"
          >
            <span className="text-sm w-5 text-center shrink-0">{collapsed ? '⟩' : '⟨'}</span>
            <span
              className={`transition-opacity duration-150 ${
                collapsed ? 'opacity-0 w-0' : 'opacity-100'
              } [html.rail-collapsed_&]:opacity-0 [html.rail-collapsed_&]:w-0`}
            >
              Collapse
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile drawer + backdrop */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="md:hidden fixed inset-0 z-40 bg-black/50 animate-fade-in motion-reduce:animate-none"
        />
      )}
      <aside
        data-open={mobileOpen}
        className="md:hidden fixed inset-y-0 left-0 z-50 w-64 flex flex-col border-r border-border bg-surface
          -translate-x-full data-[open=true]:translate-x-0
          transition-transform duration-200 ease-premium motion-reduce:transition-none"
      >
        <LogoBlock collapsed={false} />
        <NavLinks collapsed={false} />
        <div className="px-3 pb-4 border-t border-border pt-3">
          <ThemeToggle />
        </div>
      </aside>
    </>
  );
}
