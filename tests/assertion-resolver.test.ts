import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  routeAssert,
  resolveDeterministic,
  UnresolvableAssertError,
} from '../src/orchestrator/assertion-resolver.js';
import type { IBrowserEngine } from '../src/engine/interface.js';
import type { ClassifiedAssert } from '../src/types.js';

function classified(overrides: Partial<ClassifiedAssert>): ClassifiedAssert {
  return {
    raw: 'Assert: something',
    class: 'text-present',
    params: { text: 'Welcome' },
    confidence: 0.95,
    ...overrides,
  };
}

function mockEngine(): IBrowserEngine {
  const reject = (): Promise<never> => Promise.reject(new Error('not implemented'));
  return {
    launch: reject,
    navigate: reject,
    click: reject,
    fill: reject,
    hover: reject,
    scroll: reject,
    select: reject,
    waitFor: reject,
    press: reject,
    screenshot: reject,
    screenshotForEval: reject,
    getPageSource: reject,
    getPageUrl: () => '',
    getAriaSnapshot: reject,
    getPageSnapshot: reject,
    runA11yCheck: reject,
    assertTextPresent: vi.fn().mockResolvedValue(true),
    assertTextAbsent: vi.fn().mockResolvedValue(true),
    assertUrlContains: vi.fn().mockResolvedValue(true),
    assertElementState: vi.fn().mockResolvedValue(true),
    assertCount: vi.fn().mockResolvedValue(true),
    close: () => Promise.resolve(),
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('routeAssert', () => {
  it('routes unclassified asserts to the AI evaluator', () => {
    expect(routeAssert(undefined, false)).toEqual({ resolvable: false, reason: 'unclassified' });
  });

  it('routes semantic and visual classes to the AI evaluator regardless of confidence', () => {
    expect(routeAssert(classified({ class: 'semantic', confidence: 1 }), false).resolvable).toBe(
      false,
    );
    expect(routeAssert(classified({ class: 'visual', confidence: 1 }), false).resolvable).toBe(
      false,
    );
  });

  it('accepts mechanical classes at or above the 0.7 threshold', () => {
    expect(routeAssert(classified({ confidence: 0.7 }), false).resolvable).toBe(true);
    expect(routeAssert(classified({ confidence: 0.69 }), false)).toEqual({
      resolvable: false,
      reason: 'low-confidence',
    });
  });

  it('raises the bar to 0.9 under --strict-semantic', () => {
    expect(routeAssert(classified({ confidence: 0.85 }), true)).toEqual({
      resolvable: false,
      reason: 'low-confidence',
    });
    expect(routeAssert(classified({ confidence: 0.9 }), true).resolvable).toBe(true);
  });
});

describe('resolveDeterministic', () => {
  it('dispatches text-present to the engine', async () => {
    const engine = mockEngine();
    await resolveDeterministic(classified({}), engine);
    expect(engine.assertTextPresent).toHaveBeenCalledWith('Welcome');
  });

  it('dispatches text-absent with a settle window', async () => {
    const engine = mockEngine();
    await resolveDeterministic(
      classified({ class: 'text-absent', params: { text: 'Error' } }),
      engine,
    );
    expect(engine.assertTextAbsent).toHaveBeenCalledWith('Error', expect.any(Number));
  });

  it('dispatches url-contains', async () => {
    const engine = mockEngine();
    await resolveDeterministic(
      classified({ class: 'url-contains', params: { fragment: '/dashboard' } }),
      engine,
    );
    expect(engine.assertUrlContains).toHaveBeenCalledWith('/dashboard');
  });

  it('dispatches element-state with a normalized state', async () => {
    const engine = mockEngine();
    await resolveDeterministic(
      classified({ class: 'element-state', params: { target: 'Submit', state: 'Enabled' } }),
      engine,
    );
    expect(engine.assertElementState).toHaveBeenCalledWith('Submit', 'enabled');
  });

  it('dispatches count with a parsed integer', async () => {
    const engine = mockEngine();
    await resolveDeterministic(
      classified({ class: 'count', params: { target: 'result rows', n: '3' } }),
      engine,
    );
    expect(engine.assertCount).toHaveBeenCalledWith('result rows', 3);
  });

  it('expands ${VAR} in params at resolve time', async () => {
    vi.stubEnv('QA_GREETING', 'Hello Siva');
    const engine = mockEngine();
    await resolveDeterministic(classified({ params: { text: '${QA_GREETING}' } }), engine);
    expect(engine.assertTextPresent).toHaveBeenCalledWith('Hello Siva');
  });

  it('throws UnresolvableAssertError on missing params (caller demotes to AI)', async () => {
    const engine = mockEngine();
    await expect(resolveDeterministic(classified({ params: {} }), engine)).rejects.toThrow(
      UnresolvableAssertError,
    );
  });

  it('throws UnresolvableAssertError on an unknown element state', async () => {
    const engine = mockEngine();
    await expect(
      resolveDeterministic(
        classified({ class: 'element-state', params: { target: 'x', state: 'sparkly' } }),
        engine,
      ),
    ).rejects.toThrow(UnresolvableAssertError);
  });

  it('throws UnresolvableAssertError on a non-numeric count', async () => {
    const engine = mockEngine();
    await expect(
      resolveDeterministic(
        classified({ class: 'count', params: { target: 'rows', n: 'three' } }),
        engine,
      ),
    ).rejects.toThrow(UnresolvableAssertError);
  });

  it('throws UnresolvableAssertError for semantic class (no deterministic check)', async () => {
    const engine = mockEngine();
    await expect(
      resolveDeterministic(classified({ class: 'semantic', params: {} }), engine),
    ).rejects.toThrow(UnresolvableAssertError);
  });
});
