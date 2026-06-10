interface Props {
  passed: number;
  failed: number;
  skipped: number;
  total: number;
}

export default function ProgressBar({ passed, failed, skipped, total }: Props) {
  if (total === 0) return null;
  const done = passed + failed + skipped;
  const pending = total - done;
  const pct = (n: number) => `${Math.round((n / total) * 100)}%`;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-label font-serif font-semibold text-fg tracking-tight">Progress</span>
        <span className="text-sm text-fg-muted font-mono tabular-nums">{done}/{total}</span>
      </div>
      <div className="flex h-2 rounded-full overflow-hidden bg-surface-2">
        {passed > 0 && <div className="bg-success transition-all duration-500 ease-premium" style={{ width: pct(passed) }} />}
        {failed > 0 && <div className="bg-danger transition-all duration-500 ease-premium" style={{ width: pct(failed) }} />}
        {skipped > 0 && <div className="bg-warning transition-all duration-500 ease-premium" style={{ width: pct(skipped) }} />}
        {pending > 0 && <div className="bg-surface-3 transition-all duration-500 ease-premium" style={{ width: pct(pending) }} />}
      </div>
      <div className="flex gap-3 text-caption text-fg-subtle">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-success inline-block" />{passed} passed</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-danger inline-block" />{failed} failed</span>
        {skipped > 0 && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-warning inline-block" />{skipped} skipped</span>}
        {pending > 0 && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-surface-3 inline-block" />{pending} pending</span>}
      </div>
    </div>
  );
}
