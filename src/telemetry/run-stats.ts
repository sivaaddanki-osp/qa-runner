import { writeFileSync } from 'fs';
import { join } from 'path';
import type { ClaudeUsageSample } from '../anthropic-client.js';
import type { RunStats } from '../types.js';

export class RunStatsCollector {
  private runId: string;

  private claudeCalls = 0;

  private cacheReadTokens = 0;

  private cacheCreationTokens = 0;

  private inputTokens = 0;

  private outputTokens = 0;

  private byTier = { haiku: 0, sonnet: 0 };

  private assertsTotal = 0;

  private resolvedDeterministic = 0;

  private resolvedAi = 0;

  private escalatedAfterDetFail = 0;

  private detMismatch = 0;

  private launches = 0;

  private launchSetupMs: number[] = [];

  private classifierCacheHits = 0;

  private classifierCacheMisses = 0;

  private classifyMs = 0;

  constructor(runId: string) {
    this.runId = runId;
  }

  recordClaudeCall(sample: ClaudeUsageSample): void {
    this.claudeCalls += 1;
    this.inputTokens += sample.inputTokens;
    this.outputTokens += sample.outputTokens;
    this.cacheReadTokens += sample.cacheReadTokens;
    this.cacheCreationTokens += sample.cacheCreationTokens;
    this.byTier[sample.tier] += 1;
  }

  recordAssert(resolution: 'det' | 'ai'): void {
    this.assertsTotal += 1;
    if (resolution === 'det') this.resolvedDeterministic += 1;
    else this.resolvedAi += 1;
  }

  recordDetEscalation(mismatch: boolean): void {
    this.escalatedAfterDetFail += 1;
    if (mismatch) this.detMismatch += 1;
  }

  recordBrowserLaunch(setupMs: number): void {
    this.launches += 1;
    this.launchSetupMs.push(setupMs);
  }

  recordClassifier(cacheHit: boolean, ms: number): void {
    if (cacheHit) this.classifierCacheHits += 1;
    else this.classifierCacheMisses += 1;
    this.classifyMs += ms;
  }

  finalize(durationMs: number): RunStats {
    const setupTotal = this.launchSetupMs.reduce((a, b) => a + b, 0);
    return {
      runId: this.runId,
      duration_ms: durationMs,
      claude: {
        calls: this.claudeCalls,
        cache_read_tokens: this.cacheReadTokens,
        cache_creation_tokens: this.cacheCreationTokens,
        input_tokens: this.inputTokens,
        output_tokens: this.outputTokens,
        by_tier: { ...this.byTier },
      },
      asserts: {
        total: this.assertsTotal,
        resolved_deterministic: this.resolvedDeterministic,
        resolved_ai: this.resolvedAi,
        escalated_after_det_fail: this.escalatedAfterDetFail,
        det_mismatch: this.detMismatch,
      },
      browser: {
        launches: this.launches,
        // Today each launch creates exactly one context; revisit with the browser pool.
        contexts_created: this.launches,
        avg_context_setup_ms:
          this.launchSetupMs.length > 0 ? Math.round(setupTotal / this.launchSetupMs.length) : 0,
      },
      classifier: {
        cache_hits: this.classifierCacheHits,
        cache_misses: this.classifierCacheMisses,
        classify_ms: this.classifyMs,
      },
    };
  }
}

export function writeRunStats(outputDir: string, stats: RunStats): string {
  const statsPath = join(outputDir, 'stats.json');
  writeFileSync(statsPath, `${JSON.stringify(stats, null, 2)}\n`, 'utf-8');
  return statsPath;
}
