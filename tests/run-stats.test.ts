import { describe, it, expect } from 'vitest';
import { RunStatsCollector } from '../src/telemetry/run-stats.js';

describe('RunStatsCollector', () => {
  it('aggregates claude usage samples by tier', () => {
    const collector = new RunStatsCollector('run1');
    collector.recordClaudeCall({
      tier: 'haiku',
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 200,
      cacheCreationTokens: 0,
    });
    collector.recordClaudeCall({
      tier: 'sonnet',
      inputTokens: 300,
      outputTokens: 80,
      cacheReadTokens: 0,
      cacheCreationTokens: 400,
    });

    const stats = collector.finalize(1234);
    expect(stats.runId).toBe('run1');
    expect(stats.duration_ms).toBe(1234);
    expect(stats.claude.calls).toBe(2);
    expect(stats.claude.input_tokens).toBe(400);
    expect(stats.claude.output_tokens).toBe(130);
    expect(stats.claude.cache_read_tokens).toBe(200);
    expect(stats.claude.cache_creation_tokens).toBe(400);
    expect(stats.claude.by_tier).toEqual({ haiku: 1, sonnet: 1 });
  });

  it('tracks assert resolution paths and det escalations', () => {
    const collector = new RunStatsCollector('run2');
    collector.recordAssert('det');
    collector.recordAssert('det');
    collector.recordAssert('ai');
    collector.recordDetEscalation(false);
    collector.recordDetEscalation(true);

    const { asserts } = collector.finalize(0);
    expect(asserts.total).toBe(3);
    expect(asserts.resolved_deterministic).toBe(2);
    expect(asserts.resolved_ai).toBe(1);
    expect(asserts.escalated_after_det_fail).toBe(2);
    expect(asserts.det_mismatch).toBe(1);
  });

  it('averages browser launch setup times', () => {
    const collector = new RunStatsCollector('run3');
    collector.recordBrowserLaunch(1000);
    collector.recordBrowserLaunch(2000);

    const { browser } = collector.finalize(0);
    expect(browser.launches).toBe(2);
    expect(browser.contexts_created).toBe(2);
    expect(browser.avg_context_setup_ms).toBe(1500);
  });

  it('tracks classifier cache hits and misses', () => {
    const collector = new RunStatsCollector('run4');
    collector.recordClassifier(true, 0);
    collector.recordClassifier(false, 800);

    const { classifier } = collector.finalize(0);
    expect(classifier.cache_hits).toBe(1);
    expect(classifier.cache_misses).toBe(1);
    expect(classifier.classify_ms).toBe(800);
  });

  it('returns zeroed stats when nothing was recorded', () => {
    const stats = new RunStatsCollector('run5').finalize(10);
    expect(stats.claude.calls).toBe(0);
    expect(stats.asserts.total).toBe(0);
    expect(stats.browser.avg_context_setup_ms).toBe(0);
  });
});
