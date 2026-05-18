import type { SSEEvent } from '@/types/qa-runner';

export interface ParserContext {
  runId: string;
  currentTest: string;
  currentDevice: string;
}

const PATTERNS = {
  RUN_START: /Found (\d+) suite\(s\), (\d+) test\(s\)/,
  TEST_START: /^\s{2}» \[(.+?)\] (.+)$/,
  STEP_START: /^\s{4}→ (.+)$/,
  CLAUDE_SNAP: /^\s{4}\[claude\/snapshot\] (.+)$/,
  CLAUDE_VIS: /^\s{4}\[claude\] (.+)$/,
  STEP_FAIL: /^\s{4}✗ FAILED: (.+)$/,
  TEST_PASS: /^\s{2}✓ \[(.+?)\] (.+?) \((\d+)ms\)$/,
  TEST_FAIL: /^\s{2}✗ \[(.+?)\] (.+?) \((\d+)ms\)$/,
  TEST_SKIP: /^\s{2}— \[(.+?)\] (.+?) \(skipped/,
  SELF_HEAL: /^\s{2}⚡ Self-heal: "(.+?)" → "(.+?)" \((.+)\)$/,
  RUN_RESULTS: /Results: (\d+) passed, (\d+) failed, (\d+) skipped/,
  WATCH_TRIGGER: /\[watch\] \w+: (.+?) — re-running/,
};

export function parseStdoutLine(line: string, ctx: ParserContext): SSEEvent | null {
  let m: RegExpMatchArray | null;

  m = line.match(PATTERNS.RUN_START);
  if (m) {
    return {
      type: 'run_start',
      runId: ctx.runId,
      suiteCount: Number(m[1]),
      testCount: Number(m[2]),
    };
  }

  m = line.match(PATTERNS.TEST_START);
  if (m) {
    [, ctx.currentDevice, ctx.currentTest] = m;
    return { type: 'test_start', runId: ctx.runId, device: m[1], testName: m[2] };
  }

  m = line.match(PATTERNS.STEP_START);
  if (m) {
    return {
      type: 'step_start',
      runId: ctx.runId,
      testName: ctx.currentTest,
      stepRaw: m[1].trim(),
    };
  }

  m = line.match(PATTERNS.CLAUDE_SNAP);
  if (m) {
    return {
      type: 'claude_response',
      runId: ctx.runId,
      testName: ctx.currentTest,
      source: 'claude/snapshot',
      excerpt: m[1].trim().slice(0, 200),
    };
  }

  m = line.match(PATTERNS.CLAUDE_VIS);
  if (m) {
    return {
      type: 'claude_response',
      runId: ctx.runId,
      testName: ctx.currentTest,
      source: 'claude',
      excerpt: m[1].trim().slice(0, 200),
    };
  }

  m = line.match(PATTERNS.STEP_FAIL);
  if (m) {
    return { type: 'step_fail', runId: ctx.runId, testName: ctx.currentTest, error: m[1].trim() };
  }

  m = line.match(PATTERNS.TEST_PASS);
  if (m) {
    [, ctx.currentDevice, ctx.currentTest] = m;
    return {
      type: 'test_result',
      runId: ctx.runId,
      testName: m[2],
      device: m[1],
      status: 'pass',
      durationMs: Number(m[3]),
    };
  }

  m = line.match(PATTERNS.TEST_FAIL);
  if (m) {
    [, ctx.currentDevice, ctx.currentTest] = m;
    return {
      type: 'test_result',
      runId: ctx.runId,
      testName: m[2],
      device: m[1],
      status: 'fail',
      durationMs: Number(m[3]),
    };
  }

  m = line.match(PATTERNS.TEST_SKIP);
  if (m) {
    [, ctx.currentDevice, ctx.currentTest] = m;
    return {
      type: 'test_result',
      runId: ctx.runId,
      testName: m[2],
      device: m[1],
      status: 'skip',
      durationMs: 0,
    };
  }

  m = line.match(PATTERNS.SELF_HEAL);
  if (m) {
    return {
      type: 'self_heal',
      runId: ctx.runId,
      testName: ctx.currentTest,
      originalStep: m[1],
      healedStep: m[2],
      explanation: m[3],
    };
  }

  m = line.match(PATTERNS.RUN_RESULTS);
  if (m) {
    return {
      type: 'run_complete',
      runId: ctx.runId,
      totalPassed: Number(m[1]),
      totalFailed: Number(m[2]),
      totalSkipped: Number(m[3]),
      durationMs: 0,
    };
  }

  m = line.match(PATTERNS.WATCH_TRIGGER);
  if (m) {
    return { type: 'watch_trigger', runId: ctx.runId, changedFile: m[1].trim() };
  }

  // Heal proposal — runner is waiting for approval
  if (line.startsWith('__HEAL_PROPOSED__:')) {
    try {
      const payload = JSON.parse(line.slice('__HEAL_PROPOSED__:'.length)) as {
        original: string;
        healed: string;
        explanation: string;
      };
      return {
        type: 'self_heal_proposed',
        runId: ctx.runId,
        testName: ctx.currentTest,
        original: payload.original,
        healed: payload.healed,
        explanation: payload.explanation,
      };
    } catch {
      return null;
    }
  }

  // Live screenshot frame
  if (line.startsWith('__LIVE_SCREENSHOT__:')) {
    const screenshotPath = line.slice('__LIVE_SCREENSHOT__:'.length).trim();
    return { type: 'live_screenshot', runId: ctx.runId, screenshotPath };
  }

  return null;
}
