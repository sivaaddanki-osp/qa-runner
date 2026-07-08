import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  readSessionMeta,
  sessionIdFor,
  sessionMetaPathFor,
  sessionPathFor,
  withLearnedValidation,
  writeSessionMeta,
} from '../src/engine/auth.js';
import type { AuthConfig, SessionMeta } from '../src/types.js';

const CRED: AuthConfig = {
  username: 'user@example.com',
  password: 'secret',
  loginUrl: 'https://app.example.com/login',
};

function sampleMeta(): SessionMeta {
  return {
    version: 1,
    credentialId: sessionIdFor(CRED),
    loginUrl: CRED.loginUrl,
    landingUrl: 'https://app.example.com/dashboard',
    lastLoginAt: '2026-07-03T00:00:00.000Z',
    lastLoginDurationMs: 1234,
    signal: 'url-departure',
  };
}

describe('session identity and meta sidecar', () => {
  it('sessionIdFor is stable for the same loginUrl+username', () => {
    expect(sessionIdFor(CRED)).toBe(sessionIdFor({ ...CRED, password: 'different' }));
    expect(sessionIdFor(CRED)).not.toBe(sessionIdFor({ ...CRED, username: 'other@example.com' }));
    expect(sessionIdFor(CRED)).toHaveLength(16);
  });

  it('meta sidecar sits next to the session file, keyed by the same id', () => {
    const id = sessionIdFor(CRED);
    expect(sessionPathFor('/root', CRED)).toContain(`${id}.json`);
    expect(sessionMetaPathFor('/root', CRED)).toContain(`${id}.meta.json`);
  });

  it('write/read round-trips a SessionMeta', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-meta-'));
    const path = join(dir, 'meta.json');
    const meta = sampleMeta();
    writeSessionMeta(path, meta);
    expect(readSessionMeta(path)).toEqual(meta);
    rmSync(dir, { recursive: true, force: true });
  });

  it('readSessionMeta returns null for missing, malformed, or wrong-shaped files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-meta-'));
    expect(readSessionMeta(join(dir, 'nope.json'))).toBeNull();

    const malformed = join(dir, 'malformed.json');
    writeFileSync(malformed, '{not json');
    expect(readSessionMeta(malformed)).toBeNull();

    const wrongShape = join(dir, 'wrong.json');
    writeFileSync(wrongShape, JSON.stringify({ version: 2, landingUrl: 5 }));
    expect(readSessionMeta(wrongShape)).toBeNull();
    rmSync(dir, { recursive: true, force: true });
  });

  it('withLearnedValidation fills validationUrl from the learned landing URL', () => {
    const merged = withLearnedValidation(CRED, sampleMeta());
    expect(merged.validationUrl).toBe('https://app.example.com/dashboard');
  });

  it('an explicitly configured validationUrl always wins over the learned one', () => {
    const explicit: AuthConfig = { ...CRED, validationUrl: 'https://app.example.com/account' };
    expect(withLearnedValidation(explicit, sampleMeta()).validationUrl).toBe(
      'https://app.example.com/account',
    );
    expect(withLearnedValidation(CRED, null)).toBe(CRED);
  });
});
