interface Props {
  passed: number;
  failed: number;
  skipped: number;
  total: number;
}

export default function ProgressBar({ passed, failed, skipped, total }: Props) {
  if (total === 0) return null;
  const pending = total - passed - failed - skipped;
  const pct = (n: number) => `${Math.round((n / total) * 100)}%`;

  return (
    <div className="space-y-1">
      <div className="flex h-2 rounded overflow-hidden bg-surface-2">
        {passed > 0 && <div className="bg-green-500 transition-all" style={{ width: pct(passed) }} />}
        {failed > 0 && <div className="bg-red-500 transition-all" style={{ width: pct(failed) }} />}
        {skipped > 0 && <div className="bg-yellow-600 transition-all" style={{ width: pct(skipped) }} />}
        {pending > 0 && <div className="bg-surface-3 transition-all" style={{ width: pct(pending) }} />}
      </div>
      <div className="flex gap-3 text-xs text-fg-subtle">
        <span className="text-success">{passed} passed</span>
        <span className="text-danger">{failed} failed</span>
        {skipped > 0 && <span className="text-yellow-500">{skipped} skipped</span>}
        {pending > 0 && <span>{pending} pending</span>}
      </div>
    </div>
  );
}
