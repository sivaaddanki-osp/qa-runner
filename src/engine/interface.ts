import type {
  DeviceProfile,
  NetworkProfile,
  A11yIssue,
  UISnapshot,
  PageSnapshot,
  AuthConfig,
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
  // Performs a scripted Login for the Credential, returning true if authenticated
  // afterward (or already authenticated via a loaded Session). See engine/auth.ts.
  login(cred: AuthConfig, baseUrl?: string): Promise<boolean>;
  // Persists the current authenticated browser state (storageState) to `path`.
  saveSession(path: string): Promise<void>;
  navigate(url: string): Promise<void>;
  click(target: string): Promise<void>;
  fill(target: string, value: string): Promise<void>;
  hover(target: string): Promise<void>;
  scroll(target?: string): Promise<void>;
  select(target: string, value: string): Promise<void>;
  waitFor(condition: string): Promise<void>;
  press(key: string): Promise<void>;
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
  assertTextPresent(text: string): Promise<boolean>;
  assertTextAbsent(text: string, withinMs: number): Promise<boolean>;
  assertUrlContains(fragment: string): Promise<boolean>;
  assertElementState(
    target: string,
    state: 'enabled' | 'disabled' | 'visible' | 'hidden',
  ): Promise<boolean>;
  assertCount(target: string, n: number): Promise<boolean>;
  close(): Promise<void>;
}
