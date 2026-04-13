import type { ChildProcess } from 'child_process';
import { randomBytes } from 'crypto';

interface PendingRequest {
  resolve: (value: Record<string, unknown>) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface RecorderEntry {
  process: ChildProcess;
  status: 'recording' | 'done' | 'stopped';
  /** Buffered event lines for SSE replay (only step/done events, not command responses) */
  lines: string[];
  listeners: Array<(line: string) => void>;
  doneContent: string | null;
  /** Pending command responses keyed by request id */
  pending: Map<string, PendingRequest>;
}

const g = globalThis as typeof globalThis & { __qaRecorderRegistry?: Map<string, RecorderEntry> };
if (!g.__qaRecorderRegistry) g.__qaRecorderRegistry = new Map();
const registry = g.__qaRecorderRegistry;

export function registerRecorder(sessionId: string, entry: RecorderEntry): void {
  registry.set(sessionId, entry);
}

export function getRecorderEntry(sessionId: string): RecorderEntry | undefined {
  return registry.get(sessionId);
}

export function setRecorderStatus(sessionId: string, status: RecorderEntry['status']): void {
  const entry = registry.get(sessionId);
  if (entry) entry.status = status;
}

/** Push a raw event line to SSE listeners (step/done events, not command responses) */
export function emitRecorderLine(sessionId: string, line: string): void {
  const entry = registry.get(sessionId);
  if (!entry) return;
  entry.lines.push(line);
  for (const listener of entry.listeners) {
    try {
      listener(line);
    } catch {
      // ignore
    }
  }
}

export function addRecorderListener(sessionId: string, fn: (line: string) => void): () => void {
  const entry = registry.get(sessionId);
  if (!entry) return () => {};
  entry.listeners.push(fn);
  return () => {
    if (!entry) return;
    entry.listeners = entry.listeners.filter((l) => l !== fn);
  };
}

/**
 * Route a raw stdout line from the bridge process.
 * Lines with an `id` field are command responses → resolve pending promise.
 * Lines without `id` are step/done events → forward to SSE listeners.
 */
export function handleRecorderData(sessionId: string, line: string): void {
  const entry = registry.get(sessionId);
  if (!entry) return;

  const trimmed = line.trim();
  if (!trimmed) return;

  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return;
  }

  // Command response (has an id)
  if (typeof msg.id === 'string') {
    const pending = entry.pending.get(msg.id);
    if (pending) {
      clearTimeout(pending.timer);
      entry.pending.delete(msg.id);
      if (typeof msg.error === 'string') {
        pending.reject(new Error(msg.error));
      } else {
        pending.resolve(msg);
      }
    }
    return;
  }

  // Event (step or done) — forward to SSE stream
  emitRecorderLine(sessionId, line);
}

/**
 * Send a command to the recorder bridge and wait for its response.
 * Resolves with the parsed response object.
 */
export function sendRecorderCommand(
  sessionId: string,
  cmd: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const entry = registry.get(sessionId);
  if (!entry) return Promise.reject(new Error('No recorder session found'));

  const id = randomBytes(4).toString('hex');
  const fullCmd = { ...cmd, id };

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      entry.pending.delete(id);
      reject(new Error('Recorder command timed out after 10s'));
    }, 10000);

    entry.pending.set(id, { resolve, reject, timer });

    const stdin = entry.process.stdin;
    if (!stdin) {
      clearTimeout(timer);
      entry.pending.delete(id);
      reject(new Error('Recorder process stdin not available'));
      return;
    }

    try {
      stdin.write(JSON.stringify(fullCmd) + '\n');
    } catch (err) {
      clearTimeout(timer);
      entry.pending.delete(id);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}
