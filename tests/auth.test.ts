import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'fs';
import { pathToFileURL } from 'url';
import { tmpdir } from 'os';
import { join } from 'path';
import { chromium } from 'playwright-core';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { performLogin, performLoginWithRetry } from '../src/engine/auth.js';
import type { AuthConfig } from '../src/types.js';

function fixtureUrl(name: string): string {
  return pathToFileURL(join(process.cwd(), 'tests/fixtures', name)).href;
}

const SIMPLE_URL = fixtureUrl('login-simple.html');
const EMAIL_FIRST_URL = fixtureUrl('login-email-first.html');
const SLOW_RENDER_URL = fixtureUrl('login-slow-render.html');
const ERROR_URL = fixtureUrl('login-error.html');
const SPA_URL = fixtureUrl('login-spa.html');
const SUCCESS_URL = fixtureUrl('login-success.html');

const CRED_BASE: AuthConfig = {
  username: 'user@example.com',
  password: 'correct',
};

// Real Playwright against static login-page fixtures — covers the scripted-login
// flows: single form, email-first, slow SPA render, in-place SPA auth, and the
// failure diagnostics. file:// fixtures can't set cookies, so completion relies
// on URL departure / successSelector / form-gone, which is what's under test.
describe('performLogin — scripted login flows', () => {
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  }, 60000);

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    context = await browser.newContext();
    page = await context.newPage();
  });

  afterEach(async () => {
    await context.close();
  });

  it('logs in through a single email+password form (URL departure)', async () => {
    const outcome = await performLogin(page, { ...CRED_BASE, loginUrl: SIMPLE_URL });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.landingUrl).toContain('login-success.html');
      expect(outcome.signal).toBe('url-departure');
    }
  }, 30000);

  it('drives an email-first flow: username, continue, then the revealed password step', async () => {
    const outcome = await performLogin(page, { ...CRED_BASE, loginUrl: EMAIL_FIRST_URL });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.landingUrl).toContain('login-success.html');
  }, 30000);

  it('does NOT misread a slow-rendering login form as already authenticated', async () => {
    // Regression: the old "no password field visible => logged in" shortcut
    // returned success here without ever logging in.
    const outcome = await performLogin(page, { ...CRED_BASE, loginUrl: SLOW_RENDER_URL });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.landingUrl).toContain('login-success.html');
  }, 30000);

  it('completes SPA in-place auth via successSelector without a URL change', async () => {
    const outcome = await performLogin(page, {
      ...CRED_BASE,
      loginUrl: SPA_URL,
      successSelector: '#dashboard',
      loginTimeout: 8000,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.landingUrl).toContain('login-spa.html');
  }, 30000);

  it('fails loudly when the login page has no form and no corroboration', async () => {
    const outcome = await performLogin(page, { ...CRED_BASE, loginUrl: SUCCESS_URL });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.diagnostics.message).toContain('no login form found');
  }, 30000);

  it('skips login entirely when the validationUrl sticks (valid session)', async () => {
    const outcome = await performLogin(page, {
      ...CRED_BASE,
      loginUrl: SIMPLE_URL,
      validationUrl: SUCCESS_URL,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.signal).toBe('validated-session');
  }, 30000);

  it('reports the on-page error message when credentials are rejected', async () => {
    const outcome = await performLogin(page, {
      ...CRED_BASE,
      password: 'wrong',
      loginUrl: ERROR_URL,
      loginTimeout: 2500,
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.diagnostics.visibleErrorText).toContain('Invalid email or password');
      expect(outcome.diagnostics.finalUrl).toContain('login-error.html');
      expect(outcome.diagnostics.timedOutSignals).toContain('url-departure');
    }
  }, 30000);

  it('performLoginWithRetry attaches attempts and a final-failure screenshot', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-auth-'));
    const shot = join(dir, 'auth-failure.png');
    const outcome = await performLoginWithRetry(
      page,
      { ...CRED_BASE, password: 'wrong', loginUrl: ERROR_URL, loginTimeout: 2000, loginRetries: 1 },
      undefined,
      shot,
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.diagnostics.attempts).toBe(1);
      expect(outcome.diagnostics.screenshotPath).toBe(shot);
      expect(existsSync(shot)).toBe(true);
    }
    rmSync(dir, { recursive: true, force: true });
  }, 30000);
});
