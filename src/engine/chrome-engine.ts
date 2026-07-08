import type { IBrowserEngine } from './interface.js';
import type {
  DeviceProfile,
  NetworkProfile,
  A11yIssue,
  UISnapshot,
  PageSnapshot,
  AuthConfig,
  LoginOutcome,
} from '../types.js';

const NOT_LAUNCHED =
  'ChromeEngine requires the Claude Code native Chrome integration. Run: claude --chrome qa-runner --engine=chrome <tests.qa.md>';

/**
 * Chrome engine stub — wraps Claude's native `--chrome` integration.
 * Methods return rejected promises so they satisfy the interface without
 * triggering `@typescript-eslint/require-await` on empty async bodies.
 */
export class ChromeEngine implements IBrowserEngine {
  private currentUrl = '';

  launch(
    _device: DeviceProfile,
    _network?: NetworkProfile,
    _headless?: boolean,
    _disableCors?: boolean,
    _storageStatePath?: string,
  ): Promise<void> {
    return Promise.reject(new Error(NOT_LAUNCHED));
  }

  login(_cred: AuthConfig, _baseUrl?: string, _screenshotPath?: string): Promise<LoginOutcome> {
    return Promise.reject(new Error('ChromeEngine.login: not supported — use --engine playwright'));
  }

  saveSession(_path: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.saveSession: not supported'));
  }

  navigate(url: string): Promise<void> {
    this.currentUrl = url;
    return Promise.reject(new Error('ChromeEngine.navigate: engine not launched'));
  }

  click(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.click: engine not launched'));
  }

  fill(_target: string, _value: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.fill: engine not launched'));
  }

  hover(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.hover: engine not launched'));
  }

  scroll(_target?: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.scroll: engine not launched'));
  }

  select(_target: string, _value: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.select: engine not launched'));
  }

  waitFor(_condition: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.waitFor: engine not launched'));
  }

  press(_key: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.press: engine not launched'));
  }

  check(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.check: engine not launched'));
  }

  uncheck(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.uncheck: engine not launched'));
  }

  clear(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.clear: engine not launched'));
  }

  doubleClick(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.doubleClick: engine not launched'));
  }

  rightClick(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.rightClick: engine not launched'));
  }

  upload(_target: string, _files: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.upload: engine not launched'));
  }

  focus(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.focus: engine not launched'));
  }

  blur(_target: string): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.blur: engine not launched'));
  }

  reload(): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.reload: engine not launched'));
  }

  back(): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.back: engine not launched'));
  }

  forward(): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.forward: engine not launched'));
  }

  resize(_width: number, _height: number): Promise<void> {
    return Promise.reject(new Error('ChromeEngine.resize: engine not launched'));
  }

  armDialog(): void {
    // No-op: ChromeEngine is a stub; dialog handling is a Playwright concern.
  }

  screenshot(): Promise<Buffer> {
    return Promise.reject(new Error('ChromeEngine.screenshot: engine not launched'));
  }

  screenshotForEval(): Promise<{ buffer: Buffer; mediaType: 'image/jpeg' }> {
    return Promise.reject(new Error('ChromeEngine.screenshotForEval: engine not launched'));
  }

  getPageSource(): Promise<string> {
    return Promise.reject(new Error('ChromeEngine.getPageSource: engine not launched'));
  }

  getPageUrl(): string {
    return this.currentUrl;
  }

  getAriaSnapshot(): Promise<UISnapshot> {
    return Promise.reject(new Error('ChromeEngine.getAriaSnapshot: engine not launched'));
  }

  getPageSnapshot(): Promise<PageSnapshot> {
    return Promise.reject(new Error('ChromeEngine.getPageSnapshot: engine not launched'));
  }

  runA11yCheck(): Promise<A11yIssue[]> {
    return Promise.reject(new Error('ChromeEngine.runA11yCheck: engine not launched'));
  }

  assertTextPresent(_text: string): Promise<boolean> {
    return Promise.reject(new Error('ChromeEngine.assertTextPresent: engine not launched'));
  }

  assertTextAbsent(_text: string, _withinMs: number): Promise<boolean> {
    return Promise.reject(new Error('ChromeEngine.assertTextAbsent: engine not launched'));
  }

  assertUrlContains(_fragment: string): Promise<boolean> {
    return Promise.reject(new Error('ChromeEngine.assertUrlContains: engine not launched'));
  }

  assertElementState(
    _target: string,
    _state: 'enabled' | 'disabled' | 'visible' | 'hidden',
  ): Promise<boolean> {
    return Promise.reject(new Error('ChromeEngine.assertElementState: engine not launched'));
  }

  assertCount(_target: string, _n: number): Promise<boolean> {
    return Promise.reject(new Error('ChromeEngine.assertCount: engine not launched'));
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}
