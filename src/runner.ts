import { mkdirSync, readFileSync, existsSync } from 'fs';
import { join, relative, resolve } from 'path';
import { randomUUID } from 'crypto';
import { PlaywrightEngine } from './engine/playwright-engine.js';
import { ChromeEngine } from './engine/chrome-engine.js';
import { classifySuites } from './orchestrator/assertion-classifier.js';
import { ClaudeRunner } from './orchestrator/claude-runner.js';
import { resolveInput } from './parser/folder-resolver.js';
import { resolveDevices } from './devices.js';
import { generateHtmlReport } from './reporter/html-reporter.js';
import { generateJsonReport, getExitCode } from './reporter/json-reporter.js';
import { diffScreenshots } from './features/regression-differ.js';
import { sendNotification } from './features/notifier.js';
import { RunStatsCollector, writeRunStats } from './telemetry/run-stats.js';
import { loadApiKeyIntoEnv } from './config.js';
import { ensureChromium } from './browser-install.js';
import type { IBrowserEngine } from './engine/interface.js';
import type { CLIOptions, RunReport, SuiteResult, TestResult } from './types.js';

function createEngine(engine: CLIOptions['engine']): IBrowserEngine {
  if (engine === 'chrome') return new ChromeEngine();
  return new PlaywrightEngine();
}

function deviceMatchesFilter(deviceName: string, filters: string[]): boolean {
  return filters.some(
    (f) =>
      f.toLowerCase() === deviceName.toLowerCase() ||
      deviceName.toLowerCase().includes(f.toLowerCase()),
  );
}

function loadEnvFile(envPath: string): void {
  if (!existsSync(envPath)) {
    process.stdout.write(`  [env] File not found: ${envPath}\n`);
    return;
  }
  const lines = readFileSync(envPath, 'utf-8').replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const eq = trimmed.indexOf('=');
      if (eq !== -1) {
        const key = trimmed.slice(0, eq).trim();
        const raw = trimmed.slice(eq + 1).trim();
        // Strip surrounding quotes so passwords with ! and spaces work as-is
        const value = raw.replace(/^(['"])(.*)\1$/, '$2');
        process.env[key] = value;
      }
    }
  }
}

// Prints actionable guidance when a run discovers no tests, instead of crashing or
// silently producing an empty report.
function reportNoTests(input: string, options: CLIOptions, missing: boolean): void {
  const where = relative(process.cwd(), resolve(input)) || '.';
  if (!missing && (options.group || options.tag)) {
    const parts: string[] = [];
    if (options.group) parts.push(`--group ${options.group}`);
    if (options.tag) parts.push(`--tag ${options.tag}`);
    process.stdout.write(`\n  No tests matched ${parts.join(' ')} under "${where}".\n`);
    return;
  }
  process.stdout.write(
    `\n  No .qa.md test files found${missing ? ` ("${where}" does not exist)` : ` under "${where}"`}.\n`,
  );
  process.stdout.write(
    '  qa-runner runs every .qa.md file in your project — in a .qa/ folder (you can have\n' +
      '  many, next to the code they test) or loose. Create one to get started, e.g.:\n' +
      '    qa-runner generate <url> --output .qa/home.qa.md\n',
  );
}

export async function run(input: string, options: CLIOptions): Promise<number> {
  if (options.env) loadEnvFile(options.env);
  // BYOK fallback: use the machine-level key from ~/.qa-runner/config.json when
  // no key came from the shell or an --env file.
  loadApiKeyIntoEnv();

  // Discover tests before any heavy setup (browser download) so a missing or empty
  // input fails fast with guidance rather than a stack trace or an empty report.
  if (!existsSync(input)) {
    reportNoTests(input, options, true);
    return 1;
  }
  const { suites } = resolveInput(input, options.group, options.tag);
  const totalTests = suites.reduce((n, s) => n + s.tests.length, 0);
  if (totalTests === 0) {
    reportNoTests(input, options, false);
    return 1;
  }

  // The Playwright engine needs a Chromium build; fetch it on first use (the
  // Chrome engine drives a separately-managed browser and needs nothing here).
  if (options.engine === 'playwright') await ensureChromium();
  const runId = randomUUID().slice(0, 8);
  const runStart = Date.now();
  const outputDir = join(process.cwd(), '.qa-output', runId);
  const screenshotDir = join(outputDir, 'screenshots');
  mkdirSync(screenshotDir, { recursive: true });

  process.stdout.write(`  Found ${suites.length} suite(s), ${totalTests} test(s)\n`);
  const devices = resolveDevices(options.devices, options.device);
  const stats = new RunStatsCollector(runId);

  // Un-awaited on purpose: the classifier Haiku call (disk-cached by file hash)
  // overlaps the first browser launch. classifySuites never rejects — failures
  // degrade to routing those asserts to the AI evaluator.
  const classifications = classifySuites(suites, stats);

  const claudeRunner = new ClaudeRunner(
    screenshotDir,
    options.visual,
    options.heal,
    options.healConfirm,
    stats,
    classifications,
    options.strictSemantic,
  );
  const suiteResults: SuiteResult[] = [];

  for (const suite of suites) {
    const suiteStart = Date.now();
    const results: TestResult[] = [];
    const baseUrl = suite.config.base_url ?? '';

    for (const device of devices) {
      const engine = createEngine(options.engine);
      const network = options.network ?? suite.config.network;

      const launchStart = Date.now();
      await engine.launch(device, network, options.headless, options.disableCors);
      stats.recordBrowserLaunch(Date.now() - launchStart);

      const passedTests = new Set<string>();

      for (const test of suite.tests) {
        const hasDeviceFilter = test.devices.length > 0;
        const deviceAllowed = !hasDeviceFilter || deviceMatchesFilter(device.name, test.devices);
        const depFailed = test.dependsOn && !passedTests.has(test.dependsOn);

        if (depFailed) {
          process.stdout.write(
            `  — [${device.name}] ${test.name} (skipped — ${test.dependsOn} did not pass)\n`,
          );
          results.push({ test, device, status: 'skip', steps: [], duration: 0, anomalies: [] });
        } else if (deviceAllowed) {
          process.stdout.write(`  » [${device.name}] ${test.name}\n`);
          const result = await claudeRunner.runTest(
            test,
            engine,
            device,
            baseUrl,
            suite.config.description,
            suite.filePath,
          );
          if (result.status === 'pass') passedTests.add(test.name);

          results.push(result);
          const icon = result.status === 'pass' ? '✓' : '✗';
          process.stdout.write(`  ${icon} [${device.name}] ${test.name} (${result.duration}ms)\n`);
        }
      }

      await engine.close();
    }

    const regressionDiffs = options.baseline
      ? diffScreenshots(screenshotDir, options.baseline, join(outputDir, 'diffs'))
      : [];

    suiteResults.push({
      suite,
      results,
      regressionDiffs,
      passed: results.filter((r) => r.status === 'pass').length,
      failed: results.filter((r) => r.status === 'fail').length,
      skipped: results.filter((r) => r.status === 'skip').length,
      duration: Date.now() - suiteStart,
    });
  }

  const report: RunReport = {
    runId,
    timestamp: new Date().toISOString(),
    engine: options.engine,
    devices,
    suites: suiteResults,
    totalPassed: suiteResults.reduce((n, s) => n + s.passed, 0),
    totalFailed: suiteResults.reduce((n, s) => n + s.failed, 0),
    totalSkipped: suiteResults.reduce((n, s) => n + s.skipped, 0),
    duration: Date.now() - runStart,
    baselineDir: options.baseline,
    stats: stats.finalize(Date.now() - runStart),
  };

  const htmlPath = options.output;
  const jsonPath = htmlPath.replace(/\.html$/, '.json');
  generateHtmlReport(report, htmlPath);
  generateJsonReport(report, jsonPath);
  // Keep a copy in the run directory so the web UI can discover CLI runs —
  // but not when the output already targets a .qa-output run dir (web-initiated
  // runs), which would create a duplicate run in the web UI's history.
  if (!htmlPath.replace(/\\/g, '/').includes('.qa-output/')) {
    generateJsonReport(report, join(outputDir, 'qa-report.json'));
  }
  const statsPath = report.stats ? writeRunStats(outputDir, report.stats) : undefined;

  process.stdout.write(`\nReport: ${htmlPath}\n`);
  if (statsPath) process.stdout.write(`Stats: ${statsPath}\n`);
  process.stdout.write(
    `Results: ${report.totalPassed} passed, ${report.totalFailed} failed, ${report.totalSkipped} skipped\n`,
  );

  if (options.notify) {
    const webhookUrl = process.env.QA_WEBHOOK_URL ?? '';
    if (webhookUrl) {
      await sendNotification(options.notify, report, webhookUrl).catch((err: unknown) => {
        console.warn(
          '[notify] Failed to send notification:',
          err instanceof Error ? err.message : String(err),
        );
      });
    } else {
      console.warn('[notify] QA_WEBHOOK_URL env var not set — skipping notification');
    }
  }

  return getExitCode(report);
}
