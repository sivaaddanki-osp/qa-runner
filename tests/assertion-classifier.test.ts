import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readdirSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { classifySuites } from '../src/orchestrator/assertion-classifier.js';
import { callClaudeApi } from '../src/anthropic-client.js';
import type { TestSuite } from '../src/types.js';

vi.mock('../src/anthropic-client.js', () => ({
  callClaudeApi: vi.fn(),
}));

const mockedCall = vi.mocked(callClaudeApi);

const CLASSIFIER_RESPONSE = `\`\`\`json
{
  "classifications": [
    { "index": 0, "class": "text-present", "params": { "text": "Welcome" }, "confidence": 0.95 },
    { "index": 1, "class": "semantic", "params": {}, "confidence": 0.8 }
  ]
}
\`\`\``;

let workDir: string;
let originalCwd: string;

function makeSuite(filePath: string): TestSuite {
  return {
    name: 'Example',
    route: '/',
    filePath,
    config: { suite: 'Example' },
    tests: [
      {
        name: 'Test 1',
        priority: 'medium',
        tags: [],
        devices: [],
        steps: [
          { raw: 'Navigate to /', type: 'navigate', target: '/' },
          { raw: 'Assert: "Welcome" is visible', type: 'assert', target: '"Welcome" is visible' },
          { raw: 'Assert: the page looks correct', type: 'assert', target: 'the page looks correct' },
          { raw: 'Assert: page passes WCAG checks', type: 'assert', target: 'page passes WCAG checks' },
        ],
      },
    ],
  };
}

beforeEach(() => {
  originalCwd = process.cwd();
  workDir = mkdtempSync(join(tmpdir(), 'qa-classifier-'));
  process.chdir(workDir);
  mockedCall.mockReset();
  mockedCall.mockResolvedValue(CLASSIFIER_RESPONSE);
});

afterEach(() => {
  process.chdir(originalCwd);
  rmSync(workDir, { recursive: true, force: true });
});

describe('classifySuites', () => {
  it('classifies asserts via one API call and writes a cache file', async () => {
    const filePath = join(workDir, 'example.qa.md');
    writeFileSync(filePath, '## Test: Test 1\n- Assert: "Welcome" is visible\n');

    const index = await classifySuites([makeSuite(filePath)]);
    const fileIndex = index.get(filePath);

    expect(mockedCall).toHaveBeenCalledTimes(1);
    expect(fileIndex?.get('Assert: "Welcome" is visible')).toMatchObject({
      class: 'text-present',
      params: { text: 'Welcome' },
      confidence: 0.95,
    });
    expect(fileIndex?.get('Assert: the page looks correct')).toMatchObject({ class: 'semantic' });
    // WCAG asserts are never classified
    expect(fileIndex?.has('Assert: page passes WCAG checks')).toBe(false);

    const cacheFiles = readdirSync(join(workDir, '.qa-cache'));
    expect(cacheFiles).toHaveLength(1);
  });

  it('hits the disk cache on a second run (no API call)', async () => {
    const filePath = join(workDir, 'example.qa.md');
    writeFileSync(filePath, '## Test: Test 1\n- Assert: "Welcome" is visible\n');

    await classifySuites([makeSuite(filePath)]);
    expect(mockedCall).toHaveBeenCalledTimes(1);

    const index = await classifySuites([makeSuite(filePath)]);
    expect(mockedCall).toHaveBeenCalledTimes(1); // still 1 — cache hit
    expect(index.get(filePath)?.get('Assert: "Welcome" is visible')).toMatchObject({
      class: 'text-present',
    });
  });

  it('re-classifies when the file content changes (new hash)', async () => {
    const filePath = join(workDir, 'example.qa.md');
    writeFileSync(filePath, '## Test: Test 1\n- Assert: "Welcome" is visible\n');
    await classifySuites([makeSuite(filePath)]);

    writeFileSync(filePath, '## Test: Test 1\n- Assert: "Welcome back" is visible\n');
    await classifySuites([makeSuite(filePath)]);

    expect(mockedCall).toHaveBeenCalledTimes(2);
  });

  it('treats a cache version mismatch as a miss', async () => {
    const filePath = join(workDir, 'example.qa.md');
    writeFileSync(filePath, '## Test: Test 1\n- Assert: "Welcome" is visible\n');
    await classifySuites([makeSuite(filePath)]);

    const cacheDir = join(workDir, '.qa-cache');
    const [cacheFile] = readdirSync(cacheDir);
    const cachePath = join(cacheDir, cacheFile);
    const cached: unknown = JSON.parse(readFileSync(cachePath, 'utf-8'));
    if (typeof cached === 'object' && cached !== null) {
      writeFileSync(cachePath, JSON.stringify({ ...cached, version: 0 }));
    }

    await classifySuites([makeSuite(filePath)]);
    expect(mockedCall).toHaveBeenCalledTimes(2);
  });

  it('falls back to semantic/zero-confidence for asserts missing from the response', async () => {
    mockedCall.mockResolvedValue('not json at all');
    const filePath = join(workDir, 'example.qa.md');
    writeFileSync(filePath, '## Test: Test 1\n- Assert: "Welcome" is visible\n');

    const index = await classifySuites([makeSuite(filePath)]);
    expect(index.get(filePath)?.get('Assert: "Welcome" is visible')).toMatchObject({
      class: 'semantic',
      confidence: 0,
    });
  });

  it('degrades to an empty index when the API call throws', async () => {
    mockedCall.mockRejectedValue(new Error('network down'));
    const filePath = join(workDir, 'example.qa.md');
    writeFileSync(filePath, '## Test: Test 1\n- Assert: "Welcome" is visible\n');

    const index = await classifySuites([makeSuite(filePath)]);
    expect(index.get(filePath)?.size).toBe(0);
  });

  it('skips files with no classifiable asserts without calling the API', async () => {
    const filePath = join(workDir, 'empty.qa.md');
    writeFileSync(filePath, '## Test: Test 1\n- Navigate to /\n');
    const suite = makeSuite(filePath);
    suite.tests[0].steps = [{ raw: 'Navigate to /', type: 'navigate', target: '/' }];

    const index = await classifySuites([suite]);
    expect(mockedCall).not.toHaveBeenCalled();
    expect(index.get(filePath)?.size).toBe(0);
  });
});
