import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { callClaudeApi } from '../anthropic-client.js';
import type { ClaudeUsageSample } from '../anthropic-client.js';
import type { RunStatsCollector } from '../telemetry/run-stats.js';
import { isWcagAssertion } from './assertion-classifier.js';
import type { ClassificationIndex } from './assertion-classifier.js';
import { resolveDeterministic, routeAssert } from './assertion-resolver.js';
import { SelfHealer } from './self-healer.js';
import type { IBrowserEngine } from '../engine/interface.js';
import type {
  TestCase,
  TestResult,
  StepResult,
  AnomalyReport,
  DeviceProfile,
  TestStatus,
  AnomalySeverity,
  ClassifiedAssert,
  PageSnapshot,
  SnapshotElement,
  A11yIssue,
  TestStep,
  StepActOptions,
} from '../types.js';

const BLOCKING_A11Y_IMPACTS = new Set(['serious', 'critical']);

function summariseA11y(issues: A11yIssue[]): string {
  if (issues.length === 0) return 'axe-core found no WCAG 2 A/AA violations.';
  const top = issues
    .slice(0, 3)
    .map((i) => `${i.id} (${i.impact})`)
    .join(', ');
  return `axe-core found ${issues.length} WCAG violation(s): ${top}${issues.length > 3 ? '…' : ''}`;
}

// Flattens the curated element layer into one compact line per element. The flat
// `#ref tag key=val "text"` form is markedly cheaper in tokens than JSON.
function serializeElements(elements: SnapshotElement[], truncated: boolean): string {
  if (elements.length === 0) return '(no interactive elements captured)';
  const lines = elements.map((e) => {
    const parts: string[] = [`#${e.ref} ${e.tag}`];
    if (e.role) parts.push(`role=${e.role}`);
    if (e.type) parts.push(`type=${e.type}`);
    if (e.id) parts.push(`id=${e.id}`);
    if (e.testId) parts.push(`testid=${e.testId}`);
    if (e.name) parts.push(`name=${e.name}`);
    if (e.placeholder) parts.push(`ph="${e.placeholder}"`);
    if (e.ariaLabel) parts.push(`aria="${e.ariaLabel}"`);
    if (e.value !== undefined) parts.push(`value="${e.value}"`);
    if (e.checked !== undefined) parts.push(e.checked ? 'checked' : 'unchecked');
    if (e.disabled) parts.push('disabled');
    if (!e.visible) parts.push('hidden');
    if (e.text) parts.push(`"${e.text}"`);
    return parts.join(' ');
  });
  return truncated ? `${lines.join('\n')}\n…(list truncated)` : lines.join('\n');
}

interface ClaudeStepResponse {
  status: 'pass' | 'fail';
  explanation: string;
  anomaly: boolean;
  anomalyDescription?: string;
  anomalySeverity?: AnomalySeverity;
  suggestedFix?: string;
}

function isAnomalySeverity(value: string): value is AnomalySeverity {
  return value === 'low' || value === 'medium' || value === 'high';
}

function parseClaudeResponse(raw: string): ClaudeStepResponse {
  const jsonMatch = raw.match(/```json\s*([\s\S]+?)\s*```/) ?? raw.match(/(\{[\s\S]+\})/);
  if (!jsonMatch) {
    return { status: 'fail', explanation: raw, anomaly: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonMatch[1]);
  } catch {
    return { status: 'fail', explanation: raw, anomaly: false };
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { status: 'fail', explanation: raw, anomaly: false };
  }

  // After the null/object guard above, `parsed` is `object` — use `in` checks to access fields
  const obj = parsed as Record<string, unknown>; // narrowest safe cast after typeof+null guard
  const status = obj.status === 'pass' ? 'pass' : 'fail';
  const explanation = typeof obj.explanation === 'string' ? obj.explanation : '';
  const anomaly = obj.anomaly === true;
  const anomalyDescription =
    typeof obj.anomalyDescription === 'string' ? obj.anomalyDescription : undefined;
  const rawSeverity = typeof obj.anomalySeverity === 'string' ? obj.anomalySeverity : '';
  const anomalySeverity: AnomalySeverity | undefined = isAnomalySeverity(rawSeverity)
    ? rawSeverity
    : undefined;
  const suggestedFix = typeof obj.suggestedFix === 'string' ? obj.suggestedFix : undefined;

  return { status, explanation, anomaly, anomalyDescription, anomalySeverity, suggestedFix };
}

function parseBatchClaudeResponse(raw: string, expectedCount: number): ClaudeStepResponse[] {
  const fallback = (): ClaudeStepResponse[] =>
    Array.from({ length: expectedCount }, () => ({
      status: 'fail' as const,
      explanation: raw.slice(0, 200),
      anomaly: false,
    }));

  const jsonMatch = raw.match(/```json\s*([\s\S]+?)\s*```/) ?? raw.match(/(\{[\s\S]+\})/s);
  if (!jsonMatch) return fallback();

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonMatch[1]);
  } catch {
    return fallback();
  }

  if (typeof parsed !== 'object' || parsed === null || !('results' in parsed)) {
    return fallback();
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.results)) return fallback();

  const out: ClaudeStepResponse[] = Array.from({ length: expectedCount }, () => ({
    status: 'fail' as const,
    explanation: 'No response from Claude',
    anomaly: false,
  }));

  for (const item of obj.results) {
    if (typeof item !== 'object' || item === null) {
      // skip malformed entry
    } else {
      const entry = item as Record<string, unknown>;
      const idx = typeof entry.index === 'number' ? entry.index : -1;
      if (idx >= 0 && idx < expectedCount) {
        const status = entry.status === 'pass' ? ('pass' as const) : ('fail' as const);
        const explanation = typeof entry.explanation === 'string' ? entry.explanation : '';
        const anomaly = entry.anomaly === true;
        const anomalyDescription =
          typeof entry.anomalyDescription === 'string' ? entry.anomalyDescription : undefined;
        const rawSeverity = typeof entry.anomalySeverity === 'string' ? entry.anomalySeverity : '';
        const anomalySeverity: AnomalySeverity | undefined = isAnomalySeverity(rawSeverity)
          ? rawSeverity
          : undefined;
        const suggestedFix =
          typeof entry.suggestedFix === 'string' ? entry.suggestedFix : undefined;
        out[idx] = {
          status,
          explanation,
          anomaly,
          anomalyDescription,
          anomalySeverity,
          suggestedFix,
        };
      }
    }
  }

  return out;
}

// Returns the exclusive end index of a run of consecutive batchable assert steps.
function collectBatchWindow(steps: ReadonlyArray<TestStep>, startIdx: number): number {
  let i = startIdx;
  while (i < steps.length && steps[i].type === 'assert' && !isWcagAssertion(steps[i].target)) {
    i += 1;
  }
  return i;
}

interface PendingEvalEntry {
  stepIndex: number;
  response: ClaudeStepResponse;
  duration: number;
  apiMs: number;
}

interface PendingEval {
  promise: Promise<PendingEvalEntry[]>;
  // Explicit indices of the skeleton results this eval fills in. Never assume
  // they are the trailing entries of stepResults — deterministic assert results
  // can interleave with Claude-bound skeletons within one assert window.
  stepIndices: number[];
}

export class ClaudeRunner {
  private screenshotDir: string;

  private visualMode: boolean;

  private healEnabled: boolean;

  private selfHealer: SelfHealer;

  private healConfirm: boolean;

  private stats?: RunStatsCollector;

  private usageSink?: (sample: ClaudeUsageSample) => void;

  // Kicked off un-awaited at run start so classification overlaps the first
  // browser launch; awaited lazily on the first assert window.
  private classifications?: Promise<ClassificationIndex>;

  private strictSemantic: boolean;

  constructor(
    screenshotDir: string,
    visualMode = false,
    healEnabled = true,
    healConfirm = false,
    stats?: RunStatsCollector,
    classifications?: Promise<ClassificationIndex>,
    strictSemantic = false,
  ) {
    this.screenshotDir = screenshotDir;
    this.visualMode = visualMode;
    this.healEnabled = healEnabled;
    this.healConfirm = healConfirm;
    this.stats = stats;
    this.usageSink = stats ? (sample): void => stats.recordClaudeCall(sample) : undefined;
    this.classifications = classifications;
    this.strictSemantic = strictSemantic;
    this.selfHealer = new SelfHealer(this.usageSink);
    mkdirSync(screenshotDir, { recursive: true });
  }

  private waitForHealApproval(): Promise<boolean> {
    return new Promise((resolve) => {
      const handler = (data: Buffer): void => {
        const line = data.toString().trim();
        if (line.startsWith('__HEAL_RESPONSE__:')) {
          process.stdin.removeListener('data', handler);
          process.stdin.pause();
          resolve(line.includes('approve'));
        }
      };
      process.stdin.resume();
      process.stdin.on('data', handler);
      // Timeout after 120s — don't block the runner forever
      setTimeout(() => {
        process.stdin.removeListener('data', handler);
        process.stdin.pause();
        resolve(false);
      }, 120000);
    });
  }

  // A failed step halts the test unless it is soft or optional (both continue;
  // see the verdict roll-up in runTest for how each is counted).
  private static continuesOnFail(step: TestStep): boolean {
    return Boolean(step.modifiers?.soft || step.modifiers?.optional);
  }

  // The soft/optional flags for a failed step, so the reporter can badge it and the
  // verdict roll-up can exclude optional steps. Applied via Object.assign at call sites
  // (the target is always a local/array element, never a function parameter).
  private static failFlags(step: TestStep): { soft?: true; optional?: true } {
    const flags: { soft?: true; optional?: true } = {};
    if (step.modifiers?.soft) flags.soft = true;
    if (step.modifiers?.optional) flags.optional = true;
    return flags;
  }

  // Awaits a pending background evaluation and merges results into stepResults.
  // Returns true if any HARD (non-soft, non-optional) step failed — the caller
  // should stop the test (unless it is running a best-effort teardown).
  private async flushPendingEval(
    pending: PendingEval,
    stepResults: StepResult[],
    anomalies: AnomalyReport[],
  ): Promise<boolean> {
    let entries: PendingEvalEntry[];
    try {
      entries = await pending.promise;
    } catch {
      // Eval threw — mark exactly the skeleton steps this eval owned as fail
      let stop = false;
      for (const k of pending.stepIndices) {
        const sr = stepResults[k];
        if (sr) {
          sr.status = 'fail';
          sr.claudeExplanation = 'Evaluation error';
          Object.assign(sr, ClaudeRunner.failFlags(sr.step));
          if (!ClaudeRunner.continuesOnFail(sr.step)) stop = true;
        }
      }
      return stop;
    }

    let anyStop = false;
    for (const entry of entries) {
      const sr = stepResults[entry.stepIndex];
      if (sr) {
        sr.status = entry.response.status;
        sr.claudeExplanation = entry.response.explanation;
        sr.duration = entry.duration;
        sr.phases = { ...sr.phases, apiMs: entry.apiMs };

        if (entry.response.anomaly && entry.response.anomalyDescription) {
          anomalies.push({
            screenshotPath: sr.screenshotPath ?? '',
            screenshotBase64: sr.screenshotBase64 ?? '',
            description: entry.response.anomalyDescription,
            severity: entry.response.anomalySeverity ?? 'medium',
            suggestedFix: entry.response.suggestedFix,
            stepRaw: sr.step.raw,
          });
        }

        if (entry.response.status === 'fail') {
          Object.assign(sr, ClaudeRunner.failFlags(sr.step));
          if (!ClaudeRunner.continuesOnFail(sr.step)) anyStop = true;
        }
      }
    }

    return anyStop;
  }

  async runTest(
    test: TestCase,
    engine: IBrowserEngine,
    device: DeviceProfile,
    baseUrl: string,
    projectContext?: string,
    suiteFilePath?: string,
    hooks?: { setup?: TestStep[]; teardown?: TestStep[] },
  ): Promise<TestResult> {
    const start = Date.now();
    const allSteps: StepResult[] = [];
    const allAnomalies: AnomalyReport[] = [];
    let a11yIssues: A11yIssue[] | undefined;

    // Runs one lifecycle phase, tagging every produced step result with `phase`.
    const runPhase = async (
      steps: TestStep[],
      phase: 'setup' | 'test' | 'teardown',
      label: string,
    ): Promise<boolean> => {
      const out = await this.runSteps(
        steps,
        engine,
        device,
        baseUrl,
        label,
        phase,
        projectContext,
        suiteFilePath,
      );
      for (const sr of out.stepResults) sr.phase = phase;
      allSteps.push(...out.stepResults);
      allAnomalies.push(...out.anomalies);
      if (out.a11yIssues) a11yIssues = [...(a11yIssues ?? []), ...out.a11yIssues];
      return out.stopped;
    };

    // Setup runs before the body; a hard setup failure fails the test and skips the body.
    let setupStopped = false;
    if (hooks?.setup && hooks.setup.length > 0) {
      setupStopped = await runPhase(hooks.setup, 'setup', `${test.name} (setup)`);
    }
    if (!setupStopped) {
      await runPhase(test.steps, 'test', test.name);
    }
    // Teardown always runs, best-effort: its failures are recorded but never flip the
    // verdict, and a thrown error never aborts the suite loop.
    if (hooks?.teardown && hooks.teardown.length > 0) {
      try {
        await runPhase(hooks.teardown, 'teardown', `${test.name} (teardown)`);
      } catch {
        // best-effort cleanup — swallow
      }
    }

    // Verdict: a step counts against the test when it failed, is not optional, and is
    // not part of teardown. (soft failures still count — they only differ from a normal
    // failure in that execution continues.)
    const failed = allSteps.some(
      (s) => s.status === 'fail' && !s.optional && s.phase !== 'teardown',
    );

    return {
      test,
      device,
      status: failed ? 'fail' : 'pass',
      steps: allSteps,
      duration: Date.now() - start,
      anomalies: allAnomalies,
      a11yIssues,
    };
  }

  // Executes one ordered list of steps (a test body, or a setup/teardown hook),
  // preserving the assert-window / pendingEval / det-fail-interleave state machine.
  // Returns the produced results plus whether a hard failure stopped the run early.
  private async runSteps(
    steps: TestStep[],
    engine: IBrowserEngine,
    device: DeviceProfile,
    baseUrl: string,
    name: string,
    phase: 'setup' | 'test' | 'teardown',
    projectContext?: string,
    suiteFilePath?: string,
  ): Promise<{
    stepResults: StepResult[];
    anomalies: AnomalyReport[];
    a11yIssues?: A11yIssue[];
    stopped: boolean;
  }> {
    const stepResults: StepResult[] = [];
    const anomalies: AnomalyReport[] = [];
    let a11yIssues: A11yIssue[] | undefined;
    // Background Claude evaluation fired after each assert step.
    // Awaited just before the next eval fires (not before the next browser action),
    // so browser work overlaps with API calls.
    let pendingEval: PendingEval | null = null;

    // Teardown is best-effort: a failed step there never halts the remaining cleanup.
    const haltsOn = (step: TestStep): boolean =>
      phase !== 'teardown' && !ClaudeRunner.continuesOnFail(step);

    let i = 0;
    let shouldStop = false;

    while (i < steps.length && !shouldStop) {
      const step = steps[i];
      let handledAsBatch = false;

      // ─── ASSERT WINDOW ───────────────────────────────────────────────────
      // A run of consecutive snapshot-mode assert steps shares page state.
      // Each assert resolves deterministically when its classification allows
      // (no API call); the Claude-bound remainder shares one snapshot and one
      // background Claude call. Deterministic checks are read-only, so the
      // window legitimately spans them without re-snapshotting.
      if (!this.visualMode && step.type === 'assert' && !isWcagAssertion(step.target)) {
        const batchEnd = collectBatchWindow(steps, i);
        handledAsBatch = true;

        if (pendingEval !== null) {
          const failed = await this.flushPendingEval(pendingEval, stepResults, anomalies);
          pendingEval = null;
          if (failed && phase !== 'teardown') shouldStop = true;
        }

        if (!shouldStop) {
          const windowStart = Date.now();
          const index = this.classifications ? await this.classifications : undefined;
          const fileClassifications = suiteFilePath ? index?.get(suiteFilePath) : undefined;
          const claudeBound: { step: TestStep; stepIndex: number }[] = [];

          for (let w = i; w < batchEnd && !shouldStop; w += 1) {
            const s = steps[w];
            const route = routeAssert(fileClassifications?.get(s.raw), this.strictSemantic);
            let detVerdict: boolean | null = null;
            let classified: ClassifiedAssert | null = null;
            const detStart = Date.now();

            if (route.resolvable) {
              try {
                detVerdict = await resolveDeterministic(route.classified, engine);
                classified = route.classified;
              } catch {
                // Bad/missing params or engine hiccup — demote to the AI evaluator
                detVerdict = null;
              }
            }

            if (detVerdict !== null && classified !== null) {
              const detMs = Date.now() - detStart;
              this.stats?.recordAssert('det');
              if (detVerdict) {
                process.stdout.write(`    → [det/${classified.class}] ${s.raw}\n`);
                stepResults.push({
                  step: s,
                  status: 'pass',
                  duration: detMs,
                  phases: { detMs },
                  resolvedBy: 'det',
                  assertClass: classified.class,
                });
              } else {
                // Deterministic verdict is final — Claude only explains and
                // offers a second opinion; it can never flip fail→pass.
                await this.handleDetFailure(
                  name,
                  s,
                  classified,
                  engine,
                  device,
                  stepResults,
                  anomalies,
                  detMs,
                  projectContext,
                );
                if (haltsOn(s)) shouldStop = true;
              }
            } else {
              // Skeletons are pushed in step order so report order matches
              const stepIndex = stepResults.length;
              stepResults.push({ step: s, status: 'pass', duration: 0, resolvedBy: 'ai' });
              claudeBound.push({ step: s, stepIndex });
              this.stats?.recordAssert('ai');
            }
          }

          if (!shouldStop && claudeBound.length > 0) {
            process.stdout.write(
              `    → [ai ×${claudeBound.length}] ${claudeBound.map((c) => `"${c.step.raw}"`).join(', ')}\n`,
            );

            let snapshot: PageSnapshot | null = null;
            const snapshotStart = Date.now();
            try {
              snapshot = await engine.getPageSnapshot();
            } catch (err) {
              const errMsg = err instanceof Error ? err.message : String(err);
              for (const cb of claudeBound) {
                const sr = stepResults[cb.stepIndex];
                sr.status = 'fail';
                sr.error = errMsg;
                sr.duration = Date.now() - windowStart;
              }
              shouldStop = true;
            }

            if (snapshot !== null) {
              const snapshotMs = Date.now() - snapshotStart;
              for (const cb of claudeBound) {
                const sr = stepResults[cb.stepIndex];
                sr.ariaSnapshot = snapshot.ariaTree;
                sr.phases = { snapshotMs };
              }

              const capturedSnapshot = snapshot;
              const capturedBound = claudeBound;
              const fireTime = Date.now();

              // One Claude call for the Claude-bound subset — runs in background
              const evalPromise =
                capturedBound.length >= 2
                  ? this.evaluateBatchFromSnapshot(
                      capturedBound.map((c) => c.step),
                      capturedSnapshot,
                      device.name,
                      projectContext,
                    )
                  : this.evaluateStepFromSnapshot(
                      capturedBound[0].step.raw,
                      capturedSnapshot,
                      device.name,
                      projectContext,
                    ).then((r) => [r]);

              pendingEval = {
                promise: evalPromise.then((rs) =>
                  rs.map((r, j) => ({
                    stepIndex: capturedBound[j].stepIndex,
                    response: r,
                    duration: Date.now() - windowStart,
                    apiMs: Date.now() - fireTime,
                  })),
                ),
                stepIndices: capturedBound.map((c) => c.stepIndex),
              };
            }
          }
        }

        i = batchEnd;
      }

      // ─── NORMAL STEP PATH ────────────────────────────────────────────────
      if (!handledAsBatch && !shouldStop) {
        const stepStart = Date.now();
        let screenshotBuffer: Buffer | null = null;
        let screenshotBase64 = '';
        let screenshotPath = '';
        let ariaSnapshot: string | undefined;
        let status: TestStatus = 'pass';
        let claudeExplanation = '';
        let error: string | undefined;
        let stepResultHealed = false;
        let actionMs: number | undefined;
        // true when we've pushed a skeleton and incremented i ourselves
        let skipResultPush = false;

        process.stdout.write(`    → ${step.raw}\n`);
        try {
          // Execute the browser action
          const actionStart = Date.now();
          await this.executeStep(engine, step, baseUrl);
          actionMs = Date.now() - actionStart;

          // Always capture a live frame for the web UI preview
          try {
            const liveFrame = await engine.screenshot();
            const livePath = this.saveScreenshot(liveFrame, `${name}-live-${stepResults.length}`);
            process.stdout.write(`__LIVE_SCREENSHOT__:${livePath}\n`);
          } catch {
            // Non-critical — don't break the run if frame capture fails
          }

          if (this.visualMode && (step.type === 'assert' || step.type === 'screenshot')) {
            // Flush any in-flight eval before starting this one
            if (pendingEval !== null) {
              const failed = await this.flushPendingEval(pendingEval, stepResults, anomalies);
              pendingEval = null;
              if (failed && phase !== 'teardown') shouldStop = true;
            }

            if (!shouldStop) {
              // PNG for the report; JPEG (much smaller) for the Claude API payload
              const captureStart = Date.now();
              screenshotBuffer = await engine.screenshot();
              screenshotBase64 = screenshotBuffer.toString('base64');
              screenshotPath = this.saveScreenshot(
                screenshotBuffer,
                `${name}-${step.type}-${stepResults.length}`,
              );

              const evalCapture = await engine.screenshotForEval();
              const evalBase64 = evalCapture.buffer.toString('base64');
              const { mediaType: evalMediaType } = evalCapture;
              const snapshotMs = Date.now() - captureStart;

              const stepIdx = stepResults.length;
              const capturedStepStart = stepStart;
              stepResults.push({
                step,
                status: 'pass',
                screenshotPath,
                screenshotBase64,
                duration: Date.now() - stepStart,
                phases: { actionMs, snapshotMs },
                resolvedBy: 'ai',
              });
              if (step.type === 'assert') this.stats?.recordAssert('ai');

              // Fire Claude eval in background — next browser step starts immediately
              const fireTime = Date.now();
              pendingEval = {
                promise: this.evaluateStep(
                  step.raw,
                  evalBase64,
                  device.name,
                  projectContext,
                  evalMediaType,
                ).then((r) => [
                  {
                    stepIndex: stepIdx,
                    response: r,
                    duration: Date.now() - capturedStepStart,
                    apiMs: Date.now() - fireTime,
                  },
                ]),
                stepIndices: [stepIdx],
              };

              skipResultPush = true;
              i += 1;
            } else {
              skipResultPush = true;
            }
          } else if (step.type === 'assert' && isWcagAssertion(step.target)) {
            // Flush first — WCAG is synchronous and we need a clean state
            if (pendingEval !== null) {
              const failed = await this.flushPendingEval(pendingEval, stepResults, anomalies);
              pendingEval = null;
              if (failed && phase !== 'teardown') shouldStop = true;
            }

            if (!shouldStop) {
              // WCAG assertions are evaluated via axe-core, not Claude — the ARIA tree
              // alone can't determine compliance with colour-contrast or labelling rules.
              const issues = await engine.runA11yCheck();
              a11yIssues = issues;
              // axe-core resolves WCAG asserts locally — no API call
              this.stats?.recordAssert('det');
              const blocking = issues.filter((iss) => BLOCKING_A11Y_IMPACTS.has(iss.impact));
              status = blocking.length === 0 ? 'pass' : 'fail';
              claudeExplanation = summariseA11y(issues);
              if (blocking.length > 0) {
                error = `${blocking.length} serious/critical WCAG violation(s)`;
                anomalies.push({
                  screenshotPath: '',
                  screenshotBase64: '',
                  description: claudeExplanation,
                  severity: 'high',
                  suggestedFix: blocking[0]?.helpUrl,
                  stepRaw: step.raw,
                });
              }
            } else {
              skipResultPush = true;
            }
          } else if (step.type === 'screenshot') {
            // Default mode: capture screenshot for the report and auto-pass.
            // Screenshot steps are capture-only, not assertions — use --visual for anomaly detection.
            screenshotBuffer = await engine.screenshot();
            screenshotBase64 = screenshotBuffer.toString('base64');
            screenshotPath = this.saveScreenshot(
              screenshotBuffer,
              `${name}-${step.type}-${stepResults.length}`,
            );
            claudeExplanation = 'Screenshot captured.';
          }
          // Other step types in default mode: execute only, no screenshot or eval
        } catch (err) {
          status = 'fail';
          error = err instanceof Error ? err.message : String(err);
          process.stdout.write(`    ✗ FAILED: ${error}\n`);

          // Always screenshot on failure for visual diagnosis
          try {
            screenshotBuffer = await engine.screenshot();
            screenshotBase64 = screenshotBuffer.toString('base64');
            screenshotPath = this.saveScreenshot(
              screenshotBuffer,
              `${name}-FAIL-${stepResults.length}`,
            );

            const response = await this.evaluateFailure(
              step.raw,
              error,
              screenshotBase64,
              device.name,
              projectContext,
            );
            claudeExplanation = response.explanation;

            if (response.anomalyDescription) {
              anomalies.push({
                screenshotPath,
                screenshotBase64,
                description: response.anomalyDescription,
                severity: response.anomalySeverity ?? 'high',
                suggestedFix: response.suggestedFix,
                stepRaw: step.raw,
              });
            }

            // Self-healing: attempt to recover the failed step
            if (this.healEnabled && screenshotBase64) {
              const healResult = await this.selfHealer.healStep(step, error, screenshotBase64);
              if (healResult.healed && healResult.newStep) {
                let approved = true;
                if (this.healConfirm) {
                  // Emit proposal and wait for user approval
                  const proposal = JSON.stringify({
                    original: step.raw,
                    healed: healResult.newStep.raw,
                    explanation: healResult.explanation ?? 'selector may have changed',
                  });
                  process.stdout.write(`__HEAL_PROPOSED__:${proposal}\n`);
                  approved = await this.waitForHealApproval();
                }

                if (approved) {
                  process.stdout.write(
                    `  ⚡ Self-heal: "${step.raw}" → "${healResult.newStep.raw}" (${healResult.explanation ?? 'selector may have changed'})\n`,
                  );
                  try {
                    await this.executeStep(engine, healResult.newStep, baseUrl);
                    status = 'pass';
                    error = undefined;
                    stepResultHealed = true;
                    process.stdout.write(`  ✓ Healed and recovered\n`);
                  } catch {
                    process.stdout.write(`  ✗ Heal attempt failed\n`);
                  }
                } else {
                  process.stdout.write(`  — Self-heal declined by user\n`);
                }
              }
            }
          } catch {
            // screenshot or evaluateFailure itself failed — keep going
          }
        }

        if (!skipResultPush) {
          stepResults.push({
            step,
            status,
            screenshotPath: screenshotPath || undefined,
            screenshotBase64: screenshotBase64 || undefined,
            ariaSnapshot,
            error,
            duration: Date.now() - stepStart,
            claudeExplanation: claudeExplanation || undefined,
            healed: stepResultHealed || undefined,
            phases: actionMs !== undefined ? { actionMs } : undefined,
          });

          if (status === 'fail') {
            Object.assign(stepResults[stepResults.length - 1], ClaudeRunner.failFlags(step));
            if (haltsOn(step)) shouldStop = true;
            else i += 1;
          } else {
            i += 1;
          }
        }
      }
    }

    // Flush any trailing background eval (fires after the last assert step)
    if (pendingEval !== null) {
      await this.flushPendingEval(pendingEval, stepResults, anomalies);
    }

    return { stepResults, anomalies, a11yIssues, stopped: shouldStop };
  }

  private async executeStep(
    engine: IBrowserEngine,
    step: TestStep,
    baseUrl: string,
  ): Promise<void> {
    const mods = step.modifiers;
    const opts: StepActOptions | undefined = mods
      ? {
          timeoutMs: mods.timeoutMs,
          nth: mods.nth,
          within: mods.within,
          tab: mods.tab,
          frame: mods.frame,
        }
      : undefined;
    // Arm a one-shot dialog handler immediately before the action that provokes it.
    if (mods?.dialog) engine.armDialog(mods.dialog);

    switch (step.type) {
      case 'navigate': {
        let url: string;
        if (!step.target) {
          url = baseUrl;
        } else if (step.target.startsWith('http')) {
          url = step.target;
        } else {
          url = `${baseUrl.replace(/\/$/, '')}${step.target}`;
        }
        await engine.navigate(url);
        break;
      }
      case 'click':
        if (step.target) await engine.click(step.target, opts);
        break;
      case 'double-click':
        if (step.target) await engine.doubleClick(step.target, opts);
        break;
      case 'right-click':
        if (step.target) await engine.rightClick(step.target, opts);
        break;
      case 'fill':
        if (step.target && step.value) await engine.fill(step.target, step.value, opts);
        break;
      case 'check':
        if (step.target) await engine.check(step.target, opts);
        break;
      case 'uncheck':
        if (step.target) await engine.uncheck(step.target, opts);
        break;
      case 'clear':
        if (step.target) await engine.clear(step.target, opts);
        break;
      case 'upload':
        if (step.value) await engine.upload(step.target ?? '', step.value, opts);
        break;
      case 'focus':
        if (step.target) await engine.focus(step.target, opts);
        break;
      case 'blur':
        if (step.target) await engine.blur(step.target, opts);
        break;
      case 'hover':
        if (step.target) await engine.hover(step.target, opts);
        break;
      case 'scroll':
        await engine.scroll(step.target, opts);
        break;
      case 'select':
        if (step.target && step.value) await engine.select(step.target, step.value, opts);
        break;
      case 'wait':
        if (step.value) await engine.waitFor(step.value, opts);
        break;
      case 'press':
        if (step.value) await engine.press(step.value, opts);
        break;
      case 'reload':
        await engine.reload();
        break;
      case 'back':
        await engine.back();
        break;
      case 'forward':
        await engine.forward();
        break;
      case 'resize': {
        const m = step.value?.match(/^(\d+)x(\d+)$/i);
        if (m) await engine.resize(parseInt(m[1], 10), parseInt(m[2], 10));
        break;
      }
      case 'accept-dialog':
        // Standalone arm-before verb: the NEXT step's action triggers the dialog.
        engine.armDialog({ action: 'accept' });
        break;
      case 'dismiss-dialog':
        engine.armDialog({ action: 'dismiss' });
        break;
      case 'assert':
      case 'screenshot':
      case 'unknown':
        // handled by Claude evaluation after screenshot
        break;
      default:
        break;
    }
  }

  private buildVisualSystem(projectContext?: string): string {
    const ctx = projectContext ? `Project context:\n${projectContext}\n\n` : '';
    return `${ctx}You are a QA engineer evaluating a single browser test step from a screenshot.

Evaluate whether the step passes based only on what is visible in the image.
Respond with ONLY a fenced JSON block in this exact shape — no prose, no preamble:

\`\`\`json
{
  "status": "pass" | "fail",
  "explanation": "brief explanation",
  "anomaly": true | false,
  "anomalyDescription": "describe visual/functional issue if anomaly=true",
  "anomalySeverity": "low" | "medium" | "high",
  "suggestedFix": "developer hint if anomaly"
}
\`\`\``;
  }

  private buildSnapshotSystem(projectContext?: string): string {
    const ctx = projectContext ? `Project context:\n${projectContext}\n\n` : '';
    return `${ctx}You evaluate a single QA test step against a page's accessibility tree.

You are also given a list of interactive elements with their selectors (id/testid/name),
current form values, visibility, and disabled/checked state. Use it to resolve assertions
the accessibility tree alone cannot — e.g. exact field values, hidden vs visible, or
disabled controls.

Output ONLY a fenced JSON block in this exact shape — no prose, no analysis, no preamble:

\`\`\`json
{
  "status": "pass or fail",
  "explanation": "one sentence",
  "anomaly": false,
  "anomalyDescription": "",
  "anomalySeverity": "low",
  "suggestedFix": ""
}
\`\`\``;
  }

  private buildBatchSnapshotSystem(projectContext?: string): string {
    const ctx = projectContext ? `Project context:\n${projectContext}\n\n` : '';
    return `${ctx}You evaluate multiple QA test assertions against a page's accessibility tree.

You are also given a list of interactive elements with their selectors (id/testid/name),
current form values, visibility, and disabled/checked state. Use it to resolve assertions
the accessibility tree alone cannot — e.g. exact field values, hidden vs visible, or
disabled controls.

Output ONLY a fenced JSON block — no prose, no preamble:

\`\`\`json
{
  "results": [
    {
      "index": 0,
      "status": "pass or fail",
      "explanation": "one sentence",
      "anomaly": false,
      "anomalyDescription": "",
      "anomalySeverity": "low",
      "suggestedFix": ""
    }
  ]
}
\`\`\`

Return one entry per assertion in the same order as provided. Use the same index value as given. Set anomaly=true and fill anomalyDescription only for genuine UI defects.`;
  }

  private buildFailureSystem(projectContext?: string): string {
    const ctx = projectContext ? `Project context:\n${projectContext}\n\n` : '';
    return `${ctx}You are a QA engineer diagnosing a failed browser test step from a screenshot and error message.

Describe what went wrong visually and suggest a fix.
Respond with ONLY a fenced JSON block in this exact shape — no prose, no preamble:

\`\`\`json
{
  "status": "fail",
  "explanation": "what failed and why",
  "anomaly": true,
  "anomalyDescription": "visual/functional description of the failure",
  "anomalySeverity": "low" | "medium" | "high",
  "suggestedFix": "developer hint"
}
\`\`\``;
  }

  private async evaluateStep(
    stepRaw: string,
    screenshotBase64: string,
    deviceName: string,
    projectContext?: string,
    imageMediaType: 'image/png' | 'image/jpeg' = 'image/png',
  ): Promise<ClaudeStepResponse> {
    const text = await callClaudeApi({
      tier: 'sonnet',
      systemPrompt: this.buildVisualSystem(projectContext),
      userPrompt: `Device: ${deviceName}\nStep: "${stepRaw}"`,
      imageBase64: screenshotBase64,
      imageMediaType,
      usageSink: this.usageSink,
    });
    process.stdout.write(`    [claude] ${text.slice(0, 200).replace(/\n/g, ' ')}\n`);
    return parseClaudeResponse(text);
  }

  private async evaluateStepFromSnapshot(
    stepRaw: string,
    snapshot: PageSnapshot,
    deviceName: string,
    projectContext?: string,
  ): Promise<ClaudeStepResponse> {
    const userPrompt = `Device: ${deviceName}
URL: ${snapshot.url}
Title: ${snapshot.title}

Accessibility tree:
${snapshot.ariaTree}

Interactive elements (selectors + state):
${serializeElements(snapshot.elements, snapshot.truncated)}

Step to evaluate: "${stepRaw}"`;

    const text = await callClaudeApi({
      tier: 'haiku',
      systemPrompt: this.buildSnapshotSystem(projectContext),
      userPrompt,
      usageSink: this.usageSink,
    });
    process.stdout.write(`    [claude/snapshot] ${text.slice(0, 200).replace(/\n/g, ' ')}\n`);
    return parseClaudeResponse(text);
  }

  private async evaluateBatchFromSnapshot(
    steps: ReadonlyArray<{ raw: string }>,
    snapshot: PageSnapshot,
    deviceName: string,
    projectContext?: string,
  ): Promise<ClaudeStepResponse[]> {
    const assertionsList = steps.map((s, idx) => `${idx}: "${s.raw}"`).join('\n');

    const userPrompt = `Device: ${deviceName}
URL: ${snapshot.url}
Title: ${snapshot.title}

Accessibility tree:
${snapshot.ariaTree}

Interactive elements (selectors + state):
${serializeElements(snapshot.elements, snapshot.truncated)}

Assertions to evaluate:
${assertionsList}`;

    const text = await callClaudeApi({
      tier: 'haiku',
      systemPrompt: this.buildBatchSnapshotSystem(projectContext),
      userPrompt,
      usageSink: this.usageSink,
    });
    process.stdout.write(
      `    [claude/batch×${steps.length}] ${text.slice(0, 200).replace(/\n/g, ' ')}\n`,
    );
    return parseBatchClaudeResponse(text, steps.length);
  }

  private async evaluateFailure(
    stepRaw: string,
    errorMessage: string,
    screenshotBase64: string,
    deviceName: string,
    projectContext?: string,
  ): Promise<ClaudeStepResponse> {
    const text = await callClaudeApi({
      tier: 'sonnet',
      systemPrompt: this.buildFailureSystem(projectContext),
      userPrompt: `Device: ${deviceName}\nStep: "${stepRaw}"\nError: "${errorMessage}"`,
      imageBase64: screenshotBase64,
      usageSink: this.usageSink,
    });
    return parseClaudeResponse(text);
  }

  // Det-fail flow: the deterministic verdict is FINAL. Claude is consulted for a
  // human-readable explanation and an independent second opinion only — if it
  // disagrees the step stays failed, badged "needs review" for a human to settle.
  private async handleDetFailure(
    name: string,
    step: TestStep,
    classified: ClassifiedAssert,
    engine: IBrowserEngine,
    device: DeviceProfile,
    stepResults: StepResult[],
    anomalies: AnomalyReport[],
    detMs: number,
    projectContext?: string,
  ): Promise<void> {
    process.stdout.write(`    ✗ FAILED (det/${classified.class}): ${step.raw}\n`);

    let screenshotPath = '';
    let screenshotBase64 = '';
    let ariaSnapshot: string | undefined;
    let explanation = `Deterministic ${classified.class} check failed for: ${step.raw}`;
    let needsReview: boolean | undefined;
    let secondOpinion: string | undefined;
    let apiMs: number | undefined;

    try {
      const buffer = await engine.screenshot();
      screenshotBase64 = buffer.toString('base64');
      screenshotPath = this.saveScreenshot(buffer, `${name}-DETFAIL-${stepResults.length}`);
      const snapshot = await engine.getPageSnapshot();
      ariaSnapshot = snapshot.ariaTree;

      const evalCapture = await engine.screenshotForEval();

      const fireTime = Date.now();
      const opinion = await this.evaluateDetFailure(
        step.raw,
        classified,
        snapshot,
        evalCapture.buffer.toString('base64'),
        device.name,
        projectContext,
      );
      apiMs = Date.now() - fireTime;

      const mismatch = opinion.verdict === 'disagree';
      this.stats?.recordDetEscalation(mismatch);
      if (mismatch) {
        needsReview = true;
        secondOpinion = opinion.explanation;
        process.stdout.write(
          `    ⚠ needs review: AI second opinion disagrees — verdict stays fail\n`,
        );
      } else if (opinion.explanation) {
        explanation = opinion.explanation;
      }
    } catch {
      // Explanation call failed — the templated message stands
      this.stats?.recordDetEscalation(false);
    }

    anomalies.push({
      screenshotPath,
      screenshotBase64,
      description: explanation,
      severity: 'medium',
      stepRaw: step.raw,
    });

    stepResults.push({
      step,
      status: 'fail',
      error: `Deterministic check failed (${classified.class})`,
      claudeExplanation: explanation,
      screenshotPath: screenshotPath || undefined,
      screenshotBase64: screenshotBase64 || undefined,
      ariaSnapshot,
      duration: detMs + (apiMs ?? 0),
      phases: { detMs, apiMs },
      resolvedBy: 'det',
      assertClass: classified.class,
      needsReview,
      secondOpinion,
      soft: step.modifiers?.soft,
      optional: step.modifiers?.optional,
    });
  }

  private async evaluateDetFailure(
    stepRaw: string,
    classified: ClassifiedAssert,
    snapshot: PageSnapshot,
    evalImageBase64: string,
    deviceName: string,
    projectContext?: string,
  ): Promise<{ verdict: 'agree' | 'disagree'; explanation: string }> {
    const ctx = projectContext ? `Project context:\n${projectContext}\n\n` : '';
    const systemPrompt = `${ctx}A deterministic browser check failed a QA assertion. You see a screenshot of the page plus its accessibility tree and interactive elements.

Give (1) a one-or-two-sentence explanation of what the user would see and why the assertion fails, and (2) your own independent verdict on the assertion.

Output ONLY a fenced JSON block — no prose, no preamble:

\`\`\`json
{
  "verdict": "agree" | "disagree",
  "explanation": "what the user would see and why this passes/fails"
}
\`\`\`

"agree" means you also judge the assertion failed; "disagree" means you believe it actually passes.`;

    const userPrompt = `Device: ${deviceName}
URL: ${snapshot.url}
Title: ${snapshot.title}

Accessibility tree:
${snapshot.ariaTree}

Interactive elements (selectors + state):
${serializeElements(snapshot.elements, snapshot.truncated)}

Assertion: "${stepRaw}"
Failed deterministic check: ${classified.class}, params ${JSON.stringify(classified.params)}`;

    const text = await callClaudeApi({
      tier: 'sonnet',
      systemPrompt,
      userPrompt,
      imageBase64: evalImageBase64,
      imageMediaType: 'image/jpeg',
      usageSink: this.usageSink,
    });

    // Defensive parse: unparseable output counts as agreement (fail stands)
    const jsonMatch = text.match(/```json\s*([\s\S]+?)\s*```/) ?? text.match(/(\{[\s\S]+\})/);
    if (!jsonMatch) return { verdict: 'agree', explanation: text.slice(0, 300) };
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonMatch[1]);
    } catch {
      return { verdict: 'agree', explanation: text.slice(0, 300) };
    }
    if (typeof parsed !== 'object' || parsed === null) {
      return { verdict: 'agree', explanation: text.slice(0, 300) };
    }
    const obj = parsed as Record<string, unknown>; // narrowest safe cast after typeof+null guard
    return {
      verdict: obj.verdict === 'disagree' ? 'disagree' : 'agree',
      explanation: typeof obj.explanation === 'string' ? obj.explanation : '',
    };
  }

  private saveScreenshot(buffer: Buffer, name: string): string {
    const safe = name.replace(/[^a-z0-9-_]/gi, '_').toLowerCase();
    const filename = `${safe}-${Date.now()}.png`;
    const fullPath = join(this.screenshotDir, filename);
    writeFileSync(fullPath, buffer);
    return fullPath;
  }
}
