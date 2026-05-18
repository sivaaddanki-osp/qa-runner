type Filter = 'all' | 'pass' | 'fail' | 'skip';

interface Props {
  filter: Filter;
  counts: { total: number; passed: number; failed: number; skipped: number };
  onChange: (f: Filter) => void;
}

export default function FilterTabs({ filter, counts, onChange }: Props) {
  const tabs: { key: Filter; label: string; count: number; activeClass: string; countClass: string }[] = [
    { key: 'all',  label: 'All',     count: counts.total,   activeClass: 'bg-surface-2 text-fg border-border-strong',   countClass: 'text-fg-muted' },
    { key: 'fail', label: 'Failed',  count: counts.failed,  activeClass: 'bg-danger-soft text-danger border-danger/50',   countClass: 'text-danger' },
    { key: 'pass', label: 'Passed',  count: counts.passed,  activeClass: 'bg-success-soft text-success border-success/50', countClass: 'text-success' },
    { key: 'skip', label: 'Skipped', count: counts.skipped, activeClass: 'bg-surface-2 text-fg-muted border-border-strong',   countClass: 'text-fg-subtle' },
  ];

  return (
    <div className="flex items-center gap-0.5 bg-surface-2/40 rounded-lg p-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          onClick={() => onChange(tab.key)}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 ${
            filter === tab.key
              ? `${tab.activeClass} shadow-subtle`
              : 'text-fg-subtle hover:text-fg-muted hover:bg-surface/50'
          }`}
        >
          {tab.label}
          {tab.count > 0 && (
            <span className={`font-mono text-[11px] ${filter === tab.key ? '' : tab.countClass}`}>{tab.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
