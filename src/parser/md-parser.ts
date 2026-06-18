import matter from 'gray-matter';
import { readFileSync } from 'fs';
import { basename } from 'path';
import type {
  TestSuite,
  TestCase,
  TestStep,
  SuiteConfig,
  Priority,
  NetworkProfile,
  StepType,
  AuthConfig,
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

// Splits a metadata array field (e.g. `[smoke, auth]` or `["a, b", c]`) into trimmed
// values, honouring quotes so commas inside quoted items don't mis-split.
function splitArrayField(value: string): string[] {
  const inner = value.trim().replace(/^\[/, '').replace(/\]$/, '');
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
  return out.filter(Boolean);
}

function resolveStepType(raw: string): StepType {
  const lower = raw.toLowerCase().replace(/^-\s*/, '').trim();
  if (lower.startsWith('navigate')) return 'navigate';
  if (lower.startsWith('click')) return 'click';
  if (lower.startsWith('fill') || lower.startsWith('type') || lower.startsWith('enter'))
    return 'fill';
  if (lower.startsWith('assert') || lower.startsWith('check') || lower.startsWith('verify'))
    return 'assert';
  if (lower.startsWith('screenshot')) return 'screenshot';
  if (lower.startsWith('wait')) return 'wait';
  if (lower.startsWith('hover')) return 'hover';
  if (lower.startsWith('scroll')) return 'scroll';
  if (lower.startsWith('select')) return 'select';
  if (lower.startsWith('press')) return 'press';
  return 'unknown';
}

function parseStepInner(raw: string): TestStep {
  const clean = raw.replace(/^-\s*/, '').trim();
  const type = resolveStepType(raw);
  const step: TestStep = { raw: clean, type };

  const navMatch = clean.match(/^navigate\s+to\s+(.+)$/i);
  if (navMatch) {
    step.target = navMatch[1].trim();
    return step;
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

  const assertMatch = clean.match(/^(?:assert|check|verify):\s*(.+)$/i);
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
  return auth;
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
  const lines = content.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const testHeader = line.match(/^##\s+Test:\s+(.+)$/);

    if (!testHeader) {
      i += 1;
    } else {
      const testName = testHeader[1].trim();
      i += 1;

      const metaLines: string[] = [];
      const steps: TestStep[] = [];

      while (i < lines.length && !lines[i].match(/^##\s+Test:/)) {
        const l = lines[i].trim();
        if (l.startsWith('- ')) {
          const step = parseStep(l);
          if (step.type === 'unknown') {
            warn(`"${testName}": unrecognised step verb — "${step.raw}" (treated as a no-op)`);
          }
          steps.push(step);
        } else {
          const metaMatch = l.match(/^(\w+):\s*.+/);
          if (metaMatch && steps.length === 0) {
            metaLines.push(l);
          } else if (metaMatch && KNOWN_META_KEYS.has(metaMatch[1].toLowerCase())) {
            // A known metadata key appearing after steps began is almost always a
            // mis-indented step or a stray line — surface it instead of dropping silently.
            warn(`"${testName}": metadata "${l}" appears after steps began and was ignored`);
          }
        }
        i += 1;
      }

      const meta = extractMeta(metaLines);
      const rawPriority = meta.priority ?? 'medium';
      const priority: Priority = isPriority(rawPriority) ? rawPriority : 'medium';
      const rawNetwork = meta.network;
      const network: NetworkProfile | undefined =
        rawNetwork !== undefined && isNetworkProfile(rawNetwork) ? rawNetwork : undefined;

      const testDevices = meta.devices ? splitArrayField(meta.devices) : [];

      tests.push({
        name: testName,
        priority,
        tags: meta.tags ? splitArrayField(meta.tags) : [],
        devices: testDevices,
        dependsOn: meta.depends_on,
        sla: meta.sla,
        network,
        steps,
        group,
      });
    }
  }

  return { name: config.suite, group, filePath, config, tests };
}
