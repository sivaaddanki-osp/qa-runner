import { readdirSync, statSync, existsSync, readFileSync } from 'fs';
import { join, relative, basename, dirname } from 'path';
import yaml from 'js-yaml';
import { parseMarkdownFile } from './md-parser.js';
import type { TestSuite, GlobalConfig, AuthConfig, NetworkProfile } from '../types.js';

function isNetworkProfile(value: string): value is NetworkProfile {
  return value === 'fast' || value === 'slow-3g' || value === 'offline';
}

function hasKey<K extends string>(obj: unknown, key: K): obj is Record<K, unknown> {
  return typeof obj === 'object' && obj !== null && key in obj;
}

function parseAuthConfig(value: unknown): AuthConfig | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const auth: AuthConfig = {};
  if (hasKey(value, 'username') && typeof value.username === 'string') {
    auth.username = value.username;
  }
  if (hasKey(value, 'password') && typeof value.password === 'string') {
    auth.password = value.password;
  }
  if (hasKey(value, 'loginUrl') && typeof value.loginUrl === 'string') {
    auth.loginUrl = value.loginUrl;
  }
  if (hasKey(value, 'sessionFile') && typeof value.sessionFile === 'string') {
    auth.sessionFile = value.sessionFile;
  }
  return auth;
}

function parseGlobalConfig(raw: unknown): GlobalConfig {
  if (typeof raw !== 'object' || raw === null) return {};
  const config: GlobalConfig = {};
  if (hasKey(raw, 'base_url') && typeof raw.base_url === 'string') {
    config.base_url = raw.base_url;
  }
  if (hasKey(raw, 'tags') && Array.isArray(raw.tags)) {
    config.tags = raw.tags.filter((t): t is string => typeof t === 'string');
  }
  if (hasKey(raw, 'network') && typeof raw.network === 'string' && isNetworkProfile(raw.network)) {
    config.network = raw.network;
  }
  if (hasKey(raw, 'auth')) {
    config.auth = parseAuthConfig(raw.auth);
  }
  return config;
}

// Non-dot directories never worth walking during discovery. Dot-directories are
// handled separately so `.qa/` (the test-folder convention) is the one we keep.
const DISCOVERY_HEAVY_DIRS = new Set([
  'node_modules',
  'dist',
  'web-dist',
  'build',
  'coverage',
  'out',
]);

// True for entries discovery must skip: `_`-prefixed (shared-steps convention),
// any dot-directory except `.qa` itself (so `.git`, `.next`, `.qa-output`,
// `.qa-cache`, `.vscode`, … are skipped but `.qa/` is walked), and heavy dirs.
// Excluding node_modules matters: the published package ships its own
// tests/fixtures/*.qa.md that would otherwise be discovered in a consumer's install.
function isIgnoredEntry(entry: string): boolean {
  if (entry.startsWith('_')) return true;
  if (entry.startsWith('.') && entry !== '.qa') return true;
  return DISCOVERY_HEAVY_DIRS.has(entry);
}

// The one canonical test-discovery walk (ADR-0006): every `*.qa.md` file under
// `root`, in any `.qa/` folder or loose, minus ignored entries. Returns absolute
// paths, sorted for stable ordering. The CLI is the single source of this truth;
// the companion UI calls `qa-runner list` rather than re-implementing the walk.
export function discoverQaFiles(root: string): string[] {
  const files: string[] = [];
  const walk = (dir: string): void => {
    let entries: string[] = [];
    try {
      entries = readdirSync(dir);
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      if (!isIgnoredEntry(entry)) {
        const full = join(dir, entry);
        let isDir = false;
        let ok = true;
        try {
          isDir = statSync(full).isDirectory();
        } catch {
          ok = false;
        }
        if (ok) {
          if (isDir) {
            walk(full);
          } else if (entry.endsWith('.qa.md')) {
            files.push(full);
          }
        }
      }
    }
  };
  walk(root);
  return files.sort();
}

// A Suite's Group: its folder relative to the scan root, with any `.qa` segment
// removed. Co-located tests take the code's path (`src/checkout/.qa/x.qa.md` →
// `src/checkout`); a root `.qa/feature/` keeps the feature (`.qa/checkout/x.qa.md`
// → `checkout`); flat or stray files at the root get `''`. Never a URL.
export function groupForFile(scanRoot: string, filePath: string): string {
  const relDir = relative(scanRoot, dirname(filePath));
  return relDir
    .split(/[\\/]/)
    .filter((segment) => segment !== '' && segment !== '.qa')
    .join('/');
}

// Loads suite-wide defaults. Looks for `config.yml` directly under `dir` and, for a
// project-root scan, under `dir/.qa/` so a root `.qa/config.yml` is honoured.
export function loadGlobalConfig(qaDir: string): GlobalConfig {
  const candidates = [join(qaDir, 'config.yml'), join(qaDir, '.qa', 'config.yml')];
  const configPath = candidates.find((p) => existsSync(p));
  if (!configPath) return {};
  try {
    const parsed = yaml.load(readFileSync(configPath, 'utf-8'));
    return parseGlobalConfig(parsed);
  } catch {
    return {};
  }
}

export function resolveInput(
  input: string,
  groupFilter?: string,
  tagFilter?: string,
): { suites: TestSuite[]; globalConfig: GlobalConfig } {
  const stat = statSync(input);
  let globalConfig: GlobalConfig = {};
  let files: string[];
  let scanRoot: string;

  if (stat.isFile()) {
    scanRoot = dirname(input);
    files = [input];
  } else {
    scanRoot = input;
    globalConfig = loadGlobalConfig(input);
    files = discoverQaFiles(input);
  }

  // Degrade-with-warning: a parse error in one file (e.g. a bad Include or a malformed
  // modifier) must not abort discovery of the rest. The error is surfaced loudly.
  const suites = files
    .map((filePath): TestSuite | null => {
      try {
        return parseMarkdownFile(filePath, groupForFile(scanRoot, filePath));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        process.stderr.write(`[parser] ${basename(filePath)}: ${msg} — skipping file\n`);
        return null;
      }
    })
    .filter((s): s is TestSuite => s !== null);

  const filtered = groupFilter
    ? suites.filter((s) =>
        s.group.toLowerCase().includes(groupFilter.replace(/^\//, '').toLowerCase()),
      )
    : suites;

  const tagFiltered = tagFilter
    ? filtered
        .map((suite) => ({
          ...suite,
          tests: suite.tests.filter(
            (t) => t.tags.includes(tagFilter) || (suite.config.tags ?? []).includes(tagFilter),
          ),
        }))
        .filter((s) => s.tests.length > 0)
    : filtered;

  const merged = tagFiltered.map((suite) => ({
    ...suite,
    config: {
      ...globalConfig,
      ...suite.config,
      base_url: suite.config.base_url ?? globalConfig.base_url,
      auth: suite.config.auth ?? globalConfig.auth,
    },
  }));

  return { suites: merged, globalConfig };
}

export function resolveSharedSteps(qaDir: string): Map<string, string[]> {
  const sharedDir = join(qaDir, '_shared');
  const map = new Map<string, string[]>();
  if (!existsSync(sharedDir)) return map;

  for (const file of readdirSync(sharedDir)) {
    if (file.endsWith('.qa.md')) {
      const content = readFileSync(join(sharedDir, file), 'utf-8');
      const steps = content.split('\n').filter((l) => l.trim().startsWith('- '));
      map.set(basename(file, '.qa.md'), steps);
    }
  }
  return map;
}
