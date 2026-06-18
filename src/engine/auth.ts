import { createHash } from 'crypto';
import { join } from 'path';
import type { Page } from 'playwright-core';
import type { AuthConfig } from '../types.js';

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

const SUBMIT_WORDS = /\b(submit|sign[\s-]?in|log[\s-]?in|login|signin|continue|proceed|next)\b/i;

async function passwordVisible(page: Page): Promise<boolean> {
  const pwd = page.locator('input[type="password"]').first();
  return (await pwd.count()) > 0 && (await pwd.isVisible().catch(() => false));
}

/**
 * Heuristic scripted Login: navigate to the login page, fill the password field
 * and the text/email input before it, then submit. Returns true if no login form
 * remained afterward — including the case where none was present to begin with
 * (e.g. a loaded Session is still valid, so no login was needed). Forms too unusual
 * for these heuristics should use `auth.sessionFile` instead.
 */
export async function performLogin(
  page: Page,
  cred: AuthConfig,
  baseUrl?: string,
): Promise<boolean> {
  const target = cred.loginUrl ?? baseUrl;
  if (target) {
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  }

  if (!(await passwordVisible(page))) return true;

  if (cred.username) {
    const user = page
      .locator('input[type="email"], input[type="text"], input[type="tel"], input:not([type])')
      .first();
    if ((await user.count()) > 0) await user.fill(cred.username).catch(() => {});
  }

  const pwd = page.locator('input[type="password"]').first();
  if (cred.password) await pwd.fill(cred.password).catch(() => {});

  // Submit: prefer an explicit submit control, then a button whose name reads like a
  // login action, then Enter in the password field.
  const submit = page.locator('button[type="submit"], input[type="submit"]').first();
  if ((await submit.count()) > 0 && (await submit.isVisible().catch(() => false))) {
    await submit.click().catch(() => {});
  } else {
    const named = page.getByRole('button', { name: SUBMIT_WORDS }).first();
    if ((await named.count()) > 0) {
      await named.click().catch(() => {});
    } else {
      await pwd.press('Enter').catch(() => {});
    }
  }

  await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});

  // Success when the login form is gone (we navigated past it).
  return !(await passwordVisible(page));
}
