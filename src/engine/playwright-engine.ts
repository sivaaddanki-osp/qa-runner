import { createRequire } from 'module';
import {
  chromium,
  devices as playwrightDevices,
  type Browser,
  type BrowserContext,
  type Page,
  type Locator,
  type BrowserContextOptions,
} from '@playwright/test';
import type { IBrowserEngine } from './interface.js';
import type { DeviceProfile, NetworkProfile, A11yIssue, UISnapshot } from '../types.js';

const requireModule = createRequire(import.meta.url);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeAttr(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function stripQuotes(s: string): string {
  return s.replace(/^["'`](.+)["'`]$/, '$1').trim();
}

const NOISE_SUFFIX =
  /\s+(button|btn|link|anchor|icon|image|img|tab|menuitem|menu\s*item|menu|item|field|input|textarea|box|textbox|searchbox|checkbox|radio|option|dropdown|toggle|switch|element|control|widget|component)s?$/i;

function stripNoise(s: string): string {
  return s
    .replace(NOISE_SUFFIX, '')
    .replace(/^(the|a|an)\s+/i, '')
    .trim();
}

function looksLikeCssSelector(s: string): boolean {
  if (!s) return false;
  if (/^[.#[]/.test(s)) return true;
  if (/[>~+]/.test(s) && /[.#\][a-z]/i.test(s)) return true;
  if (/^[a-z][a-z0-9-]*\[/i.test(s)) return true;
  return false;
}

function buildCandidates(raw: string): string[] {
  const target = stripQuotes(raw);
  const stripped = stripNoise(target);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of [target, stripped]) {
    if (c && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}

function buildClickableLocators(page: Page, raw: string): Locator[] {
  const target = stripQuotes(raw);
  const candidates = buildCandidates(raw);
  const list: Locator[] = [];

  if (looksLikeCssSelector(target)) {
    list.push(page.locator(target));
  }

  const clickRoles = [
    'button',
    'link',
    'menuitem',
    'tab',
    'checkbox',
    'radio',
    'option',
    'switch',
    'treeitem',
  ] as const;

  for (const c of candidates) {
    const re = new RegExp(escapeRegex(c), 'i');
    const attr = escapeAttr(c);

    list.push(page.getByTestId(c));
    for (const r of clickRoles) list.push(page.getByRole(r, { name: re }));
    list.push(page.getByLabel(re));
    list.push(page.getByAltText(re));
    list.push(page.getByTitle(re));
    list.push(page.getByText(c, { exact: true }));
    list.push(page.getByText(re));

    list.push(page.locator(`[aria-label*="${attr}" i]`));
    list.push(page.locator(`[data-testid*="${attr}" i]`));
    list.push(page.locator(`[data-test*="${attr}" i]`));
    list.push(page.locator(`[title*="${attr}" i]`));
    list.push(page.locator(`a[href*="${attr}" i]`));
  }

  return list;
}

function buildScrollLocators(page: Page, raw: string): Locator[] {
  const target = stripQuotes(raw);
  const candidates = buildCandidates(raw);
  const list: Locator[] = [];

  if (looksLikeCssSelector(target)) {
    list.push(page.locator(target));
  }

  // Exact semantic tag match — handles "footer", "header", "main", "nav"
  const semanticTags = ['footer', 'header', 'main', 'nav', 'section', 'aside', 'article'];
  if (semanticTags.includes(target.toLowerCase())) {
    list.push(page.locator(target.toLowerCase()));
  }

  for (const c of candidates) {
    const re = new RegExp(escapeRegex(c), 'i');
    const attr = escapeAttr(c);

    // ARIA landmark roles
    list.push(page.getByRole('region', { name: re }));
    list.push(page.getByRole('heading', { name: re }));
    list.push(page.getByRole('navigation', { name: re }));
    list.push(page.getByRole('article', { name: re }));
    list.push(page.getByRole('complementary', { name: re }));

    // Interactive elements that may also be scroll targets
    list.push(page.getByRole('button', { name: re }));
    list.push(page.getByRole('link', { name: re }));

    // Text-based
    list.push(page.getByText(c, { exact: true }));
    list.push(page.getByText(re));

    // Attribute-based
    list.push(page.locator(`[aria-label*="${attr}" i]`));
    list.push(page.locator(`[id*="${attr}" i]`));
    list.push(page.locator(`[data-testid*="${attr}" i]`));

    // Structural HTML elements containing matching text
    list.push(page.locator('footer').filter({ hasText: re }));
    list.push(page.locator('header').filter({ hasText: re }));
    list.push(page.locator('section').filter({ hasText: re }));
    list.push(page.locator('main').filter({ hasText: re }));
    list.push(page.locator('nav').filter({ hasText: re }));
  }

  return list;
}

function buildFillableLocators(page: Page, raw: string): Locator[] {
  const target = stripQuotes(raw);
  const candidates = buildCandidates(raw);
  const list: Locator[] = [];

  if (looksLikeCssSelector(target)) {
    list.push(page.locator(target));
  }

  const fillRoles = ['textbox', 'searchbox', 'combobox', 'spinbutton'] as const;

  for (const c of candidates) {
    const re = new RegExp(escapeRegex(c), 'i');
    const attr = escapeAttr(c);

    list.push(page.getByLabel(re));
    list.push(page.getByPlaceholder(re));
    for (const r of fillRoles) list.push(page.getByRole(r, { name: re }));
    list.push(page.getByTestId(c));

    list.push(page.locator(`input[name="${attr}"]`));
    list.push(page.locator(`textarea[name="${attr}"]`));
    list.push(page.locator(`input[id="${attr}"]`));
    list.push(page.locator(`textarea[id="${attr}"]`));
    list.push(page.locator(`input[aria-label*="${attr}" i]`));
    list.push(page.locator(`textarea[aria-label*="${attr}" i]`));
    list.push(page.locator(`input[placeholder*="${attr}" i]`));
    list.push(page.locator(`textarea[placeholder*="${attr}" i]`));
    list.push(page.locator(`[contenteditable="true"][aria-label*="${attr}" i]`));
  }

  return list;
}

async function resolveAndAct(
  locators: Locator[],
  action: (loc: Locator) => Promise<void>,
  label: string,
): Promise<void> {
  let lastError: unknown;
  for (const loc of locators) {
    const matched = await loc.count().catch(() => 0);
    if (matched > 0) {
      const first = loc.first();
      await first.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
      try {
        await action(first);
        return;
      } catch (err) {
        lastError = err;
      }
    }
  }
  const detail = lastError instanceof Error ? `: ${lastError.message}` : '';
  throw new Error(`Could not resolve element for ${label}${detail}`);
}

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

  private axeCoreLoaded = false;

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
    this.axeCoreLoaded = false;
    process.stdout.write(`  [navigate] landed on ${page.url()}\n`);
  }

  async click(target: string): Promise<void> {
    const page = this.getPage();
    await resolveAndAct(
      buildClickableLocators(page, target),
      async (loc) => {
        try {
          await loc.click({ timeout: 5000 });
        } catch (err) {
          // Element exists but isn't clickable (overlay, transition). Fall back to DOM click.
          await loc.evaluate((el: Element) => {
            if (el instanceof HTMLElement) el.click();
          });
          if (err instanceof Error && /closed|navigated/i.test(err.message)) throw err;
        }
      },
      `click "${target}"`,
    );
  }

  async fill(target: string, value: string): Promise<void> {
    const page = this.getPage();
    const resolved = value.replace(/\$\{(\w+)\}/g, (_, key: string) => process.env[key] ?? value);
    await resolveAndAct(
      buildFillableLocators(page, target),
      (loc) => loc.fill(resolved, { timeout: 5000 }),
      `fill "${target}"`,
    );
  }

  async hover(target: string): Promise<void> {
    const page = this.getPage();
    await resolveAndAct(
      buildClickableLocators(page, target),
      (loc) => loc.hover({ timeout: 5000 }),
      `hover "${target}"`,
    );
  }

  async scroll(target?: string): Promise<void> {
    const page = this.getPage();
    if (!target) {
      await page.evaluate(() => {
        window.scrollBy(0, 500);
      });
      return;
    }
    const keyword = target.toLowerCase().trim();
    if (keyword === 'bottom' || keyword === 'end') {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      return;
    }
    if (keyword === 'top' || keyword === 'start') {
      await page.evaluate(() => window.scrollTo(0, 0));
      return;
    }
    if (keyword === 'down') {
      await page.evaluate(() => {
        window.scrollBy(0, 500);
      });
      return;
    }
    if (keyword === 'up') {
      await page.evaluate(() => {
        window.scrollBy(0, -500);
      });
      return;
    }
    const scrollPx = parseInt(target, 10);
    if (!Number.isNaN(scrollPx)) {
      await page.evaluate((px) => {
        window.scrollBy(0, px);
      }, scrollPx);
      return;
    }
    await resolveAndAct(
      buildScrollLocators(page, target),
      (loc) => loc.scrollIntoViewIfNeeded({ timeout: 3000 }),
      `scroll to "${target}"`,
    );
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
    await resolveAndAct(
      buildClickableLocators(page, condition),
      (loc) => loc.waitFor({ state: 'visible', timeout: 10000 }),
      `wait for "${condition}"`,
    );
  }

  async press(key: string): Promise<void> {
    await this.getPage().keyboard.press(key);
  }

  async screenshot(): Promise<Buffer> {
    return this.getPage().screenshot({ fullPage: false });
  }

  async screenshotForEval(): Promise<{ buffer: Buffer; mediaType: 'image/jpeg' }> {
    const buffer = await this.getPage().screenshot({ fullPage: false, type: 'jpeg', quality: 80 });
    return { buffer, mediaType: 'image/jpeg' };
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
    if (!this.axeCoreLoaded) {
      await page.addScriptTag({ path: requireModule.resolve('axe-core/axe.min.js') });
      this.axeCoreLoaded = true;
    }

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
