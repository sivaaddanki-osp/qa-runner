import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ClaudeRunner } from '../src/orchestrator/claude-runner.js';
import { authErrorFrom } from '../src/runner.js';
import { parseStep } from '../src/parser/md-parser.js';
import { MockEngine } from './helpers/mock-engine.js';
import type { DeviceProfile, TestCase, TestStep } from '../src/types.js';

const DEVICE: DeviceProfile = {
  name: 'test',
  viewport: { width: 1280, height: 800 },
  isMobile: false,
  hasTouch: false,
};

function steps(lines: string[]): TestStep[] {
  return lines.map((l) => parseStep(l));
}

function makeTest(lines: string[]): TestCase {
  return { name: 'T', priority: 'medium', tags: [], devices: [], steps: steps(lines), group: '' };
}

let dir: string;
let runner: ClaudeRunner;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'qa-runner-test-'));
  // visualMode=false, healEnabled=false → action-only steps stay off the AI path.
  runner = new ClaudeRunner(dir, false, false);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('runTest — verdict and stop behaviour', () => {
  it('a normal failure stops the test (later steps do not run)', async () => {
    const engine = new MockEngine(['FAIL']);
    const result = await runner.runTest(
      makeTest(['- Click: A', '- Click: FAIL', '- Click: B']),
      engine,
      DEVICE,
      '',
    );
    expect(result.status).toBe('fail');
    expect(engine.calls).toEqual(['click:A', 'click:FAIL']);
  });

  it('a soft failure continues but still fails the test', async () => {
    const engine = new MockEngine(['FAIL']);
    const result = await runner.runTest(
      makeTest(['- Click: FAIL [soft]', '- Click: B']),
      engine,
      DEVICE,
      '',
    );
    expect(result.status).toBe('fail');
    expect(engine.calls).toEqual(['click:FAIL', 'click:B']);
  });

  it('an optional failure continues and does NOT fail the test', async () => {
    const engine = new MockEngine(['FAIL']);
    const result = await runner.runTest(
      makeTest(['- Click: FAIL [optional]', '- Click: B']),
      engine,
      DEVICE,
      '',
    );
    expect(result.status).toBe('pass');
    expect(engine.calls).toEqual(['click:FAIL', 'click:B']);
  });
});

describe('runTest — setup / teardown', () => {
  it('runs setup before the body and teardown after, even when the body fails', async () => {
    const engine = new MockEngine(['FAIL']);
    const result = await runner.runTest(
      makeTest(['- Click: FAIL']),
      engine,
      DEVICE,
      '',
      undefined,
      undefined,
      { setup: steps(['- Navigate to /']), teardown: steps(['- Click: cleanup']) },
    );
    expect(result.status).toBe('fail');
    expect(engine.calls).toEqual(['navigate:/', 'click:FAIL', 'click:cleanup']);
    expect(result.steps.find((s) => s.step.target === 'cleanup')?.phase).toBe('teardown');
  });

  it('a setup failure skips the body but still runs teardown', async () => {
    const engine = new MockEngine(['SETUPFAIL']);
    const result = await runner.runTest(
      makeTest(['- Click: body']),
      engine,
      DEVICE,
      '',
      undefined,
      undefined,
      { setup: steps(['- Click: SETUPFAIL']), teardown: steps(['- Click: cleanup']) },
    );
    expect(result.status).toBe('fail');
    expect(engine.calls).toEqual(['click:SETUPFAIL', 'click:cleanup']);
    expect(engine.calls).not.toContain('click:body');
  });

  it('a teardown failure is recorded but does not fail an otherwise-passing test', async () => {
    const engine = new MockEngine(['TDFAIL']);
    const result = await runner.runTest(
      makeTest(['- Click: body']),
      engine,
      DEVICE,
      '',
      undefined,
      undefined,
      { teardown: steps(['- Click: TDFAIL', '- Click: more-cleanup']) },
    );
    expect(result.status).toBe('pass');
    // Teardown is best-effort: the failure does not halt the remaining cleanup step.
    expect(engine.calls).toEqual(['click:body', 'click:TDFAIL', 'click:more-cleanup']);
  });
});

describe('login failure — report threading', () => {
  it('authErrorFrom carries the full login diagnostics into the suite AuthError', () => {
    const err = authErrorFrom({
      message: 'login rejected: error message shown on login page',
      finalUrl: 'https://app.example.com/auth-login',
      pageTitle: 'Sign in',
      visibleErrorText: 'Invalid email or password.',
      timedOutSignals: ['url-departure'],
      attempts: 3,
      screenshotPath: '/tmp/auth-failure.png',
    });
    expect(err.message).toBe(
      'Login failed after 3 attempt(s): login rejected: error message shown on login page',
    );
    expect(err.finalUrl).toBe('https://app.example.com/auth-login');
    expect(err.pageTitle).toBe('Sign in');
    expect(err.errorText).toBe('Invalid email or password.');
    expect(err.timedOutSignals).toEqual(['url-departure']);
    expect(err.screenshotPath).toBe('/tmp/auth-failure.png');
  });

  it('MockEngine failLogin returns a failed outcome with the given diagnostics', async () => {
    const engine = new MockEngine([], { message: 'no login form found' });
    const outcome = await engine.login({ username: 'u' });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.diagnostics.message).toBe('no login form found');
  });
});

describe('runTest — modifier and verb threading', () => {
  it('arms a dialog handler immediately before the triggering action', async () => {
    const engine = new MockEngine();
    await runner.runTest(makeTest(['- Click: Delete [dialog=accept]']), engine, DEVICE, '');
    expect(engine.calls).toEqual(['armDialog', 'click:Delete']);
  });

  it('executes the new verbs', async () => {
    const engine = new MockEngine();
    await runner.runTest(
      makeTest(['- Check: Remember me', '- Reload', '- Resize to 1024x768']),
      engine,
      DEVICE,
      '',
    );
    expect(engine.calls).toEqual(['check:Remember me', 'reload', 'resize']);
  });
});
