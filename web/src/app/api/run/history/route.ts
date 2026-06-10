export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { join, basename } from 'path';
import { ROOT_DIR } from '@/lib/file-utils';
import type { RunReport } from '@/types/qa-runner';

const HISTORY_FILE = join(ROOT_DIR, '.qa-output', 'history.json');
const OUTPUT_DIR = join(ROOT_DIR, '.qa-output');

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

// CLI-initiated runs never POST to this route, but the runner drops a
// qa-report.json into .qa-output/<runId>/ — scan and merge them so the
// Results switcher and trends see every run, not just web-initiated ones.
function scanReportEntries(): HistoryEntry[] {
  try {
    if (!existsSync(OUTPUT_DIR)) return [];
    const entries: HistoryEntry[] = [];
    for (const dir of readdirSync(OUTPUT_DIR, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const reportPath = join(OUTPUT_DIR, dir.name, 'qa-report.json');
      if (!existsSync(reportPath)) continue;
      try {
        const report = JSON.parse(readFileSync(reportPath, 'utf-8')) as RunReport;
        const total = report.totalPassed + report.totalFailed + report.totalSkipped;
        entries.push({
          runId: report.runId,
          timestamp: Date.parse(report.timestamp) || 0,
          filePath: basename(report.suites[0]?.suite.filePath ?? ''),
          passed: report.totalPassed,
          failed: report.totalFailed,
          skipped: report.totalSkipped,
          total,
          durationMs: report.duration,
        });
      } catch {
        // unreadable report — skip the directory
      }
    }
    return entries;
  } catch {
    return [];
  }
}

export async function GET() {
  const merged = new Map<string, HistoryEntry>();
  for (const entry of scanReportEntries()) merged.set(entry.runId, entry);
  // history.json entries win — they carry per-test results the scan lacks
  for (const entry of readHistory()) merged.set(entry.runId, entry);
  const history = [...merged.values()].sort((a, b) => b.timestamp - a.timestamp).slice(0, 50);
  return NextResponse.json({ history });
}

export async function POST(req: NextRequest) {
  const entry = (await req.json()) as HistoryEntry;
  const history = readHistory();
  history.unshift(entry);
  if (history.length > 50) history.length = 50;
  writeHistory(history);
  return NextResponse.json({ ok: true });
}
