'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/run', label: 'Run', icon: '▶' },
  { href: '/recorder', label: 'Recorder', icon: '⏺' },
  { href: '/inspector', label: 'Inspector', icon: '◎' },
  { href: '/settings', label: 'Settings', icon: '⚙' },
];

export default function TabNav() {
  const pathname = usePathname();
  return (
    <nav className="flex items-center gap-0.5 bg-surface-2/40 rounded-lg p-0.5">
      {TABS.map((tab) => {
        const active = pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`relative flex items-center gap-1.5 px-4 py-1.5 rounded-md text-sm font-medium tracking-tight
              transition-all ease-premium ${
                active
                  ? 'text-fg bg-surface shadow-subtle'
                  : 'text-fg-muted hover:text-fg hover:bg-surface/50'
              }`}
          >
            <span className={`text-[10px] ${active ? 'text-accent' : 'text-fg-subtle'}`}>{tab.icon}</span>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
