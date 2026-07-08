import Handlebars from 'handlebars';
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type {
  RunReport,
  RunStats,
  AnomalyReport,
  A11yIssue,
  RegressionDiff,
  AssertClass,
  AuthError,
} from '../types.js';

interface MatrixCell {
  status: string;
  statusLabel: string;
}

interface MatrixRow {
  testName: string;
  cells: MatrixCell[];
}

interface SuiteResultView {
  groupId: string;
  group: string;
  name: string;
  passed: number;
  total: number;
  duration: string;
  allPassed: boolean;
  results: RunReport['suites'][number]['results'];
  authError?: AuthError;
}

interface NeedsReviewItem {
  testName: string;
  deviceName: string;
  stepRaw: string;
  assertClass?: AssertClass;
  error?: string;
  secondOpinion?: string;
  screenshotBase64?: string;
}

interface ReportViewModel {
  runId: string;
  timestamp: string;
  engine: string;
  deviceCount: number;
  totalTests: number;
  totalPassed: number;
  totalFailed: number;
  totalAnomalies: number;
  duration: string;
  anomalies: AnomalyReport[];
  a11yIssues: A11yIssue[];
  regressionDiffs: RegressionDiff[];
  hasRegressions: boolean;
  hasA11y: boolean;
  deviceNames: string[];
  matrixRows: MatrixRow[];
  suiteResults: SuiteResultView[];
  stats?: RunStats;
  needsReviewItems: NeedsReviewItem[];
  hasNeedsReview: boolean;
}

function buildViewModel(report: RunReport): ReportViewModel {
  const allAnomalies: AnomalyReport[] = [];
  const allA11y: A11yIssue[] = [];
  const needsReviewItems: NeedsReviewItem[] = [];
  const deviceNames = report.devices.map((d) => d.name);

  // Build device matrix: testName → device → status
  const matrixMap = new Map<string, Map<string, string>>();

  const suiteResults: SuiteResultView[] = report.suites.map((suite, idx) => {
    let passed = 0;
    for (const result of suite.results) {
      if (result.status === 'pass') passed += 1;
      allAnomalies.push(...result.anomalies);
      if (result.a11yIssues) allA11y.push(...result.a11yIssues);

      for (const stepResult of result.steps) {
        if (stepResult.needsReview) {
          needsReviewItems.push({
            testName: result.test.name,
            deviceName: result.device.name,
            stepRaw: stepResult.step.raw,
            assertClass: stepResult.assertClass,
            error: stepResult.error,
            secondOpinion: stepResult.secondOpinion,
            screenshotBase64: stepResult.screenshotBase64,
          });
        }
      }

      if (!matrixMap.has(result.test.name)) {
        matrixMap.set(result.test.name, new Map());
      }
      matrixMap.get(result.test.name)?.set(result.device.name, result.status);
    }

    return {
      groupId: String(idx),
      group: suite.suite.group,
      name: suite.suite.name,
      passed,
      total: suite.results.length,
      duration: (suite.duration / 1000).toFixed(1),
      allPassed: passed === suite.results.length && !suite.authError,
      results: suite.results,
      authError: suite.authError,
    };
  });

  const matrixRows: MatrixRow[] = Array.from(matrixMap.entries()).map(([testName, deviceMap]) => ({
    testName,
    cells: deviceNames.map((name) => {
      const status = deviceMap.get(name) ?? 'skip';
      let statusLabel: string;
      if (status === 'pass') statusLabel = '✓';
      else if (status === 'fail') statusLabel = '✗';
      else statusLabel = '—';
      return { status, statusLabel };
    }),
  }));

  return {
    runId: report.runId,
    timestamp: report.timestamp,
    engine: report.engine,
    deviceCount: report.devices.length,
    totalTests: report.totalPassed + report.totalFailed + report.totalSkipped,
    totalPassed: report.totalPassed,
    totalFailed: report.totalFailed,
    totalAnomalies: allAnomalies.length,
    duration: (report.duration / 1000).toFixed(1),
    anomalies: allAnomalies,
    a11yIssues: allA11y,
    regressionDiffs: report.suites.flatMap((s) => s.regressionDiffs),
    hasRegressions: report.suites.some((s) => s.regressionDiffs.length > 0),
    hasA11y: allA11y.length > 0,
    deviceNames,
    matrixRows,
    suiteResults,
    stats: report.stats,
    needsReviewItems,
    hasNeedsReview: needsReviewItems.length > 0,
  };
}

// Equality helper for conditional badges (e.g. show a phase badge only for hooks).
Handlebars.registerHelper('eq', (a: unknown, b: unknown): boolean => a === b);

export function generateHtmlReport(report: RunReport, outputPath: string): void {
  const templateDir = join(dirname(fileURLToPath(import.meta.url)), '../../templates');
  const templateSource = readFileSync(join(templateDir, 'report.html.hbs'), 'utf-8');
  const template = Handlebars.compile(templateSource);
  const html = template(buildViewModel(report));
  writeFileSync(outputPath, html, 'utf-8');
}
