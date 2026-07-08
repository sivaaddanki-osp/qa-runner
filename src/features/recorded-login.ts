import { existsSync, mkdirSync, readFileSync, appendFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { SUBMIT_WORDS } from '../engine/auth.js';

// One captured user action from a recording session (CLI recorder or UI bridge).
// `inputType` is the DOM input's `type` attribute — the robust password signal.
export interface RecordedAction {
  type: string;
  target?: string;
  value?: string;
  url?: string;
  inputType?: string;
}

// A login sequence found inside a recording: the steps it spans are replaced by
// an auth: block so the run uses the Credential/Session model instead of
// re-logging in through raw steps on every fresh context.
export interface DetectedLogin {
  loginUrl: string;
  usernameValue: string;
  passwordValue: string;
  // Contiguous action-index range consumed by the auth: block.
  consumedIndices: number[];
}

const USERNAME_TARGET = /email|user(\s?name)?|login/i;
const PASSWORD_TARGET = /pass(word)?/i;

function isPasswordFill(a: RecordedAction): boolean {
  if (a.type !== 'fill') return false;
  if (a.inputType) return a.inputType === 'password';
  return PASSWORD_TARGET.test(a.target ?? '');
}

function isUsernameFill(a: RecordedAction): boolean {
  if (a.type !== 'fill' || isPasswordFill(a)) return false;
  if (a.inputType === 'email' || a.inputType === 'text') return true;
  return USERNAME_TARGET.test(a.target ?? '');
}

/**
 * Scans a recorded action list for a login sequence: a username fill, a later
 * password fill (intervening navigates/clicks allowed — covers email-first
 * flows), and a submit signal (a SUBMIT_WORDS click, or a navigation for
 * Enter-key submits) shortly after the password. Returns null when the
 * recording contains no complete login.
 */
export function detectLoginSequence(
  actions: RecordedAction[],
  baseUrl: string,
): DetectedLogin | null {
  const pwdIdx = actions.findIndex(isPasswordFill);
  if (pwdIdx === -1) return null;

  let userIdx = -1;
  for (let i = pwdIdx - 1; i >= 0; i -= 1) {
    if (isUsernameFill(actions[i])) {
      userIdx = i;
      break;
    }
  }
  if (userIdx === -1) return null;

  // Submit signal within the next few actions: a submit-like click, or a
  // navigation (Enter-key submit records no click, only the redirect).
  let submitIdx = -1;
  for (let i = pwdIdx + 1; i < Math.min(pwdIdx + 4, actions.length); i += 1) {
    const a = actions[i];
    if (a.type === 'click' && SUBMIT_WORDS.test(a.target ?? '')) {
      submitIdx = i;
      break;
    }
    if (a.type === 'navigate') {
      submitIdx = i;
      break;
    }
  }
  if (submitIdx === -1) return null;

  // The login page is where the recording last navigated before the username fill.
  let loginUrl = baseUrl;
  let startIdx = userIdx;
  for (let i = userIdx; i >= 0; i -= 1) {
    if (actions[i].type === 'navigate' && actions[i].url) {
      loginUrl = actions[i].url ?? baseUrl;
      startIdx = i;
      break;
    }
  }

  // Consume through the submit, plus the immediate post-submit redirect navigate.
  let endIdx = submitIdx;
  if (endIdx + 1 < actions.length && actions[endIdx + 1].type === 'navigate') {
    endIdx += 1;
  }

  const consumedIndices: number[] = [];
  for (let i = startIdx; i <= endIdx; i += 1) consumedIndices.push(i);

  return {
    loginUrl,
    usernameValue: actions[userIdx].value ?? '',
    passwordValue: actions[pwdIdx].value ?? '',
    consumedIndices,
  };
}

// Serializes one recorded action to a step line (or null for unknown shapes).
function stepLine(a: RecordedAction, baseUrl: string): string | null {
  if (a.type === 'navigate' && a.url) {
    const rel = a.url.replace(baseUrl.replace(/\/$/, ''), '') || '/';
    return `- Navigate to ${rel}`;
  }
  if (a.type === 'click' && a.target) return `- Click: ${a.target}`;
  if (a.type === 'fill' && a.target) return `- Fill ${a.target}: ${a.value ?? ''}`;
  return null;
}

/**
 * Builds the recorded .qa.md content. When a login was detected, the consumed
 * steps are replaced by an auth: block referencing `${VAR}` names — the real
 * secret values never enter the .qa.md (they go to .qa/.env, see
 * writeSecretsToQaEnv).
 */
export function buildRecordedQaMd(
  actions: RecordedAction[],
  baseUrl: string,
  login: DetectedLogin | null,
  vars: { username: string; password: string },
): string {
  const consumed = new Set(login?.consumedIndices ?? []);
  const steps = actions
    .map((a, i) => (consumed.has(i) ? null : stepLine(a, baseUrl)))
    .filter((l): l is string => l !== null);

  const authBlock = login
    ? [
        'auth:',
        `  loginUrl: ${login.loginUrl}`,
        `  username: \${${vars.username}}`,
        `  password: \${${vars.password}}`,
      ]
    : [];

  return [
    '---',
    'suite: Recorded Session',
    `base_url: ${baseUrl}`,
    'tags: [recorded]',
    ...authBlock,
    '---',
    '',
    '## Test: Recorded Flow',
    'priority: medium',
    '',
    ...steps,
    '- Screenshot: end-state',
    '',
  ].join('\n');
}

export interface QaEnvWriteResult {
  // Requested base name → the var name actually used (suffixed on conflict).
  varNames: Record<string, string>;
  written: string[];
  reused: string[];
  envPath: string;
  // False when the project's .gitignore does not cover .qa/.env — caller should warn.
  gitignoreCovered: boolean;
}

const QA_ENV_HEADER =
  // eslint-disable-next-line no-template-curly-in-string
  '# qa-runner secrets — referenced from .qa.md files via ${VAR}.\n# Keep this file out of version control.\n';

function parseEnvLines(content: string): Map<string, string> {
  const entries = new Map<string, string>();
  for (const line of content.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = line.trim();
    const eq = trimmed.indexOf('=');
    if (trimmed && !trimmed.startsWith('#') && eq !== -1) {
      const key = trimmed.slice(0, eq).trim();
      const raw = trimmed.slice(eq + 1).trim();
      entries.set(key, raw.replace(/^(['"])(.*)\1$/, '$2'));
    }
  }
  return entries;
}

function gitignoreCovers(projectRoot: string): boolean {
  const path = join(projectRoot, '.gitignore');
  if (!existsSync(path)) return false;
  const lines = readFileSync(path, 'utf-8')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim().replace(/\/$/, ''));
  return lines.some((l) => l === '.qa/.env' || l === '.qa' || l === '**/.qa/.env');
}

/**
 * Appends secrets to the project's gitignored .qa/.env — append-only, never
 * rewriting existing content. A var whose value already matches is reused; a
 * name conflict with a different value gets a numeric suffix (QA_USERNAME_2).
 * Never log the values — only the names in the returned result.
 */
export function writeSecretsToQaEnv(
  projectRoot: string,
  entries: Record<string, string>,
): QaEnvWriteResult {
  const envDir = join(projectRoot, '.qa');
  const envPath = join(envDir, '.env');
  mkdirSync(envDir, { recursive: true });
  if (!existsSync(envPath)) writeFileSync(envPath, QA_ENV_HEADER);

  const existing = parseEnvLines(readFileSync(envPath, 'utf-8'));
  const varNames: Record<string, string> = {};
  const written: string[] = [];
  const reused: string[] = [];
  const appends: string[] = [];

  for (const [base, value] of Object.entries(entries)) {
    let name = base;
    let suffix = 2;
    while (existing.has(name) && existing.get(name) !== value) {
      name = `${base}_${suffix}`;
      suffix += 1;
    }
    varNames[base] = name;
    if (existing.get(name) === value) {
      reused.push(name);
    } else {
      appends.push(`${name}=${value}`);
      existing.set(name, value);
      written.push(name);
    }
  }

  if (appends.length > 0) {
    const current = readFileSync(envPath, 'utf-8');
    const sep = current.endsWith('\n') || current === '' ? '' : '\n';
    appendFileSync(envPath, `${sep}${appends.join('\n')}\n`);
  }

  return { varNames, written, reused, envPath, gitignoreCovered: gitignoreCovers(projectRoot) };
}
