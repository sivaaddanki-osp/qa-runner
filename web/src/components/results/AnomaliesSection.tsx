'use client';

import type { AnomalyReport } from '@/types/qa-runner';

const SEVERITY_CLASS: Record<string, string> = {
  high: 'bg-danger-soft text-danger border-danger/40',
  medium: 'bg-warning-soft text-warning border-warning/40',
  low: 'bg-surface-2 text-fg-muted border-border',
};

export default function AnomaliesSection({
  anomalies,
  onScreenshotClick,
}: {
  anomalies: AnomalyReport[];
  onScreenshotClick: (url: string) => void;
}) {
  if (anomalies.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="section-header">
        Anomalies
        <span className="chip">{anomalies.length}</span>
      </h2>
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
        {anomalies.map((anomaly, i) => {
          const screenshot = anomaly.screenshotBase64
            ? `data:image/png;base64,${anomaly.screenshotBase64}`
            : null;
          return (
            <div
              key={`${anomaly.stepRaw}-${i}`}
              className="card card-hover overflow-hidden animate-slide-up motion-reduce:animate-none"
              style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
            >
              {screenshot && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={screenshot}
                  alt="Anomaly screenshot"
                  loading="lazy"
                  onClick={() => onScreenshotClick(screenshot)}
                  className="w-full h-36 object-cover object-top cursor-pointer"
                />
              )}
              <div className="p-3.5 space-y-2">
                <span
                  className={`chip border ${SEVERITY_CLASS[anomaly.severity] ?? SEVERITY_CLASS.low}`}
                >
                  {anomaly.severity}
                </span>
                <p className="text-xs text-fg leading-relaxed">{anomaly.description}</p>
                {anomaly.suggestedFix && (
                  <p className="text-[11px] text-fg-subtle italic">Fix: {anomaly.suggestedFix}</p>
                )}
                <p className="text-[10px] text-fg-subtle font-mono truncate">{anomaly.stepRaw}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
