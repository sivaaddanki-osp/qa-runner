import { writeFileSync } from 'fs';
import type { RunReport } from '../types.js';

export function generateJsonReport(report: RunReport, outputPath: string): void {
  writeFileSync(outputPath, JSON.stringify(report, null, 2), 'utf-8');
}

export function getExitCode(report: RunReport): number {
  return report.totalFailed > 0 ? 1 : 0;
}
