import { CircleCheckIcon, CircleXIcon, CircleMinusIcon, CircleDotIcon } from './icons';

type Status = 'pass' | 'fail' | 'skip' | 'running' | 'pending';

const CONFIG: Record<
  Status,
  { label: string; classes: string; Icon?: (p: { className?: string }) => React.ReactNode; dotClass?: string }
> = {
  pass:    { label: 'pass',    Icon: CircleCheckIcon, classes: 'bg-success-soft text-success border-success/40' },
  fail:    { label: 'fail',    Icon: CircleXIcon,     classes: 'bg-danger-soft text-danger border-danger/40' },
  skip:    { label: 'skip',    Icon: CircleMinusIcon, classes: 'bg-surface-2 text-fg-subtle border-border-strong' },
  running: { label: 'running', classes: 'bg-accent-soft text-accent border-accent/40', dotClass: 'w-2 h-2 rounded-full border-2 border-accent/30 border-t-accent animate-spin' },
  pending: { label: 'pending', Icon: CircleDotIcon,   classes: 'bg-surface-2 text-fg-subtle border-border-strong' },
};

export default function StatusBadge({ status }: { status: Status }) {
  const { label, Icon, classes, dotClass } = CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-mono font-semibold uppercase tracking-wide ${classes}`}>
      {dotClass ? <span className={dotClass} /> : Icon && <Icon />}
      {label}
    </span>
  );
}
