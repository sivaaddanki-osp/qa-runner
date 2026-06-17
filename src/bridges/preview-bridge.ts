/**
 * Standalone preview bridge — spawned by /api/preview/start.
 * Reads newline-delimited JSON commands from stdin, executes Playwright actions,
 * writes newline-delimited JSON responses to stdout.
 *
 * Command: { id: string, type: 'navigate'|'screenshot'|'inspect'|'click'|'scroll', ...args }
 * Response: { id: string, ...result }
 */
import { chromium } from 'playwright-core';
import * as readline from 'readline';

interface Command {
  id: string;
  type: string;
  url?: string;
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
}

interface EvalElementResult {
  tag: string;
  id: string | null;
  classes: string[];
  ariaLabel: string | null;
  ariaRole: string | null;
  text: string | null;
  selector: string;
  rect: { x: number; y: number; width: number; height: number };
}

function emit(obj: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  // Under tsx/esbuild (keepNames), functions passed to page.evaluate are serialized with
  // injected `__name(...)` helper calls that don't exist in the browser, producing
  // "ReferenceError: __name is not defined". Polyfill it as a no-op identity. Passed as a
  // string so esbuild cannot re-inject `__name` into the polyfill itself.
  await context.addInitScript('globalThis.__name = globalThis.__name || ((fn) => fn);');

  const page = await context.newPage();

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  async function handleCommand(cmd: Command): Promise<void> {
    try {
      if (cmd.type === 'navigate') {
        if (!cmd.url) {
          emit({ id: cmd.id, error: 'Missing url' });
          return;
        }
        await page.goto(cmd.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        emit({ id: cmd.id, ok: true });
      } else if (cmd.type === 'screenshot') {
        const buf = await page.screenshot({ type: 'png' });
        emit({ id: cmd.id, base64: buf.toString('base64') });
      } else if (cmd.type === 'inspect') {
        const x = cmd.x ?? 0;
        const y = cmd.y ?? 0;

        const elementInfo = await page.evaluate<
          EvalElementResult | null,
          { px: number; py: number }
        >(
          ({ px, py }) => {
            const el = document.elementFromPoint(px, py);
            if (!el || !(el instanceof Element)) return null;
            const rect = el.getBoundingClientRect();
            const dataTestId = el.getAttribute('data-testid');
            const elId = (el as HTMLElement).id || null;
            let selector = el.tagName.toLowerCase();
            if (dataTestId) selector = `[data-testid="${dataTestId}"]`;
            else if (elId) selector = `#${elId}`;
            return {
              tag: el.tagName.toLowerCase(),
              id: elId,
              classes: Array.from(el.classList).slice(0, 5),
              ariaLabel: el.getAttribute('aria-label'),
              ariaRole: el.getAttribute('role'),
              text: el.textContent?.trim().slice(0, 80) ?? null,
              selector,
              rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
            };
          },
          { px: x, py: y },
        );

        if (elementInfo) {
          await page.evaluate<void, { rect: EvalElementResult['rect'] }>(
            ({ rect }) => {
              const existing = document.getElementById('__qa_inspector_highlight__');
              if (existing) existing.remove();
              const div = document.createElement('div');
              div.id = '__qa_inspector_highlight__';
              Object.assign(div.style, {
                position: 'fixed',
                zIndex: '2147483647',
                pointerEvents: 'none',
                border: '2px solid #7c3aed',
                background: 'rgba(124,58,237,0.15)',
                left: `${rect.x}px`,
                top: `${rect.y}px`,
                width: `${rect.width}px`,
                height: `${rect.height}px`,
                boxSizing: 'border-box',
              });
              document.body.appendChild(div);
            },
            { rect: elementInfo.rect },
          );
        }

        const buf = await page.screenshot({ type: 'png' });

        if (elementInfo) {
          await page.evaluate(() => {
            document.getElementById('__qa_inspector_highlight__')?.remove();
          });
        }

        emit({ id: cmd.id, base64: buf.toString('base64'), element: elementInfo });
      } else if (cmd.type === 'click') {
        await page.mouse.click(cmd.x ?? 0, cmd.y ?? 0);
        emit({ id: cmd.id, ok: true });
      } else if (cmd.type === 'scroll') {
        await page.mouse.wheel(cmd.dx ?? 0, cmd.dy ?? 0);
        emit({ id: cmd.id, ok: true });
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

  await new Promise<void>((resolve) => {
    rl.on('close', () => {
      void (async () => {
        try {
          await browser.close();
        } catch {
          // ignore
        }
        resolve();
      })();
    });
  });
}

main().catch((err: unknown) => {
  process.stderr.write(`${String(err)}\n`);
  process.exit(1);
});
