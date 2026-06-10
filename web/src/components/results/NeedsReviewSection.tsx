'use client';

import type { StepResult } from '@/types/qa-runner';

export interface FlatStep {
  step: StepResult;
  testName: string;
  deviceName: string;
}

export default function NeedsReviewSection({
  items,
  onScreenshotClick,
}: {
  items: FlatStep[];
  onScreenshotClick: (url: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="section-header">
        Needs Review
        <span className="chip bg-warning-soft text-warning border-warning/40">{items.length}</span>
      </h2>
      <p className="text-xs text-fg-subtle max-w-2xl leading-relaxed">
        These steps failed a deterministic check, but the AI second opinion believes they pass.
        The deterministic verdict stands — a human should settle each one.
      </p>
      <div className="space-y-3">
        {items.map((item, i) => {
          const screenshot = item.step.screenshotBase64
            ? `data:image/png;base64,${item.step.screenshotBase64}`
            : null;
          return (
            <div
              key={`${item.testName}-${i}`}
              className="card border-warning/40 p-4 flex flex-col sm:flex-row gap-4 animate-slide-up motion-reduce:animate-none"
              style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
            >
              <div className="flex-1 min-w-0 space-y-2">
                <div className="text-[11px] text-fg-subtle">
                  {item.testName} · {item.deviceName}
                  {item.step.assertClass && (
                    <span className="chip ml-2 font-mono">{item.step.assertClass}</span>
                  )}
                </div>
                <code className="block text-xs font-mono text-fg break-words">
                  {item.step.step.raw}
                </code>
                <div className="text-xs">
                  <span className="font-semibold text-danger">Deterministic:</span>{' '}
                  <span className="text-fg-muted">{item.step.error ?? 'check failed'}</span>
                </div>
                {item.step.secondOpinion && (
                  <div className="text-xs border-l-2 border-warning/60 pl-2">
                    <span className="font-semibold text-warning">AI disagrees:</span>{' '}
                    <span className="text-fg-muted">{item.step.secondOpinion}</span>
                  </div>
                )}
              </div>
              {screenshot && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={screenshot}
                  alt="Step screenshot"
                  loading="lazy"
                  onClick={() => onScreenshotClick(screenshot)}
                  className="w-full sm:w-40 h-28 object-cover object-top rounded-lg border border-border cursor-pointer hover:border-accent/60 transition-colors"
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
