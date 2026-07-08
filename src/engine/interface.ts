import type {
  DeviceProfile,
  NetworkProfile,
  A11yIssue,
  UISnapshot,
  PageSnapshot,
  AuthConfig,
  LoginOutcome,
  StepActOptions,
  DialogModifier,
} from '../types.js';

export interface IBrowserEngine {
  launch(
    device: DeviceProfile,
    network?: NetworkProfile,
    headless?: boolean,
    disableCors?: boolean,
    // Path to a Playwright storageState file to start the context authenticated
    // (a cached or explicit Session). Ignored if the file does not exist.
    storageStatePath?: string,
  ): Promise<void>;
  // Performs a scripted Login for the Credential. On success the outcome carries
  // the post-login landing URL and which signal confirmed it; on failure, rich
  // diagnostics for the report. `screenshotPath` — when provided, a screenshot is
  // captured on final failure and its path included in the diagnostics.
  // See engine/auth.ts.
  login(cred: AuthConfig, baseUrl?: string, screenshotPath?: string): Promise<LoginOutcome>;
  // Persists the current authenticated browser state (storageState) to `path`.
  saveSession(path: string): Promise<void>;
  // Action methods accept optional StepActOptions carrying per-step modifiers
  // (timeout / nth / within / tab / frame). Omitting opts reproduces prior behavior.
  navigate(url: string): Promise<void>;
  click(target: string, opts?: StepActOptions): Promise<void>;
  fill(target: string, value: string, opts?: StepActOptions): Promise<void>;
  hover(target: string, opts?: StepActOptions): Promise<void>;
  scroll(target?: string, opts?: StepActOptions): Promise<void>;
  select(target: string, value: string, opts?: StepActOptions): Promise<void>;
  waitFor(condition: string, opts?: StepActOptions): Promise<void>;
  press(key: string, opts?: StepActOptions): Promise<void>;
  check(target: string, opts?: StepActOptions): Promise<void>;
  uncheck(target: string, opts?: StepActOptions): Promise<void>;
  clear(target: string, opts?: StepActOptions): Promise<void>;
  doubleClick(target: string, opts?: StepActOptions): Promise<void>;
  rightClick(target: string, opts?: StepActOptions): Promise<void>;
  upload(target: string, files: string, opts?: StepActOptions): Promise<void>;
  focus(target: string, opts?: StepActOptions): Promise<void>;
  blur(target: string, opts?: StepActOptions): Promise<void>;
  reload(): Promise<void>;
  back(): Promise<void>;
  forward(): Promise<void>;
  resize(width: number, height: number): Promise<void>;
  // Arms a one-shot handler for the next native dialog (alert/confirm/prompt),
  // called immediately before the action expected to provoke it.
  armDialog(dialog: DialogModifier): void;
  screenshot(name?: string): Promise<Buffer>;
  screenshotForEval(): Promise<{ buffer: Buffer; mediaType: 'image/jpeg' }>;
  getPageSource(): Promise<string>;
  getPageUrl(): string;
  getAriaSnapshot(): Promise<UISnapshot>;
  getPageSnapshot(): Promise<PageSnapshot>;
  runA11yCheck(): Promise<A11yIssue[]>;
  // Deterministic assertion checks. All are read-only: they must not mutate the
  // page or invalidate the engine's snapshot cache, so an assert window can
  // interleave them with AI-evaluated asserts against one coherent snapshot.
  assertTextPresent(text: string, opts?: StepActOptions): Promise<boolean>;
  assertTextAbsent(text: string, withinMs: number, opts?: StepActOptions): Promise<boolean>;
  assertUrlContains(fragment: string, opts?: StepActOptions): Promise<boolean>;
  assertElementState(
    target: string,
    state: 'enabled' | 'disabled' | 'visible' | 'hidden',
    opts?: StepActOptions,
  ): Promise<boolean>;
  assertCount(target: string, n: number, opts?: StepActOptions): Promise<boolean>;
  close(): Promise<void>;
}
