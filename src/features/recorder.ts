import { chromium } from '@playwright/test';
import { writeFileSync } from 'fs';

interface RecordedAction {
  type: string;
  target?: string;
  value?: string;
  url?: string;
}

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
      });
    });
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });

  console.warn('[recorder] Browser is open. Perform your actions, then close the browser to save.');
  await page.waitForEvent('close', { timeout: 0 }).catch(() => null);
  await browser.close();

  const lines = actions
    .map((a) => {
      if (a.type === 'navigate' && a.url) {
        const path = a.url.replace(baseUrl.replace(/\/$/, ''), '') || '/';
        return `- Navigate to ${path}`;
      }
      if (a.type === 'click' && a.target) return `- Click: ${a.target}`;
      if (a.type === 'fill' && a.target && a.value) return `- Fill ${a.target}: ${a.value}`;
      return null;
    })
    .filter((l): l is string => l !== null);

  const content = [
    '---',
    'suite: Recorded Session',
    `base_url: ${baseUrl}`,
    'tags: [recorded]',
    '---',
    '',
    '## Test: Recorded Flow',
    'priority: medium',
    '',
    ...lines,
    '- Screenshot: end-state',
    '',
  ].join('\n');

  writeFileSync(outputPath, content, 'utf-8');
  console.warn(`[recorder] Saved to ${outputPath}`);
}
