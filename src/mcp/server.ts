import { spawn } from 'child_process';
import { existsSync, readFileSync, readdirSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
// The SDK exposes these via wildcard subpath exports (./*). tsc (moduleResolution
// "bundler") resolves them, but eslint-import-resolver-typescript does not follow
// wildcard exports, so import/no-unresolved is silenced for these three lines only.
// eslint-disable-next-line import/no-unresolved
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
// eslint-disable-next-line import/no-unresolved
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
  // eslint-disable-next-line import/no-unresolved
} from '@modelcontextprotocol/sdk/types.js';
import { parseMarkdownFile } from '../parser/md-parser.js';
import type { TestStep } from '../types.js';

// MCP requires this process's stdout to carry ONLY JSON-RPC frames. Anything the
// rest of qa-runner writes to stdout (progress lines, etc.) would corrupt the stream,
// so the server never calls run() in-process — it spawns the CLI as a child instead.

const HERE = dirname(fileURLToPath(import.meta.url));
// Compiled location is dist/mcp/server.js, so the package root is two levels up.
const PKG_ROOT = resolve(HERE, '..', '..');
const CLI_ENTRY = join(PKG_ROOT, 'dist', 'cli.js');

const GUIDE_URI = 'qa-runner://guide';
const SYNTAX_URI = 'qa-runner://syntax';

const SYNTAX_REFERENCE = `# qa-runner syntax cheat-sheet

Frontmatter (suite): suite, base_url, tags[], devices[], network(fast|slow-3g|offline),
description, auth{...}

auth (login runs once per credential per run, session cached & shared; deterministic, no AI):
  accessToken(+tokenKey,tokenDomain) — token injection, fastest, no UI
  sessionFile — pre-captured Playwright storageState (SSO/OTP/unusual forms)
  loginUrl + username + password — scripted UI login (single-form OR email-first two-step)
  validationUrl — auto-learned from the first login; rarely needs setting by hand
  successSelector — element only present when logged in (speeds up SPA in-place auth)
Always use \${VAR} for username/password/accessToken — never inline secrets.
Can't script the login (SSO/OTP)? Run: qa-runner login --suite <file>  (log in by hand once).

Per-test metadata (before first step): priority(low|medium|high|critical), tags[],
devices[], depends_on, sla, network

Step verbs:
- Navigate to /path | https://...
- Click: <element> | Click <element>
- Fill|Type|Enter <target> with: <value> | <target>: <value>
- Assert|Check|Verify: <condition>
- Screenshot: <name>
- Wait: <2s | condition>
- Hover: <element>
- Scroll: <target> | Scroll to bottom
- Select: <value> from <target>
- Press: <key>

Deterministic assertion classes (fast, free, stable — prefer these):
  text-present, text-absent, url-contains, element-state, count
AI assertion classes (use sparingly): semantic, visual
Use \${VAR} for env-expanded values in steps and frontmatter strings.`;

const EMBEDDED_FALLBACK = `# qa-runner

Write tests in Markdown (.qa.md), run them with: qa-runner run <file-or-folder>.
The detailed guide could not be located on disk. See the project README or run
"qa-runner mcp" from an installed copy of the package.

${SYNTAX_REFERENCE}`;

// Resolves the detailed guide text. Primary source is docs/AGENT_GUIDE.md; the
// project README is the documented fallback; an embedded string is the last resort
// so the tool never fails outright.
function loadGuide(): { text: string; source: string } {
  const guidePath = join(PKG_ROOT, 'docs', 'AGENT_GUIDE.md');
  if (existsSync(guidePath)) {
    return { text: readFileSync(guidePath, 'utf-8'), source: guidePath };
  }
  const readmePath = join(PKG_ROOT, 'README.md');
  if (existsSync(readmePath)) {
    return { text: readFileSync(readmePath, 'utf-8'), source: readmePath };
  }
  return { text: EMBEDDED_FALLBACK, source: 'embedded' };
}

interface ExampleFile {
  name: string;
  path: string;
}

function listExamples(): ExampleFile[] {
  const dir = join(PKG_ROOT, 'tests', 'fixtures');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.qa.md'))
    .map((f) => ({ name: f, path: join(dir, f) }));
}

function textResult(text: string): { content: { type: 'text'; text: string }[] } {
  return { content: [{ type: 'text', text }] };
}

function errorResult(text: string): {
  content: { type: 'text'; text: string }[];
  isError: true;
} {
  return { content: [{ type: 'text', text }], isError: true };
}

function getStringArg(args: unknown, key: string): string | undefined {
  if (typeof args !== 'object' || args === null) return undefined;
  const record: Record<string, unknown> = { ...args };
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

// Validates a .qa.md file by parsing it and surfacing the structure plus any steps
// the parser could not classify (the most common authoring mistake).
function validateTestFile(filePath: string): string {
  const abs = resolve(filePath);
  if (!existsSync(abs)) return `File not found: ${abs}`;
  const suite = parseMarkdownFile(abs, 'validate');
  const lines: string[] = [];
  lines.push(`Suite: ${suite.config.suite}`);
  lines.push(`base_url: ${suite.config.base_url ?? '(none — relative Navigate steps will fail)'}`);
  lines.push(`Tests: ${suite.tests.length}`);

  const warnings: string[] = [];
  if (!suite.config.base_url) {
    warnings.push('No base_url set; relative "Navigate to /path" steps cannot resolve.');
  }
  if (suite.tests.length === 0) {
    warnings.push('No "## Test:" blocks found.');
  }

  for (const test of suite.tests) {
    lines.push(
      `\n  ## Test: ${test.name} (priority: ${test.priority}, steps: ${test.steps.length})`,
    );
    const unknownSteps = test.steps.filter((s: TestStep) => s.type === 'unknown');
    for (const step of unknownSteps) {
      warnings.push(`"${test.name}": unrecognised step verb — "${step.raw}"`);
    }
    if (test.steps.length === 0) {
      warnings.push(`"${test.name}": has no steps.`);
    }
  }

  if (warnings.length === 0) {
    lines.push('\n✓ No structural issues found.');
  } else {
    lines.push(`\n⚠ ${warnings.length} issue(s):`);
    for (const w of warnings) lines.push(`  - ${w}`);
  }
  return lines.join('\n');
}

// Runs the CLI as a child process so its stdout never touches the MCP JSON-RPC
// stream. Returns a compact summary derived from the CLI's own output and exit code.
function runTests(input: string, extraArgs: string[]): Promise<string> {
  return new Promise((resolvePromise) => {
    if (!existsSync(CLI_ENTRY)) {
      resolvePromise(
        `CLI not built: ${CLI_ENTRY} is missing. Run "npm run build" in the qa-runner package.`,
      );
      return;
    }
    const args = [CLI_ENTRY, 'run', input, ...extraArgs];
    const child = spawn(process.execPath, args, { cwd: process.cwd() });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (err: Error) => {
      resolvePromise(`Failed to start qa-runner: ${err.message}`);
    });
    child.on('close', (code: number | null) => {
      const summary = [
        `Exit code: ${code ?? 'unknown'} (${code === 0 ? 'all tests passed' : 'failures or error'})`,
        '',
        '--- qa-runner output ---',
        stdout.trim() || '(no stdout)',
      ];
      if (stderr.trim()) {
        summary.push('', '--- stderr ---', stderr.trim());
      }
      resolvePromise(summary.join('\n'));
    });
  });
}

export async function startMcpServer(): Promise<void> {
  const server = new Server(
    { name: 'qa-runner', version: '0.1.0' },
    { capabilities: { tools: {}, resources: {} } },
  );

  server.setRequestHandler(ListResourcesRequestSchema, () => ({
    resources: [
      {
        uri: GUIDE_URI,
        name: 'qa-runner Agent Guide',
        description: 'Full guide to writing and running .qa.md tests, with best practices.',
        mimeType: 'text/markdown',
      },
      {
        uri: SYNTAX_URI,
        name: 'qa-runner Syntax Cheat-sheet',
        description: 'Compact reference of step verbs, frontmatter, and assertion classes.',
        mimeType: 'text/markdown',
      },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, (request) => {
    const { uri } = request.params;
    if (uri === GUIDE_URI) {
      const { text } = loadGuide();
      return { contents: [{ uri, mimeType: 'text/markdown', text }] };
    }
    if (uri === SYNTAX_URI) {
      return { contents: [{ uri, mimeType: 'text/markdown', text: SYNTAX_REFERENCE }] };
    }
    throw new Error(`Unknown resource: ${uri}`);
  });

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [
      {
        name: 'qa_runner_guide',
        description:
          'Get the full qa-runner guide: how to write .qa.md tests, the step grammar, ' +
          'frontmatter, the CLI, and best practices for seamless runs. Read this first ' +
          'before authoring or running tests.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'qa_syntax_reference',
        description:
          'Get a compact cheat-sheet of qa-runner step verbs, frontmatter keys, and ' +
          'assertion classes. Faster than the full guide when you just need the syntax.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'list_examples',
        description: 'List the bundled example .qa.md test files that ship with qa-runner.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'get_example',
        description: 'Get the full contents of a bundled example .qa.md file by name.',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Example filename, e.g. "example.qa.md".' },
          },
          required: ['name'],
        },
      },
      {
        name: 'validate_qa_test',
        description:
          'Parse a .qa.md file and report its structure plus any issues (unknown step ' +
          'verbs, missing base_url, empty tests). Use this to self-check authored tests ' +
          'before running them.',
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Path to the .qa.md file to validate.' },
          },
          required: ['path'],
        },
      },
      {
        name: 'run_qa_tests',
        description:
          'Run qa-runner on a .qa.md file or .qa/ folder and return a summary (exit code ' +
          'and CLI output). Requires the package to be built. AI assertions use the ' +
          'configured provider (anthropic | openai | copilot | claude-code) — `copilot` and ' +
          '`claude-code` need no API key (they reuse your local CLI login). Runs the CLI as a ' +
          'child process. If a suite is skipped for authentication failure, the summary shows ' +
          'why (final URL, page title, on-page error, timed-out signals); common fixes: ' +
          'correct the `auth:` loginUrl/credentials, set `successSelector` for SPA logins, or ' +
          'tell the user to run `qa-runner login --suite <file>` to log in by hand once for ' +
          'SSO/OTP flows (interactive — do not run it yourself).',
        inputSchema: {
          type: 'object',
          properties: {
            input: {
              type: 'string',
              description:
                'Path to a .qa.md file or a folder. Defaults to "." (every .qa.md in the project).',
            },
            tag: { type: 'string', description: 'Run only tests with this tag (e.g. "smoke").' },
            headed: { type: 'boolean', description: 'Show the browser window (default headless).' },
            provider: {
              type: 'string',
              enum: ['anthropic', 'openai', 'claude-code', 'copilot'],
              description:
                'AI provider override for this run. Omit to use the configured default ' +
                '(anthropic, or the local `claude`/`copilot` CLI when no key is set).',
            },
          },
        },
      },
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    if (name === 'qa_runner_guide') {
      const { text, source } = loadGuide();
      return textResult(`<!-- source: ${source} -->\n${text}`);
    }

    if (name === 'qa_syntax_reference') {
      return textResult(SYNTAX_REFERENCE);
    }

    if (name === 'list_examples') {
      const examples = listExamples();
      if (examples.length === 0) return textResult('No bundled examples found.');
      return textResult(examples.map((e) => `- ${e.name}`).join('\n'));
    }

    if (name === 'get_example') {
      const exampleName = getStringArg(args, 'name');
      if (!exampleName) return errorResult('Missing required argument: name');
      const match = listExamples().find((e) => e.name === exampleName);
      if (!match) return errorResult(`Example not found: ${exampleName}`);
      return textResult(readFileSync(match.path, 'utf-8'));
    }

    if (name === 'validate_qa_test') {
      const path = getStringArg(args, 'path');
      if (!path) return errorResult('Missing required argument: path');
      try {
        return textResult(validateTestFile(path));
      } catch (err: unknown) {
        return errorResult(`Failed to parse: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (name === 'run_qa_tests') {
      const input = getStringArg(args, 'input') ?? '.';
      const extra: string[] = ['--format', 'json'];
      const tag = getStringArg(args, 'tag');
      if (tag) extra.push('--tag', tag);
      if (typeof args === 'object' && args !== null && 'headed' in args && args.headed === true) {
        extra.push('--no-headless');
      }
      const provider = getStringArg(args, 'provider');
      if (
        provider === 'anthropic' ||
        provider === 'openai' ||
        provider === 'claude-code' ||
        provider === 'copilot'
      ) {
        extra.push('--provider', provider);
      }
      const summary = await runTests(input, extra);
      return textResult(summary);
    }

    return errorResult(`Unknown tool: ${name}`);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Announce on stderr (never stdout — that's the JSON-RPC channel).
  process.stderr.write('qa-runner MCP server running on stdio\n');
}
