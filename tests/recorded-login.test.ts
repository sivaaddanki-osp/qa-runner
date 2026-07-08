import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  buildRecordedQaMd,
  detectLoginSequence,
  writeSecretsToQaEnv,
} from '../src/features/recorded-login.js';
import type { RecordedAction } from '../src/features/recorded-login.js';

const BASE = 'http://localhost:3001';

function loginActions(): RecordedAction[] {
  return [
    { type: 'navigate', url: `${BASE}/auth-login` },
    { type: 'click', target: 'Email *' },
    { type: 'fill', target: 'Enter your email', value: 'user@example.com', inputType: 'email' },
    { type: 'click', target: 'Password *' },
    { type: 'fill', target: 'Enter your password', value: 's3cret!', inputType: 'password' },
    { type: 'click', target: 'Sign in' },
    { type: 'navigate', url: `${BASE}/dashboard` },
    { type: 'click', target: 'Reports' },
  ];
}

describe('detectLoginSequence', () => {
  it('finds a simple login and consumes navigate → submit → redirect', () => {
    const login = detectLoginSequence(loginActions(), BASE);
    expect(login).not.toBeNull();
    expect(login?.loginUrl).toBe(`${BASE}/auth-login`);
    expect(login?.usernameValue).toBe('user@example.com');
    expect(login?.passwordValue).toBe('s3cret!');
    // Everything through the post-submit redirect, but not the Reports click.
    expect(login?.consumedIndices).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('handles email-first flows with an intervening continue click', () => {
    const actions: RecordedAction[] = [
      { type: 'navigate', url: `${BASE}/login` },
      { type: 'fill', target: 'Email', value: 'user@example.com', inputType: 'email' },
      { type: 'click', target: 'Continue' },
      { type: 'fill', target: 'Password', value: 'pw', inputType: 'password' },
      { type: 'click', target: 'Sign in' },
    ];
    const login = detectLoginSequence(actions, BASE);
    expect(login?.usernameValue).toBe('user@example.com');
    expect(login?.consumedIndices).toEqual([0, 1, 2, 3, 4]);
  });

  it('falls back to label matching when inputType is missing (legacy captures)', () => {
    const actions: RecordedAction[] = [
      { type: 'fill', target: 'Username', value: 'u' },
      { type: 'fill', target: 'Password', value: 'p' },
      { type: 'navigate', url: `${BASE}/home` },
    ];
    const login = detectLoginSequence(actions, BASE);
    expect(login?.usernameValue).toBe('u');
    expect(login?.passwordValue).toBe('p');
  });

  it('returns null when there is no password fill', () => {
    const actions: RecordedAction[] = [
      { type: 'navigate', url: `${BASE}/` },
      { type: 'fill', target: 'Search', value: 'shoes', inputType: 'text' },
      { type: 'click', target: 'Go' },
    ];
    expect(detectLoginSequence(actions, BASE)).toBeNull();
  });

  it('returns null when the password fill has no submit signal after it', () => {
    const actions: RecordedAction[] = [
      { type: 'fill', target: 'Email', value: 'u', inputType: 'email' },
      { type: 'fill', target: 'Password', value: 'p', inputType: 'password' },
    ];
    expect(detectLoginSequence(actions, BASE)).toBeNull();
  });
});

describe('buildRecordedQaMd', () => {
  it('replaces consumed steps with an auth: block using ${VAR} references', () => {
    const actions = loginActions();
    const login = detectLoginSequence(actions, BASE);
    const md = buildRecordedQaMd(actions, BASE, login, {
      username: 'QA_USERNAME',
      password: 'QA_PASSWORD',
    });
    expect(md).toContain('auth:');
    expect(md).toContain(`loginUrl: ${BASE}/auth-login`);
    // eslint-disable-next-line no-template-curly-in-string
    expect(md).toContain('username: ${QA_USERNAME}');
    // eslint-disable-next-line no-template-curly-in-string
    expect(md).toContain('password: ${QA_PASSWORD}');
    // The real secrets never appear in the file.
    expect(md).not.toContain('s3cret!');
    expect(md).not.toContain('user@example.com');
    // Non-login steps survive.
    expect(md).toContain('- Click: Reports');
    expect(md).not.toContain('- Click: Sign in');
  });

  it('emits plain steps with no auth: block when no login was detected', () => {
    const actions: RecordedAction[] = [
      { type: 'navigate', url: `${BASE}/` },
      { type: 'click', target: 'Pricing' },
    ];
    const md = buildRecordedQaMd(actions, BASE, null, {
      username: 'QA_USERNAME',
      password: 'QA_PASSWORD',
    });
    expect(md).not.toContain('auth:');
    expect(md).toContain('- Click: Pricing');
  });
});

describe('writeSecretsToQaEnv', () => {
  it('creates .qa/.env with a header and reports gitignore coverage', () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-env-'));
    writeFileSync(join(root, '.gitignore'), 'node_modules/\n.qa/.env\n');
    const result = writeSecretsToQaEnv(root, { QA_USERNAME: 'u', QA_PASSWORD: 'p' });
    expect(result.written).toEqual(['QA_USERNAME', 'QA_PASSWORD']);
    expect(result.gitignoreCovered).toBe(true);
    const content = readFileSync(result.envPath, 'utf-8');
    expect(content).toContain('# qa-runner secrets');
    expect(content).toContain('QA_USERNAME=u');
    expect(content).toContain('QA_PASSWORD=p');
    rmSync(root, { recursive: true, force: true });
  });

  it('reuses a matching var, suffixes on conflict, and never rewrites existing lines', () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-env-'));
    mkdirSync(join(root, '.qa'));
    writeFileSync(join(root, '.qa', '.env'), '# custom comment\nQA_USERNAME=old-user\nOTHER=x\n');
    const result = writeSecretsToQaEnv(root, { QA_USERNAME: 'new-user', QA_PASSWORD: 'p' });
    expect(result.varNames.QA_USERNAME).toBe('QA_USERNAME_2');
    expect(result.varNames.QA_PASSWORD).toBe('QA_PASSWORD');
    const content = readFileSync(result.envPath, 'utf-8');
    // Append-only: existing content is intact.
    expect(content).toContain('# custom comment');
    expect(content).toContain('QA_USERNAME=old-user');
    expect(content).toContain('OTHER=x');
    expect(content).toContain('QA_USERNAME_2=new-user');
    expect(result.gitignoreCovered).toBe(false);

    // Second run with the same values reuses instead of appending again.
    const again = writeSecretsToQaEnv(root, { QA_USERNAME: 'new-user', QA_PASSWORD: 'p' });
    expect(again.varNames.QA_USERNAME).toBe('QA_USERNAME_2');
    expect(again.written).toEqual([]);
    expect(again.reused).toEqual(['QA_USERNAME_2', 'QA_PASSWORD']);
    rmSync(root, { recursive: true, force: true });
  });
});
