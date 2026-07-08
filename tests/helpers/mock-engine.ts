import type { IBrowserEngine } from '../../src/engine/interface.js';
import type {
  A11yIssue,
  AuthConfig,
  LoginDiagnostics,
  LoginOutcome,
  PageSnapshot,
  UISnapshot,
} from '../../src/types.js';

// A scriptable IBrowserEngine for testing the runner's control flow without a browser.
// It records the ordered action calls and rejects any action whose target is in `failOn`,
// so tests can drive failures by step target. Screenshot/snapshot getters reject, which
// the runner's failure path swallows — keeping these tests off the AI provider entirely.
// `failLogin` makes login() return that failure so tests can drive the auth-skip path.
export class MockEngine implements IBrowserEngine {
  readonly calls: string[] = [];

  private readonly failOn: Set<string>;

  private readonly failLogin?: LoginDiagnostics;

  constructor(failOn: string[] = [], failLogin?: LoginDiagnostics) {
    this.failOn = new Set(failOn);
    this.failLogin = failLogin;
  }

  private act(verb: string, target?: string): Promise<void> {
    this.calls.push(target ? `${verb}:${target}` : verb);
    if (target !== undefined && this.failOn.has(target)) {
      return Promise.reject(new Error(`mock fail: ${target}`));
    }
    return Promise.resolve();
  }

  launch(): Promise<void> {
    return Promise.resolve();
  }

  login(_cred: AuthConfig): Promise<LoginOutcome> {
    this.calls.push('login');
    if (this.failLogin) {
      return Promise.resolve({ ok: false, diagnostics: this.failLogin });
    }
    return Promise.resolve({ ok: true, landingUrl: '', signal: 'form-gone' });
  }

  saveSession(): Promise<void> {
    return Promise.resolve();
  }

  navigate(url: string): Promise<void> {
    return this.act('navigate', url);
  }

  click(target: string): Promise<void> {
    return this.act('click', target);
  }

  fill(target: string): Promise<void> {
    return this.act('fill', target);
  }

  hover(target: string): Promise<void> {
    return this.act('hover', target);
  }

  scroll(target?: string): Promise<void> {
    return this.act('scroll', target);
  }

  select(target: string): Promise<void> {
    return this.act('select', target);
  }

  waitFor(condition: string): Promise<void> {
    return this.act('wait', condition);
  }

  press(key: string): Promise<void> {
    return this.act('press', key);
  }

  check(target: string): Promise<void> {
    return this.act('check', target);
  }

  uncheck(target: string): Promise<void> {
    return this.act('uncheck', target);
  }

  clear(target: string): Promise<void> {
    return this.act('clear', target);
  }

  doubleClick(target: string): Promise<void> {
    return this.act('double-click', target);
  }

  rightClick(target: string): Promise<void> {
    return this.act('right-click', target);
  }

  upload(target: string): Promise<void> {
    return this.act('upload', target);
  }

  focus(target: string): Promise<void> {
    return this.act('focus', target);
  }

  blur(target: string): Promise<void> {
    return this.act('blur', target);
  }

  reload(): Promise<void> {
    return this.act('reload');
  }

  back(): Promise<void> {
    return this.act('back');
  }

  forward(): Promise<void> {
    return this.act('forward');
  }

  resize(): Promise<void> {
    return this.act('resize');
  }

  armDialog(): void {
    this.calls.push('armDialog');
  }

  screenshot(): Promise<Buffer> {
    return Promise.reject(new Error('mock: no screenshot'));
  }

  screenshotForEval(): Promise<{ buffer: Buffer; mediaType: 'image/jpeg' }> {
    return Promise.reject(new Error('mock: no screenshot'));
  }

  getPageSource(): Promise<string> {
    return Promise.resolve('');
  }

  getPageUrl(): string {
    return '';
  }

  getAriaSnapshot(): Promise<UISnapshot> {
    return Promise.reject(new Error('mock: no snapshot'));
  }

  getPageSnapshot(): Promise<PageSnapshot> {
    return Promise.reject(new Error('mock: no snapshot'));
  }

  runA11yCheck(): Promise<A11yIssue[]> {
    return Promise.resolve([]);
  }

  assertTextPresent(): Promise<boolean> {
    return Promise.resolve(true);
  }

  assertTextAbsent(): Promise<boolean> {
    return Promise.resolve(true);
  }

  assertUrlContains(): Promise<boolean> {
    return Promise.resolve(true);
  }

  assertElementState(): Promise<boolean> {
    return Promise.resolve(true);
  }

  assertCount(): Promise<boolean> {
    return Promise.resolve(true);
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}
