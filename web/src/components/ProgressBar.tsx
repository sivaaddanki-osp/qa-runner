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
        <span className="text-xs font-serif font-semibold text-fg tracking-tight">Progress</span>
        <span className="text-sm text-fg-muted font-mono">{done}/{total}</span>
      </div>
      <div className="flex h-2 rounded-full overflow-hidden bg-surface-2">
        {passed > 0 && <div className="bg-green-500 transition-all duration-500" style={{ width: pct(passed) }} />}
        {failed > 0 && <div className="bg-red-500 transition-all duration-500" style={{ width: pct(failed) }} />}
        {skipped > 0 && <div className="bg-yellow-600 transition-all duration-500" style={{ width: pct(skipped) }} />}
        {pending > 0 && <div className="bg-surface-3 transition-all duration-500" style={{ width: pct(pending) }} />}
      </div>
      <div className="flex gap-3 text-xs text-fg-subtle">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500 inline-block" />{passed} passed</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500 inline-block" />{failed} failed</span>
        {skipped > 0 && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-600 inline-block" />{skipped} skipped</span>}
        {pending > 0 && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-surface-3 inline-block" />{pending} pending</span>}
      </div>
    </div>
  );
}
