export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { spawnSync } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';

// Maps a provider id to the CLI binary it drives. Non-CLI providers return null.
function binFor(provider: string): string | null {
  if (provider === 'copilot') return 'copilot';
  if (provider === 'claude-code') return 'claude';
  return null;
}

// Locates a CLI binary. On Windows, npm global shims (e.g. copilot.cmd) live in
// %APPDATA%\npm which may not be on the spawned process's PATH, so we probe those
// known locations before falling back to where/which.
function locate(bin: string): string | null {
  if (process.platform === 'win32') {
    const candidates = [
      process.env.APPDATA ? join(process.env.APPDATA, 'npm', `${bin}.cmd`) : '',
      process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'npm', `${bin}.cmd`) : '',
      process.env.APPDATA ? join(process.env.APPDATA, 'npm', bin) : '',
    ].filter(Boolean);
    const found = candidates.find((p) => existsSync(p));
    if (found) return found;
  }
  const locator = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(locator, [bin], { encoding: 'utf-8', shell: true, timeout: 5000 });
  if (res.status === 0 && typeof res.stdout === 'string' && res.stdout.trim()) {
    return res.stdout.trim().split(/\r?\n/)[0];
  }
  return null;
}

export async function GET(req: NextRequest) {
  const provider = req.nextUrl.searchParams.get('provider') ?? '';
  const bin = binFor(provider);
  if (!bin) {
    // Not a CLI-based provider (anthropic/openai use API keys) — nothing to check.
    return NextResponse.json({ cli: false, installed: true });
  }
  const path = locate(bin);
  return NextResponse.json({ cli: true, bin, installed: Boolean(path), path: path ?? '' });
}
