'use client';

import { useState } from 'react';
import { screenshotUrl as toScreenshotUrl } from '@/lib/screenshot-url';
import { CircleCheckIcon, CircleXIcon, CircleMinusIcon } from './icons';
import type { StepResult, StepPhases } from '@/types/qa-runner';

interface Props {
  stepResult: StepResult;
  onScreenshotClick?: (url: string) => void;
}

const STEP_ICON: Record<string, string> = {
  navigate: '↗', click: '↖', fill: '✎', assert: '◎', screenshot: '⬜',
  wait: '◷', hover: '◈', scroll: '⇅', select: '⊞', press: '⌨', unknown: '?',
};

const PHASE_META: { key: keyof StepPhases; label: string; color: string }[] = [
  { key: 'actionMs', label: 'action', color: 'bg-sky-600' },
  { key: 'snapshotMs', label: 'snapshot', color: 'bg-accent' },
  { key: 'apiMs', label: 'AI eval', color: 'bg-warning' },
  { key: 'detMs', label: 'det check', color: 'bg-success' },
];

function cleanExplanation(text: string): string {
  return text.replace(/```json[\s\S]*?```/g, '').trim();
}

function PhaseBreakdown({ phases }: { phases: StepPhases }) {
  const entries = PHASE_META.filter((p) => (phases[p.key] ?? 0) > 0);
  const total = entries.reduce((n, p) => n + (phases[p.key] ?? 0), 0);
  if (total === 0) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex h-1.5 rounded-full overflow-hidden bg-surface-2 max-w-xs">
        {entries.map((p) => (
          <div
            key={p.key}
            className={p.color}
            style={{ width: `${((phases[p.key] ?? 0) / total) * 100}%` }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-micro text-fg-subtle">
        {entries.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1">
            <span className={`w-1.5 h-1.5 rounded-sm ${p.color}`} />
            {p.label} {phases[p.key]}ms
          </span>
        ))}
      </div>
    </div>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-micro font-semibold text-fg-subtle uppercase tracking-widest">
        {label}
      </div>
      <div className="text-caption text-fg-muted mt-0.5 break-words">{children}</div>
    </div>
  );
}

export default function StepRow({ stepResult, onScreenshotClick }: Props) {
  const {
    step, status, error, duration, claudeExplanation, healed,
    screenshotPath, screenshotBase64, phases, resolvedBy, assertClass,
    needsReview, secondOpinion,
  } = stepResult;
  // Failed steps open by default — that's what the user is hunting for
  const [expanded, setExpanded] = useState(status === 'fail');

  const shotUrl = screenshotBase64
    ? `data:image/png;base64,${screenshotBase64}`
    : toScreenshotUrl(screenshotPath);
  const explanation = claudeExplanation ? cleanExplanation(claudeExplanation) : null;
  const hasDetail =
    !!shotUrl || !!explanation || !!error || !!secondOpinion || !!phases || !!step.target;

  const StatusIcon =
    status === 'pass' ? CircleCheckIcon : status === 'fail' ? CircleXIcon : CircleMinusIcon;
  const statusCls =
    status === 'pass' ? 'text-success' : status === 'fail' ? 'text-danger' : 'text-fg-subtle';

  return (
    <div
      className={`rounded-lg border overflow-hidden ${
        status === 'fail'
          ? 'border-danger/30 bg-danger-soft/40'
          : expanded
            ? 'border-border bg-surface'
            : 'border-transparent bg-success-soft/30 hover:bg-surface-2/60'
      } ${status === 'skip' ? 'bg-surface/60' : ''} transition-colors`}
    >
      {/* Header row */}
      <button
        type="button"
        onClick={() => hasDetail && setExpanded((v) => !v)}
        className={`w-full flex items-center gap-2.5 py-2 px-3 text-left text-xs ${
          hasDetail ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        <span className={`shrink-0 ${statusCls}`}>
          <StatusIcon />
        </span>
        <span className="text-fg-subtle w-4 text-center shrink-0" title={step.type}>
          {STEP_ICON[step.type] ?? '?'}
        </span>
        <span
          className={`flex-1 min-w-0 truncate font-mono ${
            status === 'fail' ? 'text-danger' : 'text-fg-muted'
          }`}
        >
          {step.raw}
        </span>

        {resolvedBy && (
          <span
            className={`shrink-0 chip ${
              resolvedBy === 'det'
                ? 'bg-success-soft text-success border-success/40'
                : 'bg-accent-soft text-accent border-accent/40'
            }`}
          >
            {resolvedBy}
          </span>
        )}
        {needsReview && (
          <span className="shrink-0 chip bg-warning-soft text-warning border-warning/40">
            needs review
          </span>
        )}
        {healed && (
          <span className="shrink-0 chip bg-warning-soft text-warning border-warning/40">
            ⚡ healed
          </span>
        )}

        <span className="text-fg-subtle font-mono tabular-nums shrink-0">{duration}ms</span>
        {shotUrl && !expanded && (
          <span className="shrink-0 w-9 h-6 rounded overflow-hidden border border-border-strong">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shotUrl} alt="" loading="lazy" className="w-full h-full object-cover object-top" />
          </span>
        )}
        {hasDetail && (
          <span
            className={`text-fg-subtle text-micro shrink-0 transition-transform duration-200 ${
              expanded ? '' : '-rotate-90'
            }`}
          >
            ▾
          </span>
        )}
      </button>

      {/* Expanded detail */}
      {expanded && hasDetail && (
        <div className="border-t border-border/60 px-3 py-3 flex flex-col sm:flex-row gap-4 animate-fade-in motion-reduce:animate-none">
          <div className="flex-1 min-w-0 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5">
              <Meta label="Type">{step.type}</Meta>
              {step.target && <Meta label="Target">{step.target}</Meta>}
              {step.value && <Meta label="Value">{step.value}</Meta>}
              {resolvedBy && (
                <Meta label="Resolved by">
                  {resolvedBy === 'det' ? 'Deterministic check' : 'AI evaluator'}
                  {assertClass && <span className="font-mono"> · {assertClass}</span>}
                </Meta>
              )}
              <Meta label="Duration">
                <span className="font-mono tabular-nums">{duration}ms</span>
              </Meta>
            </div>

            {phases && <PhaseBreakdown phases={phases} />}

            {explanation && (
              <div>
                <div className="text-micro font-semibold text-fg-subtle uppercase tracking-widest mb-1">
                  Evaluation
                </div>
                <p className="text-caption text-fg-muted leading-relaxed">{explanation}</p>
              </div>
            )}

            {secondOpinion && (
              <div className="border-l-2 border-warning/60 pl-2.5">
                <div className="text-micro font-semibold text-warning uppercase tracking-widest mb-1">
                  AI second opinion — verdict stays {status}
                </div>
                <p className="text-caption text-fg-muted leading-relaxed">{secondOpinion}</p>
              </div>
            )}

            {error && (
              <div>
                <div className="text-micro font-semibold text-danger uppercase tracking-widest mb-1">
                  Error
                </div>
                <p className="text-caption text-danger font-mono break-words">{error}</p>
              </div>
            )}
          </div>

          {shotUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={shotUrl}
              alt="Step screenshot"
              loading="lazy"
              onClick={() => onScreenshotClick?.(shotUrl)}
              className="w-full sm:w-56 max-h-44 object-cover object-top rounded-lg border border-border cursor-zoom-in hover:border-accent/60 transition-colors shrink-0 self-start"
            />
          ) : (
            <div className="hidden sm:flex w-40 h-24 shrink-0 self-start rounded-lg border border-dashed border-border items-center justify-center text-micro text-fg-subtle text-center px-2">
              no screenshot captured for this step
            </div>
          )}
        </div>
      )}
    </div>
  );
}
