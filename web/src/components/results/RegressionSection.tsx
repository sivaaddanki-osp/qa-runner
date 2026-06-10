'use client';

import { screenshotUrl } from '@/lib/screenshot-url';
import type { RegressionDiff } from '@/types/qa-runner';

function DiffImage({
  path,
  label,
  onClick,
}: {
  path: string;
  label: string;
  onClick: (url: string) => void;
}) {
  const url = screenshotUrl(path);
  return (
    <div className="space-y-1">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={label}
          loading="lazy"
          onClick={() => onClick(url)}
          className="w-full rounded-lg border border-border cursor-pointer hover:border-accent/60 transition-colors"
        />
      ) : (
        <div className="w-full h-24 rounded-lg border border-dashed border-border flex items-center justify-center text-[10px] text-fg-subtle">
          outside .qa-output — not servable
        </div>
      )}
      <div className="text-[10px] text-fg-subtle text-center">{label}</div>
    </div>
  );
}

export default function RegressionSection({
  diffs,
  onScreenshotClick,
}: {
  diffs: RegressionDiff[];
  onScreenshotClick: (url: string) => void;
}) {
  if (diffs.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="section-header">
        Regression Diffs
        <span className="chip">{diffs.length}</span>
      </h2>
      <div className="space-y-3">
        {diffs.map((diff, i) => (
          <div
            key={`${diff.screenshotName}-${i}`}
            className="card p-4 space-y-3 animate-slide-up motion-reduce:animate-none"
            style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
          >
            <div className="text-xs text-fg">
              <span className="font-mono">{diff.screenshotName}</span>
              <span className="text-warning font-semibold ml-2">
                {diff.diffPercent}% changed
              </span>
              <span className="text-fg-subtle ml-1.5">({diff.diffPixels.toLocaleString()} px)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <DiffImage path={diff.baselinePath} label="Baseline" onClick={onScreenshotClick} />
              <DiffImage path={diff.diffPath} label="Diff" onClick={onScreenshotClick} />
              <DiffImage path={diff.currentPath} label="Current" onClick={onScreenshotClick} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
