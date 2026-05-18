type Status = 'pass' | 'fail' | 'skip' | 'running' | 'pending';

const CONFIG: Record<Status, { label: string; classes: string; icon: string; dotClass?: string }> = {
  pass:    { label: 'pass',    icon: '✓', classes: 'bg-success-soft text-success border-success/40' },
  fail:    { label: 'fail',    icon: '✗', classes: 'bg-danger-soft text-danger border-danger/40' },
  skip:    { label: 'skip',    icon: '—', classes: 'bg-surface-2 text-fg-subtle border-border-strong' },
  running: { label: 'running', icon: '', classes: 'bg-accent-soft text-accent border-accent/40', dotClass: 'w-2 h-2 rounded-full border-2 border-accent/30 border-t-accent animate-spin' },
  pending: { label: 'pending', icon: '·', classes: 'bg-surface-2 text-fg-subtle border-border-strong' },
};

export default function StatusBadge({ status }: { status: Status }) {
  const { label, icon, classes, dotClass } = CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-mono font-semibold uppercase tracking-wide ${classes}`}>
      {dotClass ? <span className={dotClass} /> : <span>{icon}</span>}
      {label}
    </span>
  );
}
