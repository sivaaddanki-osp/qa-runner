'use client';

import { screenshotUrl as toScreenshotUrl } from '@/lib/screenshot-url';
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

  const screenshotUrl = toScreenshotUrl(screenshotPath);

  return (
    <div className={`flex items-start gap-3 py-2 px-3 rounded text-xs ${
      status === 'pass' ? 'bg-success-soft/40' : status === 'fail' ? 'bg-danger-soft/50' : 'bg-surface/60'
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
            <span className="text-warning text-micro bg-warning-soft border border-warning/40 px-1.5 py-0.5 rounded">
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
