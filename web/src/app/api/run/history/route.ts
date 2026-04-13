export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { ROOT_DIR } from '@/lib/file-utils';

const HISTORY_FILE = join(ROOT_DIR, '.qa-output', 'history.json');

export interface HistoryEntry {
  runId: string;
  timestamp: number;
  filePath: string;
  passed: number;
  failed: number;
  skipped: number;
  total: number;
  durationMs: number;
  testResults?: { testName: string; device: string; status: 'pass' | 'fail' | 'skip' }[];
}

function readHistory(): HistoryEntry[] {
  try {
    if (!existsSync(HISTORY_FILE)) return [];
    return JSON.parse(readFileSync(HISTORY_FILE, 'utf-8')) as HistoryEntry[];
  } catch {
    return [];
  }
}

function writeHistory(entries: HistoryEntry[]): void {
  mkdirSync(join(ROOT_DIR, '.qa-output'), { recursive: true });
  writeFileSync(HISTORY_FILE, JSON.stringify(entries, null, 2), 'utf-8');
}

export async function GET() {
  return NextResponse.json({ history: readHistory() });
}

export async function POST(req: NextRequest) {
  const entry = (await req.json()) as HistoryEntry;
  const history = readHistory();
  history.unshift(entry);
  if (history.length > 50) history.length = 50;
  writeHistory(history);
  return NextResponse.json({ ok: true });
}
