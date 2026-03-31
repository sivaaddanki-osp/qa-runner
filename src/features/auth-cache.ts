import { existsSync, readFileSync, writeFileSync, statSync } from 'fs';
import type { BrowserContext } from '@playwright/test';

interface CachedAuthState {
  cookies: Array<{
    name: string;
    value: string;
    domain: string;
    path: string;
    expires: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'Strict' | 'Lax' | 'None';
  }>;
  origins: Array<{
    origin: string;
    localStorage: Array<{ name: string; value: string }>;
  }>;
}

function parseCachedAuthState(raw: unknown): CachedAuthState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  if (!('cookies' in raw) || !('origins' in raw)) return null;
  const obj = raw as { cookies: unknown; origins: unknown };
  if (!Array.isArray(obj.cookies) || !Array.isArray(obj.origins)) return null;
  return raw as CachedAuthState;
}

export async function saveAuthState(context: BrowserContext, cachePath: string): Promise<void> {
  const state = await context.storageState();
  writeFileSync(cachePath, JSON.stringify(state, null, 2), 'utf-8');
}

export function loadAuthState(cachePath: string): CachedAuthState | null {
  if (!existsSync(cachePath)) return null;
  try {
    const raw: unknown = JSON.parse(readFileSync(cachePath, 'utf-8'));
    return parseCachedAuthState(raw);
  } catch {
    return null;
  }
}

export function isAuthCacheValid(cachePath: string, maxAgeMs = 8 * 60 * 60 * 1000): boolean {
  if (!existsSync(cachePath)) return false;
  const state = loadAuthState(cachePath);
  if (!state) return false;

  const now = Date.now() / 1000;
  const hasValidCookies = state.cookies.some((c) => c.expires === -1 || c.expires > now);
  if (!hasValidCookies) return false;

  const stat = statSync(cachePath);
  return Date.now() - stat.mtimeMs < maxAgeMs;
}
