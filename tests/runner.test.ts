import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { IBrowserEngine } from '../src/engine/interface.js';
import type { DeviceProfile, A11yIssue, UISnapshot, PageSnapshot } from '../src/types.js';

// ---------------------------------------------------------------------------
// DeviceMatchFilter logic (extracted from runner — test the unit in isolation)
// ---------------------------------------------------------------------------

function deviceMatchesFilter(deviceName: string, filters: string[]): boolean {
  return filters.some(
    (f) =>
      f.toLowerCase() === deviceName.toLowerCase() ||
      deviceName.toLowerCase().includes(f.toLowerCase()),
  );
}

describe('deviceMatchesFilter', () => {
  it('matches exact device name', () => {
    expect(deviceMatchesFilter('Desktop Chrome', ['Desktop Chrome'])).toBe(true);
  });

  it('matches case-insensitively', () => {
    expect(deviceMatchesFilter('iPhone 14 Pro', ['iphone 14 pro'])).toBe(true);
  });

  it('matches partial device name', () => {
    expect(deviceMatchesFilter('iPhone 14 Pro', ['mobile'])).toBe(false);
    expect(deviceMatchesFilter('iPhone 14 Pro', ['iphone'])).toBe(true);
  });

  it('returns false when no filter matches', () => {
    expect(deviceMatchesFilter('Desktop Chrome', ['mobile', 'tablet'])).toBe(false);
  });

  it('returns true when at least one filter matches', () => {
    expect(deviceMatchesFilter('iPad Air', ['desktop', 'ipad'])).toBe(true);
  });

  it('returns false for empty filters array', () => {
    expect(deviceMatchesFilter('Desktop Chrome', [])).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// MockBrowserEngine — verify the IBrowserEngine contract is testable
// ---------------------------------------------------------------------------

class MockBrowserEngine implements IBrowserEngine {
  public calls: string[] = [];

  private url = '';

  launch(_device: DeviceProfile): Promise<void> {
    this.calls.push('launch');
    return Promise.resolve();
  }

  navigate(url: string): Promise<void> {
    this.url = url;
    this.calls.push(`navigate:${url}`);
    return Promise.resolve();
  }

  click(target: string): Promise<void> {
    this.calls.push(`click:${target}`);
    return Promise.resolve();
  }

  fill(target: string, value: string): Promise<void> {
    this.calls.push(`fill:${target}=${value}`);
    return Promise.resolve();
  }

  hover(target: string): Promise<void> {
    this.calls.push(`hover:${target}`);
    return Promise.resolve();
  }

  scroll(target?: string): Promise<void> {
    this.calls.push(`scroll:${target ?? ''}`);
    return Promise.resolve();
  }

  select(target: string, value: string): Promise<void> {
    this.calls.push(`select:${target}=${value}`);
    return Promise.resolve();
  }

  waitFor(condition: string): Promise<void> {
    this.calls.push(`wait:${condition}`);
    return Promise.resolve();
  }

  press(key: string): Promise<void> {
    this.calls.push(`press:${key}`);
    return Promise.resolve();
  }

  screenshot(): Promise<Buffer> {
    this.calls.push('screenshot');
    return Promise.resolve(Buffer.from('fake-png'));
  }

  screenshotForEval(): Promise<{ buffer: Buffer; mediaType: 'image/jpeg' }> {
    this.calls.push('screenshotForEval');
    return Promise.resolve({ buffer: Buffer.from('fake-jpeg'), mediaType: 'image/jpeg' });
  }

  getPageSource(): Promise<string> {
    return Promise.resolve('<html></html>');
  }

  getPageUrl(): string {
    return this.url;
  }

  getAriaSnapshot(): Promise<UISnapshot> {
    return Promise.resolve({ url: this.url, title: 'Test', ariaTree: '- generic "body"' });
  }

  getPageSnapshot(): Promise<PageSnapshot> {
    return Promise.resolve({
      url: this.url,
      title: 'Test',
      ariaTree: '- generic "body"',
      elements: [],
      truncated: false,
    });
  }

  runA11yCheck(): Promise<A11yIssue[]> {
    return Promise.resolve([]);
  }

  close(): Promise<void> {
    this.calls.push('close');
    return Promise.resolve();
  }
}

describe('MockBrowserEngine satisfies IBrowserEngine', () => {
  let engine: MockBrowserEngine;

  beforeEach(() => {
    engine = new MockBrowserEngine();
  });

  it('records navigate call', async () => {
    await engine.navigate('https://example.com');
    expect(engine.calls).toContain('navigate:https://example.com');
    expect(engine.getPageUrl()).toBe('https://example.com');
  });

  it('records click call', async () => {
    await engine.click('Submit');
    expect(engine.calls).toContain('click:Submit');
  });

  it('records fill call', async () => {
    await engine.fill('email', 'a@b.com');
    expect(engine.calls).toContain('fill:email=a@b.com');
  });

  it('screenshot returns a buffer', async () => {
    const buf = await engine.screenshot();
    expect(Buffer.isBuffer(buf)).toBe(true);
  });

  it('runA11yCheck returns empty array by default', async () => {
    const issues = await engine.runA11yCheck();
    expect(issues).toEqual([]);
  });
});
