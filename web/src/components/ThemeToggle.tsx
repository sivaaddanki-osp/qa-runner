'use client';

import { useTheme } from './ThemeProvider';

const OPTIONS: { value: 'light' | 'dark' | 'system'; label: string; icon: string }[] = [
  { value: 'light', label: 'Light', icon: '☀' },
  { value: 'system', label: 'System', icon: '◐' },
  { value: 'dark', label: 'Dark', icon: '☾' },
];

export default function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  return (
    <div
      className="inline-flex items-center rounded-full border border-border bg-surface-2 p-0.5"
      role="radiogroup"
      aria-label="Theme"
    >
      {OPTIONS.map((opt) => {
        const active = theme === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={`${opt.label} theme`}
            onClick={() => setTheme(opt.value)}
            className={`relative h-7 w-7 rounded-full text-xs flex items-center justify-center
              transition-all ease-premium ${
                active
                  ? 'bg-surface text-fg shadow-subtle'
                  : 'text-fg-subtle hover:text-fg-muted'
              }`}
          >
            <span aria-hidden>{opt.icon}</span>
            <span className="sr-only">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
