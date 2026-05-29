import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { callClaudeApi } from '../anthropic-client.js';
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
  PageSnapshot,
  SnapshotElement,
  A11yIssue,
  TestStep,
} from '../types.js';

const BLOCKING_A11Y_IMPACTS = new Set(['serious', 'critical']);

function isWcagAssertion(target: string | undefined): boolean {
  return !!target && /\bwcag\b/i.test(target);
}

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
}

interface PendingEval {
  promise: Promise<PendingEvalEntry[]>;
  stepCount: number;
}

export class ClaudeRunner {
  private screenshotDir: string;

  private visualMode: boolean;

  private healEnabled: boolean;

  private selfHealer: SelfHealer;

  private healConfirm: boolean;

  constructor(screenshotDir: string, visualMode = false, healEnabled = true, healConfirm = false) {
    this.screenshotDir = screenshotDir;
    this.visualMode = visualMode;
    this.healEnabled = healEnabled;
    this.healConfirm = healConfirm;
    this.selfHealer = new SelfHealer();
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

  // Awaits a pending background evaluation and merges results into stepResults.
  // Returns true if any step failed (caller should stop the test).
  private async flushPendingEval(
    pending: PendingEval,
    stepResults: StepResult[],
    anomalies: AnomalyReport[],
  ): Promise<boolean> {
    let entries: PendingEvalEntry[];
    try {
      entries = await pending.promise;
    } catch {
      // Eval threw — mark the skeleton steps as fail
      for (let k = stepResults.length - pending.stepCount; k < stepResults.length; k += 1) {
        const sr = stepResults[k];
        if (sr) {
          sr.status = 'fail';
          sr.claudeExplanation = 'Evaluation error';
        }
      }
      return true;
    }

    let anyFail = false;
    for (const entry of entries) {
      const sr = stepResults[entry.stepIndex];
      if (sr) {
        sr.status = entry.response.status;
        sr.claudeExplanation = entry.response.explanation;
        sr.duration = entry.duration;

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

        if (entry.response.status === 'fail') anyFail = true;
      }
    }

    return anyFail;
  }

  async runTest(
    test: TestCase,
    engine: IBrowserEngine,
    device: DeviceProfile,
    baseUrl: string,
    projectContext?: string,
  ): Promise<TestResult> {
    const start = Date.now();
    const stepResults: StepResult[] = [];
    const anomalies: AnomalyReport[] = [];
    let a11yIssues: A11yIssue[] | undefined;
    // Background Claude evaluation fired after each assert step.
    // Awaited just before the next eval fires (not before the next browser action),
    // so browser work overlaps with API calls.
    let pendingEval: PendingEval | null = null;

    const { steps } = test;
    let i = 0;
    let shouldStop = false;

    while (i < steps.length && !shouldStop) {
      const step = steps[i];
      let handledAsBatch = false;

      // ─── BATCH PATH ──────────────────────────────────────────────────────
      // Consecutive snapshot-mode assert steps share page state: one snapshot
      // and one Claude call cover all of them instead of N separate calls.
      if (!this.visualMode && step.type === 'assert' && !isWcagAssertion(step.target)) {
        const batchEnd = collectBatchWindow(steps, i);
        if (batchEnd - i >= 2) {
          handledAsBatch = true;

          if (pendingEval !== null) {
            const failed = await this.flushPendingEval(pendingEval, stepResults, anomalies);
            pendingEval = null;
            if (failed) shouldStop = true;
          }

          if (!shouldStop) {
            const batchSteps = steps.slice(i, batchEnd);
            const skeletonStart = stepResults.length;
            const batchStepStart = Date.now();

            process.stdout.write(
              `    → [batch ×${batchSteps.length}] ${batchSteps.map((s) => `"${s.raw}"`).join(', ')}\n`,
            );

            let snapshot: PageSnapshot | null = null;
            try {
              snapshot = await engine.getPageSnapshot();
            } catch (err) {
              const errMsg = err instanceof Error ? err.message : String(err);
              for (const bs of batchSteps) {
                stepResults.push({
                  step: bs,
                  status: 'fail',
                  error: errMsg,
                  duration: Date.now() - batchStepStart,
                });
              }
              shouldStop = true;
            }

            if (snapshot !== null) {
              for (const bs of batchSteps) {
                stepResults.push({
                  step: bs,
                  status: 'pass',
                  ariaSnapshot: snapshot.ariaTree,
                  duration: 0,
                });
              }

              const capturedSkeletonStart = skeletonStart;
              const capturedSnapshot = snapshot;
              const capturedBatchSteps = batchSteps;
              const capturedBatchStart = batchStepStart;

              // Fire one Claude call for the whole batch — runs in background
              pendingEval = {
                promise: this.evaluateBatchFromSnapshot(
                  capturedBatchSteps,
                  capturedSnapshot,
                  device.name,
                  projectContext,
                ).then((rs) =>
                  rs.map((r, j) => ({
                    stepIndex: capturedSkeletonStart + j,
                    response: r,
                    duration: Date.now() - capturedBatchStart,
                  })),
                ),
                stepCount: batchSteps.length,
              };
            }
          }

          i = batchEnd;
        }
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
        // true when we've pushed a skeleton and incremented i ourselves
        let skipResultPush = false;

        process.stdout.write(`    → ${step.raw}\n`);
        try {
          // Execute the browser action
          await this.executeStep(engine, step, baseUrl);

          // Always capture a live frame for the web UI preview
          try {
            const liveFrame = await engine.screenshot();
            const livePath = this.saveScreenshot(
              liveFrame,
              `${test.name}-live-${stepResults.length}`,
            );
            process.stdout.write(`__LIVE_SCREENSHOT__:${livePath}\n`);
          } catch {
            // Non-critical — don't break the run if frame capture fails
          }

          if (this.visualMode && (step.type === 'assert' || step.type === 'screenshot')) {
            // Flush any in-flight eval before starting this one
            if (pendingEval !== null) {
              const failed = await this.flushPendingEval(pendingEval, stepResults, anomalies);
              pendingEval = null;
              if (failed) shouldStop = true;
            }

            if (!shouldStop) {
              // PNG for the report; JPEG (much smaller) for the Claude API payload
              screenshotBuffer = await engine.screenshot();
              screenshotBase64 = screenshotBuffer.toString('base64');
              screenshotPath = this.saveScreenshot(
                screenshotBuffer,
                `${test.name}-${step.type}-${stepResults.length}`,
              );

              const evalCapture = await engine.screenshotForEval();
              const evalBase64 = evalCapture.buffer.toString('base64');
              const { mediaType: evalMediaType } = evalCapture;

              const stepIdx = stepResults.length;
              const capturedStepStart = stepStart;
              stepResults.push({
                step,
                status: 'pass',
                screenshotPath,
                screenshotBase64,
                duration: Date.now() - stepStart,
              });

              // Fire Claude eval in background — next browser step starts immediately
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
                  },
                ]),
                stepCount: 1,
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
              if (failed) shouldStop = true;
            }

            if (!shouldStop) {
              // WCAG assertions are evaluated via axe-core, not Claude — the ARIA tree
              // alone can't determine compliance with colour-contrast or labelling rules.
              const issues = await engine.runA11yCheck();
              a11yIssues = issues;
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
          } else if (step.type === 'assert') {
            // Default mode: evaluate assert steps using the ARIA accessibility tree.
            // Flush any in-flight eval before starting this one.
            if (pendingEval !== null) {
              const failed = await this.flushPendingEval(pendingEval, stepResults, anomalies);
              pendingEval = null;
              if (failed) shouldStop = true;
            }

            if (!shouldStop) {
              const snapshot = await engine.getPageSnapshot();
              ariaSnapshot = snapshot.ariaTree;

              const stepIdx = stepResults.length;
              const capturedStepStart = stepStart;
              stepResults.push({
                step,
                status: 'pass',
                ariaSnapshot,
                duration: Date.now() - stepStart,
              });

              // Fire Claude eval in background — next browser step starts immediately
              pendingEval = {
                promise: this.evaluateStepFromSnapshot(
                  step.raw,
                  snapshot,
                  device.name,
                  projectContext,
                ).then((r) => [
                  {
                    stepIndex: stepIdx,
                    response: r,
                    duration: Date.now() - capturedStepStart,
                  },
                ]),
                stepCount: 1,
              };

              skipResultPush = true;
              i += 1;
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
              `${test.name}-${step.type}-${stepResults.length}`,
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
              `${test.name}-FAIL-${stepResults.length}`,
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
          });

          if (status === 'fail') {
            shouldStop = true;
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

    const passed = stepResults.every((s) => s.status === 'pass');

    return {
      test,
      device,
      status: passed ? 'pass' : 'fail',
      steps: stepResults,
      duration: Date.now() - start,
      anomalies,
      a11yIssues,
    };
  }

  private async executeStep(
    engine: IBrowserEngine,
    step: { type: string; target?: string; value?: string; screenshotName?: string },
    baseUrl: string,
  ): Promise<void> {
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
        if (step.target) await engine.click(step.target);
        break;
      case 'fill':
        if (step.target && step.value) await engine.fill(step.target, step.value);
        break;
      case 'hover':
        if (step.target) await engine.hover(step.target);
        break;
      case 'scroll':
        await engine.scroll(step.target);
        break;
      case 'select':
        if (step.target && step.value) await engine.select(step.target, step.value);
        break;
      case 'wait':
        if (step.value) await engine.waitFor(step.value);
        break;
      case 'press':
        if (step.value) await engine.press(step.value);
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
    });
    return parseClaudeResponse(text);
  }

  private saveScreenshot(buffer: Buffer, name: string): string {
    const safe = name.replace(/[^a-z0-9-_]/gi, '_').toLowerCase();
    const filename = `${safe}-${Date.now()}.png`;
    const fullPath = join(this.screenshotDir, filename);
    writeFileSync(fullPath, buffer);
    return fullPath;
  }
}
