import { readdirSync, statSync, existsSync, readFileSync } from 'fs';
import { join, relative, basename } from 'path';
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
  if (hasKey(value, 'cookieFile') && typeof value.cookieFile === 'string') {
    auth.cookieFile = value.cookieFile;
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

function collectQaFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith('_')) {
      // skip _shared and other underscore-prefixed folders
    } else {
      const full = join(dir, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        files.push(...collectQaFiles(full));
      } else if (entry.endsWith('.qa.md')) {
        files.push(full);
      }
    }
  }
  return files;
}

export function loadGlobalConfig(qaDir: string): GlobalConfig {
  const configPath = join(qaDir, 'config.yml');
  if (!existsSync(configPath)) return {};
  try {
    const parsed = yaml.load(readFileSync(configPath, 'utf-8'));
    return parseGlobalConfig(parsed);
  } catch {
    return {};
  }
}

export function resolveInput(
  input: string,
  routeFilter?: string,
  tagFilter?: string,
): { suites: TestSuite[]; globalConfig: GlobalConfig } {
  const stat = statSync(input);
  let globalConfig: GlobalConfig = {};
  let suites: TestSuite[];

  if (stat.isFile()) {
    const route = basename(input, '.qa.md');
    suites = [parseMarkdownFile(input, route)];
  } else {
    globalConfig = loadGlobalConfig(input);
    const files = collectQaFiles(input);
    suites = files.map((filePath) => {
      const rel = relative(input, filePath);
      const parts = rel.split(/[\\/]/);
      const route =
        parts.length > 1
          ? (parts[0] ?? basename(filePath, '.qa.md'))
          : basename(filePath, '.qa.md');
      return parseMarkdownFile(filePath, route);
    });
  }

  const filtered = routeFilter
    ? suites.filter((s) =>
        s.route.toLowerCase().includes(routeFilter.replace(/^\//, '').toLowerCase()),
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
