import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { basename, join } from 'path';
import { callClaudeApi } from '../anthropic-client.js';
import type { RunStatsCollector } from '../telemetry/run-stats.js';
import type { AssertClass, ClassifiedAssert, TestSuite } from '../types.js';

// Bump when the classifier prompt or the cache shape changes — a version
// mismatch is treated as a cache miss so stale classifications never apply.
const CACHE_VERSION = 2;

const CACHE_DIR = '.qa-cache';

// WCAG asserts resolve via axe-core, never via classification or Claude.
export function isWcagAssertion(target: string | undefined): boolean {
  return !!target && /\bwcag\b/i.test(target);
}

// One file's classifications keyed by unexpanded step.raw; the outer map is
// keyed by suite filePath.
export type ClassificationIndex = Map<string, Map<string, ClassifiedAssert>>;

const ASSERT_CLASSES: ReadonlySet<string> = new Set([
  'text-present',
  'text-absent',
  'url-contains',
  'element-state',
  'count',
  'semantic',
  'visual',
]);

function isAssertClass(value: unknown): value is AssertClass {
  return typeof value === 'string' && ASSERT_CLASSES.has(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((v) => typeof v === 'string');
}

function isClassifiedAssert(value: unknown): value is ClassifiedAssert {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>; // narrowest safe cast after typeof+null guard
  return (
    typeof obj.raw === 'string' &&
    isAssertClass(obj.class) &&
    isStringRecord(obj.params) &&
    typeof obj.confidence === 'number' &&
    obj.confidence >= 0 &&
    obj.confidence <= 1
  );
}

interface ClassificationCacheFile {
  version: number;
  file: string;
  classifications: ClassifiedAssert[];
}

function readCache(cachePath: string): ClassifiedAssert[] | null {
  if (!existsSync(cachePath)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(cachePath, 'utf-8'));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== CACHE_VERSION || !Array.isArray(obj.classifications)) return null;
  return obj.classifications.filter(isClassifiedAssert);
}

function writeCache(cachePath: string, file: string, classifications: ClassifiedAssert[]): void {
  const payload: ClassificationCacheFile = { version: CACHE_VERSION, file, classifications };
  mkdirSync(join(process.cwd(), CACHE_DIR), { recursive: true });
  writeFileSync(cachePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8');
}

function buildClassifierSystem(): string {
  return `You classify natural-language QA assertions so mechanical ones can be checked
deterministically in the browser instead of by an AI evaluator.

Classes:
- "text-present": asserts some text/heading/label/title is visible on the page. params: { "text": "..." }
- "text-absent": asserts some text does NOT appear (error toasts, warnings). params: { "text": "..." }
- "url-contains": asserts the URL contains a fragment. params: { "fragment": "..." }
- "element-state": asserts an element is enabled/disabled/visible/hidden. params: { "target": "element description", "state": "enabled" | "disabled" | "visible" | "hidden" }
- "count": asserts an exact number of matching elements. params: { "target": "element description", "n": "3" }
- "semantic": requires judgment (tone, layout sanity, "looks correct", color schemes, comparisons). params: {}
- "visual": requires looking at rendered pixels (layout matches design, alignment, styling). params: {}

Rules:
- When an assertion mixes a mechanical check with judgment, classify it "semantic".
- confidence is YOUR certainty (0..1) that the class and extracted params fully capture the assertion.
- Keep param text EXACTLY as written in the assertion, including \${VAR} placeholders.
- For "element-state" and "count", the deterministic check can only locate elements by text
  that literally appears on or labels them (visible text, accessible name, label, test id).
  If the target DESCRIBES an element's purpose, appearance, or position instead of naming it
  (e.g. "theme toggle button", "link back to home", "hero heading", "mobile menu icon"),
  give confidence below 0.7 so the assertion routes to the AI evaluator.

Output ONLY a fenced JSON block — no prose, no preamble:

\`\`\`json
{
  "classifications": [
    { "index": 0, "class": "text-present", "params": { "text": "Welcome" }, "confidence": 0.95 }
  ]
}
\`\`\`

Return one entry per assertion, same order, using the given index values.`;
}

function parseClassifierResponse(raw: string, asserts: string[]): ClassifiedAssert[] {
  // Fail-safe default: unclassified asserts route to Claude (today's behavior)
  const out: ClassifiedAssert[] = asserts.map((a) => ({
    raw: a,
    class: 'semantic',
    params: {},
    confidence: 0,
  }));

  const jsonMatch = raw.match(/```json\s*([\s\S]+?)\s*```/) ?? raw.match(/(\{[\s\S]+\})/s);
  if (!jsonMatch) return out;

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonMatch[1]);
  } catch {
    return out;
  }
  if (typeof parsed !== 'object' || parsed === null) return out;
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.classifications)) return out;

  for (const item of obj.classifications) {
    if (typeof item === 'object' && item !== null) {
      const entry = item as Record<string, unknown>;
      const idx = typeof entry.index === 'number' ? entry.index : -1;
      if (idx >= 0 && idx < asserts.length) {
        const candidate: unknown = {
          raw: asserts[idx],
          class: entry.class,
          params: entry.params ?? {},
          confidence: entry.confidence,
        };
        if (isClassifiedAssert(candidate)) out[idx] = candidate;
      }
    }
  }

  return out;
}

function collectAssertRaws(suite: TestSuite): string[] {
  const raws = new Set<string>();
  for (const test of suite.tests) {
    for (const step of test.steps) {
      if (step.type === 'assert' && !isWcagAssertion(step.target)) {
        raws.add(step.raw);
      }
    }
  }
  return [...raws];
}

async function classifyFile(
  suite: TestSuite,
  stats?: RunStatsCollector,
): Promise<Map<string, ClassifiedAssert>> {
  const asserts = collectAssertRaws(suite);
  if (asserts.length === 0) return new Map();

  const fileBytes = readFileSync(suite.filePath);
  const hash = createHash('sha256').update(fileBytes).digest('hex');
  const cachePath = join(process.cwd(), CACHE_DIR, `${hash}.json`);

  const cached = readCache(cachePath);
  if (cached !== null) {
    stats?.recordClassifier(true, 0);
    return new Map(cached.map((c) => [c.raw, c]));
  }

  const started = Date.now();
  const userPrompt = asserts.map((a, idx) => `${idx}: "${a}"`).join('\n');
  const text = await callClaudeApi({
    tier: 'haiku',
    systemPrompt: buildClassifierSystem(),
    userPrompt,
    maxTokens: 4096,
    usageSink: stats ? (sample): void => stats.recordClaudeCall(sample) : undefined,
  });
  const classifications = parseClassifierResponse(text, asserts);
  stats?.recordClassifier(false, Date.now() - started);

  writeCache(cachePath, basename(suite.filePath), classifications);
  return new Map(classifications.map((c) => [c.raw, c]));
}

/**
 * Classifies every non-WCAG assert in each suite's source file — one Haiku call
 * per file, disk-cached by content hash so it re-runs only when the file changes.
 *
 * Designed to be kicked off un-awaited right after parsing so the API call
 * overlaps the first browser launch. Any failure degrades to an empty index for
 * that file, which routes all of its asserts to Claude (today's behavior).
 */
export async function classifySuites(
  suites: TestSuite[],
  stats?: RunStatsCollector,
): Promise<ClassificationIndex> {
  const index: ClassificationIndex = new Map();
  await Promise.all(
    suites.map(async (suite) => {
      try {
        index.set(suite.filePath, await classifyFile(suite, stats));
      } catch (err) {
        process.stderr.write(
          `[classifier] ${basename(suite.filePath)}: ${err instanceof Error ? err.message : String(err)} — asserts will use the AI evaluator\n`,
        );
        index.set(suite.filePath, new Map());
      }
    }),
  );
  return index;
}
