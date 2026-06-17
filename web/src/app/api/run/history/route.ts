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

// Web runs spawn the CLI, which uses its own internal runId — the same run can
// surface once from history.json (web id) and once or twice from the directory
// scan (web output dir + CLI internal dir). Totals are NOT a safe dedupe key
// (repeat runs of one fixture collide); time identity is: a scanned report's
// start + duration lands within seconds of its history entry's end timestamp.
const SAME_RUN_WINDOW_MS = 15000;

export async function GET() {
  const fromHistory = readHistory();
  const historyEnds = fromHistory.map((e) => e.timestamp);
  const merged = new Map<string, HistoryEntry>();
  const seenScan = new Set<string>();
  for (const entry of scanReportEntries()) {
    // identical report copies across two directories share start + duration
    const copyKey = `${entry.timestamp}:${entry.durationMs}`;
    if (seenScan.has(copyKey)) continue;
    seenScan.add(copyKey);
    // a web-initiated run already recorded in history.json ended ≈ start + duration
    const end = entry.timestamp + entry.durationMs;
    if (historyEnds.some((t) => Math.abs(t - end) < SAME_RUN_WINDOW_MS)) continue;
    merged.set(entry.runId, entry);
  }
  // history.json entries win — they carry per-test results the scan lacks
  for (const entry of fromHistory) merged.set(entry.runId, entry);
  const history = [...merged.values()].sort((a, b) => b.timestamp - a.timestamp).slice(0, 50);
  return NextResponse.json({ history });
}

export async function POST(req: NextRequest) {
  try {
    const entry = (await req.json()) as HistoryEntry;
    const history = readHistory();
    history.unshift(entry);
    if (history.length > 50) history.length = 50;
    writeHistory(history);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: `Could not save run history: ${String(err)}` },
      { status: 500 },
    );
  }
}
