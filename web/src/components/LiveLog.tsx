'use client';

import { useEffect, useRef } from 'react';
import type { LogLine } from '@/types/qa-runner';

function colorText(text: string): string {
  if (text.includes('✓')) return 'text-success';
  if (text.includes('✗')) return 'text-danger';
  if (text.includes('⚡')) return 'text-amber-400';
  if (text.includes('[claude')) return 'text-accent';
  if (text.includes('[navigate]') || text.includes('Navigate')) return 'text-sky-400';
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
      <div className="shrink-0 flex items-center justify-between px-4 py-2 border-b border-border bg-surface">
        <span className="text-xs text-fg-subtle font-mono">console output</span>
        <div className="flex items-center gap-3">
          {lines.length > 0 && (
            <span className="text-xs text-fg-subtle font-mono">{lines.length} lines</span>
          )}
          {running && (
            <span className="flex items-center gap-1.5 text-xs text-accent">
              <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-ping" />
              running
            </span>
          )}
        </div>
      </div>
      <div className="log-scroll flex-1 overflow-y-auto p-3 font-mono text-xs leading-relaxed">
        {lines.length === 0 && (
          <span className="text-fg-subtle">Waiting for output…</span>
        )}
        {lines.map((line, i) => (
          <div key={i} className="flex gap-2 hover:bg-surface/60 px-1 rounded">
            <span className="text-fg-subtle shrink-0 select-none tabular-nums">{line.ts}</span>
            <span className={colorText(line.text)}>{line.text || '\u00A0'}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
