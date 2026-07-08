import { chromium } from 'playwright-core';
import { writeFileSync } from 'fs';
import { buildRecordedQaMd, detectLoginSequence, writeSecretsToQaEnv } from './recorded-login.js';
import type { RecordedAction } from './recorded-login.js';

export async function recordSession(baseUrl: string, outputPath: string): Promise<void> {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const actions: RecordedAction[] = [];

  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      actions.push({ type: 'navigate', url: frame.url() });
    }
  });

  await context.exposeFunction('__qaRunnerRecord', (action: RecordedAction) => {
    actions.push(action);
  });

  await page.addInitScript(() => {
    document.addEventListener('click', (e) => {
      const el = e.target;
      if (!(el instanceof HTMLElement)) return;
      const label =
        el.getAttribute('aria-label') ??
        el.getAttribute('placeholder') ??
        el.textContent?.trim().slice(0, 60) ??
        el.tagName.toLowerCase();
      void (window as unknown as { __qaRunnerRecord: (a: unknown) => void }).__qaRunnerRecord({
        type: 'click',
        target: label,
      });
    });

    document.addEventListener('change', (e) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return;
      const label =
        el.getAttribute('aria-label') ??
        el.getAttribute('placeholder') ??
        el.getAttribute('name') ??
        'input';
      void (window as unknown as { __qaRunnerRecord: (a: unknown) => void }).__qaRunnerRecord({
        type: 'fill',
        target: label,
        value: el.value,
        // The input's type attribute — lets login detection spot the password
        // fill regardless of how the field is labelled.
        inputType: el instanceof HTMLInputElement ? el.type : undefined,
      });
    });
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });

  console.warn('[recorder] Browser is open. Perform your actions, then close the browser to save.');
  await page.waitForEvent('close', { timeout: 0 }).catch(() => null);
  await browser.close();

  // A recorded login becomes an auth: block (cached-session model) instead of raw
  // steps; its secrets go to the gitignored .qa/.env, never into the .qa.md.
  const login = detectLoginSequence(actions, baseUrl);
  let vars = { username: 'QA_USERNAME', password: 'QA_PASSWORD' };
  if (login) {
    const result = writeSecretsToQaEnv(process.cwd(), {
      QA_USERNAME: login.usernameValue,
      QA_PASSWORD: login.passwordValue,
    });
    vars = { username: result.varNames.QA_USERNAME, password: result.varNames.QA_PASSWORD };
    console.warn(
      `[recorder] Login detected — emitted an auth: block. Secrets ${[...result.written, ...result.reused].join(', ')} are in ${result.envPath}`,
    );
    if (!result.gitignoreCovered) {
      console.warn(
        '[recorder] WARNING: .qa/.env is not covered by your .gitignore — add ".qa/.env" to it before committing.',
      );
    }
  }

  writeFileSync(outputPath, buildRecordedQaMd(actions, baseUrl, login, vars), 'utf-8');
  console.warn(`[recorder] Saved to ${outputPath}`);
}
