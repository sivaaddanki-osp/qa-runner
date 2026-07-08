import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { parseMarkdownFile, parseStep } from '../src/parser/md-parser.js';
import { resolveInput } from '../src/parser/folder-resolver.js';

// ---------------------------------------------------------------------------
// parseStep
// ---------------------------------------------------------------------------

describe('parseStep', () => {
  it('parses navigate step', () => {
    const step = parseStep('- Navigate to /checkout');
    expect(step.type).toBe('navigate');
    expect(step.target).toBe('/checkout');
  });

  it('parses navigate to full URL', () => {
    const step = parseStep('- Navigate to https://example.com/page');
    expect(step.type).toBe('navigate');
    expect(step.target).toBe('https://example.com/page');
  });

  it('parses click with colon syntax', () => {
    const step = parseStep('- Click: Add to Cart');
    expect(step.type).toBe('click');
    expect(step.target).toBe('Add to Cart');
  });

  it('parses click with space syntax', () => {
    const step = parseStep('- Click Submit button');
    expect(step.type).toBe('click');
    expect(step.target).toBe('Submit button');
  });

  it('parses fill with colon syntax', () => {
    const step = parseStep('- Fill email: user@example.com');
    expect(step.type).toBe('fill');
    expect(step.target).toBe('email');
    expect(step.value).toBe('user@example.com');
  });

  it('parses fill with "with" syntax', () => {
    const step = parseStep('- Fill password with secret123');
    expect(step.type).toBe('fill');
    expect(step.target).toBe('password');
    expect(step.value).toBe('secret123');
  });

  it('parses fill with "with:" syntax (colon belongs to the separator, not the target)', () => {
    const step = parseStep('- Fill search input with: locator');
    expect(step.type).toBe('fill');
    expect(step.target).toBe('search input');
    expect(step.value).toBe('locator');
  });

  it('parses type as fill alias', () => {
    const step = parseStep('- Type username: admin');
    expect(step.type).toBe('fill');
    expect(step.target).toBe('username');
    expect(step.value).toBe('admin');
  });

  it('parses assert step', () => {
    const step = parseStep('- Assert: page title contains "Home"');
    expect(step.type).toBe('assert');
    expect(step.target).toBe('page title contains "Home"');
  });

  it('parses verify as assert alias', () => {
    const step = parseStep('- Verify: cart badge shows 1');
    expect(step.type).toBe('assert');
  });

  it('treats Check as a checkbox action (no longer an assert alias)', () => {
    const step = parseStep('- Check: "Remember me"');
    expect(step.type).toBe('check');
    // Quotes are preserved on the target; the engine strips them at resolve time.
    expect(step.target).toBe('"Remember me"');
  });

  it('parses screenshot step', () => {
    const step = parseStep('- Screenshot: homepage');
    expect(step.type).toBe('screenshot');
    expect(step.screenshotName).toBe('homepage');
  });

  it('parses hover step', () => {
    const step = parseStep('- Hover: dropdown menu');
    expect(step.type).toBe('hover');
    expect(step.target).toBe('dropdown menu');
  });

  it('parses wait with ms', () => {
    const step = parseStep('- Wait: 2000');
    expect(step.type).toBe('wait');
    expect(step.value).toBe('2000');
  });

  it('parses select step', () => {
    const step = parseStep('- Select: USD from currency dropdown');
    expect(step.type).toBe('select');
    expect(step.value).toBe('USD');
    expect(step.target).toBe('currency dropdown');
  });

  it('preserves raw text', () => {
    const raw = '- Click: Submit';
    const step = parseStep(raw);
    expect(step.raw).toBe('Click: Submit');
  });
});

// ---------------------------------------------------------------------------
// parseMarkdownFile
// ---------------------------------------------------------------------------

const TMP = join(process.cwd(), '.tmp-test-parser');

const BASIC_MD = `---
suite: Login Suite
base_url: https://example.com
tags: [smoke]
---

## Test: Valid Login
priority: high
tags: [smoke, auth]

- Navigate to /login
- Fill email: admin@example.com
- Fill password: secret
- Click: Login
- Assert: dashboard is visible
- Screenshot: post-login
`;

const MULTI_TEST_MD = `---
suite: Multi
base_url: https://example.com
---

## Test: First Test
priority: medium

- Navigate to /
- Assert: page loads

## Test: Second Test
priority: low
devices: [mobile]

- Navigate to /about
- Screenshot: about-page
`;

beforeEach(() => {
  mkdirSync(TMP, { recursive: true });
});

afterEach(() => {
  rmSync(TMP, { recursive: true, force: true });
});

describe('parseMarkdownFile', () => {
  it('parses suite name and base_url from frontmatter', () => {
    writeFileSync(join(TMP, 'test.qa.md'), BASIC_MD);
    const suite = parseMarkdownFile(join(TMP, 'test.qa.md'), 'auth');
    expect(suite.name).toBe('Login Suite');
    expect(suite.config.base_url).toBe('https://example.com');
  });

  it('parses suite tags from frontmatter', () => {
    writeFileSync(join(TMP, 'test.qa.md'), BASIC_MD);
    const suite = parseMarkdownFile(join(TMP, 'test.qa.md'), 'auth');
    expect(suite.config.tags).toContain('smoke');
  });

  it('parses a single test case with correct step count', () => {
    writeFileSync(join(TMP, 'test.qa.md'), BASIC_MD);
    const suite = parseMarkdownFile(join(TMP, 'test.qa.md'), 'auth');
    expect(suite.tests).toHaveLength(1);
    expect(suite.tests[0].steps).toHaveLength(6);
  });

  it('parses test priority', () => {
    writeFileSync(join(TMP, 'test.qa.md'), BASIC_MD);
    const suite = parseMarkdownFile(join(TMP, 'test.qa.md'), 'auth');
    expect(suite.tests[0].priority).toBe('high');
  });

  it('parses test tags', () => {
    writeFileSync(join(TMP, 'test.qa.md'), BASIC_MD);
    const suite = parseMarkdownFile(join(TMP, 'test.qa.md'), 'auth');
    expect(suite.tests[0].tags).toEqual(['smoke', 'auth']);
  });

  it('assigns group to test', () => {
    writeFileSync(join(TMP, 'test.qa.md'), BASIC_MD);
    const suite = parseMarkdownFile(join(TMP, 'test.qa.md'), 'auth');
    expect(suite.tests[0].group).toBe('auth');
  });

  it('parses multiple tests', () => {
    writeFileSync(join(TMP, 'multi.qa.md'), MULTI_TEST_MD);
    const suite = parseMarkdownFile(join(TMP, 'multi.qa.md'), 'root');
    expect(suite.tests).toHaveLength(2);
    expect(suite.tests[0].name).toBe('First Test');
    expect(suite.tests[1].name).toBe('Second Test');
  });

  it('parses device filter on individual test', () => {
    writeFileSync(join(TMP, 'multi.qa.md'), MULTI_TEST_MD);
    const suite = parseMarkdownFile(join(TMP, 'multi.qa.md'), 'root');
    expect(suite.tests[1].devices).toEqual(['mobile']);
  });

  it('defaults priority to medium when not specified', () => {
    writeFileSync(join(TMP, 'multi.qa.md'), MULTI_TEST_MD);
    const suite = parseMarkdownFile(join(TMP, 'multi.qa.md'), 'root');
    expect(suite.tests[0].priority).toBe('medium');
  });

  it('falls back to filename as suite name when frontmatter suite missing', () => {
    writeFileSync(
      join(TMP, 'checkout.qa.md'),
      `---\nbase_url: https://x.com\n---\n\n## Test: T\n\n- Navigate to /\n`,
    );
    const suite = parseMarkdownFile(join(TMP, 'checkout.qa.md'), 'checkout');
    expect(suite.name).toBe('checkout');
  });

  it('ignores unknown network profile and leaves it undefined', () => {
    const md = `---\nnetwork: turbo\n---\n\n## Test: T\n\n- Navigate to /\n`;
    writeFileSync(join(TMP, 'net.qa.md'), md);
    const suite = parseMarkdownFile(join(TMP, 'net.qa.md'), 'root');
    expect(suite.config.network).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// parser robustness
// ---------------------------------------------------------------------------

describe('parser robustness', () => {
  it('expands ${ENV} references in step values', () => {
    process.env.QA_TEST_USER = 'alice@example.com';
    const step = parseStep('- Fill email: ${QA_TEST_USER}');
    expect(step.value).toBe('alice@example.com');
    delete process.env.QA_TEST_USER;
  });

  it('leaves unset ${ENV} references intact', () => {
    delete process.env.QA_DEFINITELY_UNSET;
    const step = parseStep('- Navigate to ${QA_DEFINITELY_UNSET}/path');
    expect(step.target).toBe('${QA_DEFINITELY_UNSET}/path');
  });

  it('expands ${ENV} in frontmatter base_url', () => {
    process.env.QA_BASE = 'https://env.example.com';
    writeFileSync(
      join(TMP, 'env.qa.md'),
      `---\nbase_url: \${QA_BASE}\n---\n\n## Test: T\n\n- Navigate to /\n`,
    );
    const suite = parseMarkdownFile(join(TMP, 'env.qa.md'), 'root');
    expect(suite.config.base_url).toBe('https://env.example.com');
    delete process.env.QA_BASE;
  });

  it('parses auth credentials, expands ${ENV}, and supports sessionFile (no cookieFile)', () => {
    process.env.QA_U = 'alice@example.com';
    process.env.QA_P = 'hunter2';
    writeFileSync(
      join(TMP, 'auth.qa.md'),
      `---\nsuite: S\nauth:\n  username: \${QA_U}\n  password: \${QA_P}\n  loginUrl: /login\n  sessionFile: .qa/session.json\n  cookieFile: legacy.json\n---\n\n## Test: T\n\n- Navigate to /\n`,
    );
    const suite = parseMarkdownFile(join(TMP, 'auth.qa.md'), 'root');
    const auth = suite.config.auth;
    expect(auth?.username).toBe('alice@example.com');
    expect(auth?.password).toBe('hunter2');
    expect(auth?.loginUrl).toBe('/login');
    expect(auth?.sessionFile).toBe('.qa/session.json');
    // cookieFile was removed from the model — it must not be carried through.
    expect(auth && 'cookieFile' in auth).toBe(false);
    delete process.env.QA_U;
    delete process.env.QA_P;
  });

  it('splits quoted-comma array fields without mis-splitting', () => {
    const md = `---\nsuite: S\n---\n\n## Test: T\ntags: ["smoke, slow", regression]\n\n- Navigate to /\n`;
    writeFileSync(join(TMP, 'arr.qa.md'), md);
    const suite = parseMarkdownFile(join(TMP, 'arr.qa.md'), 'root');
    expect(suite.tests[0].tags).toEqual(['smoke, slow', 'regression']);
  });

  it('keeps unrecognised step verbs as unknown', () => {
    const step = parseStep('- Lick: the Save button');
    expect(step.type).toBe('unknown');
  });
});

// ---------------------------------------------------------------------------
// step modifiers — the trailing [key=value, flag] suffix
// ---------------------------------------------------------------------------

describe('step modifiers', () => {
  it('parses timeout (s and ms) and strips it from raw', () => {
    const s1 = parseStep('- Click: Save [timeout=10s]');
    expect(s1.target).toBe('Save');
    expect(s1.raw).toBe('Click: Save');
    expect(s1.modifiers?.timeoutMs).toBe(10000);

    const s2 = parseStep('- Click: Save [timeout=500ms]');
    expect(s2.modifiers?.timeoutMs).toBe(500);
  });

  it('parses nth, within, soft, optional, tab, frame', () => {
    const s = parseStep('- Click: Add to cart [nth=2, within=header, soft, optional, tab=2]');
    expect(s.target).toBe('Add to cart');
    expect(s.modifiers).toMatchObject({
      nth: 2,
      within: 'header',
      soft: true,
      optional: true,
      tab: 2,
    });

    const f = parseStep('- Fill: Card with 4111 [frame="checkout"]');
    expect(f.modifiers?.frame).toBe('checkout');
  });

  it('parses the dialog modifier including a prompt value', () => {
    expect(parseStep('- Click: Delete [dialog=accept]').modifiers?.dialog).toEqual({
      action: 'accept',
    });
    expect(parseStep('- Click: Delete [dialog=dismiss]').modifiers?.dialog).toEqual({
      action: 'dismiss',
    });
    expect(parseStep('- Click: Rename [dialog=accept:"New name"]').modifiers?.dialog).toEqual({
      action: 'accept',
      promptText: 'New name',
    });
  });

  it('keeps step.raw clean so the classifier key is identical with or without a modifier', () => {
    const withMod = parseStep('- Assert: banner shows "Saved" [soft]');
    const without = parseStep('- Assert: banner shows "Saved"');
    expect(withMod.raw).toBe(without.raw);
    expect(withMod.modifiers?.soft).toBe(true);
    expect(without.modifiers).toBeUndefined();
  });

  it('does not mis-strip a CSS target that ends in ]', () => {
    const s = parseStep('- Click: [data-testid="submit"]');
    expect(s.target).toBe('[data-testid="submit"]');
    expect(s.modifiers).toBeUndefined();
  });

  it('throws on an unrecognized modifier once the suffix is committed', () => {
    expect(() => parseStep('- Click: Save [timeout=10s, timout=5s]')).toThrow(/unrecognized/i);
    expect(() => parseStep('- Click: Save [soft, sofft]')).toThrow(/unrecognized/i);
  });

  it('expands ${ENV} in string modifiers but not numeric ones', () => {
    process.env.QA_SCOPE = 'main';
    const s = parseStep('- Click: Save [within=${QA_SCOPE}, timeout=2s]');
    expect(s.modifiers?.within).toBe('main');
    expect(s.modifiers?.timeoutMs).toBe(2000);
    delete process.env.QA_SCOPE;
  });
});

// ---------------------------------------------------------------------------
// new verbs
// ---------------------------------------------------------------------------

describe('new verbs', () => {
  it('parses uncheck, clear, focus, blur', () => {
    expect(parseStep('- Uncheck: Subscribe').type).toBe('uncheck');
    expect(parseStep('- Clear: Search').type).toBe('clear');
    expect(parseStep('- Focus: Email').type).toBe('focus');
    expect(parseStep('- Blur').type).toBe('blur');
  });

  it('parses double-click and right-click before generic click', () => {
    expect(parseStep('- Double-click: row 3').type).toBe('double-click');
    expect(parseStep('- Double click: row 3').type).toBe('double-click');
    expect(parseStep('- Right-click: row 3').type).toBe('right-click');
  });

  it('parses upload with and without a target', () => {
    const withTarget = parseStep('- Upload: avatar.png to "Photo"');
    expect(withTarget.type).toBe('upload');
    expect(withTarget.value).toBe('avatar.png');
    expect(withTarget.target).toBe('"Photo"');

    const fileOnly = parseStep('- Upload: avatar.png');
    expect(fileOnly.type).toBe('upload');
    expect(fileOnly.value).toBe('avatar.png');
    expect(fileOnly.target).toBeUndefined();
  });

  it('parses resize to WxH', () => {
    const s = parseStep('- Resize to 1280x800');
    expect(s.type).toBe('resize');
    expect(s.value).toBe('1280x800');
  });

  it('parses no-argument verbs without capturing a target', () => {
    for (const [line, type] of [
      ['- Reload', 'reload'],
      ['- Go back', 'back'],
      ['- Forward', 'forward'],
      ['- Accept dialog', 'accept-dialog'],
      ['- Dismiss dialog', 'dismiss-dialog'],
    ] as const) {
      const s = parseStep(line);
      expect(s.type).toBe(type);
      expect(s.target).toBeUndefined();
    }
  });

  it('does not treat "Back to home" as the back verb', () => {
    // "Back" as a verb is no-arg; a label like this should not be captured as back.
    expect(parseStep('- Back to home').type).not.toBe('back');
  });
});

// ---------------------------------------------------------------------------
// includes + setup/teardown
// ---------------------------------------------------------------------------

describe('includes and setup/teardown', () => {
  beforeEach(() => {
    mkdirSync(join(TMP, '.qa', '_shared'), { recursive: true });
  });

  it('inlines a _shared snippet at the include site, in order', () => {
    writeFileSync(
      join(TMP, '.qa', '_shared', 'login.qa.md'),
      `- Navigate to /login\n- Fill: Email with a@b.com\n- Click: Sign in\n`,
    );
    writeFileSync(
      join(TMP, '.qa', 'checkout.qa.md'),
      `---\nsuite: Checkout\n---\n\n## Test: Buy\n\n- Include: login\n- Navigate to /cart\n`,
    );
    const suite = parseMarkdownFile(join(TMP, '.qa', 'checkout.qa.md'), 'root');
    const verbs = suite.tests[0].steps.map((s) => s.type);
    expect(verbs).toEqual(['navigate', 'fill', 'click', 'navigate']);
  });

  it('throws on an include cycle', () => {
    writeFileSync(join(TMP, '.qa', '_shared', 'a.qa.md'), `- Include: b\n`);
    writeFileSync(join(TMP, '.qa', '_shared', 'b.qa.md'), `- Include: a\n`);
    writeFileSync(
      join(TMP, '.qa', 'cyc.qa.md'),
      `---\nsuite: S\n---\n\n## Test: T\n\n- Include: a\n`,
    );
    expect(() => parseMarkdownFile(join(TMP, '.qa', 'cyc.qa.md'), 'root')).toThrow(/cycle/i);
  });

  it('throws when an included snippet is missing', () => {
    writeFileSync(
      join(TMP, '.qa', 'miss.qa.md'),
      `---\nsuite: S\n---\n\n## Test: T\n\n- Include: nope\n`,
    );
    expect(() => parseMarkdownFile(join(TMP, '.qa', 'miss.qa.md'), 'root')).toThrow(/not found/i);
  });

  it('parses ## Setup and ## Teardown onto the suite, excluded from tests, with Include support', () => {
    writeFileSync(join(TMP, '.qa', '_shared', 'login.qa.md'), `- Navigate to /login\n- Click: Sign in\n`);
    writeFileSync(
      join(TMP, '.qa', 'st.qa.md'),
      `---\nsuite: S\n---\n\n## Setup\n\n- Include: login\n\n## Test: T\n\n- Navigate to /\n\n## Teardown\n\n- Click: Logout\n`,
    );
    const suite = parseMarkdownFile(join(TMP, '.qa', 'st.qa.md'), 'root');
    expect(suite.tests).toHaveLength(1);
    expect(suite.setup?.map((s) => s.type)).toEqual(['navigate', 'click']);
    expect(suite.teardown?.map((s) => s.type)).toEqual(['click']);
  });
});

// ---------------------------------------------------------------------------
// resolveInput — single file
// ---------------------------------------------------------------------------

describe('resolveInput — single file', () => {
  it('returns one suite from a single .qa.md file', () => {
    writeFileSync(join(TMP, 'login.qa.md'), BASIC_MD);
    const { suites } = resolveInput(join(TMP, 'login.qa.md'));
    expect(suites).toHaveLength(1);
    expect(suites[0].name).toBe('Login Suite');
  });
});

// ---------------------------------------------------------------------------
// resolveInput — folder
// ---------------------------------------------------------------------------

describe('resolveInput — folder', () => {
  beforeEach(() => {
    mkdirSync(join(TMP, '.qa', 'auth'), { recursive: true });
    mkdirSync(join(TMP, '.qa', 'checkout'), { recursive: true });
    mkdirSync(join(TMP, '.qa', '_shared'), { recursive: true });
    writeFileSync(join(TMP, '.qa', 'auth', 'login.qa.md'), BASIC_MD);
    writeFileSync(join(TMP, '.qa', 'checkout', 'cart.qa.md'), MULTI_TEST_MD);
    writeFileSync(join(TMP, '.qa', '_shared', 'nav.qa.md'), `## Test: Nav\n\n- Navigate to /\n`);
  });

  it('collects all .qa.md files excluding _shared', () => {
    const { suites } = resolveInput(join(TMP, '.qa'));
    expect(suites).toHaveLength(2);
  });

  it('assigns group from folder name', () => {
    const { suites } = resolveInput(join(TMP, '.qa'));
    const groups = suites.map((s) => s.group).sort();
    expect(groups).toEqual(['auth', 'checkout']);
  });

  it('filters by group', () => {
    const { suites } = resolveInput(join(TMP, '.qa'), 'checkout');
    expect(suites).toHaveLength(1);
    expect(suites[0].group).toBe('checkout');
  });

  it('filters by tag', () => {
    const { suites } = resolveInput(join(TMP, '.qa'), undefined, 'smoke');
    // Only Login Suite has 'smoke' tag on its tests
    const testNames = suites.flatMap((s) => s.tests.map((t) => t.name));
    expect(testNames).toContain('Valid Login');
  });

  it('merges global config.yml into each suite', () => {
    writeFileSync(join(TMP, '.qa', 'config.yml'), 'base_url: https://global.example.com\n');
    const { suites } = resolveInput(join(TMP, '.qa'));
    // Login Suite has its own base_url — it should win over global
    const loginSuite = suites.find((s) => s.group === 'auth');
    expect(loginSuite?.config.base_url).toBe('https://example.com');
  });

  it('applies global base_url when suite has none', () => {
    writeFileSync(join(TMP, '.qa', 'config.yml'), 'base_url: https://global.example.com\n');
    // Overwrite checkout suite without base_url
    writeFileSync(
      join(TMP, '.qa', 'checkout', 'cart.qa.md'),
      `---\nsuite: Cart\n---\n\n## Test: T\n\n- Navigate to /\n`,
    );
    const { suites } = resolveInput(join(TMP, '.qa'));
    const cart = suites.find((s) => s.group === 'checkout');
    expect(cart?.config.base_url).toBe('https://global.example.com');
  });
});

// ---------------------------------------------------------------------------
// resolveInput — project-wide discovery (ADR-0006)
// ---------------------------------------------------------------------------

describe('resolveInput — project-wide discovery', () => {
  const MIN_MD = `---\nsuite: S\nbase_url: https://x.com\n---\n\n## Test: T\n\n- Navigate to /\n`;

  beforeEach(() => {
    // Co-located .qa next to code, a root flat .qa, and a stray .qa.md
    mkdirSync(join(TMP, 'src', 'checkout', '.qa'), { recursive: true });
    mkdirSync(join(TMP, '.qa'), { recursive: true });
    mkdirSync(join(TMP, 'tests'), { recursive: true });
    writeFileSync(join(TMP, 'src', 'checkout', '.qa', 'cart.qa.md'), MIN_MD);
    writeFileSync(join(TMP, '.qa', 'login.qa.md'), MIN_MD);
    writeFileSync(join(TMP, 'tests', 'stray.qa.md'), MIN_MD);
    // These must NOT be discovered:
    mkdirSync(join(TMP, 'node_modules', 'qa-runner', 'tests', 'fixtures'), { recursive: true });
    mkdirSync(join(TMP, 'src', 'checkout', '.qa', '_shared'), { recursive: true });
    mkdirSync(join(TMP, '.git'), { recursive: true });
    writeFileSync(join(TMP, 'node_modules', 'qa-runner', 'tests', 'fixtures', 'x.qa.md'), MIN_MD);
    writeFileSync(join(TMP, 'src', 'checkout', '.qa', '_shared', 'nav.qa.md'), MIN_MD);
    writeFileSync(join(TMP, '.git', 'hook.qa.md'), MIN_MD);
  });

  it('finds tests in any .qa/ folder, at the root, and loose', () => {
    const { suites } = resolveInput(TMP);
    expect(suites).toHaveLength(3);
  });

  it('excludes node_modules, _shared, and dot-directories', () => {
    const { suites } = resolveInput(TMP);
    const paths = suites.map((s) => s.filePath.replace(/\\/g, '/'));
    expect(paths.some((p) => p.includes('node_modules'))).toBe(false);
    expect(paths.some((p) => p.includes('_shared'))).toBe(false);
    expect(paths.some((p) => p.includes('/.git/'))).toBe(false);
  });

  it('derives group from the file location with .qa stripped', () => {
    const { suites } = resolveInput(TMP);
    const groups = suites.map((s) => s.group).sort();
    expect(groups).toEqual(['', 'src/checkout', 'tests']);
  });

  it('scopes to a subfolder when given an explicit path', () => {
    const { suites } = resolveInput(join(TMP, 'src', 'checkout'));
    expect(suites).toHaveLength(1);
    expect(suites[0].group).toBe('');
  });
});

// ---------------------------------------------------------------------------
// raw-login-steps warning
// ---------------------------------------------------------------------------

describe('parseMarkdownFile — raw login steps warning', () => {
  const LOGIN_STEPS_MD = `---
suite: S
base_url: https://example.com
---

## Test: Login
priority: medium

- Navigate to /auth-login
- Fill Enter your email: user@example.com
- Fill Enter your password: secret
- Click: Sign in
`;

  beforeEach(() => {
    mkdirSync(TMP, { recursive: true });
  });

  afterEach(() => {
    rmSync(TMP, { recursive: true, force: true });
  });

  it('warns when a test logs in via raw steps and the suite has no auth: block', () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    writeFileSync(join(TMP, 'raw-login.qa.md'), LOGIN_STEPS_MD);
    parseMarkdownFile(join(TMP, 'raw-login.qa.md'), 'root');
    const output = spy.mock.calls.map((c) => String(c[0])).join('');
    expect(output).toContain('appears to log in via raw steps');
    expect(output).toContain('auth:');
    spy.mockRestore();
  });

  it('does not warn when the suite declares an auth: block', () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const withAuth = LOGIN_STEPS_MD.replace(
      'base_url: https://example.com',
      'base_url: https://example.com\nauth:\n  loginUrl: https://example.com/auth-login\n  username: u\n  password: p',
    );
    writeFileSync(join(TMP, 'with-auth.qa.md'), withAuth);
    parseMarkdownFile(join(TMP, 'with-auth.qa.md'), 'root');
    const output = spy.mock.calls.map((c) => String(c[0])).join('');
    expect(output).not.toContain('appears to log in via raw steps');
    spy.mockRestore();
  });

  it('does not warn on ordinary fills that merely mention a user', () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const noLogin = `---\nsuite: S\n---\n\n## Test: Search\n\n- Fill Search users: bob\n- Click: Go\n`;
    writeFileSync(join(TMP, 'search.qa.md'), noLogin);
    parseMarkdownFile(join(TMP, 'search.qa.md'), 'root');
    const output = spy.mock.calls.map((c) => String(c[0])).join('');
    expect(output).not.toContain('appears to log in via raw steps');
    spy.mockRestore();
  });
});
