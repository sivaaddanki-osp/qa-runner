import type { ChildProcess } from 'child_process';

export interface RunEntry {
  process: ChildProcess;
  status: 'running' | 'done' | 'error' | 'stopped';
  watchMode: boolean;
  lines: string[];
  listeners: Array<(line: string) => void>;
  startTime: number;
  filePath: string;
}

// Use globalThis so the registry survives Next.js HMR module re-imports in dev mode
const g = globalThis as typeof globalThis & { __qaRunRegistry?: Map<string, RunEntry> };
if (!g.__qaRunRegistry) g.__qaRunRegistry = new Map();
const registry = g.__qaRunRegistry;

export function registerRun(runId: string, entry: RunEntry): void {
  registry.set(runId, entry);
}

export function getRunEntry(runId: string): RunEntry | undefined {
  return registry.get(runId);
}

export function setRunStatus(runId: string, status: RunEntry['status']): void {
  const entry = registry.get(runId);
  if (entry) entry.status = status;
}

export function emitLine(runId: string, line: string): void {
  const entry = registry.get(runId);
  if (!entry) return;
  entry.lines.push(line);
  for (const listener of entry.listeners) {
    try {
      listener(line);
    } catch {
      // ignore listener errors
    }
  }
}

export function addLineListener(runId: string, fn: (line: string) => void): () => void {
  const entry = registry.get(runId);
  if (!entry) return () => {};
  entry.listeners.push(fn);
  return () => {
    if (!entry) return;
    entry.listeners = entry.listeners.filter((l) => l !== fn);
  };
}

export function listRuns(): Array<{ runId: string; status: RunEntry['status']; startTime: number; filePath: string }> {
  return Array.from(registry.entries()).map(([runId, e]) => ({
    runId,
    status: e.status,
    startTime: e.startTime,
    filePath: e.filePath,
  }));
}
