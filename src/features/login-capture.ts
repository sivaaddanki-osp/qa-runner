import { mkdirSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { chromium } from 'playwright-core';
import { ensureChromium } from '../browser-install.js';
import { loadEnvFile } from '../runner.js';
import { parseMarkdownFile } from '../parser/md-parser.js';
import {
  sessionIdFor,
  sessionMetaPathFor,
  sessionPathFor,
  writeSessionMeta,
} from '../engine/auth.js';
import type { AuthConfig } from '../types.js';

export interface LoginCaptureOptions {
  // Login URL to open. Optional when --suite provides one.
  url?: string;
  // Suite whose auth: block keys the cached session — guarantees the saved file
  // lands exactly where the runner will look for it (same sessionIdFor).
  suitePath?: string;
  // Explicit storageState output file (for auth.sessionFile) instead of the cache.
  output?: string;
  // Cache-key username when --suite is not given.
  username?: string;
}

const SNAPSHOT_INTERVAL_MS = 2000;

function sleep(ms: number): Promise<void> {
  return new Promise<void>((res) => {
    setTimeout(res, ms);
  });
}

function stillOn(currentUrl: string, loginUrl: string): boolean {
  const normalized = loginUrl.replace(/\/$/, '');
  return currentUrl.replace(/\/$/, '').startsWith(normalized);
}

/**
 * Manual session capture: opens a headed browser on the login page, lets the
 * user log in by hand (SSO, OTP, unusual forms — anything the scripted Login
 * can't drive), and saves the resulting storageState where the runner reads it.
 *
 * The storageState is snapshotted every 2 s while the browser is open, so the
 * last snapshot survives the user closing the whole window (after which
 * Playwright can no longer serialize the context).
 */
export async function captureLoginSession(opts: LoginCaptureOptions): Promise<void> {
  // Same env precedence as a run: shell wins, then the project's .qa/.env.
  loadEnvFile(join(process.cwd(), '.qa', '.env'), true);

  let cred: AuthConfig;
  if (opts.suitePath) {
    const { auth } = parseMarkdownFile(resolve(opts.suitePath), '').config;
    if (!auth) {
      throw new Error(`${opts.suitePath} has no auth: block — add one or pass a <url> instead.`);
    }
    cred = auth;
  } else if (opts.url) {
    cred = { loginUrl: opts.url, username: opts.username };
  } else {
    throw new Error('Provide a login <url> or --suite <path to .qa.md with an auth: block>.');
  }

  const loginUrl = opts.url ?? cred.loginUrl ?? '';
  if (!loginUrl) {
    throw new Error('No login URL: pass a <url> or set auth.loginUrl in the suite.');
  }

  await ensureChromium();
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});

  process.stdout.write(
    '\n  Log in in the browser window, then close it. The session is saved automatically.\n\n',
  );

  let done = false;
  let lastState = '';
  let lastNonLoginUrl = '';
  const startedAt = Date.now();

  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame() && !stillOn(frame.url(), loginUrl)) {
      lastNonLoginUrl = frame.url();
    }
  });
  browser.on('disconnected', () => {
    done = true;
  });
  page.on('close', () => {
    done = true;
  });

  while (!done) {
    // eslint-disable-next-line no-await-in-loop
    await sleep(SNAPSHOT_INTERVAL_MS);
    if (done) break;
    // eslint-disable-next-line no-await-in-loop
    const state = await context
      .storageState()
      .then((s) => JSON.stringify(s, null, 2))
      .catch(() => '');
    if (state) lastState = state;
  }
  await browser.close().catch(() => {});

  if (!lastState) {
    throw new Error(
      'No session captured — the browser closed before any state could be snapshotted.',
    );
  }

  const savePath = opts.output ?? sessionPathFor(process.cwd(), cred);
  mkdirSync(dirname(savePath), { recursive: true });
  writeFileSync(savePath, `${lastState}\n`);
  process.stdout.write(`  ✓ Session saved: ${savePath}\n`);

  if (opts.output) {
    process.stdout.write(
      `  Reference it from your suite:\n\n    auth:\n      sessionFile: ${opts.output}\n\n`,
    );
  } else {
    // Learn the landing URL so runs validate this session in one navigation.
    if (lastNonLoginUrl) {
      writeSessionMeta(sessionMetaPathFor(process.cwd(), cred), {
        version: 1,
        credentialId: sessionIdFor(cred),
        loginUrl: cred.loginUrl,
        landingUrl: lastNonLoginUrl,
        lastLoginAt: new Date().toISOString(),
        lastLoginDurationMs: Date.now() - startedAt,
        signal: 'manual-capture',
      });
    }
    process.stdout.write(
      `  Runs whose auth: matches (loginUrl + username) will reuse it automatically.\n`,
    );
  }
}
