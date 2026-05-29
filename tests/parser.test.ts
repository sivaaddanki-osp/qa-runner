import { describe, it, expect, beforeEach, afterEach } from 'vitest';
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

  it('parses check as assert alias', () => {
    const step = parseStep('- Check: cart badge shows 1');
    expect(step.type).toBe('assert');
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

  it('assigns route to test', () => {
    writeFileSync(join(TMP, 'test.qa.md'), BASIC_MD);
    const suite = parseMarkdownFile(join(TMP, 'test.qa.md'), 'auth');
    expect(suite.tests[0].route).toBe('auth');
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
    writeFileSync(join(TMP, 'checkout.qa.md'), `---\nbase_url: https://x.com\n---\n\n## Test: T\n\n- Navigate to /\n`);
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

  it('assigns route from folder name', () => {
    const { suites } = resolveInput(join(TMP, '.qa'));
    const routes = suites.map((s) => s.route).sort();
    expect(routes).toEqual(['auth', 'checkout']);
  });

  it('filters by route', () => {
    const { suites } = resolveInput(join(TMP, '.qa'), 'checkout');
    expect(suites).toHaveLength(1);
    expect(suites[0].route).toBe('checkout');
  });

  it('filters by tag', () => {
    const { suites } = resolveInput(join(TMP, '.qa'), undefined, 'smoke');
    // Only Login Suite has 'smoke' tag on its tests
    const testNames = suites.flatMap((s) => s.tests.map((t) => t.name));
    expect(testNames).toContain('Valid Login');
  });

  it('merges global config.yml into each suite', () => {
    writeFileSync(
      join(TMP, '.qa', 'config.yml'),
      'base_url: https://global.example.com\n',
    );
    const { suites } = resolveInput(join(TMP, '.qa'));
    // Login Suite has its own base_url — it should win over global
    const loginSuite = suites.find((s) => s.route === 'auth');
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
    const cart = suites.find((s) => s.route === 'checkout');
    expect(cart?.config.base_url).toBe('https://global.example.com');
  });
});
