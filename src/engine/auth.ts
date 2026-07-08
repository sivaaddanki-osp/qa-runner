import { createHash } from 'crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import type { Locator, Page } from 'playwright-core';
import type {
  AuthConfig,
  LoginDiagnostics,
  LoginOutcome,
  LoginSignalKind,
  SessionMeta,
} from '../types.js';

const SESSIONS_DIR = join('.qa-output', 'sessions');

// A stable id for a Credential's Session: same loginUrl+username → same cached
// session file, reused across Runs and shared by Suites with the same login.
export function sessionIdFor(cred: AuthConfig): string {
  const key = `${cred.loginUrl ?? ''}|${cred.username ?? ''}`;
  return createHash('sha256').update(key).digest('hex').slice(0, 16);
}

export function sessionsDir(rootDir: string): string {
  return join(rootDir, SESSIONS_DIR);
}

export function sessionPathFor(rootDir: string, cred: AuthConfig): string {
  return join(sessionsDir(rootDir), `${sessionIdFor(cred)}.json`);
}

export function sessionMetaPathFor(rootDir: string, cred: AuthConfig): string {
  return join(sessionsDir(rootDir), `${sessionIdFor(cred)}.meta.json`);
}

const LOGIN_SIGNAL_KINDS: readonly LoginSignalKind[] = [
  'url-departure',
  'success-selector',
  'form-gone',
  'storage-mutation',
  'validated-session',
  'token-injection',
  'manual-capture',
];

function isLoginSignalKind(v: unknown): v is LoginSignalKind {
  return typeof v === 'string' && LOGIN_SIGNAL_KINDS.some((k) => k === v);
}

function isSessionMeta(v: unknown): v is SessionMeta {
  if (typeof v !== 'object' || v === null) return false;
  const o: Record<string, unknown> = Object.fromEntries(Object.entries(v));
  return (
    o.version === 1 &&
    typeof o.credentialId === 'string' &&
    typeof o.landingUrl === 'string' &&
    typeof o.lastLoginAt === 'string' &&
    typeof o.lastLoginDurationMs === 'number' &&
    isLoginSignalKind(o.signal) &&
    (o.loginUrl === undefined || typeof o.loginUrl === 'string')
  );
}

export function readSessionMeta(path: string): SessionMeta | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(path, 'utf-8'));
    return isSessionMeta(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function writeSessionMeta(path: string, meta: SessionMeta): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(meta, null, 2)}\n`);
}

// Merge the learned landing URL into a Credential as an automatic validationUrl.
// An explicitly configured validationUrl always wins over the learned one.
export function withLearnedValidation(cred: AuthConfig, meta: SessionMeta | null): AuthConfig {
  if (cred.validationUrl || !meta) return cred;
  return { ...cred, validationUrl: meta.landingUrl };
}

// Words that identify a submit-like control. Shared with the recorder's
// login-sequence detection.
export const SUBMIT_WORDS =
  /\b(submit|sign[\s-]?in|log[\s-]?in|login|signin|continue|proceed|next)\b/i;

// Default budget for detecting login completion after submit.
const DEFAULT_LOGIN_TIMEOUT_MS = 25000;
const DEFAULT_LOGIN_RETRIES = 3;
// How long a login page gets to render its form before we conclude there is none.
const FORM_RENDER_TIMEOUT_MS = 3000;
// How long the password field gets to appear after an email-first "continue".
const PASSWORD_APPEAR_TIMEOUT_MS = 10000;
const POLL_INTERVAL_MS = 300;
const CLASSIFY_POLL_MS = 250;

// Username field cascade, ordered by signal strength: autocomplete attributes are
// the strongest (author-declared) signal, then input types, then name/id/placeholder
// /aria matches, with the label lookup and legacy first-text-input as final rungs.
const USERNAME_SELECTORS: readonly string[] = [
  'input[autocomplete="username" i]:visible, input[autocomplete="email" i]:visible',
  'input[type="email"]:visible',
  'input[name*="user" i]:visible, input[name*="email" i]:visible, input[name*="login" i]:visible',
  'input[id*="user" i]:visible, input[id*="email" i]:visible, input[id*="login" i]:visible',
  'input[placeholder*="email" i]:visible, input[placeholder*="user" i]:visible',
  'input[aria-label*="email" i]:visible, input[aria-label*="user" i]:visible',
];

// A show-password toggle flips type=password to type=text, so autocomplete is the
// second rung rather than relying on the type attribute alone.
const PASSWORD_SELECTORS: readonly string[] = [
  'input[type="password"]:visible',
  'input[autocomplete="current-password" i]:visible',
];

const LEGACY_USERNAME_SELECTOR =
  'input[type="email"]:visible, input[type="text"]:visible, input[type="tel"]:visible, input:not([type]):visible';

// Elements that carry an on-page auth error message.
const ERROR_TEXT_SELECTOR =
  '[role="alert"], [aria-live="assertive"], [class*="error" i], [class*="invalid" i]';
const ERROR_TEXT_CAP = 200;

function sleep(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function firstVisible(page: Page, selectors: readonly string[]): Promise<Locator | null> {
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    // eslint-disable-next-line no-await-in-loop
    const count = await loc.count().catch(() => 0);
    // eslint-disable-next-line no-await-in-loop
    if (count > 0 && (await loc.isVisible().catch(() => false))) return loc;
  }
  return null;
}

async function findUsernameField(page: Page): Promise<Locator | null> {
  const cascaded = await firstVisible(page, USERNAME_SELECTORS);
  if (cascaded) return cascaded;

  const byLabel = page.getByLabel(/email|user\s?name|user\s?id|login/i).first();
  if (
    (await byLabel.count().catch(() => 0)) > 0 &&
    (await byLabel.isVisible().catch(() => false))
  ) {
    return byLabel;
  }

  return firstVisible(page, [LEGACY_USERNAME_SELECTOR]);
}

async function findPasswordField(page: Page): Promise<Locator | null> {
  return firstVisible(page, PASSWORD_SELECTORS);
}

async function passwordVisible(page: Page): Promise<boolean> {
  return (await findPasswordField(page)) !== null;
}

// Scans for a visible error message on the page (auth failures usually surface as
// an alert or an *error*-classed element). Returns the first non-empty text, capped.
async function scanErrorText(page: Page): Promise<string | undefined> {
  const candidates = page.locator(ERROR_TEXT_SELECTOR);
  const count = Math.min(await candidates.count().catch(() => 0), 10);
  for (let i = 0; i < count; i += 1) {
    const el = candidates.nth(i);
    // eslint-disable-next-line no-await-in-loop
    if (await el.isVisible().catch(() => false)) {
      // eslint-disable-next-line no-await-in-loop
      const text = (await el.innerText().catch(() => '')).trim();
      if (text) return text.slice(0, ERROR_TEXT_CAP);
    }
  }
  return undefined;
}

// Returns true if `current` (the page's URL after navigation) matches the
// expected `target` URL, meaning the browser stayed on that page and was not
// redirected. Used to confirm a valid session via validationUrl.
function urlMatchesTarget(current: string, target: string): boolean {
  try {
    const t = new URL(target);
    const c = new URL(current);
    if (t.origin !== c.origin) return false;
    const tPath = t.pathname.replace(/\/$/, '');
    const cPath = c.pathname.replace(/\/$/, '');
    return cPath === tPath || cPath.startsWith(`${tPath}/`);
  } catch {
    return current.startsWith(target);
  }
}

function departedFrom(currentUrl: string, loginUrl: string): boolean {
  const normalized = loginUrl.replace(/\/$/, '');
  return !currentUrl.replace(/\/$/, '').startsWith(normalized);
}

type LoginPageState = 'password-form' | 'username-only-form' | 'no-form';

// Classifies the login page, waiting up to FORM_RENDER_TIMEOUT_MS for a slow SPA
// to render its form — a not-yet-rendered form must not be misread as "already
// authenticated" (the old behavior). Exits as soon as a password field appears;
// only the email-first and no-form conclusions pay the full wait.
async function classifyLoginPage(page: Page): Promise<LoginPageState> {
  const deadline = Date.now() + FORM_RENDER_TIMEOUT_MS;
  let usernameSeen = false;
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    if (await passwordVisible(page)) return 'password-form';
    // eslint-disable-next-line no-await-in-loop
    if (!usernameSeen && (await findUsernameField(page)) !== null) usernameSeen = true;
    if (Date.now() >= deadline) break;
    // eslint-disable-next-line no-await-in-loop
    await sleep(CLASSIFY_POLL_MS);
  }
  return usernameSeen ? 'username-only-form' : 'no-form';
}

// Resolves the submit control for a filled field: prefer a submit button inside the
// field's own <form>, then any page-level submit, then a button named like a login
// action, then Enter in the field itself.
async function submitForm(page: Page, field: Locator): Promise<void> {
  const scoped = field
    .locator('xpath=ancestor::form[1]')
    .locator('button[type="submit"], input[type="submit"]');
  if ((await scoped.count().catch(() => 0)) > 0) {
    const first = scoped.first();
    if (await first.isVisible().catch(() => false)) {
      await first.click().catch(() => {});
      return;
    }
  }

  const pageLevel = page.locator('button[type="submit"], input[type="submit"]').first();
  if (
    (await pageLevel.count().catch(() => 0)) > 0 &&
    (await pageLevel.isVisible().catch(() => false))
  ) {
    await pageLevel.click().catch(() => {});
    return;
  }

  const named = page.getByRole('button', { name: SUBMIT_WORDS }).first();
  if ((await named.count().catch(() => 0)) > 0) {
    await named.click().catch(() => {});
    return;
  }

  await field.press('Enter').catch(() => {});
}

interface StorageSnapshot {
  cookieCount: number;
  storageKeys: number;
}

async function snapshotStorage(page: Page): Promise<StorageSnapshot> {
  const cookies = await page
    .context()
    .cookies()
    .catch(() => []);
  const storageKeys = await page
    .evaluate(
      () => Object.keys(window.localStorage).length + Object.keys(window.sessionStorage).length,
    )
    .catch(() => 0);
  return { cookieCount: cookies.length, storageKeys };
}

interface RaceResult {
  kind: 'url-departure' | 'success-selector' | 'form-gone' | 'storage-mutation' | 'timeout';
  // Arms that never fired — populated only on timeout, for diagnostics.
  timedOut: string[];
}

// Detects login completion by racing all signals concurrently instead of trying
// them in sequence: URL departure, successSelector, the login form staying gone
// across two polls with the document settled, and a cookie/storage mutation vs the
// pre-submit snapshot. Whichever fires first unblocks execution; the caller still
// applies the final verdict. Every arm swallows its own rejection — abandoned
// Playwright waits reject when the page navigates or closes.
async function raceLoginSignals(
  page: Page,
  loginUrl: string | undefined,
  successSelector: string | undefined,
  before: StorageSnapshot,
  timeoutMs: number,
): Promise<RaceResult> {
  return new Promise<RaceResult>((resolve) => {
    let done = false;
    const arms: string[] = [
      ...(loginUrl ? ['url-departure'] : []),
      ...(successSelector ? ['success-selector'] : []),
      'form-gone',
      'storage-mutation',
    ];
    const timer = setTimeout(() => {
      done = true;
      resolve({ kind: 'timeout', timedOut: arms });
    }, timeoutMs);
    const finish = (kind: RaceResult['kind']): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ kind, timedOut: [] });
    };

    if (loginUrl) {
      page
        .waitForURL((url) => departedFrom(url.href, loginUrl), { timeout: timeoutMs })
        .then(() => finish('url-departure'))
        .catch(() => {});
    }

    if (successSelector) {
      page
        .waitForSelector(successSelector, { state: 'visible', timeout: timeoutMs })
        .then(() => finish('success-selector'))
        .catch(() => {});
    }

    (async (): Promise<void> => {
      let formGoneStreak = 0;
      while (!done) {
        // eslint-disable-next-line no-await-in-loop
        await sleep(POLL_INTERVAL_MS);
        if (done) break;

        // eslint-disable-next-line no-await-in-loop
        const settled = await page
          .evaluate(() => document.readyState === 'complete')
          .catch(() => false);
        // eslint-disable-next-line no-await-in-loop
        const gone = settled && !(await passwordVisible(page));
        formGoneStreak = gone ? formGoneStreak + 1 : 0;
        if (formGoneStreak >= 2) {
          finish('form-gone');
          break;
        }

        // eslint-disable-next-line no-await-in-loop
        const now = await snapshotStorage(page);
        if (now.cookieCount !== before.cookieCount || now.storageKeys !== before.storageKeys) {
          finish('storage-mutation');
          break;
        }
      }
    })().catch(() => {});
  });
}

async function failureDiagnostics(
  page: Page,
  message: string,
  timedOutSignals?: string[],
): Promise<LoginDiagnostics> {
  return {
    message,
    finalUrl: page.url(),
    pageTitle: await page.title().catch(() => ''),
    visibleErrorText: await scanErrorText(page),
    ...(timedOutSignals && timedOutSignals.length > 0 ? { timedOutSignals } : {}),
  };
}

/**
 * Injects an access token directly into the browser context, bypassing UI login.
 *
 * Injection layers:
 *   - localStorage[tokenKey] on the app's origin
 *   - Authorization: Bearer <token> header on every request
 *   - Cookie (name=tokenKey, domain=tokenDomain) — only when tokenDomain is provided
 *
 * Navigates to validationUrl (or loginUrl or baseUrl) first so localStorage is
 * set on the correct origin. Succeeds if the browser stays on validationUrl
 * after reload (confirming the token is accepted), or unconditionally when no
 * validationUrl is configured.
 */
async function injectAccessToken(
  page: Page,
  cred: AuthConfig,
  token: string,
  baseUrl?: string,
): Promise<LoginOutcome> {
  const key = cred.tokenKey ?? 'authToken';
  const landingUrl = cred.validationUrl ?? cred.loginUrl ?? baseUrl;

  if (landingUrl) {
    await page.goto(landingUrl, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
  }

  await page.evaluate(
    (args: { k: string; v: string }) => {
      window.localStorage.setItem(args.k, args.v);
    },
    { k: key, v: token },
  );

  await page.context().setExtraHTTPHeaders({ Authorization: `Bearer ${token}` });

  if (cred.tokenDomain) {
    await page.context().addCookies([
      {
        name: key,
        value: token,
        domain: cred.tokenDomain,
        path: '/',
        sameSite: 'Lax',
      },
    ]);
  }

  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});

  if (cred.validationUrl && !urlMatchesTarget(page.url(), cred.validationUrl)) {
    return {
      ok: false,
      diagnostics: await failureDiagnostics(
        page,
        `access token rejected: redirected away from ${cred.validationUrl}`,
      ),
    };
  }
  return { ok: true, landingUrl: page.url(), signal: 'token-injection' };
}

/**
 * Deterministic scripted login. Navigates to the login page, classifies what
 * rendered (full form / username-only / nothing), drives the appropriate flow,
 * and confirms completion via a concurrent signal race.
 *
 * When `auth.accessToken` is set, skips UI login entirely and injects the token
 * directly into localStorage, request headers, and optionally a cookie.
 *
 * When `auth.validationUrl` is set (explicitly, or merged from the learned
 * landing URL in the Session's meta sidecar), navigates there first to check
 * whether a previously-loaded session is still valid — skipping UI login
 * entirely if so.
 *
 * Flows by page state:
 *   - password-form: fill username (when found) + password, submit.
 *   - username-only-form: email-first flow — fill username, continue, wait for
 *     the password field to appear, then fill + submit.
 *   - no-form: "already authenticated" only when corroborated by URL departure
 *     or a visible successSelector; otherwise the login fails loudly instead of
 *     silently passing (the old behavior).
 *
 * Forms too unusual for these heuristics should use `auth.sessionFile` or the
 * `qa-runner login` manual capture instead.
 */
export async function performLogin(
  page: Page,
  cred: AuthConfig,
  baseUrl?: string,
): Promise<LoginOutcome> {
  // Token injection fast path — no UI login, no session cache needed.
  if (cred.accessToken) {
    return injectAccessToken(page, cred, cred.accessToken, baseUrl);
  }

  const target = cred.loginUrl ?? baseUrl;

  // Fast path: if a validationUrl is configured (or learned), navigate there first.
  // If the browser lands on that URL without being redirected to login, the loaded
  // session is still valid and we can skip UI login entirely.
  if (cred.validationUrl) {
    await page
      .goto(cred.validationUrl, { waitUntil: 'domcontentloaded', timeout: 20000 })
      .catch(() => {});
    if (urlMatchesTarget(page.url(), cred.validationUrl)) {
      return { ok: true, landingUrl: page.url(), signal: 'validated-session' };
    }
    // Session expired or not loaded — fall through to UI login.
    // Navigate to the login page explicitly so the form is ready.
    if (target) {
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
    }
  } else if (target) {
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  }

  const state = await classifyLoginPage(page);

  if (state === 'no-form') {
    // Only trust "already authenticated" with corroboration: the page redirected
    // away from the login URL, or the configured logged-in marker is visible.
    if (cred.loginUrl && departedFrom(page.url(), cred.loginUrl)) {
      return { ok: true, landingUrl: page.url(), signal: 'url-departure' };
    }
    if (cred.successSelector) {
      const marker = page.locator(cred.successSelector).first();
      if (await marker.isVisible().catch(() => false)) {
        return { ok: true, landingUrl: page.url(), signal: 'success-selector' };
      }
    }
    return {
      ok: false,
      diagnostics: await failureDiagnostics(page, `no login form found on ${page.url()}`),
    };
  }

  if (state === 'username-only-form') {
    // Email-first flow: submit the username, then wait for the password step.
    const user = await findUsernameField(page);
    if (!user) {
      return {
        ok: false,
        diagnostics: await failureDiagnostics(page, 'username field disappeared before fill'),
      };
    }
    if (cred.username) await user.fill(cred.username).catch(() => {});
    await submitForm(page, user);

    const appeared = await page
      .waitForSelector(PASSWORD_SELECTORS.join(', ').replace(/:visible/g, ''), {
        state: 'visible',
        timeout: PASSWORD_APPEAR_TIMEOUT_MS,
      })
      .then(() => true)
      .catch(() => false);
    if (!appeared) {
      return {
        ok: false,
        diagnostics: await failureDiagnostics(
          page,
          `password field never appeared after submitting username on ${cred.loginUrl ?? 'login page'}`,
        ),
      };
    }
  }

  const user = await findUsernameField(page);
  if (cred.username && user) await user.fill(cred.username).catch(() => {});

  const pwd = await findPasswordField(page);
  if (!pwd) {
    return {
      ok: false,
      diagnostics: await failureDiagnostics(page, 'password field disappeared before fill'),
    };
  }
  if (cred.password) await pwd.fill(cred.password).catch(() => {});

  const before = await snapshotStorage(page);
  await submitForm(page, pwd);

  const race = await raceLoginSignals(
    page,
    cred.loginUrl,
    cred.successSelector,
    before,
    cred.loginTimeout ?? DEFAULT_LOGIN_TIMEOUT_MS,
  );

  // Verdict: a signal firing unblocks execution but does not prove success —
  // require the form to be gone (or the URL departed) with no error message
  // showing while still on the login page.
  const finalUrl = page.url();
  const departed = cred.loginUrl ? departedFrom(finalUrl, cred.loginUrl) : false;
  const pwdGone = !(await passwordVisible(page));
  const errorText = departed ? undefined : await scanErrorText(page);

  if ((pwdGone || departed) && !errorText) {
    let signal: LoginSignalKind;
    if (race.kind === 'timeout') {
      signal = departed ? 'url-departure' : 'form-gone';
    } else {
      signal = race.kind;
    }
    return { ok: true, landingUrl: finalUrl, signal };
  }

  const reason = errorText
    ? 'login rejected: error message shown on login page'
    : 'login did not complete: still on the login form';
  return {
    ok: false,
    diagnostics: await failureDiagnostics(page, reason, race.timedOut),
  };
}

/**
 * Wraps `performLogin` with retry + exponential back-off.
 *
 * Attempts up to `cred.loginRetries` times (default 3) before giving up.
 * Delays between attempts: 2 s, 4 s, 8 s (doubles each time, capped at 8 s).
 *
 * `screenshotPath` — when provided, a screenshot is taken on *final* failure
 * and its path is included in the returned diagnostics.
 */
export async function performLoginWithRetry(
  page: Page,
  cred: AuthConfig,
  baseUrl?: string,
  screenshotPath?: string,
): Promise<LoginOutcome> {
  const maxAttempts = cred.loginRetries ?? DEFAULT_LOGIN_RETRIES;
  let delayMs = 2000;
  let lastFailure: LoginDiagnostics = { message: 'login not attempted' };

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    const outcome = await performLogin(page, cred, baseUrl).catch(
      (e: unknown): LoginOutcome => ({
        ok: false,
        diagnostics: { message: e instanceof Error ? e.message : String(e) },
      }),
    );
    if (outcome.ok) return outcome;
    lastFailure = outcome.diagnostics;

    if (attempt < maxAttempts) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(delayMs);
      delayMs = Math.min(delayMs * 2, 8000);
    }
  }

  // All attempts exhausted — capture diagnostic screenshot if path supplied.
  let capturedPath: string | undefined;
  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => {});
    capturedPath = screenshotPath;
  }

  return {
    ok: false,
    diagnostics: { ...lastFailure, attempts: maxAttempts, screenshotPath: capturedPath },
  };
}
