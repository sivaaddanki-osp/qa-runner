import type { ChildProcess } from 'child_process';
import { randomBytes } from 'crypto';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface PreviewEntry {
  process: ChildProcess;
  pending: Map<string, PendingRequest>;
}

const g = globalThis as typeof globalThis & { __qaPreviewRegistry?: Map<string, PreviewEntry> };
if (!g.__qaPreviewRegistry) g.__qaPreviewRegistry = new Map();
const registry = g.__qaPreviewRegistry;

export function registerPreview(sessionId: string, entry: PreviewEntry): void {
  registry.set(sessionId, entry);
}

export function getPreviewEntry(sessionId: string): PreviewEntry | undefined {
  return registry.get(sessionId);
}

export function removePreview(sessionId: string): void {
  const entry = registry.get(sessionId);
  if (entry) {
    // Reject all pending requests
    for (const [, pending] of entry.pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Preview session closed'));
    }
    entry.pending.clear();
  }
  registry.delete(sessionId);
}

export function handlePreviewData(sessionId: string, line: string): void {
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

  const id = typeof msg.id === 'string' ? msg.id : null;
  if (!id) return;

  const pending = entry.pending.get(id);
  if (!pending) return;

  clearTimeout(pending.timer);
  entry.pending.delete(id);

  if (typeof msg.error === 'string') {
    pending.reject(new Error(msg.error));
  } else {
    pending.resolve(msg);
  }
}

export function sendCommand(
  sessionId: string,
  cmd: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const entry = registry.get(sessionId);
  if (!entry) return Promise.reject(new Error('No preview session found'));

  const id = randomBytes(4).toString('hex');
  const fullCmd = { ...cmd, id };

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      entry.pending.delete(id);
      reject(new Error('Preview command timed out after 10s'));
    }, 10000);

    entry.pending.set(id, {
      resolve: (v) => resolve(v as Record<string, unknown>),
      reject,
      timer,
    });

    const stdin = entry.process.stdin;
    if (!stdin) {
      clearTimeout(timer);
      entry.pending.delete(id);
      reject(new Error('Preview process stdin not available'));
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
