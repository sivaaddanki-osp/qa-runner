import matter from 'gray-matter';
import { readFileSync, existsSync } from 'fs';
import { basename, dirname, join } from 'path';
import type {
  TestSuite,
  TestCase,
  TestStep,
  SuiteConfig,
  Priority,
  NetworkProfile,
  StepType,
  AuthConfig,
  StepModifiers,
  DialogModifier,
} from '../types.js';

// Metadata keys recognised under a `## Test:` header. Used to distinguish a genuine
// (but misplaced) metadata line from arbitrary prose when warning.
const KNOWN_META_KEYS = new Set(['priority', 'tags', 'devices', 'depends_on', 'sla', 'network']);

function warn(message: string): void {
  process.stderr.write(`[parser] ${message}\n`);
}

// Expands ${VAR} references from the environment. Unset vars are left intact and
// reported, so a typo'd or missing variable is visible rather than silently empty.
// Exported for the assertion resolver, which expands classifier params at resolve
// time (classification itself is keyed on unexpanded step.raw).
export function expandEnv(value: string): string {
  return value.replace(/\$\{(\w+)\}/g, (whole, key: string) => {
    const resolved = process.env[key];
    if (resolved === undefined) {
      warn(`environment variable \${${key}} is not set — left unexpanded`);
      return whole;
    }
    return resolved;
  });
}

// Splits a comma-separated list honouring quotes (commas inside quotes don't split).
// Quote characters are dropped from the output, matching the array-field behaviour.
function splitTopLevel(inner: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote: string | null = null;
  for (const ch of inner) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ',') {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

// Splits a metadata array field (e.g. `[smoke, auth]` or `["a, b", c]`) into trimmed
// values, honouring quotes so commas inside quoted items don't mis-split.
function splitArrayField(value: string): string[] {
  const inner = value.trim().replace(/^\[/, '').replace(/\]$/, '');
  return splitTopLevel(inner).filter(Boolean);
}

function stripQuotes(s: string): string {
  return s.replace(/^["'`](.*)["'`]$/, '$1').trim();
}

// ── Step modifiers: the trailing `[key=value, flag, ...]` suffix ──────────────

// timeout=Ns | Nms | N (bare = ms). Returns ms, or null if not a valid duration.
function parseTimeout(value: string): number | null {
  const m = value.trim().match(/^(\d+)\s*(ms|s)?$/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return m[2]?.toLowerCase() === 's' ? n * 1000 : n;
}

// dialog=accept | dismiss | accept:"text". Returns null if the action is unknown.
function parseDialog(value: string): DialogModifier | null {
  const colon = value.indexOf(':');
  const action = (colon >= 0 ? value.slice(0, colon) : value).trim().toLowerCase();
  const text = colon >= 0 ? stripQuotes(value.slice(colon + 1).trim()) : undefined;
  if (action === 'accept') {
    return text !== undefined && text !== ''
      ? { action: 'accept', promptText: text }
      : { action: 'accept' };
  }
  if (action === 'dismiss') return { action: 'dismiss' };
  return null;
}

// Parses one `key`/`value` token into a StepModifiers patch, or null if the key (or its
// value) is not recognized — the caller decides whether an unrecognized token is a hard
// error (the suffix was already committed as a modifier list) or just prose.
function parseModifierToken(key: string, value: string): Partial<StepModifiers> | null {
  switch (key) {
    case 'timeout': {
      const ms = parseTimeout(value);
      return ms === null ? null : { timeoutMs: ms };
    }
    case 'nth': {
      const n = parseInt(value, 10);
      return Number.isNaN(n) || n < 1 ? null : { nth: n };
    }
    case 'within':
      return value ? { within: stripQuotes(value) } : null;
    case 'soft':
      return { soft: true };
    case 'optional':
      return { optional: true };
    case 'tab': {
      const n = parseInt(value, 10);
      return Number.isNaN(n) || n < 1 ? null : { tab: n };
    }
    case 'frame':
      return value ? { frame: stripQuotes(value) } : null;
    case 'dialog': {
      const d = parseDialog(value);
      return d ? { dialog: d } : null;
    }
    default:
      return null;
  }
}

// Parses the body inside `[...]`. Returns null when no token is a recognized modifier
// (the suffix is then left attached to the target — e.g. a CSS selector ending in `]`).
// Once at least one token IS recognized, the suffix is committed as a modifier list and
// any remaining unrecognized token throws — silent intent-loss is worse than failing loud.
function parseModifierBody(body: string): StepModifiers | null {
  const tokens = splitTopLevel(body)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return null;

  const mods: StepModifiers = {};
  const unrecognized: string[] = [];
  let recognized = 0;
  for (const tok of tokens) {
    const eq = tok.indexOf('=');
    const key = (eq >= 0 ? tok.slice(0, eq) : tok).trim().toLowerCase();
    const value = eq >= 0 ? tok.slice(eq + 1).trim() : '';
    const patch = parseModifierToken(key, value);
    if (patch) {
      Object.assign(mods, patch);
      recognized += 1;
    } else {
      unrecognized.push(tok);
    }
  }

  if (recognized === 0) return null;
  if (unrecognized.length > 0) {
    throw new Error(`unrecognized step modifier(s): ${unrecognized.join(', ')}`);
  }
  return mods;
}

// Peels a trailing `[...]` suffix off a step line. If the bracket body parses as a
// modifier list, returns the cleaned text + parsed modifiers; otherwise leaves the line
// intact (so `Click: [data-testid="x"]` keeps its CSS target).
function extractModifiers(clean: string): { text: string; modifiers?: StepModifiers } {
  const m = clean.match(/^(.*?)\s*\[([^\]]*)\]\s*$/s);
  if (!m) return { text: clean };
  const parsed = parseModifierBody(m[2]);
  if (!parsed) return { text: clean };
  return { text: m[1].trim(), modifiers: parsed };
}

// Maps a de-modifiered, de-bulleted step line to its verb. NOTE: `check` is a checkbox
// action, NOT an assert alias (ADR-0008) — only `assert`/`verify` route to assertions.
function resolveStepType(text: string): StepType {
  const lower = text.toLowerCase().trim();

  // No-argument verbs — exact-ish match so a label like "Back to home" isn't captured.
  if (/^(reload|refresh)(\s+(the\s+)?page)?$/.test(lower)) return 'reload';
  if (/^(go\s+)?back$/.test(lower)) return 'back';
  if (/^(go\s+)?forward$/.test(lower)) return 'forward';
  if (/^accept(\s+the)?\s+dialog$/.test(lower)) return 'accept-dialog';
  if (/^dismiss(\s+the)?\s+dialog$/.test(lower)) return 'dismiss-dialog';

  // Compound click verbs before the generic `click`.
  if (/^double[-\s]?click/.test(lower)) return 'double-click';
  if (/^right[-\s]?click/.test(lower)) return 'right-click';

  if (lower.startsWith('navigate')) return 'navigate';
  if (lower.startsWith('click')) return 'click';
  if (lower.startsWith('fill') || lower.startsWith('type') || lower.startsWith('enter'))
    return 'fill';
  if (lower.startsWith('uncheck')) return 'uncheck';
  if (lower.startsWith('check')) return 'check';
  if (lower.startsWith('assert') || lower.startsWith('verify')) return 'assert';
  if (lower.startsWith('clear')) return 'clear';
  if (lower.startsWith('upload')) return 'upload';
  if (lower.startsWith('screenshot')) return 'screenshot';
  if (lower.startsWith('wait')) return 'wait';
  if (lower.startsWith('hover')) return 'hover';
  if (lower.startsWith('scroll')) return 'scroll';
  if (lower.startsWith('select')) return 'select';
  if (lower.startsWith('press')) return 'press';
  if (lower.startsWith('focus')) return 'focus';
  if (lower.startsWith('blur')) return 'blur';
  if (lower.startsWith('resize')) return 'resize';
  return 'unknown';
}

// Verbs that take no target/value — returning the step as-is avoids the fallback that
// would otherwise stuff the whole line into `target`.
const NO_TARGET_TYPES: ReadonlySet<StepType> = new Set([
  'reload',
  'back',
  'forward',
  'accept-dialog',
  'dismiss-dialog',
]);

function parseStepInner(raw: string): TestStep {
  const withoutBullet = raw.replace(/^-\s*/, '').trim();
  const { text: clean, modifiers } = extractModifiers(withoutBullet);
  const type = resolveStepType(clean);
  const step: TestStep = { raw: clean, type };
  if (modifiers) step.modifiers = modifiers;

  if (NO_TARGET_TYPES.has(type)) return step;

  const navMatch = clean.match(/^navigate\s+to\s+(.+)$/i);
  if (navMatch) {
    step.target = navMatch[1].trim();
    return step;
  }

  if (type === 'double-click') {
    const m = clean.match(/^double[-\s]?click:?\s*(.+)$/i);
    if (m) {
      step.target = m[1].trim();
      return step;
    }
  }

  if (type === 'right-click') {
    const m = clean.match(/^right[-\s]?click:?\s*(.+)$/i);
    if (m) {
      step.target = m[1].trim();
      return step;
    }
  }

  if (type === 'check' || type === 'uncheck' || type === 'clear' || type === 'focus') {
    const m = clean.match(/^(?:check|uncheck|clear|focus):?\s*(.+)$/i);
    if (m) {
      step.target = m[1].trim();
      return step;
    }
  }

  if (type === 'blur') {
    const m = clean.match(/^blur:?\s*(.+)$/i);
    if (m) step.target = m[1].trim();
    return step; // bare "Blur" has no target
  }

  if (type === 'upload') {
    // "Upload: <file> to <target>" | "Upload <file> to <target>" | "Upload: <file>"
    const withTarget = clean.match(/^upload:?\s*(.+?)\s+to\s+(.+)$/i);
    if (withTarget) {
      step.value = withTarget[1].trim();
      step.target = withTarget[2].trim();
      return step;
    }
    const fileOnly = clean.match(/^upload:?\s*(.+)$/i);
    if (fileOnly) {
      step.value = fileOnly[1].trim();
      return step;
    }
  }

  if (type === 'resize') {
    const m = clean.match(/(\d+)\s*[x×,]\s*(\d+)/i);
    if (m) {
      step.value = `${m[1]}x${m[2]}`;
      return step;
    }
  }

  const clickMatch = clean.match(/^click:\s*(.+)$/i) ?? clean.match(/^click\s+(.+)$/i);
  if (clickMatch) {
    step.target = clickMatch[1].trim();
    return step;
  }

  // Try the "with" form first so "fill X with: Y" treats "with[:]" as the
  // separator. Otherwise the colon form below greedily grabs "X with" as the
  // target (the trailing colon after "with" wins) and the element lookup fails.
  const fillWith = clean.match(/^(?:fill|type|enter)\s+(.+?)\s+with:?\s+(.+)$/i);
  if (fillWith) {
    step.target = fillWith[1].trim();
    step.value = fillWith[2].trim();
    return step;
  }

  const fillColon = clean.match(/^(?:fill|type|enter)\s+(.+?):\s*(.+)$/i);
  if (fillColon) {
    step.target = fillColon[1].trim();
    step.value = fillColon[2].trim();
    return step;
  }

  const assertMatch = clean.match(/^(?:assert|verify):\s*(.+)$/i);
  if (assertMatch) {
    step.target = assertMatch[1].trim();
    return step;
  }

  const screenshotMatch = clean.match(/^screenshot:\s*(.+)$/i);
  if (screenshotMatch) {
    step.screenshotName = screenshotMatch[1].trim();
    return step;
  }

  const scrollMatch =
    clean.match(/^scroll:\s*(.+)$/i) ??
    clean.match(/^scroll\s+to\s+(.+)$/i) ??
    clean.match(/^scroll\s+(.+)$/i);
  if (scrollMatch) {
    step.target = scrollMatch[1].trim();
    return step;
  }

  const hoverMatch = clean.match(/^hover:\s*(.+)$/i) ?? clean.match(/^hover\s+(.+)$/i);
  if (hoverMatch) {
    step.target = hoverMatch[1].trim();
    return step;
  }

  const waitMatch = clean.match(/^wait:\s*(.+)$/i) ?? clean.match(/^wait\s+(.+)$/i);
  if (waitMatch) {
    step.value = waitMatch[1].trim();
    return step;
  }

  const selectMatch = clean.match(/^select:\s*(.+?)\s+from\s+(.+)$/i);
  if (selectMatch) {
    step.value = selectMatch[1].trim();
    step.target = selectMatch[2].trim();
    return step;
  }

  const pressMatch = clean.match(/^press:\s*(.+)$/i) ?? clean.match(/^press\s+(.+)$/i);
  if (pressMatch) {
    step.value = pressMatch[1].trim();
    return step;
  }

  step.target = clean;
  return step;
}

export function parseStep(raw: string): TestStep {
  const step = parseStepInner(raw);
  if (step.target !== undefined) step.target = expandEnv(step.target);
  if (step.value !== undefined) step.value = expandEnv(step.value);
  // Expand ${VAR} in string-valued modifiers (not numeric ones like timeout/nth/tab).
  const mods = step.modifiers;
  if (mods) {
    if (mods.within !== undefined) mods.within = expandEnv(mods.within);
    if (mods.frame !== undefined) mods.frame = expandEnv(mods.frame);
    if (mods.dialog?.promptText !== undefined) {
      mods.dialog.promptText = expandEnv(mods.dialog.promptText);
    }
  }
  return step;
}

function extractMeta(lines: string[]): Record<string, string> {
  const meta: Record<string, string> = {};
  for (const line of lines) {
    const match = line.match(/^(\w+):\s*(.+)$/);
    if (match) {
      meta[match[1].toLowerCase()] = match[2].trim();
    }
  }
  return meta;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === 'string');
  }
  if (typeof value === 'string') {
    return [value];
  }
  return [];
}

function isPriority(value: string): value is Priority {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'critical';
}

function isNetworkProfile(value: string): value is NetworkProfile {
  return value === 'fast' || value === 'slow-3g' || value === 'offline';
}

function hasKey<K extends string>(obj: unknown, key: K): obj is Record<K, unknown> {
  return typeof obj === 'object' && obj !== null && key in obj;
}

function parseAuthConfig(value: unknown): AuthConfig | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const auth: AuthConfig = {};
  if (hasKey(value, 'username') && typeof value.username === 'string')
    auth.username = expandEnv(value.username);
  if (hasKey(value, 'password') && typeof value.password === 'string')
    auth.password = expandEnv(value.password);
  if (hasKey(value, 'loginUrl') && typeof value.loginUrl === 'string')
    auth.loginUrl = expandEnv(value.loginUrl);
  if (hasKey(value, 'sessionFile') && typeof value.sessionFile === 'string')
    auth.sessionFile = expandEnv(value.sessionFile);
  if (hasKey(value, 'successSelector') && typeof value.successSelector === 'string')
    auth.successSelector = expandEnv(value.successSelector);
  if (hasKey(value, 'validationUrl') && typeof value.validationUrl === 'string')
    auth.validationUrl = expandEnv(value.validationUrl);
  if (hasKey(value, 'accessToken') && typeof value.accessToken === 'string')
    auth.accessToken = expandEnv(value.accessToken);
  if (hasKey(value, 'tokenKey') && typeof value.tokenKey === 'string')
    auth.tokenKey = expandEnv(value.tokenKey);
  if (hasKey(value, 'tokenDomain') && typeof value.tokenDomain === 'string')
    auth.tokenDomain = expandEnv(value.tokenDomain);
  return auth;
}

// ── Includes (parse-time snippet inlining) ───────────────────────────────────

const MAX_INCLUDE_DEPTH = 10;

// Resolves an `Include: <name>` to a snippet file: the nearest `_shared/<name>.qa.md`
// (or `.qa/_shared/<name>.qa.md`) walking up from `fromDir`, then the project root.
// Mirrors the co-located-then-root discovery model (ADR-0006). Returns an absolute path.
export function findSharedSnippet(fromDir: string, name: string): string | null {
  const file = name.endsWith('.qa.md') ? name : `${name}.qa.md`;
  let dir = fromDir;
  for (;;) {
    const colocated = join(dir, '_shared', file);
    if (existsSync(colocated)) return colocated;
    const qaShared = join(dir, '.qa', '_shared', file);
    if (existsSync(qaShared)) return qaShared;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// Returns the snippet name if the bullet is an `Include:` directive, else null.
function includeTarget(bullet: string): string | null {
  const m = bullet
    .replace(/^-\s*/, '')
    .trim()
    .match(/^include:?\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

// Reads the `- ` step bullets out of a snippet file (frontmatter and headers ignored).
function readSnippetBullets(snippetPath: string): string[] {
  const raw = readFileSync(snippetPath, 'utf-8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const { content } = matter(raw);
  return content
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '));
}

// Expands a block's bullet lines into typed steps, inlining `Include:` snippets in place.
// Cycles and excessive nesting throw a clear parse error rather than looping.
function collectSteps(
  bulletLines: string[],
  fromDir: string,
  label: string,
  includeStack: string[],
  depth: number,
): TestStep[] {
  const steps: TestStep[] = [];
  for (const bullet of bulletLines) {
    const name = includeTarget(bullet);
    if (name !== null) {
      const snippetPath = findSharedSnippet(fromDir, name);
      if (!snippetPath) {
        throw new Error(`Include not found: "${name}" (searched _shared from ${fromDir})`);
      }
      if (includeStack.includes(snippetPath)) {
        throw new Error(`Include cycle: ${[...includeStack, snippetPath].join(' → ')}`);
      }
      if (depth >= MAX_INCLUDE_DEPTH) {
        throw new Error(`Include depth exceeded (${MAX_INCLUDE_DEPTH}) at "${name}"`);
      }
      steps.push(
        ...collectSteps(
          readSnippetBullets(snippetPath),
          dirname(snippetPath),
          name,
          [...includeStack, snippetPath],
          depth + 1,
        ),
      );
    } else {
      const step = parseStep(bullet);
      if (step.type === 'unknown') {
        warn(`"${label}": unrecognised step verb — "${step.raw}" (treated as a no-op)`);
      }
      steps.push(step);
    }
  }
  return steps;
}

// True for a level-2 header that starts a new block (Test / Setup / Teardown).
const BLOCK_HEADER_RE = /^##\s+(Test:|Setup\b|Teardown\b)/i;

const PASSWORD_FILL_RE = /pass(word)?/i;
const USERNAME_FILL_RE = /email|user(\s?name)?|login/i;

// True when a test's steps look like a scripted login: a fill targeting a
// password field plus a fill targeting an email/username field. Raw login steps
// bypass the Credential/Session model (no caching — a fresh login in every
// context), so suites doing this without an auth: block get a warning.
function looksLikeLoginSteps(steps: TestStep[]): boolean {
  const fills = steps.filter((s) => s.type === 'fill');
  return (
    fills.some((s) => PASSWORD_FILL_RE.test(s.target ?? '')) &&
    fills.some((s) => USERNAME_FILL_RE.test(s.target ?? ''))
  );
}

export function parseMarkdownFile(filePath: string, group: string): TestSuite {
  const raw = readFileSync(filePath, 'utf-8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const { data, content } = matter(raw);

  // gray-matter only reads the first frontmatter block. A second `---` fence with
  // `suite:`/`base_url:` almost always means someone packed multiple suites into one
  // file — only the first is parsed.
  if (/^---\s*$/m.test(content) && /^\s*(suite|base_url):/m.test(content)) {
    warn(
      `${basename(filePath)}: a second frontmatter block was found — only the first suite in a file is parsed`,
    );
  }

  const suiteName =
    hasKey(data, 'suite') && typeof data.suite === 'string'
      ? data.suite
      : basename(filePath, '.qa.md');

  const config: SuiteConfig = {
    suite: suiteName,
    base_url:
      hasKey(data, 'base_url') && typeof data.base_url === 'string'
        ? expandEnv(data.base_url)
        : undefined,
    auth: hasKey(data, 'auth') ? parseAuthConfig(data.auth) : undefined,
    network:
      hasKey(data, 'network') && typeof data.network === 'string' && isNetworkProfile(data.network)
        ? data.network
        : undefined,
    tags: hasKey(data, 'tags') ? toStringArray(data.tags) : [],
    devices: hasKey(data, 'devices') ? toStringArray(data.devices) : [],
    description:
      hasKey(data, 'description') && typeof data.description === 'string'
        ? data.description.trim()
        : undefined,
  };

  const tests: TestCase[] = [];
  const fromDir = dirname(filePath);
  const lines = content.split('\n');
  let i = 0;
  let setup: TestStep[] | undefined;
  let teardown: TestStep[] | undefined;

  // Reads the meta lines + step bullets of the current block, stopping at the next
  // block header. Returns the raw bullet lines so the caller can expand Includes.
  const readBlock = (blockLabel: string): { metaLines: string[]; bulletLines: string[] } => {
    const metaLines: string[] = [];
    const bulletLines: string[] = [];
    while (i < lines.length && !BLOCK_HEADER_RE.test(lines[i])) {
      const l = lines[i].trim();
      if (l.startsWith('- ')) {
        bulletLines.push(l);
      } else {
        const metaMatch = l.match(/^(\w+):\s*.+/);
        if (metaMatch && bulletLines.length === 0) {
          metaLines.push(l);
        } else if (metaMatch && KNOWN_META_KEYS.has(metaMatch[1].toLowerCase())) {
          // A known metadata key appearing after steps began is almost always a
          // mis-indented step or a stray line — surface it instead of dropping silently.
          warn(`"${blockLabel}": metadata "${l}" appears after steps began and was ignored`);
        }
      }
      i += 1;
    }
    return { metaLines, bulletLines };
  };

  while (i < lines.length) {
    const line = lines[i];
    const testHeader = line.match(/^##\s+Test:\s+(.+)$/);

    if (testHeader) {
      const testName = testHeader[1].trim();
      i += 1;
      const { metaLines, bulletLines } = readBlock(testName);
      const steps = collectSteps(bulletLines, fromDir, testName, [], 0);

      const meta = extractMeta(metaLines);
      const rawPriority = meta.priority ?? 'medium';
      const priority: Priority = isPriority(rawPriority) ? rawPriority : 'medium';
      const rawNetwork = meta.network;
      const network: NetworkProfile | undefined =
        rawNetwork !== undefined && isNetworkProfile(rawNetwork) ? rawNetwork : undefined;

      tests.push({
        name: testName,
        priority,
        tags: meta.tags ? splitArrayField(meta.tags) : [],
        devices: meta.devices ? splitArrayField(meta.devices) : [],
        dependsOn: meta.depends_on,
        sla: meta.sla,
        network,
        steps,
        group,
      });
    } else if (/^##\s+Setup\s*$/i.test(line)) {
      i += 1;
      const { bulletLines } = readBlock('Setup');
      if (setup) warn(`${basename(filePath)}: multiple ## Setup blocks — only the first is used`);
      else setup = collectSteps(bulletLines, fromDir, 'Setup', [], 0);
    } else if (/^##\s+Teardown\s*$/i.test(line)) {
      i += 1;
      const { bulletLines } = readBlock('Teardown');
      if (teardown)
        warn(`${basename(filePath)}: multiple ## Teardown blocks — only the first is used`);
      else teardown = collectSteps(bulletLines, fromDir, 'Teardown', [], 0);
    } else {
      i += 1;
    }
  }

  if (!config.auth) {
    const loginTest = tests.find((t) => looksLikeLoginSteps(t.steps));
    if (loginTest) {
      warn(
        `${basename(filePath)}: test "${loginTest.name}" appears to log in via raw steps — ` +
          // eslint-disable-next-line no-template-curly-in-string
          'declare an auth: block (with ${VAR} secrets) so the session is cached and reused ' +
          'across suites and runs. See docs/adr/0007-credential-and-session-model.md',
      );
    }
  }

  const suite: TestSuite = { name: config.suite, group, filePath, config, tests };
  if (setup && setup.length > 0) suite.setup = setup;
  if (teardown && teardown.length > 0) suite.teardown = teardown;
  return suite;
}
