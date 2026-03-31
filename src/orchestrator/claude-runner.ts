import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { callClaude } from '../claude-code-client.js';
import type { IBrowserEngine } from '../engine/interface.js';
import type {
  TestCase,
  TestResult,
  StepResult,
  AnomalyReport,
  DeviceProfile,
  TestStatus,
  AnomalySeverity,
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

  constructor(screenshotDir: string) {
    this.screenshotDir = screenshotDir;
    mkdirSync(screenshotDir, { recursive: true });
  }

  async runTest(
    test: TestCase,
    engine: IBrowserEngine,
    device: DeviceProfile,
    baseUrl: string,
  ): Promise<TestResult> {
    const start = Date.now();
    const stepResults: StepResult[] = [];
    const anomalies: AnomalyReport[] = [];

    for (const step of test.steps) {
      const stepStart = Date.now();
      let screenshotBuffer: Buffer | null = null;
      let screenshotBase64 = '';
      let screenshotPath = '';
      let status: TestStatus = 'pass';
      let claudeExplanation = '';
      let error: string | undefined;

      process.stdout.write(`    → ${step.raw}\n`);
      try {
        // Execute the browser action
        await this.executeStep(engine, step, baseUrl);

        // Take screenshot after every step
        screenshotBuffer = await engine.screenshot();
        screenshotBase64 = screenshotBuffer.toString('base64');
        screenshotPath = this.saveScreenshot(
          screenshotBuffer,
          `${test.name}-${step.type}-${stepResults.length}`,
        );

        // For assert/screenshot steps, ask Claude to evaluate
        if (step.type === 'assert' || step.type === 'screenshot') {
          const response = await this.evaluateStep(step.raw, screenshotBase64, device.name);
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
      } catch (err) {
        status = 'fail';
        error = err instanceof Error ? err.message : String(err);
        process.stdout.write(`    ✗ FAILED: ${error}\n`);

        // Always screenshot on failure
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
        } catch {
          // screenshot failed too — keep going
        }
      }

      stepResults.push({
        step,
        status,
        screenshotPath: screenshotPath || undefined,
        screenshotBase64: screenshotBase64 || undefined,
        error,
        duration: Date.now() - stepStart,
        claudeExplanation,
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
  ): Promise<ClaudeStepResponse> {
    const prompt = `You are a QA engineer evaluating a browser test step on device: ${deviceName}.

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

    const text = await callClaude(prompt, screenshotBase64);
    process.stdout.write(`    [claude] ${text.slice(0, 200).replace(/\n/g, ' ')}\n`);
    return parseClaudeResponse(text);
  }

  private async evaluateFailure(
    stepRaw: string,
    errorMessage: string,
    screenshotBase64: string,
    deviceName: string,
  ): Promise<ClaudeStepResponse> {
    const prompt = `You are a QA engineer. A test step failed on device: ${deviceName}.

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

    const text = await callClaude(prompt, screenshotBase64);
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
