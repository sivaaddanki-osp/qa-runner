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

export function parseStep(raw: string): TestStep {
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

  const fillColon = clean.match(/^(?:fill|type|enter)\s+(.+?):\s*(.+)$/i);
  if (fillColon) {
    step.target = fillColon[1].trim();
    step.value = fillColon[2].trim();
    return step;
  }

  const fillWith = clean.match(/^(?:fill|type|enter)\s+(.+?)\s+with\s+(.+)$/i);
  if (fillWith) {
    step.target = fillWith[1].trim();
    step.value = fillWith[2].trim();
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
    auth.username = value.username;
  if (hasKey(value, 'password') && typeof value.password === 'string')
    auth.password = value.password;
  if (hasKey(value, 'loginUrl') && typeof value.loginUrl === 'string')
    auth.loginUrl = value.loginUrl;
  if (hasKey(value, 'cookieFile') && typeof value.cookieFile === 'string')
    auth.cookieFile = value.cookieFile;
  return auth;
}

export function parseMarkdownFile(filePath: string, route: string): TestSuite {
  const raw = readFileSync(filePath, 'utf-8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const { data, content } = matter(raw);

  const suiteName =
    hasKey(data, 'suite') && typeof data.suite === 'string'
      ? data.suite
      : basename(filePath, '.qa.md');

  const config: SuiteConfig = {
    suite: suiteName,
    base_url:
      hasKey(data, 'base_url') && typeof data.base_url === 'string' ? data.base_url : undefined,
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
          steps.push(parseStep(l));
        } else if (l.match(/^\w+:\s*.+/) && steps.length === 0) {
          metaLines.push(l);
        }
        i += 1;
      }

      const meta = extractMeta(metaLines);
      const rawPriority = meta.priority ?? 'medium';
      const priority: Priority = isPriority(rawPriority) ? rawPriority : 'medium';
      const rawNetwork = meta.network;
      const network: NetworkProfile | undefined =
        rawNetwork !== undefined && isNetworkProfile(rawNetwork) ? rawNetwork : undefined;

      const testDevices = meta.devices
        ? meta.devices
            .replace(/[[\]]/g, '')
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean)
        : [];

      tests.push({
        name: testName,
        priority,
        tags: meta.tags
          ? meta.tags
              .replace(/[[\]]/g, '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : [],
        devices: testDevices,
        dependsOn: meta.depends_on,
        sla: meta.sla,
        network,
        steps,
        route,
      });
    }
  }

  return { name: config.suite, route, filePath, config, tests };
}
