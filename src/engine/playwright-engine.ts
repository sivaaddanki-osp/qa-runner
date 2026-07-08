import { createRequire } from 'module';
import { existsSync } from 'fs';
import {
  chromium,
  devices as playwrightDevices,
  type Browser,
  type BrowserContext,
  type Page,
  type Frame,
  type Locator,
  type BrowserContextOptions,
} from 'playwright-core';
import type { IBrowserEngine } from './interface.js';
import { performLoginWithRetry } from './auth.js';
import type {
  DeviceProfile,
  NetworkProfile,
  A11yIssue,
  UISnapshot,
  PageSnapshot,
  SnapshotElement,
  AuthConfig,
  LoginOutcome,
  StepActOptions,
  DialogModifier,
} from '../types.js';

// A locator factory root. Page, Frame, and Locator all expose the same getBy*/locator
// methods, so the element-builder functions work unchanged whether the root is the
// whole page, an iframe (frame= modifier), or a scoped container (within= modifier).
type LocatorRoot = Page | Frame | Locator;

// Default action timeout (click/fill/etc.). Overridable per step via the timeout modifier.
const DEFAULT_ACTION_TIMEOUT_MS = 5000;
const DEFAULT_VISIBLE_RACE_TIMEOUT_MS = 4000;

// scope word → ARIA landmark role for the `within=` container cascade. Typed against
// getByRole's first parameter so no cast is needed.
const LANDMARK_ROLES: Record<string, Parameters<Page['getByRole']>[0]> = {
  header: 'banner',
  banner: 'banner',
  nav: 'navigation',
  navigation: 'navigation',
  main: 'main',
  footer: 'contentinfo',
  contentinfo: 'contentinfo',
  sidebar: 'complementary',
  aside: 'complementary',
  complementary: 'complementary',
  dialog: 'dialog',
  modal: 'dialog',
};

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
  /\s+(button|btn|link|anchor|icon|image|img|tab|menuitem|menu\s*item|menu|item|field|input|textarea|box|textbox|searchbox|checkbox|radio|option|dropdown|toggle|switch|element|control|widget|component|container|wrapper|panel|section|form|group|area|label|header|footer|badge|chip|tag|card|row|cell|column|col)s?$/i;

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

  const add = (s: string): void => {
    const t = s.replace(/\s+/g, ' ').trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  };

  add(target);
  add(stripped);

  // kebab / camelCase / snake_case variants for data-testid attribute matching
  if (/\s/.test(stripped)) {
    add(stripped.toLowerCase().replace(/\s+/g, '-'));
    add(stripped.replace(/\s+(\w)/g, (_, c: string) => c.toUpperCase()));
    add(stripped.toLowerCase().replace(/\s+/g, '_'));
  }

  return out;
}

function buildClickableLocators(root: LocatorRoot, raw: string): Locator[] {
  const target = stripQuotes(raw);
  const candidates = buildCandidates(raw);
  const list: Locator[] = [];

  if (looksLikeCssSelector(target)) {
    list.push(root.locator(target));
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

    list.push(root.getByTestId(c));
    for (const r of clickRoles) list.push(root.getByRole(r, { name: re }));
    list.push(root.getByLabel(re));
    list.push(root.getByAltText(re));
    list.push(root.getByTitle(re));
    list.push(root.getByText(c, { exact: true }));
    list.push(root.getByText(re));

    list.push(root.locator(`[aria-label*="${attr}" i]`));
    list.push(root.locator(`[data-testid*="${attr}" i]`));
    list.push(root.locator(`[data-test*="${attr}" i]`));
    list.push(root.locator(`[title*="${attr}" i]`));
    list.push(root.locator(`a[href*="${attr}" i]`));

    // Common test-id conventions
    list.push(root.locator(`[data-cy*="${attr}" i]`));
    list.push(root.locator(`[data-qa*="${attr}" i]`));
    list.push(root.locator(`[data-e2e*="${attr}" i]`));
    list.push(root.locator(`[name*="${attr}" i]`));

    // Broadest catch-all: any interactive element whose visible text contains the label.
    // Placed last so precise role/attribute matches take priority in Phase 1.
    list.push(
      root
        .locator(
          'button, a, [role="button"], [role="link"], input[type="submit"], input[type="button"], label',
        )
        .filter({ hasText: re }),
    );
  }

  // For submit-flavoured targets add bare submit controls (no text matching needed)
  const primaryCandidate = candidates[0] ?? '';
  if (
    /\b(submit|sign[\s-]?in|log[\s-]?in|login|signin|continue|proceed|next|register|sign[\s-]?up|signup|save|confirm|done|finish|complete)\b/i.test(
      primaryCandidate,
    )
  ) {
    list.push(root.locator('button[type="submit"]'));
    list.push(root.locator('input[type="submit"]'));
  }

  return list;
}

function buildScrollLocators(root: LocatorRoot, raw: string): Locator[] {
  const target = stripQuotes(raw);
  const candidates = buildCandidates(raw);
  const list: Locator[] = [];

  if (looksLikeCssSelector(target)) {
    list.push(root.locator(target));
  }

  // Exact semantic tag match — handles "footer", "header", "main", "nav"
  const semanticTags = ['footer', 'header', 'main', 'nav', 'section', 'aside', 'article'];
  if (semanticTags.includes(target.toLowerCase())) {
    list.push(root.locator(target.toLowerCase()));
  }

  for (const c of candidates) {
    const re = new RegExp(escapeRegex(c), 'i');
    const attr = escapeAttr(c);

    // ARIA landmark roles
    list.push(root.getByRole('region', { name: re }));
    list.push(root.getByRole('heading', { name: re }));
    list.push(root.getByRole('navigation', { name: re }));
    list.push(root.getByRole('article', { name: re }));
    list.push(root.getByRole('complementary', { name: re }));

    // Interactive elements that may also be scroll targets
    list.push(root.getByRole('button', { name: re }));
    list.push(root.getByRole('link', { name: re }));

    // Text-based
    list.push(root.getByText(c, { exact: true }));
    list.push(root.getByText(re));

    // Attribute-based
    list.push(root.locator(`[aria-label*="${attr}" i]`));
    list.push(root.locator(`[id*="${attr}" i]`));
    list.push(root.locator(`[data-testid*="${attr}" i]`));

    // Structural HTML elements containing matching text
    list.push(root.locator('footer').filter({ hasText: re }));
    list.push(root.locator('header').filter({ hasText: re }));
    list.push(root.locator('section').filter({ hasText: re }));
    list.push(root.locator('main').filter({ hasText: re }));
    list.push(root.locator('nav').filter({ hasText: re }));
  }

  return list;
}

function buildFillableLocators(root: LocatorRoot, raw: string): Locator[] {
  const target = stripQuotes(raw);
  const candidates = buildCandidates(raw);
  const list: Locator[] = [];

  if (looksLikeCssSelector(target)) {
    list.push(root.locator(target));
  }

  const fillRoles = ['textbox', 'searchbox', 'combobox', 'spinbutton'] as const;

  for (const c of candidates) {
    const re = new RegExp(escapeRegex(c), 'i');
    const attr = escapeAttr(c);

    list.push(root.getByLabel(re));
    list.push(root.getByPlaceholder(re));
    for (const r of fillRoles) list.push(root.getByRole(r, { name: re }));
    list.push(root.getByTestId(c));

    list.push(root.locator(`input[name="${attr}"]`));
    list.push(root.locator(`textarea[name="${attr}"]`));
    list.push(root.locator(`input[id="${attr}"]`));
    list.push(root.locator(`textarea[id="${attr}"]`));
    list.push(root.locator(`input[aria-label*="${attr}" i]`));
    list.push(root.locator(`textarea[aria-label*="${attr}" i]`));
    list.push(root.locator(`input[placeholder*="${attr}" i]`));
    list.push(root.locator(`textarea[placeholder*="${attr}" i]`));
    list.push(root.locator(`[contenteditable="true"][aria-label*="${attr}" i]`));

    // Common test-id conventions
    list.push(root.locator(`[data-cy*="${attr}" i]`));
    list.push(root.locator(`[data-qa*="${attr}" i]`));
    list.push(root.locator(`[data-e2e*="${attr}" i]`));

    // Typed input selectors — name / aria-label / placeholder partial match
    list.push(root.locator(`input[type="text"][name*="${attr}" i]`));
    list.push(root.locator(`input[type="email"][name*="${attr}" i]`));
    list.push(root.locator(`input[type="password"][name*="${attr}" i]`));
    list.push(root.locator(`input[type="search"][name*="${attr}" i]`));
    list.push(root.locator(`input[type="tel"][name*="${attr}" i]`));
    list.push(root.locator(`input[type="text"][aria-label*="${attr}" i]`));
    list.push(root.locator(`input[type="email"][aria-label*="${attr}" i]`));
    list.push(root.locator(`input[type="password"][aria-label*="${attr}" i]`));
    list.push(root.locator(`input[type="search"][aria-label*="${attr}" i]`));
    list.push(root.locator(`input[type="text"][placeholder*="${attr}" i]`));
    list.push(root.locator(`input[type="search"][placeholder*="${attr}" i]`));
    list.push(root.locator(`[contenteditable]:not([contenteditable="false"])[name*="${attr}" i]`));
  }

  return list;
}

// File-input locators for `upload`. When no target is given, any file input matches.
function buildFileInputLocators(root: LocatorRoot, raw: string): Locator[] {
  const target = stripQuotes(raw);
  const list: Locator[] = [];
  if (!target) {
    list.push(root.locator('input[type="file"]'));
    return list;
  }
  if (looksLikeCssSelector(target)) list.push(root.locator(target));
  for (const c of buildCandidates(raw)) {
    const re = new RegExp(escapeRegex(c), 'i');
    const attr = escapeAttr(c);
    list.push(root.getByLabel(re));
    list.push(root.getByTestId(c));
    list.push(root.locator(`input[type="file"][name*="${attr}" i]`));
    list.push(root.locator(`input[type="file"][id*="${attr}" i]`));
    list.push(root.locator(`input[type="file"][aria-label*="${attr}" i]`));
  }
  // Fallback: the first file input on the surface.
  list.push(root.locator('input[type="file"]'));
  return list;
}

async function resolveAndAct(
  locators: Locator[],
  action: (loc: Locator) => Promise<void>,
  label: string,
  opts?: { nth?: number; timeoutMs?: number },
): Promise<void> {
  // nth=1 (default) picks .nth(0) === .first(), so the default path is unchanged.
  const nth = opts?.nth && opts.nth > 0 ? opts.nth : 1;
  const idx = nth - 1;
  const raceTimeout = opts?.timeoutMs ?? DEFAULT_VISIBLE_RACE_TIMEOUT_MS;

  // Phase 1: all count() calls in parallel — single DOM round-trip for the whole candidate set.
  // A strategy must have at least `nth` matches to satisfy the requested index.
  const counts = await Promise.all(locators.map((loc) => loc.count().catch(() => 0)));

  let lastError: unknown;
  for (let i = 0; i < locators.length; i += 1) {
    if ((counts[i] ?? 0) >= nth) {
      const pick = locators[i].nth(idx);
      await pick.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
      try {
        await action(pick);
        return;
      } catch (err) {
        // Hard navigation/close errors should propagate immediately
        if (err instanceof Error && /closed|navigated/i.test(err.message)) throw err;
        lastError = err;
      }
    }
  }

  // Phase 2: nothing was visible yet (SPA async render) — race all locators simultaneously.
  // Attach .catch on each sub-promise so the losers don't produce unhandled rejections
  // after Promise.any resolves.
  let winner: Locator;
  try {
    winner = await Promise.any(
      locators.map((loc): Promise<Locator> => {
        const p = (async (): Promise<Locator> => {
          const pick = loc.nth(idx);
          await pick.waitFor({ state: 'visible', timeout: raceTimeout });
          return pick;
        })();
        p.catch(() => {});
        return p;
      }),
    );
  } catch {
    const detail = lastError instanceof Error ? `: ${lastError.message}` : '';
    throw new Error(`Element not found for: ${label}${detail}`);
  }

  await winner.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
  try {
    await action(winner);
  } catch (err) {
    const detail = err instanceof Error ? `: ${err.message}` : '';
    throw new Error(`Found element but action failed for ${label}${detail}`);
  }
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

// Enriched-snapshot extraction limits — keep the curated element list token-cheap.
const SNAPSHOT_NODE_CAP = 150;
const SNAPSHOT_TEXT_MAX = 80;
const SNAPSHOT_ATTR_MAX = 60;

// Shape produced inside the browser by the DOM walk. Crosses the page.evaluate
// boundary as `unknown` and must be validated Node-side before use.
interface RawSnapshotElement {
  ref: number;
  tag: string;
  role?: string;
  type?: string;
  text?: string;
  id?: string;
  testId?: string;
  name?: string;
  cls?: string;
  placeholder?: string;
  ariaLabel?: string;
  href?: string;
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  visible: boolean;
  rect?: { x: number; y: number; w: number; h: number };
}

interface RawWalkResult {
  elements: RawSnapshotElement[];
  truncated: boolean;
}

function isRawWalkResult(value: unknown): value is RawWalkResult {
  if (typeof value !== 'object' || value === null) return false;
  if (!('elements' in value && 'truncated' in value)) return false;
  const v = value as Record<'elements' | 'truncated', unknown>;
  return Array.isArray(v.elements) && typeof v.truncated === 'boolean';
}

function isRawSnapshotElement(value: unknown): value is RawSnapshotElement {
  if (typeof value !== 'object' || value === null) return false;
  if (!('ref' in value && 'tag' in value && 'visible' in value)) return false;
  const v = value as Record<'ref' | 'tag' | 'visible', unknown>;
  return typeof v.ref === 'number' && typeof v.tag === 'string' && typeof v.visible === 'boolean';
}

// Validated raw → public SnapshotElement. The browser already truncated/shaped the
// values; this is a field copy that drops any keys the guard could not vouch for.
function toSnapshotElement(raw: RawSnapshotElement): SnapshotElement {
  const el: SnapshotElement = { ref: raw.ref, tag: raw.tag, visible: raw.visible };
  if (typeof raw.role === 'string') el.role = raw.role;
  if (typeof raw.type === 'string') el.type = raw.type;
  if (typeof raw.text === 'string') el.text = raw.text;
  if (typeof raw.id === 'string') el.id = raw.id;
  if (typeof raw.testId === 'string') el.testId = raw.testId;
  if (typeof raw.name === 'string') el.name = raw.name;
  if (typeof raw.cls === 'string') el.cls = raw.cls;
  if (typeof raw.placeholder === 'string') el.placeholder = raw.placeholder;
  if (typeof raw.ariaLabel === 'string') el.ariaLabel = raw.ariaLabel;
  if (typeof raw.href === 'string') el.href = raw.href;
  if (typeof raw.value === 'string') el.value = raw.value;
  if (typeof raw.checked === 'boolean') el.checked = raw.checked;
  if (typeof raw.disabled === 'boolean') el.disabled = raw.disabled;
  if (
    raw.rect &&
    typeof raw.rect.x === 'number' &&
    typeof raw.rect.y === 'number' &&
    typeof raw.rect.w === 'number' &&
    typeof raw.rect.h === 'number'
  ) {
    el.rect = { x: raw.rect.x, y: raw.rect.y, w: raw.rect.w, h: raw.rect.h };
  }
  return el;
}

// Quotes embedded in an element description usually delimit the accessible
// name ('"Get started" link') — locators built from the raw string never match.
// Returns the quoted core first, then the full (outer-quote-stripped) text.
function detTargetVariants(target: string): string[] {
  const variants = [stripQuotes(target)];
  const quoted = target.match(/"([^"]+)"|'([^']+)'/);
  const core = quoted?.[1] ?? quoted?.[2];
  if (core && !variants.includes(core)) variants.unshift(core);
  return variants;
}

// Deterministic-assert timeouts. Present mirrors the click/fill action timeout;
// the others are shorter because their conditions normally hold immediately.
const DET_PRESENT_TIMEOUT_MS = 5000;
const DET_URL_TIMEOUT_MS = 3000;
const DET_STATE_TIMEOUT_MS = 3000;
const DET_COUNT_TIMEOUT_MS = 3000;
const DET_POLL_INTERVAL_MS = 150;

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

  // Enriched snapshot cache. Reused across reads until a DOM-mutating action
  // invalidates it. Starts dirty so the first request always captures.
  private snapshotCache: PageSnapshot | null = null;

  private snapshotDirty = true;

  private snapshotInFlight: Promise<PageSnapshot> | null = null;

  // Set by the page 'crash' event. A crashed renderer poisons every later action,
  // so we recreate the page before the next navigation rather than cascade-failing.
  private pageCrashed = false;

  async launch(
    device: DeviceProfile,
    network?: NetworkProfile,
    headless = true,
    disableCors = false,
    storageStatePath?: string,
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

    // Start the context from a saved Session (cached or explicit) so the run begins
    // authenticated. Guarded: a missing file would make newContext throw.
    if (storageStatePath && existsSync(storageStatePath)) {
      contextOptions.storageState = storageStatePath;
    }

    this.context = await this.browser.newContext(contextOptions);

    // When run under tsx/esbuild (keepNames), functions passed to page.evaluate are
    // serialized with injected `__name(...)` helper calls that don't exist in the browser,
    // producing "ReferenceError: __name is not defined". Polyfill it as a no-op identity.
    // Passed as a string so esbuild cannot re-inject `__name` into the polyfill itself.
    await this.context.addInitScript('globalThis.__name = globalThis.__name || ((fn) => fn);');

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

    this.page = this.newTrackedPage(await this.context.newPage());
  }

  async login(cred: AuthConfig, baseUrl?: string, screenshotPath?: string): Promise<LoginOutcome> {
    return performLoginWithRetry(this.getPage(), cred, baseUrl, screenshotPath);
  }

  async saveSession(path: string): Promise<void> {
    if (!this.context) throw new Error('saveSession: engine not launched');
    await this.context.storageState({ path });
  }

  // Wires a 'crash' listener so a renderer crash flips a flag instead of silently
  // leaving a dead page behind.
  private newTrackedPage(page: Page): Page {
    page.on('crash', () => {
      this.pageCrashed = true;
    });
    return page;
  }

  private getPage(): Page {
    if (!this.page) throw new Error('Engine not launched. Call launch() first.');
    return this.page;
  }

  // Resolves the Nth page (1-based) in the browser context for a `tab=` modifier.
  private getTabPage(tab: number): Page {
    if (!this.context) throw new Error('Engine not launched. Call launch() first.');
    const pages = this.context.pages();
    const p = pages[tab - 1];
    if (!p) throw new Error(`Tab ${tab} not found — ${pages.length} tab(s) open`);
    return p;
  }

  // Resolves an iframe by name, then url, then title fragment (for a `frame=` modifier).
  private static async resolveFrame(page: Page, ref: string): Promise<Frame> {
    const clean = stripQuotes(ref);
    const needle = clean.toLowerCase();
    const frames = page.frames();
    const byName = frames.find(
      (f) => f.name() === clean || f.name().toLowerCase().includes(needle),
    );
    if (byName) return byName;
    const byUrl = frames.find((f) => f.url().toLowerCase().includes(needle));
    if (byUrl) return byUrl;
    for (const f of frames) {
      // eslint-disable-next-line no-await-in-loop -- frame titles must be probed serially
      const title = await f.title().catch(() => '');
      if (title.toLowerCase().includes(needle)) return f;
    }
    throw new Error(`frame not found: "${ref}"`);
  }

  // Resolves the page + frame surface a step acts on (tab/frame modifiers). Stateless:
  // nothing persists between steps.
  private async resolveSurface(opts?: StepActOptions): Promise<{ page: Page; root: Page | Frame }> {
    const page = opts?.tab ? this.getTabPage(opts.tab) : this.getPage();
    if (opts?.frame) {
      const frame = await PlaywrightEngine.resolveFrame(page, opts.frame);
      return { page, root: frame };
    }
    return { page, root: page };
  }

  // Landmark-aware container resolution for a `within=` scope. Throws when the
  // container cannot be found (the caller surfaces this as a step failure unless the
  // step is optional).
  private static async resolveContainer(root: Page | Frame, scope: string): Promise<Locator> {
    const clean = stripQuotes(scope);
    const key = clean.toLowerCase();
    const re = new RegExp(escapeRegex(clean), 'i');
    const attr = escapeAttr(clean);
    const candidates: Locator[] = [];
    const landmark = LANDMARK_ROLES[key];
    if (landmark) candidates.push(root.getByRole(landmark));
    if (['header', 'footer', 'main', 'nav', 'aside', 'section'].includes(key)) {
      candidates.push(root.locator(key));
    }
    candidates.push(root.getByRole('region', { name: re }));
    candidates.push(root.locator(`[aria-label*="${attr}" i]`));
    candidates.push(root.getByTestId(clean));
    if (looksLikeCssSelector(clean)) candidates.push(root.locator(clean));

    const counts = await Promise.all(candidates.map((c) => c.count().catch(() => 0)));
    for (let i = 0; i < candidates.length; i += 1) {
      if ((counts[i] ?? 0) > 0) return candidates[i].first();
    }
    throw new Error(`within: container not found for "${scope}"`);
  }

  // The element-builder root for an action: the page/frame surface, optionally narrowed
  // to a within= container. `page` is returned for page-level operations (scroll, waits).
  private async actRoot(opts?: StepActOptions): Promise<{ page: Page; root: LocatorRoot }> {
    const { page, root } = await this.resolveSurface(opts);
    if (opts?.within) {
      const container = await PlaywrightEngine.resolveContainer(root, opts.within);
      return { page, root: container };
    }
    return { page, root };
  }

  // SPA settle: wait for a framework to render meaningful content beyond the shell.
  // Shared by navigate and reload.
  private static async waitForContent(page: Page): Promise<void> {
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
  }

  // Replaces a crashed page with a fresh one from the same context so subsequent
  // tests can proceed. Returns true if a recovery happened.
  private async recoverIfCrashed(): Promise<boolean> {
    if (!this.pageCrashed || !this.context) return false;
    process.stdout.write('  [recover] renderer crashed — recreating page\n');
    try {
      await this.page?.close();
    } catch {
      // already dead — ignore
    }
    this.page = this.newTrackedPage(await this.context.newPage());
    this.pageCrashed = false;
    this.axeCoreLoaded = false;
    this.invalidateSnapshot();
    return true;
  }

  async navigate(url: string): Promise<void> {
    await this.recoverIfCrashed();
    let page = this.getPage();
    process.stdout.write(`  [navigate] → ${url}\n`);
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    } catch (err) {
      // A renderer crash during goto is recoverable — recreate the page and retry once.
      const crashed = err instanceof Error && /crash/i.test(err.message);
      if (!crashed) throw err;
      this.pageCrashed = true;
      await this.recoverIfCrashed();
      page = this.getPage();
      await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    }
    // Wait for SPA frameworks (React/Vue/etc.) to render meaningful content beyond the shell div
    await PlaywrightEngine.waitForContent(page);
    this.axeCoreLoaded = false;
    this.invalidateSnapshot();
    process.stdout.write(`  [navigate] landed on ${page.url()}\n`);
  }

  // Discards the cached snapshot — called by every DOM-mutating action so the next
  // read re-captures. Read-only methods (waitFor, screenshot, snapshot getters) do not.
  private invalidateSnapshot(): void {
    this.snapshotCache = null;
    this.snapshotDirty = true;
  }

  // Per-step modifier slice passed to resolveAndAct (nth + timeout).
  private static actOpts(opts?: StepActOptions): { nth?: number; timeoutMs?: number } {
    return { nth: opts?.nth, timeoutMs: opts?.timeoutMs };
  }

  async click(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const timeout = opts?.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
    this.invalidateSnapshot();
    await resolveAndAct(
      buildClickableLocators(root, target),
      async (loc) => {
        try {
          await loc.click({ timeout });
        } catch (err) {
          // Element exists but isn't clickable (overlay, transition). Fall back to DOM click.
          await loc.evaluate((el: Element) => {
            if (el instanceof HTMLElement) el.click();
          });
          if (err instanceof Error && /closed|navigated/i.test(err.message)) throw err;
        }
      },
      `click "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async fill(target: string, value: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const resolved = value.replace(/\$\{(\w+)\}/g, (_, key: string) => process.env[key] ?? value);
    const timeout = opts?.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
    this.invalidateSnapshot();
    await resolveAndAct(
      buildFillableLocators(root, target),
      (loc) => loc.fill(resolved, { timeout }),
      `fill "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async hover(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const timeout = opts?.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
    this.invalidateSnapshot();
    await resolveAndAct(
      buildClickableLocators(root, target),
      (loc) => loc.hover({ timeout }),
      `hover "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async check(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const timeout = opts?.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
    this.invalidateSnapshot();
    await resolveAndAct(
      buildClickableLocators(root, target),
      (loc) => loc.check({ timeout }),
      `check "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async uncheck(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const timeout = opts?.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
    this.invalidateSnapshot();
    await resolveAndAct(
      buildClickableLocators(root, target),
      (loc) => loc.uncheck({ timeout }),
      `uncheck "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async clear(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const timeout = opts?.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
    this.invalidateSnapshot();
    await resolveAndAct(
      buildFillableLocators(root, target),
      (loc) => loc.clear({ timeout }),
      `clear "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async doubleClick(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const timeout = opts?.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
    this.invalidateSnapshot();
    await resolveAndAct(
      buildClickableLocators(root, target),
      (loc) => loc.dblclick({ timeout }),
      `double-click "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async rightClick(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const timeout = opts?.timeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS;
    this.invalidateSnapshot();
    await resolveAndAct(
      buildClickableLocators(root, target),
      (loc) => loc.click({ button: 'right', timeout }),
      `right-click "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async upload(target: string, files: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    const paths = files
      .split(',')
      .map((f) => stripQuotes(f.trim()))
      .filter(Boolean);
    this.invalidateSnapshot();
    await resolveAndAct(
      buildFileInputLocators(root, target),
      (loc) => loc.setInputFiles(paths),
      `upload to "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async focus(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    this.invalidateSnapshot();
    await resolveAndAct(
      [...buildFillableLocators(root, target), ...buildClickableLocators(root, target)],
      (loc) => loc.focus(),
      `focus "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async blur(target: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    this.invalidateSnapshot();
    await resolveAndAct(
      [...buildFillableLocators(root, target), ...buildClickableLocators(root, target)],
      (loc) => loc.blur(),
      `blur "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async reload(): Promise<void> {
    const page = this.getPage();
    this.invalidateSnapshot();
    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await PlaywrightEngine.waitForContent(page);
    this.axeCoreLoaded = false;
  }

  async back(): Promise<void> {
    this.invalidateSnapshot();
    await this.getPage().goBack({ waitUntil: 'load', timeout: 30000 });
  }

  async forward(): Promise<void> {
    this.invalidateSnapshot();
    await this.getPage().goForward({ waitUntil: 'load', timeout: 30000 });
  }

  async resize(width: number, height: number): Promise<void> {
    // Viewport changes shift element rects/visibility, so the cached snapshot goes stale.
    this.invalidateSnapshot();
    await this.getPage().setViewportSize({ width, height });
  }

  armDialog(dialog: DialogModifier): void {
    // One-shot handler armed immediately before the provoking action. page.once
    // auto-removes after the first dialog, so no persistent state leaks.
    this.getPage().once('dialog', (d) => {
      if (dialog.action === 'accept') {
        void d.accept(dialog.promptText);
      } else {
        void d.dismiss();
      }
    });
  }

  async scroll(target?: string, opts?: StepActOptions): Promise<void> {
    const { page, root } = await this.actRoot(opts);
    // Scrolling shifts getBoundingClientRect and viewport-visibility, so element
    // rects/visibility in a cached snapshot would go stale.
    this.invalidateSnapshot();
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
      buildScrollLocators(root, target),
      (loc) => loc.scrollIntoViewIfNeeded({ timeout: opts?.timeoutMs ?? 3000 }),
      `scroll to "${target}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async select(target: string, value: string, opts?: StepActOptions): Promise<void> {
    const { root } = await this.actRoot(opts);
    this.invalidateSnapshot();
    await root
      .locator(target)
      .first()
      .selectOption(value, { timeout: opts?.timeoutMs ?? 10000 });
  }

  async waitFor(condition: string, opts?: StepActOptions): Promise<void> {
    const { page, root } = await this.actRoot(opts);
    const ms = parseInt(condition, 10);
    if (!Number.isNaN(ms)) {
      await page.waitForTimeout(ms);
      return;
    }
    const timeout = opts?.timeoutMs ?? 10000;
    // Combine clickable + fillable so we can wait for any element type
    await resolveAndAct(
      [...buildClickableLocators(root, condition), ...buildFillableLocators(root, condition)],
      (loc) => loc.waitFor({ state: 'visible', timeout }),
      `wait for "${condition}"`,
      PlaywrightEngine.actOpts(opts),
    );
  }

  async press(key: string, opts?: StepActOptions): Promise<void> {
    const { page } = await this.resolveSurface(opts);
    this.invalidateSnapshot();
    await page.keyboard.press(key);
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

  // Thin projection of the (cached) enriched snapshot down to the legacy UISnapshot
  // shape, so there is a single capture path.
  async getAriaSnapshot(): Promise<UISnapshot> {
    const { url, title, ariaTree } = await this.getPageSnapshot();
    return { url, title, ariaTree };
  }

  // Returns the cached enriched snapshot when clean; otherwise captures a fresh one.
  // Concurrent calls while a capture is in flight share the same promise.
  async getPageSnapshot(): Promise<PageSnapshot> {
    if (!this.snapshotDirty && this.snapshotCache !== null) {
      return this.snapshotCache;
    }
    if (this.snapshotInFlight !== null) {
      return this.snapshotInFlight;
    }
    const capture = this.captureSnapshot();
    this.snapshotInFlight = capture;
    try {
      const snap = await capture;
      this.snapshotCache = snap;
      this.snapshotDirty = false;
      return snap;
    } finally {
      this.snapshotInFlight = null;
    }
  }

  // Captures the ARIA tree, title, and a curated DOM element layer in one round-trip
  // each. The DOM walk runs entirely in-page via a single TreeWalker pass, so its
  // cost is one IPC regardless of DOM size.
  private async captureSnapshot(): Promise<PageSnapshot> {
    const page = this.getPage();
    const [ariaTree, title, rawWalk] = await Promise.all([
      page.locator('body').ariaSnapshot(),
      page.title(),
      page
        .evaluate(
          ({ cap, textMax, attrMax }): RawWalkResult => {
            const out: RawSnapshotElement[] = [];
            let truncated = false;

            const trunc = (s: string | null | undefined, n: number): string | undefined => {
              if (!s) return undefined;
              const t = s.replace(/\s+/g, ' ').trim();
              if (!t) return undefined;
              return t.length > n ? `${t.slice(0, n)}…` : t;
            };

            const TEST_ATTRS = ['data-testid', 'data-test', 'data-cy', 'data-qa', 'data-e2e'];
            const INTERACTIVE = new Set([
              'a',
              'button',
              'input',
              'select',
              'textarea',
              'option',
              'label',
              'summary',
            ]);
            const ROLE_RE =
              /^(button|link|tab|menuitem|checkbox|radio|switch|option|textbox|combobox|searchbox|navigation|region|main|banner|contentinfo|heading)$/;

            const isVisible = (el: Element): boolean => {
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0) return false;
              const st = window.getComputedStyle(el);
              if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') {
                return false;
              }
              return r.bottom > 0 && r.top < window.innerHeight + 200;
            };

            const isCandidate = (el: Element): boolean => {
              const tag = el.tagName.toLowerCase();
              if (INTERACTIVE.has(tag)) return true;
              const role = el.getAttribute('role');
              if (role && ROLE_RE.test(role)) return true;
              if (el.hasAttribute('contenteditable')) return true;
              return TEST_ATTRS.some((a) => el.hasAttribute(a));
            };

            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            let ref = 0;
            let node: Node | null = walker.currentNode;
            while (node) {
              if (node instanceof Element && isCandidate(node)) {
                if (out.length >= cap) {
                  truncated = true;
                  break;
                }
                const el = node;
                const tag = el.tagName.toLowerCase();
                const testId =
                  TEST_ATTRS.map((a) => el.getAttribute(a)).find((v) => v) ?? undefined;
                const visible = isVisible(el);
                const rect = visible ? el.getBoundingClientRect() : undefined;

                let value: string | undefined;
                if (el instanceof HTMLInputElement) {
                  if (el.type === 'password') {
                    value = el.value ? '••••' : undefined;
                  } else {
                    value = el.value;
                  }
                } else if (el instanceof HTMLTextAreaElement) {
                  value = el.value;
                } else if (el instanceof HTMLSelectElement) {
                  value = el.value;
                }

                let checked: boolean | undefined;
                if (
                  el instanceof HTMLInputElement &&
                  (el.type === 'checkbox' || el.type === 'radio')
                ) {
                  checked = el.checked;
                }

                let disabled: boolean | undefined;
                if (
                  el instanceof HTMLButtonElement ||
                  el instanceof HTMLInputElement ||
                  el instanceof HTMLSelectElement ||
                  el instanceof HTMLTextAreaElement
                ) {
                  disabled = el.disabled;
                }

                ref += 1;
                const entry: RawSnapshotElement = { ref, tag, visible };
                const role = el.getAttribute('role');
                if (role) entry.role = role;
                const type = el.getAttribute('type');
                if (type) entry.type = type;
                // textContent (not innerText) — innerText forces a synchronous reflow
                // per node, which is prohibitively expensive on large pages.
                const text = trunc(el.textContent, textMax);
                if (text) entry.text = text;
                if (el.id) entry.id = el.id;
                if (testId) entry.testId = testId;
                const name = el.getAttribute('name');
                if (name) entry.name = name;
                const cls = trunc(el.getAttribute('class'), attrMax);
                if (cls) entry.cls = cls;
                const placeholder = el.getAttribute('placeholder');
                if (placeholder) entry.placeholder = placeholder;
                const ariaLabel = el.getAttribute('aria-label');
                if (ariaLabel) entry.ariaLabel = ariaLabel;
                if (tag === 'a') {
                  const href = trunc(el.getAttribute('href'), attrMax);
                  if (href) entry.href = href;
                }
                const vtrunc = trunc(value, attrMax);
                if (vtrunc !== undefined) entry.value = vtrunc;
                if (checked !== undefined) entry.checked = checked;
                if (disabled !== undefined) entry.disabled = disabled;
                if (rect) {
                  entry.rect = {
                    x: Math.round(rect.x),
                    y: Math.round(rect.y),
                    w: Math.round(rect.width),
                    h: Math.round(rect.height),
                  };
                }
                out.push(entry);
              }
              node = walker.nextNode();
            }

            return { elements: out, truncated };
          },
          { cap: SNAPSHOT_NODE_CAP, textMax: SNAPSHOT_TEXT_MAX, attrMax: SNAPSHOT_ATTR_MAX },
        )
        // The curated element layer is an enhancement, never a hard dependency.
        // If the walk fails (e.g. the page is mid-navigation), fall back to aria-only.
        .catch((): RawWalkResult | null => null),
    ]);

    const elements: SnapshotElement[] = isRawWalkResult(rawWalk)
      ? rawWalk.elements.filter(isRawSnapshotElement).map(toSnapshotElement)
      : [];
    const truncated = isRawWalkResult(rawWalk) ? rawWalk.truncated : false;
    return { url: page.url(), title, ariaTree, elements, truncated };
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

  // ─── Deterministic assertion checks ───────────────────────────────────────
  // All read-only: no invalidateSnapshot(), no scrolling. An assert window may
  // interleave these with AI-evaluated asserts against one coherent snapshot.

  // True when at least one match is actually rendered (display/visibility/box).
  private static async anyVisible(loc: Locator): Promise<boolean> {
    return loc
      .evaluateAll((els) =>
        els.some((el) => {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        }),
      )
      .catch(() => false);
  }

  async assertTextPresent(text: string, opts?: StepActOptions): Promise<boolean> {
    const { page, root } = await this.actRoot(opts);
    const t = stripQuotes(text);
    const timeout = opts?.timeoutMs ?? DET_PRESENT_TIMEOUT_MS;

    // Page title satisfies "title contains X" assertions without a DOM match
    const title = await page.title().catch(() => '');
    if (t && title.toLowerCase().includes(t.toLowerCase())) return true;

    const re = new RegExp(escapeRegex(t), 'i');
    const locators = [
      root.getByText(t, { exact: true }),
      root.getByText(re),
      root.getByRole('heading', { name: re }),
      root.locator(`[aria-label*="${escapeAttr(t)}" i]`),
    ];

    // Auto-retrying visibility race, same shape as resolveAndAct phase 2
    try {
      await Promise.any(
        locators.map((loc): Promise<void> => {
          const p = loc.first().waitFor({ state: 'visible', timeout });
          p.catch(() => {});
          return p;
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  async assertTextAbsent(text: string, withinMs: number, opts?: StepActOptions): Promise<boolean> {
    const { page, root } = await this.actRoot(opts);
    const t = stripQuotes(text);
    const loc = root.getByText(new RegExp(escapeRegex(t), 'i'));

    // Two-sample settle check: absent now AND still absent after the window,
    // so late-arriving toasts within the window still fail the assertion.
    if (await PlaywrightEngine.anyVisible(loc)) return false;
    await page.waitForTimeout(withinMs);
    return !(await PlaywrightEngine.anyVisible(loc));
  }

  async assertUrlContains(fragment: string, opts?: StepActOptions): Promise<boolean> {
    const { page } = await this.resolveSurface(opts);
    const f = stripQuotes(fragment).toLowerCase();
    const timeout = opts?.timeoutMs ?? DET_URL_TIMEOUT_MS;
    if (page.url().toLowerCase().includes(f)) return true;
    // Handle an in-flight redirect before declaring a miss
    try {
      await page.waitForURL((url) => url.href.toLowerCase().includes(f), { timeout });
      return true;
    } catch {
      return false;
    }
  }

  async assertElementState(
    target: string,
    state: 'enabled' | 'disabled' | 'visible' | 'hidden',
    opts?: StepActOptions,
  ): Promise<boolean> {
    const { page, root } = await this.actRoot(opts);
    const nth = opts?.nth && opts.nth > 0 ? opts.nth : 1;
    const idx = nth - 1;
    const timeout = opts?.timeoutMs ?? DET_STATE_TIMEOUT_MS;
    const locators = detTargetVariants(target).flatMap((t) => [
      ...buildClickableLocators(root, t),
      ...buildFillableLocators(root, t),
    ]);
    const counts = await Promise.all(locators.map((loc) => loc.count().catch(() => 0)));
    const matched = locators.filter((_, i) => (counts[i] ?? 0) >= nth);

    if (state === 'visible') {
      // Race ALL candidates: a strategy can match a hidden duplicate (e.g. a
      // collapsed nav clone) — any candidate becoming visible satisfies the
      // assert. When nothing is in the DOM yet, race everything and let
      // waitFor catch an async render.
      const race = matched.length > 0 ? matched : locators;
      try {
        await Promise.any(
          race.map((loc): Promise<void> => {
            const p = loc.nth(idx).waitFor({ state: 'visible', timeout });
            p.catch(() => {});
            return p;
          }),
        );
        return true;
      } catch {
        return false;
      }
    }

    if (matched.length === 0) {
      // Not in the DOM at all: that satisfies "hidden", nothing else
      return state === 'hidden';
    }

    const el = matched[0].nth(idx);
    try {
      if (state === 'hidden') {
        await el.waitFor({ state: 'hidden', timeout });
        return true;
      }
      const deadline = Date.now() + timeout;
      for (;;) {
        const enabled = await el.isEnabled();
        if (state === 'enabled' ? enabled : !enabled) return true;
        if (Date.now() >= deadline) return false;
        await page.waitForTimeout(DET_POLL_INTERVAL_MS);
      }
    } catch {
      return false;
    }
  }

  async assertCount(target: string, n: number, opts?: StepActOptions): Promise<boolean> {
    const { page, root } = await this.actRoot(opts);
    const timeout = opts?.timeoutMs ?? DET_COUNT_TIMEOUT_MS;
    const locators = detTargetVariants(target).flatMap((t) => buildClickableLocators(root, t));
    const deadline = Date.now() + timeout;
    for (;;) {
      const counts = await Promise.all(locators.map((loc) => loc.count().catch(() => 0)));
      const found = counts.find((c) => c > 0);
      if (found === n || (found === undefined && n === 0)) return true;
      if (Date.now() >= deadline) return false;
      await page.waitForTimeout(DET_POLL_INTERVAL_MS);
    }
  }

  async close(): Promise<void> {
    await this.browser?.close();
    this.browser = null;
    this.context = null;
    this.page = null;
  }
}
