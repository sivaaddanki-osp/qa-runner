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
  UISnapshot,
} from '../types.js';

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

    for (const step of test.steps) {
      const stepStart = Date.now();
      let screenshotBuffer: Buffer | null = null;
      let screenshotBase64 = '';
      let screenshotPath = '';
      let ariaSnapshot: string | undefined;
      let status: TestStatus = 'pass';
      let claudeExplanation = '';
      let error: string | undefined;
      let stepResultHealed = false;

      process.stdout.write(`    → ${step.raw}\n`);
      try {
        // Execute the browser action
        await this.executeStep(engine, step, baseUrl);

        // Always capture a live frame for the web UI preview
        try {
          const liveFrame = await engine.screenshot();
          const livePath = this.saveScreenshot(liveFrame, `${test.name}-live-${stepResults.length}`);
          process.stdout.write(`__LIVE_SCREENSHOT__:${livePath}\n`);
        } catch {
          // Non-critical — don't break the run if frame capture fails
        }

        if (this.visualMode) {
          // Visual mode: screenshot after every step, Claude Vision for assert/screenshot
          screenshotBuffer = await engine.screenshot();
          screenshotBase64 = screenshotBuffer.toString('base64');
          screenshotPath = this.saveScreenshot(
            screenshotBuffer,
            `${test.name}-${step.type}-${stepResults.length}`,
          );

          if (step.type === 'assert' || step.type === 'screenshot') {
            const response = await this.evaluateStep(
              step.raw,
              screenshotBase64,
              device.name,
              projectContext,
            );
            status = response.status;
            claudeExplanation = response.explanation;

            if (response.anomaly && response.anomalyDescription) {
              anomalies.push({
                screenshotPath,
                screenshotBase64,
                description: response.anomalyDescription,
                severity: response.anomalySeverity ?? 'medium',
                suggestedFix: response.suggestedFix,
                stepRaw: step.raw,
              });
            }
          }
        } else if (step.type === 'assert') {
          // Default mode: evaluate assert steps using the ARIA accessibility tree (no screenshot)
          const snapshot = await engine.getAriaSnapshot();
          ariaSnapshot = snapshot.ariaTree;
          const assertResponse = await this.evaluateStepFromSnapshot(
            step.raw,
            snapshot,
            device.name,
            projectContext,
          );
          status = assertResponse.status;
          claudeExplanation = assertResponse.explanation;

          if (assertResponse.anomaly && assertResponse.anomalyDescription) {
            anomalies.push({
              screenshotPath: '',
              screenshotBase64: '',
              description: assertResponse.anomalyDescription,
              severity: assertResponse.anomalySeverity ?? 'medium',
              suggestedFix: assertResponse.suggestedFix,
              stepRaw: step.raw,
            });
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

      stepResults.push({
        step,
        status,
        screenshotPath: screenshotPath || undefined,
        screenshotBase64: screenshotBase64 || undefined,
        ariaSnapshot,
        error,
        duration: Date.now() - stepStart,
        claudeExplanation,
        healed: stepResultHealed || undefined,
      });

      // Stop running steps if a critical step failed
      if (status === 'fail') break;
    }

    const passed = stepResults.every((s) => s.status === 'pass');

    return {
      test,
      device,
      status: passed ? 'pass' : 'fail',
      steps: stepResults,
      duration: Date.now() - start,
      anomalies,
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

  private async evaluateStep(
    stepRaw: string,
    screenshotBase64: string,
    deviceName: string,
    projectContext?: string,
  ): Promise<ClaudeStepResponse> {
    const prefix = this.buildPromptPrefix(projectContext);
    const prompt = `${prefix}You are a QA engineer evaluating a browser test step on device: ${deviceName}.

Step: "${stepRaw}"

Evaluate whether the step passes based on what you see in the screenshot.
Respond in JSON only:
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

    const text = await callClaudeApi(prompt, screenshotBase64);
    process.stdout.write(`    [claude] ${text.slice(0, 200).replace(/\n/g, ' ')}\n`);
    return parseClaudeResponse(text);
  }

  private async evaluateStepFromSnapshot(
    stepRaw: string,
    snapshot: UISnapshot,
    deviceName: string,
    projectContext?: string,
  ): Promise<ClaudeStepResponse> {
    const prefix = this.buildPromptPrefix(projectContext);
    const prompt = `${prefix}TASK: Evaluate a QA test step. Output ONLY the JSON block — no prose, no analysis, no preamble.

Device: ${deviceName}
URL: ${snapshot.url}
Title: ${snapshot.title}

Accessibility tree:
${snapshot.ariaTree}

Step to evaluate: "${stepRaw}"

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

    const text = await callClaudeApi(prompt);
    process.stdout.write(`    [claude/snapshot] ${text.slice(0, 200).replace(/\n/g, ' ')}\n`);
    return parseClaudeResponse(text);
  }

  private async evaluateFailure(
    stepRaw: string,
    errorMessage: string,
    screenshotBase64: string,
    deviceName: string,
    projectContext?: string,
  ): Promise<ClaudeStepResponse> {
    const prefix = this.buildPromptPrefix(projectContext);
    const prompt = `${prefix}You are a QA engineer. A test step failed on device: ${deviceName}.

Step: "${stepRaw}"
Error: "${errorMessage}"

Describe what went wrong visually and suggest a fix.
Respond in JSON only:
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

    const text = await callClaudeApi(prompt, screenshotBase64);
    return parseClaudeResponse(text);
  }

  private buildPromptPrefix(projectContext?: string): string {
    if (!projectContext) return '';
    return `Project context:\n${projectContext}\n\n`;
  }

  private saveScreenshot(buffer: Buffer, name: string): string {
    const safe = name.replace(/[^a-z0-9-_]/gi, '_').toLowerCase();
    const filename = `${safe}-${Date.now()}.png`;
    const fullPath = join(this.screenshotDir, filename);
    writeFileSync(fullPath, buffer);
    return fullPath;
  }
}
