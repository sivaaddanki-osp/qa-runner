/**
 * Standalone script spawned by /api/recorder/start.
 * Runs headless with a bidirectional stdin/stdout protocol so the UI can
 * embed a live browser preview without opening a separate window.
 *
 * Commands in (newline-delimited JSON on stdin):
 *   { id, type: 'screenshot' }
 *   { id, type: 'navigate', url }
 *   { id, type: 'click', x, y }
 *   { id, type: 'scroll', dx, dy }
 *   { id, type: 'type', text }
 *   { id, type: 'stop' }
 *
 * Responses out (newline-delimited JSON on stdout):
 *   { id, base64 }      — screenshot response
 *   { id, ok: true }    — navigate / click / scroll / type / stop response
 *   { id, error }       — on command failure
 *
 * Events out (no id field):
 *   { type: 'step', stepMarkdown }   — emitted on each recorded user action
 *   { type: 'done', content }        — full .qa.md content when session ends
 */
import { chromium } from 'playwright-core';
import * as readline from 'readline';

interface RecordedAction {
  type: string;
  target?: string;
  value?: string;
  url?: string;
}

interface Command {
  id: string;
  type: string;
  url?: string;
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
  text?: string;
  key?: string;
}

const baseUrl = process.argv[2];
const disableCors = process.argv.includes('--disable-cors');
if (!baseUrl) {
  process.stderr.write('Usage: recorder-bridge.ts <baseUrl> [--disable-cors]\n');
  process.exit(1);
}

function emit(obj: unknown): void {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

async function main(): Promise<void> {
  const browser = await chromium.launch({
    headless: true,
    args: disableCors
      ? ['--disable-web-security', '--allow-running-insecure-content', '--no-sandbox']
      : [],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const actions: RecordedAction[] = [];
  let doneEmitted = false;

  // Track navigation
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      const action: RecordedAction = { type: 'navigate', url: frame.url() };
      actions.push(action);
      const rel = frame.url().replace(baseUrl.replace(/\/$/, ''), '') || '/';
      emit({ type: 'step', stepMarkdown: `- Navigate to ${rel}` });
    }
  });

  // Expose recording hook so injected scripts can emit steps
  await context.exposeFunction('__qaRunnerRecord', (action: RecordedAction) => {
    actions.push(action);
    let md = '';
    if (action.type === 'click' && action.target) {
      md = `- Click: ${action.target}`;
    } else if (action.type === 'fill' && action.target) {
      md = `- Fill ${action.target}: ${action.value ?? ''}`;
    }
    if (md) emit({ type: 'step', stepMarkdown: md });
  });

  // Inject event listeners on every page load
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
      if (
        !(el instanceof HTMLInputElement) &&
        !(el instanceof HTMLSelectElement) &&
        !(el instanceof HTMLTextAreaElement)
      )
        return;
      const label =
        el.getAttribute('aria-label') ??
        el.getAttribute('placeholder') ??
        el.getAttribute('name') ??
        el.tagName.toLowerCase();
      void (window as unknown as { __qaRunnerRecord: (a: unknown) => void }).__qaRunnerRecord({
        type: 'fill',
        target: label,
        value: el.value,
      });
    });
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

  function buildDoneContent(): string {
    const steps = actions
      .map((a) => {
        if (a.type === 'navigate' && a.url) {
          const rel = a.url.replace(baseUrl.replace(/\/$/, ''), '') || '/';
          return `- Navigate to ${rel}`;
        }
        if (a.type === 'click' && a.target) return `- Click: ${a.target}`;
        if (a.type === 'fill' && a.target) return `- Fill ${a.target}: ${a.value ?? ''}`;
        return null;
      })
      .filter(Boolean)
      .join('\n');

    return `---
suite: Recorded Session
base_url: ${baseUrl}
tags: [recorded]
---

## Test: Recorded Flow
priority: medium

${steps}
- Screenshot: end-state
`;
  }

  // Handle stdin commands
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  async function handleCommand(cmd: Command): Promise<void> {
    try {
      if (cmd.type === 'screenshot') {
        const buf = await page.screenshot({ type: 'png' });
        emit({ id: cmd.id, base64: buf.toString('base64') });
      } else if (cmd.type === 'navigate') {
        if (!cmd.url) {
          emit({ id: cmd.id, error: 'Missing url' });
          return;
        }
        await page.goto(cmd.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        emit({ id: cmd.id, ok: true });
      } else if (cmd.type === 'click') {
        await page.mouse.click(cmd.x ?? 0, cmd.y ?? 0);
        emit({ id: cmd.id, ok: true });
      } else if (cmd.type === 'scroll') {
        await page.mouse.wheel(cmd.dx ?? 0, cmd.dy ?? 0);
        emit({ id: cmd.id, ok: true });
      } else if (cmd.type === 'type') {
        await page.keyboard.type(cmd.text ?? '');
        emit({ id: cmd.id, ok: true });
      } else if (cmd.type === 'key') {
        await page.keyboard.press(cmd.key ?? '');
        emit({ id: cmd.id, ok: true });
      } else if (cmd.type === 'stop') {
        if (!doneEmitted) {
          doneEmitted = true;
          emit({ type: 'done', content: buildDoneContent() });
        }
        emit({ id: cmd.id, ok: true });
        try {
          await browser.close();
        } catch {
          // ignore
        }
        process.exit(0);
      } else {
        emit({ id: cmd.id, error: `Unknown command type: ${cmd.type}` });
      }
    } catch (err) {
      emit({ id: cmd.id, error: String(err) });
    }
  }

  rl.on('line', (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let cmd: Command;
    try {
      cmd = JSON.parse(trimmed) as Command;
    } catch {
      return;
    }
    void handleCommand(cmd);
  });

  // Emit done when stdin closes (parent ended the session without a stop command)
  rl.on('close', () => {
    void (async () => {
      if (!doneEmitted) {
        doneEmitted = true;
        emit({ type: 'done', content: buildDoneContent() });
      }
      try {
        await browser.close();
      } catch {
        // ignore
      }
      process.exit(0);
    })();
  });
}

main().catch((err: unknown) => {
  process.stderr.write(`${String(err)}\n`);
  process.exit(1);
});
