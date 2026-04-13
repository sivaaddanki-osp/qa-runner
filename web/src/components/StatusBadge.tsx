type Status = 'pass' | 'fail' | 'skip' | 'running' | 'pending';

const CONFIG: Record<Status, { label: string; classes: string; icon: string }> = {
  pass:    { label: 'pass',    icon: '✓', classes: 'bg-success-soft text-success border-success/50' },
  fail:    { label: 'fail',    icon: '✗', classes: 'bg-danger-soft text-danger border-danger/50' },
  skip:    { label: 'skip',    icon: '—', classes: 'bg-surface-2 text-fg-subtle border-border-strong' },
  running: { label: 'running', icon: '…', classes: 'bg-accent-soft text-accent border-accent animate-pulse' },
  pending: { label: 'pending', icon: '·', classes: 'bg-surface-2 text-fg-subtle border-border-strong' },
};

export default function StatusBadge({ status }: { status: Status }) {
  const { label, icon, classes } = CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-mono font-semibold ${classes}`}>
      <span>{icon}</span>
      {label}
    </span>
  );
}
