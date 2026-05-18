// Mirrors src/types.ts — keep in sync manually.
// No .js extensions — Next.js resolves these as TypeScript.

export type Engine = 'playwright' | 'chrome';
export type NetworkProfile = 'fast' | 'slow-3g' | 'offline';
export type Priority = 'low' | 'medium' | 'high' | 'critical';
export type ReportFormat = 'html' | 'json' | 'markdown';
export type StepType =
  | 'navigate'
  | 'click'
  | 'fill'
  | 'assert'
  | 'screenshot'
  | 'wait'
  | 'hover'
  | 'scroll'
  | 'select'
  | 'press'
  | 'unknown';

export type TestStatus = 'pass' | 'fail' | 'skip';
export type AnomalySeverity = 'low' | 'medium' | 'high';

export interface DeviceProfile {
  name: string;
  userAgent?: string;
  viewport: { width: number; height: number };
  isMobile: boolean;
  hasTouch: boolean;
  playwrightDevice?: string;
}

export interface AuthConfig {
  username?: string;
  password?: string;
  loginUrl?: string;
  cookieFile?: string;
}

export interface SuiteConfig {
  suite: string;
  base_url?: string;
  auth?: AuthConfig;
  network?: NetworkProfile;
  tags?: string[];
  devices?: string[];
  description?: string;
}

export interface TestStep {
  raw: string;
  type: StepType;
  target?: string;
  value?: string;
  screenshotName?: string;
}

export interface TestCase {
  name: string;
  priority: Priority;
  tags: string[];
  devices: string[];
  dependsOn?: string;
  sla?: string;
  network?: NetworkProfile;
  steps: TestStep[];
  route?: string;
}

export interface TestSuite {
  name: string;
  route: string;
  filePath: string;
  config: SuiteConfig;
  tests: TestCase[];
}

export interface StepResult {
  step: TestStep;
  status: TestStatus;
  screenshotPath?: string;
  screenshotBase64?: string;
  ariaSnapshot?: string;
  error?: string;
  duration: number;
  claudeExplanation?: string;
  healed?: boolean;
}

export interface TestResult {
  test: TestCase;
  device: DeviceProfile;
  status: TestStatus;
  steps: StepResult[];
  duration: number;
  anomalies: AnomalyReport[];
  a11yIssues?: A11yIssue[];
}

export interface AnomalyReport {
  screenshotPath: string;
  screenshotBase64: string;
  description: string;
  severity: AnomalySeverity;
  suggestedFix?: string;
  stepRaw: string;
}

export interface A11yIssue {
  id: string;
  impact: string;
  description: string;
  helpUrl: string;
  nodes: string[];
}

export interface RegressionDiff {
  screenshotName: string;
  baselinePath: string;
  currentPath: string;
  diffPath: string;
  diffPercent: number;
  diffPixels: number;
}

export interface SuiteResult {
  suite: TestSuite;
  results: TestResult[];
  regressionDiffs: RegressionDiff[];
  passed: number;
  failed: number;
  skipped: number;
  duration: number;
}

export interface RunReport {
  runId: string;
  timestamp: string;
  engine: Engine;
  devices: DeviceProfile[];
  suites: SuiteResult[];
  totalPassed: number;
  totalFailed: number;
  totalSkipped: number;
  duration: number;
  baselineDir?: string;
}

// ── SSE event types (web-only) ────────────────────────────────────────────────

export type SSEEvent =
  | { type: 'run_start'; runId: string; suiteCount: number; testCount: number }
  | { type: 'step_start'; runId: string; testName: string; stepRaw: string }
  | {
      type: 'claude_response';
      runId: string;
      testName: string;
      source: 'claude' | 'claude/snapshot';
      excerpt: string;
    }
  | { type: 'step_fail'; runId: string; testName: string; error: string }
  | {
      type: 'test_result';
      runId: string;
      testName: string;
      device: string;
      status: TestStatus;
      durationMs: number;
    }
  | {
      type: 'self_heal';
      runId: string;
      testName: string;
      originalStep: string;
      healedStep: string;
      explanation: string;
    }
  | {
      type: 'run_complete';
      runId: string;
      totalPassed: number;
      totalFailed: number;
      totalSkipped: number;
      durationMs: number;
    }
  | { type: 'test_start'; runId: string; testName: string; device: string }
  | { type: 'run_error'; runId: string; message: string }
  | { type: 'watch_trigger'; runId: string; changedFile: string }
  | { type: 'keepalive' }
  | { type: 'recorder_step'; sessionId: string; stepMarkdown: string }
  | { type: 'recorder_done'; sessionId: string; content: string }
  | {
      type: 'self_heal_proposed';
      runId: string;
      testName: string;
      original: string;
      healed: string;
      explanation: string;
    }
  | { type: 'live_screenshot'; runId: string; screenshotPath: string };

// ── Log line (web-only) ───────────────────────────────────────────────────────
export interface LogLine {
  ts: string;
  text: string;
}

// ── Run options (web-only) ────────────────────────────────────────────────────

export interface RunOptions {
  engine: Engine;
  devices: string;
  device?: string;
  headless: boolean;
  disableCors: boolean;
  visual: boolean;
  heal: boolean;
  watch: boolean;
  network?: NetworkProfile;
  tag?: string;
  route?: string;
  env?: string;
}
