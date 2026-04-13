'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/run', label: 'Run' },
  { href: '/recorder', label: 'Recorder' },
  { href: '/inspector', label: 'Inspector' },
  { href: '/settings', label: 'Settings' },
];

export default function TabNav() {
  const pathname = usePathname();
  return (
    <nav className="flex items-center gap-0.5">
      {TABS.map((tab) => {
        const active = pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`relative px-4 py-1.5 rounded-full text-sm font-medium tracking-tight
              transition-all ease-premium ${
                active
                  ? 'text-fg bg-surface-2'
                  : 'text-fg-muted hover:text-fg hover:bg-surface-2/60'
              }`}
          >
            {tab.label}
            {active && (
              <span className="absolute inset-x-4 -bottom-[1px] h-[2px] rounded-full bg-accent" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
