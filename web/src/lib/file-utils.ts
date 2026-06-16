import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'fs';
import { join, resolve, relative, dirname } from 'path';

// The project the UI operates on. `qa-runner ui` sets QA_RUNNER_PROJECT_DIR to the
// user's working directory (where their .qa.md files and .qa-output/ live). In local
// dev (`next dev` from web/) the var is unset, so we fall back to the repo root one
// level up — preserving today's behavior.
export const ROOT_DIR = process.env.QA_RUNNER_PROJECT_DIR ?? resolve(process.cwd(), '..');

/** Guard against path traversal — ensure resolved path stays inside ROOT_DIR */
export function safePath(inputPath: string): string {
  const resolved = resolve(ROOT_DIR, inputPath);
  if (!resolved.startsWith(ROOT_DIR)) {
    throw new Error(`Path outside repo root: ${inputPath}`);
  }
  return resolved;
}

/** Recursively find all .qa.md files under dir */
export function findQaFiles(dir: string = ROOT_DIR): string[] {
  const results: string[] = [];
  function walk(current: string) {
    let entries: string[];
    try {
      entries = readdirSync(current);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.startsWith('.') || entry === 'node_modules') continue;
      const full = join(current, entry);
      let stat;
      try {
        stat = statSync(full);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        walk(full);
      } else if (entry.endsWith('.qa.md')) {
        results.push(relative(ROOT_DIR, full).replace(/\\/g, '/'));
      }
    }
  }
  walk(dir);
  return results;
}

export function readFile(relPath: string): string {
  return readFileSync(safePath(relPath), 'utf-8');
}

export function writeFile(relPath: string, content: string): void {
  const resolved = safePath(relPath);
  mkdirSync(dirname(resolved), { recursive: true });
  writeFileSync(resolved, content, 'utf-8');
}

export function fileExists(relPath: string): boolean {
  try {
    return existsSync(safePath(relPath));
  } catch {
    return false;
  }
}
