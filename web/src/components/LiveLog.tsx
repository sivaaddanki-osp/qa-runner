'use client';

import { useEffect, useRef } from 'react';
import type { LogLine } from '@/types/qa-runner';

function colorText(text: string): string {
  if (text.includes('✓')) return 'text-success';
  if (text.includes('✗')) return 'text-danger';
  if (text.includes('⚡')) return 'text-warning';
  if (text.includes('[claude')) return 'text-accent';
  if (text.includes('[navigate]') || text.includes('Navigate')) return 'text-sky-600 dark:text-sky-400';
  if (text.includes('→')) return 'text-fg-muted';
  if (text.includes('—') && text.includes('skipped')) return 'text-fg-subtle';
  if (text.startsWith('[watch]')) return 'text-cyan-400';
  if (text.includes('Results:')) return 'text-fg-muted font-semibold';
  if (text.includes('» [')) return 'text-accent';
  return 'text-fg-muted';
}

export default function LiveLog({ lines, running }: { lines: LogLine[]; running: boolean }) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  return (
    <div className="bg-app flex flex-col h-full">
      <div className="shrink-0 flex items-center justify-between px-4 py-2 border-b border-border bg-surface/80">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-fg-subtle font-semibold uppercase tracking-wider">Console</span>
          {lines.length > 0 && (
            <span className="text-[10px] text-fg-subtle font-mono bg-surface-2 px-1.5 py-0.5 rounded">{lines.length}</span>
          )}
        </div>
        {running && (
          <span className="flex items-center gap-1.5 text-[11px] text-accent font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
            running
          </span>
        )}
      </div>
      <div className="log-scroll flex-1 overflow-y-auto p-3 font-mono text-[11px] leading-[1.7]">
        {lines.length === 0 && (
          <div className="space-y-2">
            <span className="text-fg-subtle">Waiting for output…</span>
            <p className="text-fg-subtle/35 text-[10px] italic leading-relaxed pt-1">
              {running
                ? 'Counting electrons… tests are running.'
                : '"If debugging is removing bugs, then programming is putting them in." — Dijkstra'}
            </p>
          </div>
        )}
        {lines.map((line, i) => (
          <div key={i} className="flex gap-2 hover:bg-surface/40 px-1 rounded">
            <span className="text-fg-subtle/60 shrink-0 select-none tabular-nums">{line.ts}</span>
            <span className={colorText(line.text)}>{line.text || '\u00A0'}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
