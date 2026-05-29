import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, rmSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { generateHtmlReport } from '../src/reporter/html-reporter.js';
import { generateJsonReport, getExitCode } from '../src/reporter/json-reporter.js';
import type {
  RunReport,
  TestSuite,
  SuiteResult,
  TestResult,
  TestCase,
  TestStep,
} from '../src/types.js';

const TMP = join(process.cwd(), '.tmp-test-reporter');

function makeStep(raw: string): TestStep {
  return { raw, type: 'assert' };
}

function makeTest(name: string): TestCase {
  return { name, priority: 'medium', tags: [], devices: [], steps: [makeStep('Assert: visible')] };
}

function makeSuite(): TestSuite {
  return {
    name: 'Test Suite',
    route: 'home',
    filePath: '/fake/home.qa.md',
    config: { suite: 'Test Suite', base_url: 'https://example.com' },
    tests: [makeTest('Homepage Load')],
  };
}

function makePassResult(suite: TestSuite): TestResult {
  return {
    test: suite.tests[0],
    device: {
      name: 'Desktop Chrome',
      viewport: { width: 1280, height: 800 },
      isMobile: false,
      hasTouch: false,
    },
    status: 'pass',
    steps: [{ step: makeStep('Assert: visible'), status: 'pass', duration: 100 }],
    duration: 100,
    anomalies: [],
  };
}

function makeFailResult(suite: TestSuite): TestResult {
  return {
    ...makePassResult(suite),
    status: 'fail',
    anomalies: [
      {
        screenshotPath: '/fake/shot.png',
        screenshotBase64: 'abc123',
        description: 'Button missing',
        severity: 'high',
        stepRaw: 'Assert: button visible',
      },
    ],
  };
}

function makeReport(passed: number, failed: number): RunReport {
  const suite = makeSuite();
  const results: TestResult[] = [
    ...Array(passed)
      .fill(null)
      .map(() => makePassResult(suite)),
    ...Array(failed)
      .fill(null)
      .map(() => makeFailResult(suite)),
  ];

  const suiteResult: SuiteResult = {
    suite,
    results,
    regressionDiffs: [],
    passed,
    failed,
    skipped: 0,
    duration: 500,
  };

  return {
    runId: 'abc12345',
    timestamp: '2026-03-29T00:00:00.000Z',
    engine: 'playwright',
    devices: [
      {
        name: 'Desktop Chrome',
        viewport: { width: 1280, height: 800 },
        isMobile: false,
        hasTouch: false,
      },
    ],
    suites: [suiteResult],
    totalPassed: passed,
    totalFailed: failed,
    totalSkipped: 0,
    duration: 1000,
  };
}

beforeEach(() => {
  mkdirSync(TMP, { recursive: true });
});
afterEach(() => {
  rmSync(TMP, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// getExitCode
// ---------------------------------------------------------------------------

describe('getExitCode', () => {
  it('returns 0 when all tests pass', () => {
    expect(getExitCode(makeReport(3, 0))).toBe(0);
  });

  it('returns 1 when any test fails', () => {
    expect(getExitCode(makeReport(2, 1))).toBe(1);
  });

  it('returns 1 when all tests fail', () => {
    expect(getExitCode(makeReport(0, 3))).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// generateJsonReport
// ---------------------------------------------------------------------------

describe('generateJsonReport', () => {
  it('writes a valid JSON file', () => {
    const outPath = join(TMP, 'report.json');
    generateJsonReport(makeReport(2, 0), outPath);
    expect(existsSync(outPath)).toBe(true);
    const parsed = JSON.parse(readFileSync(outPath, 'utf-8')) as RunReport;
    expect(parsed.runId).toBe('abc12345');
  });

  it('includes totalPassed and totalFailed', () => {
    const outPath = join(TMP, 'report.json');
    generateJsonReport(makeReport(2, 1), outPath);
    const parsed = JSON.parse(readFileSync(outPath, 'utf-8')) as RunReport;
    expect(parsed.totalPassed).toBe(2);
    expect(parsed.totalFailed).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// generateHtmlReport
// ---------------------------------------------------------------------------

describe('generateHtmlReport', () => {
  it('writes an HTML file', () => {
    const outPath = join(TMP, 'report.html');
    generateHtmlReport(makeReport(1, 0), outPath);
    expect(existsSync(outPath)).toBe(true);
    const content = readFileSync(outPath, 'utf-8');
    expect(content).toContain('<!DOCTYPE html>');
  });

  it('includes run ID in the report', () => {
    const outPath = join(TMP, 'report.html');
    generateHtmlReport(makeReport(1, 0), outPath);
    const content = readFileSync(outPath, 'utf-8');
    expect(content).toContain('abc12345');
  });

  it('includes passed/failed counts', () => {
    const outPath = join(TMP, 'report.html');
    generateHtmlReport(makeReport(3, 2), outPath);
    const content = readFileSync(outPath, 'utf-8');
    expect(content).toContain('>3<');
    expect(content).toContain('>2<');
  });

  it('includes anomaly when report has failures', () => {
    const outPath = join(TMP, 'report.html');
    generateHtmlReport(makeReport(0, 1), outPath);
    const content = readFileSync(outPath, 'utf-8');
    expect(content).toContain('Button missing');
  });

  it('includes device name in report', () => {
    const outPath = join(TMP, 'report.html');
    generateHtmlReport(makeReport(1, 0), outPath);
    const content = readFileSync(outPath, 'utf-8');
    expect(content).toContain('Desktop Chrome');
  });
});
