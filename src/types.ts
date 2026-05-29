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

export interface GlobalConfig {
  base_url?: string;
  auth?: AuthConfig;
  network?: NetworkProfile;
  tags?: string[];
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

export interface UISnapshot {
  url: string;
  title: string;
  ariaTree: string;
}

export interface ElementRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// One curated interactive/landmark node distilled from the live DOM.
// Optional fields are omitted when absent to keep the prompt serialization compact.
export interface SnapshotElement {
  ref: number; // stable index within this snapshot, for prompt referencing
  tag: string; // lowercased tagName, e.g. "button", "input", "a"
  role?: string; // explicit role attribute when present
  type?: string; // input[type] / button[type]
  text?: string; // trimmed visible text/label, truncated
  id?: string;
  testId?: string; // first of data-testid / data-test / data-cy / data-qa / data-e2e
  name?: string; // name attr (form fields)
  cls?: string; // class attribute, truncated
  placeholder?: string;
  ariaLabel?: string;
  href?: string; // truncated
  value?: string; // current form-field value (truncated; masked for password)
  checked?: boolean; // checkbox / radio state
  disabled?: boolean;
  visible: boolean; // non-zero box, not hidden, within (extended) viewport
  rect?: ElementRect; // rounded ints; omitted when not visible
}

// Enriched page snapshot: the ARIA tree plus a compact curated DOM element layer.
// The element layer carries selectors (id/class/data-*), form values, and
// visibility/disabled/checked state that the ARIA tree alone does not expose.
export interface PageSnapshot {
  url: string;
  title: string;
  ariaTree: string;
  elements: SnapshotElement[];
  truncated: boolean; // true if the node cap was hit and the element list is partial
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

export interface CLIOptions {
  engine: Engine;
  devices: string;
  device?: string;
  output: string;
  format: ReportFormat;
  watch: boolean;
  record: boolean;
  notify?: string;
  baseline?: string;
  network?: NetworkProfile;
  generate?: string;
  env?: string;
  route?: string;
  tag?: string;
  abUrl?: string;
  headless: boolean;
  disableCors: boolean;
  visual: boolean;
  heal: boolean;
  healConfirm: boolean;
}
