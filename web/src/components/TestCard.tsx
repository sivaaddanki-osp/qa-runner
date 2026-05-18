'use client';

import { useState, useEffect, useRef } from 'react';
import StatusBadge from './StatusBadge';
import StepRow from './StepRow';
import SelfHealDiff from './SelfHealDiff';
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

function durationColor(ms: number): string {
  if (ms < 5000) return 'text-green-500';
  if (ms < 15000) return 'text-amber-500';
  return 'text-red-500';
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
    status === 'pass' ? 'border-green-800/50 animate-glow-green' :
    status === 'fail' ? 'border-red-800/60 animate-glow-red' :
    status === 'running' ? 'border-violet-700/60 shadow-[0_0_16px_-4px_rgba(167,139,250,0.15)]' :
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
    <div ref={cardRef} className={`rounded-xl border ${borderColor} bg-surface/60 overflow-hidden transition-all animate-slide-up`}>
      <div
        className="w-full flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-surface-2/60 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <StatusBadge status={status} />
        <span className="flex-1 font-serif font-semibold text-[15px] text-fg truncate tracking-tight">{testName}</span>

        {isFlaky && (
          <span className="text-amber-400 text-[10px] bg-amber-900/40 border border-amber-700/50 px-1.5 py-0.5 rounded font-semibold shrink-0">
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
            {copied ? '✓' : '⎘'}
          </button>
        </div>

        <span className="text-fg-subtle text-xs">{expanded ? '▲' : '▼'}</span>
      </div>

      {expanded && (
        <div className="border-t border-border p-3 space-y-1 animate-fade-in">
          {/* Live steps while running */}
          {status === 'running' && hasLiveSteps && (
            <div className="space-y-1 mb-2">
              {liveSteps?.map((s, i) => (
                <div
                  key={i}
                  className={`flex items-center gap-2 py-1.5 px-3 rounded text-xs font-mono ${
                    s.failed ? 'bg-red-950/30 text-danger' : i === (liveSteps.length - 1) ? 'bg-violet-950/30 text-accent' : 'text-fg-subtle'
                  }`}
                >
                  <span className="shrink-0">
                    {s.failed ? '✗' : i === (liveSteps.length - 1) ? '▶' : '✓'}
                  </span>
                  {s.raw}
                  {i === (liveSteps.length - 1) && !s.failed && (
                    <span className="ml-auto w-3 h-3 border border-violet-400 border-t-transparent rounded-full animate-spin" />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Full step results from report */}
          {hasSteps && result?.steps.map((sr, i) => (
            <StepRow key={i} stepResult={sr} onScreenshotClick={onScreenshotClick} />
          ))}

          {/* Anomalies */}
          {result?.anomalies && result.anomalies.length > 0 && (
            <div className="mt-3 space-y-2">
              <div className="text-xs text-amber-400 font-semibold">Anomalies detected</div>
              {result.anomalies.map((a, i) => (
                <div key={i} className="rounded bg-amber-950/30 border border-amber-700/30 p-3 text-xs space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      a.severity === 'high' ? 'bg-red-900 text-danger' :
                      a.severity === 'medium' ? 'bg-amber-900 text-amber-300' :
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
