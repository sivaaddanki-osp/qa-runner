'use client';

import type { HistoryEntry } from '@/app/api/run/history/route';

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function RunSwitcher({
  history,
  selected,
  onSelect,
}: {
  history: HistoryEntry[];
  selected: string | null;
  onSelect: (runId: string) => void;
}) {
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <label className="text-[10px] font-semibold text-fg-subtle uppercase tracking-widest">
        Run
      </label>
      <select
        className="input max-w-full sm:max-w-md font-mono text-xs"
        value={selected ?? ''}
        onChange={(e) => onSelect(e.target.value)}
      >
        {history.map((entry) => (
          <option key={entry.runId} value={entry.runId}>
            {entry.runId} · {entry.filePath || 'unknown'} · {entry.passed} pass / {entry.failed}{' '}
            fail · {relativeTime(entry.timestamp)}
          </option>
        ))}
      </select>
    </div>
  );
}
