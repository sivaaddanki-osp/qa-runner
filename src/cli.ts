#!/usr/bin/env node
import { Command } from 'commander';
import { readFileSync } from 'fs';
import { relative, resolve } from 'path';
import { run } from './runner.js';
import { discoverQaFiles } from './parser/folder-resolver.js';
import { generateTestsFromUrl, generateTestsFromDescription } from './features/generator.js';
import { recordSession } from './features/recorder.js';
import { captureLoginSession } from './features/login-capture.js';
import { startWatchMode } from './features/watch-mode.js';
import { isChromiumInstalled, installChromium } from './browser-install.js';
import { startUi } from './ui-command.js';
import { startMcpServer } from './mcp/server.js';
import { loadApiKeyIntoEnv } from './config.js';
import type { CLIOptions, Engine, NetworkProfile, ProviderId, ReportFormat } from './types.js';

function isEngine(value: string): value is Engine {
  return value === 'playwright' || value === 'chrome';
}

function isProviderId(value: string): value is ProviderId {
  return (
    value === 'anthropic' || value === 'openai' || value === 'claude-code' || value === 'copilot'
  );
}

function isNetworkProfile(value: string): value is NetworkProfile {
  return value === 'fast' || value === 'slow-3g' || value === 'offline';
}

function isReportFormat(value: string): value is ReportFormat {
  return value === 'html' || value === 'json' || value === 'markdown';
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function optStr(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

interface RunOpts {
  engine: unknown;
  provider: unknown;
  devices: unknown;
  device: unknown;
  output: unknown;
  format: unknown;
  watch: unknown;
  headless: unknown;
  disableCors: unknown;
  baseline: unknown;
  network: unknown;
  notify: unknown;
  group: unknown;
  tag: unknown;
  abUrl: unknown;
  env: unknown;
  visual: unknown;
  heal: unknown;
  healConfirm: unknown;
  strictSemantic: unknown;
}

const program = new Command();

program
  .name('qa-runner')
  .description('AI-powered visual QA automation — write tests in Markdown, run with Claude')
  .version('0.1.0');

program
  .command('run [input]', { isDefault: true })
  .description('Run QA tests. With no input, runs every .qa.md file in the project')
  .option('--engine <engine>', 'Browser engine: playwright | chrome', 'playwright')
  .option(
    '--provider <id>',
    'AI provider: anthropic | openai | claude-code | copilot (default: anthropic / config)',
  )
  .option('--devices <profile>', 'Device group: desktop | mobile | tablet | all', 'desktop')
  .option('--device <name>', 'Specific device name (e.g. "iPhone 14 Pro")')
  .option('--output <path>', 'Report output path', 'qa-report.html')
  .option('--format <format>', 'Report format: html | json | markdown', 'html')
  .option('--watch', 'Re-run tests on file change', false)
  .option('--no-headless', 'Open a visible browser window (headed mode)')
  .option('--disable-cors', 'Launch browser with CORS disabled (for local dev)')
  .option('--baseline <dir>', 'Baseline screenshots directory for regression diff')
  .option('--network <profile>', 'Network condition: fast | slow-3g | offline')
  .option('--notify <target>', 'Send notification: slack | teams')
  .option('--group <pattern>', 'Run only tests in a group/folder (e.g. src/checkout)')
  .option('--tag <tag>', 'Filter by tag (e.g. smoke)')
  .option('--ab-url <url>', 'Second URL for A/B comparison')
  .option('--env <path>', 'Path to .env file')
  .option(
    '--visual',
    'Use screenshots + Claude Vision for assertions (slower, original behavior)',
    false,
  )
  .option('--no-heal', 'Disable self-healing of failed steps')
  .option('--heal-confirm', 'Require approval before self-healing (used by web UI)', false)
  .option(
    '--strict-semantic',
    'Route low-confidence assertion classifications to the AI evaluator (for CI)',
    false,
  )
  .action(async (input: string | undefined, opts: RunOpts) => {
    const rawEngine = str(opts.engine, 'playwright');
    const rawFormat = str(opts.format, 'html');
    const rawNetwork = optStr(opts.network);

    const rawProvider = optStr(opts.provider);

    const options: CLIOptions = {
      engine: isEngine(rawEngine) ? rawEngine : 'playwright',
      provider: rawProvider && isProviderId(rawProvider) ? rawProvider : undefined,
      devices: str(opts.devices, 'desktop'),
      device: optStr(opts.device),
      output: str(opts.output, 'qa-report.html'),
      format: isReportFormat(rawFormat) ? rawFormat : 'html',
      watch: opts.watch === true,
      record: false,
      headless: opts.headless !== false,
      disableCors: opts.disableCors === true,
      visual: opts.visual === true,
      heal: opts.heal !== false,
      healConfirm: opts.healConfirm === true,
      strictSemantic: opts.strictSemantic === true,
      baseline: optStr(opts.baseline),
      network: rawNetwork && isNetworkProfile(rawNetwork) ? rawNetwork : undefined,
      notify: optStr(opts.notify),
      group: optStr(opts.group),
      tag: optStr(opts.tag),
      abUrl: optStr(opts.abUrl),
      env: optStr(opts.env),
    };

    const inputPath = input ?? '.';

    if (options.watch) {
      startWatchMode(inputPath, async () => {
        await run(inputPath, options);
      });
      await run(inputPath, options);
    } else {
      const exitCode = await run(inputPath, options);
      process.exit(exitCode);
    }
  });

interface GenerateOpts {
  output: unknown;
  provider: unknown;
  descriptionFile: unknown;
  baseUrl: unknown;
}

program
  .command('generate [url]')
  .description(
    'Generate a .qa.md test file from a URL (or --description-file) using your AI provider',
  )
  .option('--output <path>', 'Output file path', 'generated.qa.md')
  .option(
    '--provider <id>',
    'AI provider: anthropic | openai | claude-code | copilot (default: anthropic / config)',
  )
  .option(
    '--description-file <path>',
    'Generate from a free-form scenario description (read from this file) instead of a URL',
  )
  .option(
    '--base-url <url>',
    'Base URL to embed when using --description-file',
    'http://localhost:3000',
  )
  .action(async (url: string | undefined, opts: GenerateOpts) => {
    const output = str(opts.output, 'generated.qa.md');
    loadApiKeyIntoEnv();
    const rawProvider = optStr(opts.provider);
    if (rawProvider && isProviderId(rawProvider)) process.env.QA_RUNNER_PROVIDER = rawProvider;

    const descriptionFile = optStr(opts.descriptionFile);
    if (descriptionFile) {
      const description = readFileSync(descriptionFile, 'utf-8');
      const baseUrl = str(opts.baseUrl, 'http://localhost:3000');
      await generateTestsFromDescription(description, baseUrl, output);
      process.stdout.write(`Saved to ${output}\n`);
      return;
    }

    if (!url) {
      process.stderr.write('Provide a <url> or --description-file <path>.\n');
      process.exit(1);
    }
    process.stdout.write(`Generating tests from ${url}...\n`);
    await generateTestsFromUrl(url, output);
    process.stdout.write(`Saved to ${output}\n`);
  });

interface RecordOpts {
  output: unknown;
}

program
  .command('record <url>')
  .description('Record browser actions into a .qa.md file')
  .option('--output <path>', 'Output file path', 'recorded.qa.md')
  .action(async (url: string, opts: RecordOpts) => {
    const output = str(opts.output, 'recorded.qa.md');
    await recordSession(url, output);
  });

interface LoginCmdOpts {
  suite: unknown;
  output: unknown;
  username: unknown;
}

program
  .command('login [url]')
  .description(
    'Open a headed browser to log in by hand (SSO/OTP/unusual forms); the session is saved and reused by future runs',
  )
  .option('--suite <path>', "Key the cached session from this suite's auth: block")
  .option(
    '--output <path>',
    'Save to an explicit storageState file instead (reference it via auth.sessionFile)',
  )
  .option('--username <name>', 'Cache-key username when --suite is not given')
  .action(async (url: string | undefined, opts: LoginCmdOpts) => {
    try {
      await captureLoginSession({
        url,
        suitePath: optStr(opts.suite),
        output: optStr(opts.output),
        username: optStr(opts.username),
      });
    } catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    }
  });

interface UiCmdOpts {
  port: unknown;
  open: unknown;
}

program
  .command('ui')
  .description('Launch the companion web UI for the current project')
  .option('--port <number>', 'Port to serve the UI on', '4100')
  .option('--no-open', 'Do not open a browser automatically')
  .action(async (opts: UiCmdOpts) => {
    const rawPort = typeof opts.port === 'string' ? parseInt(opts.port, 10) : NaN;
    await startUi({
      port: Number.isNaN(rawPort) ? 4100 : rawPort,
      open: opts.open !== false,
    });
  });

interface ListOpts {
  json: unknown;
}

program
  .command('list [input]')
  .description('List discovered .qa.md test files (default: the whole project)')
  .option('--json', 'Output JSON: { "files": [...relative paths] }', false)
  .action((input: string | undefined, opts: ListOpts) => {
    const root = resolve(input ?? '.');
    const files = discoverQaFiles(root).map((f) => relative(process.cwd(), f).replace(/\\/g, '/'));
    if (opts.json === true) {
      process.stdout.write(`${JSON.stringify({ files })}\n`);
    } else if (files.length === 0) {
      process.stdout.write('No .qa.md test files found.\n');
    } else {
      process.stdout.write(`${files.join('\n')}\n`);
    }
  });

program
  .command('mcp')
  .description('Start the MCP server (stdio) so an agent can learn and drive qa-runner')
  .action(async () => {
    await startMcpServer();
  });

program
  .command('install-browsers')
  .description('Download the Chromium build Playwright needs (one-time, cached)')
  .action(async () => {
    if (isChromiumInstalled()) {
      process.stdout.write('Chromium is already installed.\n');
      return;
    }
    await installChromium();
    process.stdout.write('Chromium installed.\n');
  });

program.parse();
