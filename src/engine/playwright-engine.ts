import {
  chromium,
  devices as playwrightDevices,
  type Browser,
  type BrowserContext,
  type Page,
  type BrowserContextOptions,
} from '@playwright/test';
import type { IBrowserEngine } from './interface.js';
import type { DeviceProfile, NetworkProfile, A11yIssue, UISnapshot } from '../types.js';

interface NetworkCondition {
  downloadThroughput: number;
  uploadThroughput: number;
  latency: number;
}

interface RawAxeNode {
  html: string;
}

interface RawAxeViolation {
  id: string;
  impact: string;
  description: string;
  helpUrl: string;
  nodes: RawAxeNode[];
}

function isRawAxeNode(value: unknown): value is RawAxeNode {
  if (typeof value !== 'object' || value === null || !('html' in value)) return false;
  // After `'html' in value`, TS narrows to `object & { html: unknown }`
  return typeof (value as Record<'html', unknown>).html === 'string';
}

function isRawAxeViolation(value: unknown): value is RawAxeViolation {
  if (typeof value !== 'object' || value === null) return false;
  if (
    !(
      'id' in value &&
      'impact' in value &&
      'description' in value &&
      'helpUrl' in value &&
      'nodes' in value
    )
  )
    return false;
  // After the `in` checks TS narrows to an intersection with each property as `unknown`
  const v = value as Record<'id' | 'impact' | 'description' | 'helpUrl' | 'nodes', unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.impact === 'string' &&
    typeof v.description === 'string' &&
    typeof v.helpUrl === 'string' &&
    Array.isArray(v.nodes)
  );
}

const NETWORK_CONDITIONS: Record<NetworkProfile, NetworkCondition> = {
  'slow-3g': {
    downloadThroughput: (500 * 1024) / 8,
    uploadThroughput: (500 * 1024) / 8,
    latency: 400,
  },
  fast: { downloadThroughput: -1, uploadThroughput: -1, latency: 0 },
  offline: { downloadThroughput: 0, uploadThroughput: 0, latency: 0 },
};

export class PlaywrightEngine implements IBrowserEngine {
  private browser: Browser | null = null;

  private context: BrowserContext | null = null;

  private page: Page | null = null;

  async launch(
    device: DeviceProfile,
    network?: NetworkProfile,
    headless = true,
    disableCors = false,
  ): Promise<void> {
    const args = disableCors ? ['--disable-web-security', '--disable-site-isolation-trials'] : [];
    this.browser = await chromium.launch({ headless, slowMo: headless ? 0 : 300, args });

    const playwrightDevice = device.playwrightDevice
      ? playwrightDevices[device.playwrightDevice]
      : undefined;

    const contextOptions: BrowserContextOptions = playwrightDevice
      ? { ...playwrightDevice }
      : {
          viewport: device.viewport,
          isMobile: device.isMobile,
          hasTouch: device.hasTouch,
        };

    this.context = await this.browser.newContext(contextOptions);

    if (network && network !== 'fast') {
      const tempPage = await this.context.newPage();
      const cdp = await this.context.newCDPSession(tempPage);
      const conditions = NETWORK_CONDITIONS[network];
      await cdp.send('Network.emulateNetworkConditions', {
        offline: network === 'offline',
        downloadThroughput: conditions.downloadThroughput,
        uploadThroughput: conditions.uploadThroughput,
        latency: conditions.latency,
      });
      await cdp.detach();
      await tempPage.close();
    }

    this.page = await this.context.newPage();
  }

  private getPage(): Page {
    if (!this.page) throw new Error('Engine not launched. Call launch() first.');
    return this.page;
  }

  async navigate(url: string): Promise<void> {
    const page = this.getPage();
    process.stdout.write(`  [navigate] → ${url}\n`);
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    // Wait for SPA frameworks (React/Vue/etc.) to render meaningful content beyond the shell div
    await page.waitForFunction(
      () => {
        const { body } = document;
        if (!body) return false;
        const spa = body.querySelector('#root, #app, [data-reactroot]');
        if (spa) return spa.children.length > 0;
        return body.children.length > 0 && body.innerHTML.length > 200;
      },
      { timeout: 10000 },
    );
    process.stdout.write(`  [navigate] landed on ${page.url()}\n`);
  }

  async click(target: string): Promise<void> {
    const page = this.getPage();
    try {
      await page
        .getByRole('button', { name: new RegExp(target, 'i') })
        .first()
        .click({ timeout: 5000 });
      return;
    } catch {
      // fall through to next strategy
    }
    try {
      await page.getByText(target, { exact: false }).first().click({ timeout: 5000 });
      return;
    } catch {
      // fall through to CSS locator
    }
    await page.locator(target).first().click({ timeout: 10000 });
  }

  async fill(target: string, value: string): Promise<void> {
    const page = this.getPage();
    const resolved = value.replace(/\$\{(\w+)\}/g, (_, key: string) => process.env[key] ?? value);
    try {
      await page.getByLabel(new RegExp(target, 'i')).first().fill(resolved, { timeout: 5000 });
      return;
    } catch {
      // fall through
    }
    try {
      await page
        .getByPlaceholder(new RegExp(target, 'i'))
        .first()
        .fill(resolved, { timeout: 5000 });
      return;
    } catch {
      // fall through to locator
    }
    await page.locator(target).first().fill(resolved, { timeout: 10000 });
  }

  async hover(target: string): Promise<void> {
    const page = this.getPage();
    try {
      await page.getByText(target, { exact: false }).first().hover({ timeout: 5000 });
    } catch {
      await page.locator(target).first().hover({ timeout: 10000 });
    }
  }

  async scroll(target?: string): Promise<void> {
    const page = this.getPage();
    if (target) {
      await page.locator(target).first().scrollIntoViewIfNeeded({ timeout: 5000 });
    } else {
      await page.evaluate(() => {
        window.scrollBy(0, 500);
      });
    }
  }

  async select(target: string, value: string): Promise<void> {
    await this.getPage().locator(target).first().selectOption(value, { timeout: 10000 });
  }

  async waitFor(condition: string): Promise<void> {
    const page = this.getPage();
    const ms = parseInt(condition, 10);
    if (!Number.isNaN(ms)) {
      await page.waitForTimeout(ms);
      return;
    }
    try {
      await page.waitForSelector(condition, { timeout: 10000 });
    } catch {
      await page.getByText(condition, { exact: false }).first().waitFor({ timeout: 10000 });
    }
  }

  async press(key: string): Promise<void> {
    await this.getPage().keyboard.press(key);
  }

  async screenshot(): Promise<Buffer> {
    return this.getPage().screenshot({ fullPage: false });
  }

  async getPageSource(): Promise<string> {
    return this.getPage().content();
  }

  getPageUrl(): string {
    return this.getPage().url();
  }

  async getAriaSnapshot(): Promise<UISnapshot> {
    const page = this.getPage();
    const [ariaTree, title] = await Promise.all([
      page.locator('body').ariaSnapshot(),
      page.title(),
    ]);
    return { url: page.url(), title, ariaTree };
  }

  async runA11yCheck(): Promise<A11yIssue[]> {
    const page = this.getPage();
    await page.addScriptTag({
      url: 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js',
    });

    const rawViolations: unknown = await page.evaluate(async (): Promise<unknown> => {
      interface AxeResults {
        violations: unknown[];
      }
      interface AxeStatic {
        run(el: Document, opts: Record<string, unknown>): Promise<AxeResults>;
      }
      interface WindowWithAxe {
        axe: AxeStatic;
      }
      const w = window as unknown as WindowWithAxe;
      const result = await w.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] });
      return result.violations;
    });

    if (!Array.isArray(rawViolations)) return [];

    return rawViolations.filter(isRawAxeViolation).map((v) => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      helpUrl: v.helpUrl,
      nodes: v.nodes
        .filter(isRawAxeNode)
        .map((n) => n.html)
        .slice(0, 3),
    }));
  }

  async close(): Promise<void> {
    await this.browser?.close();
    this.browser = null;
    this.context = null;
    this.page = null;
  }
}
