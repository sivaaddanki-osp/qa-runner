'use client';

import type { HistoryEntry } from '@/app/api/run/history/route';

// Pass-rate bars + duration sparkline for the most recent runs, oldest → newest.
export default function TrendsSection({
  history,
  selected,
  onSelect,
}: {
  history: HistoryEntry[];
  selected: string | null;
  onSelect: (runId: string) => void;
}) {
  const runs = [...history].slice(0, 20).reverse();
  if (runs.length < 2) return null;

  const maxDuration = Math.max(...runs.map((r) => r.durationMs), 1);
  const points = runs
    .map((run, i) => {
      const x = runs.length > 1 ? (i / (runs.length - 1)) * 100 : 0;
      const y = 100 - (run.durationMs / maxDuration) * 90;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <section className="space-y-3">
      <h2 className="section-header">Run Trends</h2>
      <div className="grid gap-3 grid-cols-1 lg:grid-cols-2">
        {/* Pass rate per run */}
        <div className="card p-4 space-y-3">
          <div className="text-[10px] font-semibold text-fg-subtle uppercase tracking-widest">
            Pass rate (last {runs.length} runs)
          </div>
          <div className="flex items-end gap-1.5 h-24">
            {runs.map((run) => {
              const rate = run.total > 0 ? run.passed / run.total : 0;
              const isSelected = run.runId === selected;
              return (
                <button
                  key={run.runId}
                  type="button"
                  onClick={() => onSelect(run.runId)}
                  title={`${run.runId} · ${run.passed}/${run.total} passed`}
                  className="flex-1 h-full flex flex-col justify-end group"
                >
                  <div
                    className={`w-full rounded-t transition-all ease-premium animate-bar-grow motion-reduce:animate-none ${
                      rate === 1 ? 'bg-success' : rate >= 0.5 ? 'bg-warning' : 'bg-danger'
                    } ${isSelected ? 'opacity-100 ring-1 ring-accent' : 'opacity-60 group-hover:opacity-90'}`}
                    style={{ height: `${Math.max(rate * 100, 6)}%` }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Duration sparkline */}
        <div className="card p-4 space-y-3">
          <div className="text-[10px] font-semibold text-fg-subtle uppercase tracking-widest">
            Duration ({(runs[runs.length - 1].durationMs / 1000).toFixed(1)}s latest)
          </div>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-24">
            <polyline
              points={points}
              fill="none"
              stroke="rgb(var(--color-accent))"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
            {runs.map((run, i) => {
              const x = runs.length > 1 ? (i / (runs.length - 1)) * 100 : 0;
              const y = 100 - (run.durationMs / maxDuration) * 90;
              return (
                <circle
                  key={run.runId}
                  cx={x}
                  cy={y}
                  r={run.runId === selected ? 3 : 1.8}
                  fill={
                    run.runId === selected
                      ? 'rgb(var(--color-accent))'
                      : 'rgb(var(--color-accent) / 0.5)'
                  }
                  className="cursor-pointer"
                  onClick={() => onSelect(run.runId)}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>
        </div>
      </div>
    </section>
  );
}
