'use client';

import type { StepResult } from '@/types/qa-runner';

interface Props {
  stepResult: StepResult;
  onScreenshotClick?: (url: string) => void;
}

const STEP_ICON: Record<string, string> = {
  navigate: '↗', click: '↖', fill: '✎', assert: '◎', screenshot: '⬜',
  wait: '◷', hover: '◈', scroll: '⇅', select: '⊞', press: '⌨', unknown: '?',
};

export default function StepRow({ stepResult, onScreenshotClick }: Props) {
  const { step, status, error, duration, claudeExplanation, healed, screenshotPath } = stepResult;

  const screenshotUrl = screenshotPath
    ? `/api/screenshots/${screenshotPath
        .replace(/\\/g, '/')
        .split('.qa-output/')[1]}`
    : null;

  return (
    <div className={`flex items-start gap-3 py-2 px-3 rounded text-xs ${
      status === 'pass' ? 'bg-green-950/20' : status === 'fail' ? 'bg-red-950/20' : 'bg-surface/60'
    }`}>
      <span className="text-fg-subtle w-4 text-center mt-0.5 shrink-0">
        {STEP_ICON[step.type] ?? '?'}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`font-mono ${status === 'pass' ? 'text-fg-muted' : status === 'fail' ? 'text-danger' : 'text-fg-subtle'}`}>
            {step.raw}
          </span>
          {healed && (
            <span className="text-amber-400 text-[10px] bg-amber-900/40 border border-amber-700/50 px-1.5 py-0.5 rounded">
              ⚡ healed
            </span>
          )}
          <span className="text-fg-subtle ml-auto shrink-0">{duration}ms</span>
        </div>
        {error && <p className="text-danger mt-1 font-mono">{error}</p>}
        {claudeExplanation && !error && (
          <p className="text-fg-subtle mt-1 truncate">{claudeExplanation.replace(/```json[\s\S]*?```/g, '').trim().slice(0, 120)}</p>
        )}
      </div>
      {screenshotUrl && (
        <button
          onClick={() => onScreenshotClick?.(screenshotUrl)}
          className="shrink-0 w-12 h-8 rounded overflow-hidden border border-border-strong hover:border-accent transition-colors"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={screenshotUrl} alt="screenshot" className="w-full h-full object-cover" />
        </button>
      )}
    </div>
  );
}
