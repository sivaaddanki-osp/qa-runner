import type { ProviderId } from './ai/types.js';

export type Engine = 'playwright' | 'chrome';
export type { ProviderId };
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
  | 'check'
  | 'uncheck'
  | 'clear'
  | 'double-click'
  | 'right-click'
  | 'upload'
  | 'reload'
  | 'back'
  | 'forward'
  | 'focus'
  | 'blur'
  | 'resize'
  | 'accept-dialog'
  | 'dismiss-dialog'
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
  // Explicit Playwright storageState file (cookies + localStorage) to reuse instead
  // of a scripted login — the escape hatch for SSO/OTP/multi-step flows. When set,
  // qa-runner skips scripted login and loads this session as-is.
  sessionFile?: string;
  // CSS selector that is only visible in the authenticated app (e.g. "#dashboard", "[data-testid='user-avatar']").
  // When set, post-submit detection waits for this selector before falling back to networkidle.
  successSelector?: string;
  // A protected URL to hit before attempting UI login. If the browser lands there without
  // being redirected, the loaded session is still valid and UI login is skipped entirely.
  validationUrl?: string;
  // Bearer token / JWT to inject directly into the browser context — skips UI login entirely.
  // Injected as: localStorage[tokenKey], Authorization header, and optionally a cookie (tokenDomain required).
  accessToken?: string;
  // localStorage key and cookie name used for token injection. Default: 'authToken'.
  tokenKey?: string;
  // Domain for cookie injection (e.g. 'app.example.com'). Required to set a cookie; omit if not needed.
  tokenDomain?: string;
  // Number of scripted login attempts before giving up (default: 3). Each retry waits 2s/4s/8s.
  loginRetries?: number;
  // Per-attempt timeout for post-submit completion detection in ms (default: 25000).
  loginTimeout?: number;
}

// Which concurrent completion signal confirmed a scripted login (see performLogin).
export type LoginSignalKind =
  | 'url-departure'
  | 'success-selector'
  | 'form-gone'
  | 'storage-mutation'
  | 'validated-session'
  | 'token-injection'
  | 'manual-capture';

// Everything captured when a scripted login finally fails, threaded into the
// suite-skip entry of the HTML report so the failure is diagnosable.
export interface LoginDiagnostics {
  message: string;
  finalUrl?: string;
  pageTitle?: string;
  // First visible error-ish text on the page ([role=alert], [class*=error]), capped.
  visibleErrorText?: string;
  // Race arms that never fired within the completion budget.
  timedOutSignals?: string[];
  attempts?: number;
  screenshotPath?: string;
}

export type LoginOutcome =
  | { ok: true; landingUrl: string; signal: LoginSignalKind }
  | { ok: false; diagnostics: LoginDiagnostics };

// Sidecar persisted next to a cached Session (.qa-output/sessions/<id>.meta.json).
// `landingUrl` is the learned post-login URL, used as an automatic validationUrl
// on later runs so a seeded session is validated in one navigation.
export interface SessionMeta {
  version: 1;
  credentialId: string;
  loginUrl?: string;
  landingUrl: string;
  lastLoginAt: string;
  lastLoginDurationMs: number;
  signal: LoginSignalKind;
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

// How a native browser dialog (alert/confirm/prompt) provoked by a step should be
// handled. `promptText` is the value typed into a prompt() when accepting.
export interface DialogModifier {
  action: 'accept' | 'dismiss';
  promptText?: string;
}

// The `[key=value, flag, ...]` suffix parsed off a step line. The suffix is stripped
// from `TestStep.raw` so the assertion classifier keys on the clean assertion text
// (a `[soft]`-suffixed assert shares a classification with its bare form).
export interface StepModifiers {
  timeoutMs?: number; // timeout=Ns|Nms, normalized to ms
  nth?: number; // 1-based as authored; the engine applies .nth(n-1)
  within?: string; // container scope; resolved at act time
  soft?: boolean; // assertion fails the test but execution continues
  optional?: boolean; // step failure is not counted against the test
  dialog?: DialogModifier; // arm a one-shot dialog handler before the action
  tab?: number; // 1-based page index in the browser context
  frame?: string; // iframe name / url / title fragment
}

// The subset of modifiers the browser engine needs to resolve and act on an element.
// Primitives only (no Playwright types) so IBrowserEngine stays engine-agnostic; the
// engine resolves `tab`/`frame` to a concrete Page/Frame internally.
export interface StepActOptions {
  timeoutMs?: number;
  nth?: number;
  within?: string;
  tab?: number;
  frame?: string;
}

export interface TestStep {
  raw: string;
  type: StepType;
  target?: string;
  value?: string;
  screenshotName?: string;
  modifiers?: StepModifiers;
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
  group?: string;
}

export interface TestSuite {
  name: string;
  group: string;
  filePath: string;
  config: SuiteConfig;
  tests: TestCase[];
  // Steps run before/after EACH test in the suite (## Setup / ## Teardown blocks).
  setup?: TestStep[];
  teardown?: TestStep[];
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

// How a single assert step was categorized by the parse-time classifier.
// Mechanical classes resolve deterministically in the browser engine;
// 'semantic' and 'visual' always go to Claude.
export type AssertClass =
  | 'text-present'
  | 'text-absent'
  | 'url-contains'
  | 'element-state'
  | 'count'
  | 'semantic'
  | 'visual';

export interface ClassifiedAssert {
  raw: string; // unexpanded step.raw — the cache/lookup key
  class: AssertClass;
  params: Record<string, string>; // extracted args, e.g. { text: 'Welcome' }; may contain ${VAR}
  confidence: number; // 0..1
}

// Per-step wall-clock breakdown. `apiMs` is the Claude call's own resolve time,
// not the overlapped background duration recorded in StepResult.duration.
export interface StepPhases {
  actionMs?: number;
  snapshotMs?: number;
  apiMs?: number;
  detMs?: number;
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
  phases?: StepPhases;
  resolvedBy?: 'det' | 'ai';
  assertClass?: AssertClass;
  // Deterministic verdict is final: when Claude's second opinion disagrees with a
  // det-fail, the step stays failed and is flagged for human review instead.
  needsReview?: boolean;
  secondOpinion?: string;
  // A soft/optional fail is shown red at the step level but excluded from the test
  // verdict (soft: collect-and-continue; optional: best-effort, never counted).
  soft?: boolean;
  optional?: boolean;
  // Which lifecycle phase produced this step. Teardown steps never affect the verdict.
  phase?: 'setup' | 'test' | 'teardown';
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

export interface AuthError {
  message: string;
  screenshotPath?: string;
  finalUrl?: string;
  pageTitle?: string;
  errorText?: string;
  timedOutSignals?: string[];
}

export interface SuiteResult {
  suite: TestSuite;
  results: TestResult[];
  regressionDiffs: RegressionDiff[];
  passed: number;
  failed: number;
  skipped: number;
  duration: number;
  // Present when the pre-flight Login failed — distinct from individual test failures.
  authError?: AuthError;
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
  stats?: RunStats;
}

// Run-level telemetry, written to .qa-output/<runId>/stats.json.
// Keys are snake_case to match the documented shape in docs/PERF-ROADMAP.md
// (precedent: SuiteConfig.base_url).
export interface RunStats {
  runId: string;
  duration_ms: number;
  claude: {
    calls: number;
    cache_read_tokens: number;
    cache_creation_tokens: number;
    input_tokens: number;
    output_tokens: number;
    by_tier: { haiku: number; sonnet: number };
  };
  asserts: {
    total: number;
    resolved_deterministic: number;
    resolved_ai: number;
    escalated_after_det_fail: number;
    det_mismatch: number;
  };
  browser: {
    launches: number;
    contexts_created: number;
    avg_context_setup_ms: number;
  };
  classifier: {
    cache_hits: number;
    cache_misses: number;
    classify_ms: number;
  };
}

export interface CLIOptions {
  engine: Engine;
  provider?: ProviderId;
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
  group?: string;
  tag?: string;
  abUrl?: string;
  headless: boolean;
  disableCors: boolean;
  visual: boolean;
  heal: boolean;
  healConfirm: boolean;
  strictSemantic: boolean;
}
