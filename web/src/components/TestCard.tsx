'use client';

import { useState, useEffect, useRef } from 'react';
import StatusBadge from './StatusBadge';
import StepRow from './StepRow';
import SelfHealDiff from './SelfHealDiff';
import { CircleCheckIcon, CircleXIcon } from './icons';
import type { TestResult } from '@/types/qa-runner';

interface HealSuggestion {
  originalStep: string;
  healedStep: string;
  explanation: string;
}

interface LiveStep {
  raw: string;
  failed: boolean;
}

interface Props {
  testKey: string;
  testName: string;
  device: string;
  status: 'pass' | 'fail' | 'skip' | 'running' | 'pending';
  durationMs?: number;
  result?: TestResult;
  healSuggestion?: HealSuggestion;
  liveSteps?: LiveStep[];
  isFlaky?: boolean;
  filePath: string;
  onScreenshotClick: (url: string) => void;
  onHealApprove: (original: string, healed: string) => void;
  onHealReject: () => void;
  onRetry: () => void;
}

const LIVE_STEP_ICONS: [RegExp, string][] = [
  [/^navigate/i, '↗'], [/^click/i, '↖'], [/^(fill|type|enter)/i, '✎'],
  [/^(assert|check|verify)/i, '◎'], [/^screenshot/i, '⬜'], [/^wait/i, '◷'],
  [/^hover/i, '◈'], [/^scroll/i, '⇅'], [/^select/i, '⊞'], [/^press/i, '⌨'],
];

function liveStepIcon(raw: string): string {
  const match = LIVE_STEP_ICONS.find(([re]) => re.test(raw.trim()));
  return match ? match[1] : '·';
}

function durationColor(ms: number): string {
  if (ms < 5000) return 'text-success';
  if (ms < 15000) return 'text-warning';
  return 'text-danger';
}

export default function TestCard({
  testKey, testName, device, status, durationMs, result,
  healSuggestion, liveSteps, isFlaky, filePath,
  onScreenshotClick, onHealApprove, onHealReject, onRetry,
}: Props) {
  const [expanded, setExpanded] = useState(status === 'fail' || status === 'running');
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Auto-expand and scroll into view on failure
  useEffect(() => {
    if (status === 'fail') {
      setExpanded(true);
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [status]);

  // Auto-expand while running
  useEffect(() => {
    if (status === 'running') setExpanded(true);
  }, [status]);

  const borderColor =
    status === 'pass' ? 'border-success/40 animate-glow-green' :
    status === 'fail' ? 'border-danger/50 animate-glow-red' :
    status === 'running' ? 'border-accent/50 shadow-[0_0_16px_-4px_rgb(var(--color-accent)/0.2)]' :
    'border-border';

  const hasSteps = (result?.steps?.length ?? 0) > 0;
  const hasLiveSteps = (liveSteps?.length ?? 0) > 0;

  function copyCommand() {
    const cmd = `npx tsx src/cli.ts run ${filePath} --env .env --disable-cors`;
    const fallback = () => {
      const el = document.createElement('textarea');
      el.value = cmd;
      el.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(cmd).catch(fallback);
    } else {
      fallback();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div ref={cardRef} className={`rounded-xl border ${borderColor} bg-surface/60 shadow-soft overflow-hidden transition-all animate-slide-up`}>
      <div
        className="w-full flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-surface-2/60 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <StatusBadge status={status} />
        <span className="flex-1 font-serif font-semibold text-title text-fg truncate tracking-tight">{testName}</span>

        {isFlaky && (
          <span className="text-warning text-micro bg-warning-soft border border-warning/40 px-1.5 py-0.5 rounded font-semibold shrink-0">
            ⚡ flaky
          </span>
        )}

        <span className="text-xs text-fg-subtle shrink-0">{device}</span>

        {durationMs !== undefined && (
          <span className={`text-xs font-mono shrink-0 ${durationColor(durationMs)}`}>
            {(durationMs / 1000).toFixed(1)}s
          </span>
        )}

        {/* Action buttons */}
        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={onRetry}
            title="Re-run"
            className="p-1.5 rounded text-fg-subtle hover:text-accent hover:bg-surface-2 transition-colors text-xs"
          >
            ↻
          </button>
          <button
            onClick={copyCommand}
            title="Copy CLI command"
            className={`p-1.5 rounded transition-colors text-xs ${
              copied
                ? 'text-success bg-success-soft'
                : 'text-fg-subtle hover:text-fg-muted hover:bg-surface-2'
            }`}
          >
            {copied ? <CircleCheckIcon /> : '⎘'}
          </button>
        </div>

        <span className="text-fg-subtle text-xs">{expanded ? '▲' : '▼'}</span>
      </div>

      {expanded && (
        <div className="border-t border-border p-3 space-y-1 animate-fade-in">
          {/* Live steps — shown while running AND after finish until the rich
              report replaces them at run completion */}
          {!hasSteps && hasLiveSteps && (
            <div className="space-y-1 mb-2">
              {liveSteps?.map((s, i) => {
                const isCurrent = status === 'running' && i === liveSteps.length - 1;
                return (
                  <div
                    key={i}
                    className={`flex items-center gap-2.5 py-1.5 px-3 rounded text-xs font-mono ${
                      s.failed ? 'bg-danger-soft text-danger' : isCurrent ? 'bg-accent-soft/60 text-accent' : 'text-fg-subtle'
                    }`}
                  >
                    <span className="shrink-0">
                      {s.failed ? (
                        <CircleXIcon />
                      ) : isCurrent ? (
                        '▶'
                      ) : (
                        <CircleCheckIcon className="text-success" />
                      )}
                    </span>
                    <span className="shrink-0 w-4 text-center text-fg-subtle">{liveStepIcon(s.raw)}</span>
                    <span className="flex-1 min-w-0 truncate">{s.raw}</span>
                    {isCurrent && !s.failed && (
                      <span className="ml-auto w-3 h-3 border border-accent border-t-transparent rounded-full animate-spin shrink-0" />
                    )}
                  </div>
                );
              })}
              {status !== 'running' && (
                <div className="text-micro text-fg-subtle px-3 py-1">
                  detailed step results load when the run finishes…
                </div>
              )}
            </div>
          )}

          {/* Full step results from report */}
          {hasSteps && result?.steps.map((sr, i) => (
            <StepRow key={i} stepResult={sr} onScreenshotClick={onScreenshotClick} />
          ))}

          {/* Anomalies */}
          {result?.anomalies && result.anomalies.length > 0 && (
            <div className="mt-3 space-y-2">
              <div className="text-xs text-warning font-semibold">Anomalies detected</div>
              {result.anomalies.map((a, i) => (
                <div key={i} className="rounded bg-warning-soft/50 border border-warning/30 p-3 text-xs space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`px-1.5 py-0.5 rounded text-micro font-bold uppercase ${
                      a.severity === 'high' ? 'bg-danger-soft text-danger' :
                      a.severity === 'medium' ? 'bg-warning-soft text-warning' :
                      'bg-surface-2 text-fg-muted'
                    }`}>{a.severity}</span>
                    <span className="text-fg-muted">{a.description}</span>
                  </div>
                  {a.suggestedFix && <p className="text-fg-subtle">Fix: {a.suggestedFix}</p>}
                  {a.screenshotBase64 && (
                    <button onClick={() => onScreenshotClick(`data:image/png;base64,${a.screenshotBase64}`)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`data:image/png;base64,${a.screenshotBase64}`}
                        alt="anomaly"
                        className="h-20 rounded border border-border-strong hover:border-accent transition-colors"
                      />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Self-heal */}
          {healSuggestion && (
            <SelfHealDiff
              original={healSuggestion.originalStep}
              healed={healSuggestion.healedStep}
              explanation={healSuggestion.explanation}
              onApprove={() => onHealApprove(healSuggestion.originalStep, healSuggestion.healedStep)}
              onReject={onHealReject}
            />
          )}
        </div>
      )}
    </div>
  );
}
