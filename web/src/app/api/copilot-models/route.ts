export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { spawnSync } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';

// The authoritative model list is per-plan/per-version and lives in the `--model`
// option description of `copilot help`. We read it from the user's own CLI rather
// than hardcode slugs (which vary and silently fall back when unavailable).

function locateCopilot(): string {
  if (process.platform === 'win32') {
    const candidates = [
      process.env.APPDATA ? join(process.env.APPDATA, 'npm', 'copilot.cmd') : '',
      process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'npm', 'copilot.cmd') : '',
      process.env.APPDATA ? join(process.env.APPDATA, 'npm', 'copilot') : '',
    ].filter(Boolean);
    const found = candidates.find((p) => existsSync(p));
    if (found) return found;
  }
  return 'copilot';
}

// Extract model-slug-looking tokens (vendor-prefixed, version-bearing) from help text.
// Robust to formatting changes: we match the slugs themselves, not the layout.
function parseModels(text: string): string[] {
  const re = /\b(?:claude|gpt|gemini|o\d|grok|llama)[a-z0-9]*(?:[.-][a-z0-9]+)+\b/gi;
  const found = new Set<string>();
  for (const match of text.matchAll(re)) {
    const tok = match[0].toLowerCase();
    if (/\d/.test(tok)) found.add(tok);
  }
  return [...found].sort();
}

export async function GET() {
  const cmd = locateCopilot();
  const res = spawnSync(cmd, ['help'], { encoding: 'utf-8', shell: true, timeout: 8000 });
  if (res.error) {
    return NextResponse.json({ available: false, models: [] });
  }
  const text = `${typeof res.stdout === 'string' ? res.stdout : ''}\n${typeof res.stderr === 'string' ? res.stderr : ''}`;
  return NextResponse.json({ available: true, models: parseModels(text) });
}
