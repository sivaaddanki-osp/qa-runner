// The pluggable AI-provider contract. Every model call in qa-runner — step
// evaluation, assertion classification, self-healing, generation — funnels
// through a provider that satisfies `AiProvider`. Providers are interchangeable
// (Anthropic SDK, OpenAI-compatible HTTP, local `claude` CLI, local `copilot`
// CLI); the orchestrator never imports a specific one.

export type ProviderId = 'anthropic' | 'openai' | 'claude-code' | 'copilot';

// Two capability tiers used across call sites: `haiku` for cheap/fast text
// classification, `sonnet` for capable vision/reasoning. Each provider maps the
// tier to one of its own model ids.
export type ModelTier = 'haiku' | 'sonnet';

// One token-usage measurement per call. CLI providers report zeros (the CLIs
// expose no token counts). Defined here so telemetry depends on the AI layer,
// never the reverse.
export interface ClaudeUsageSample {
  tier: ModelTier;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

// Public options accepted by the `callAi`/`callClaudeApi` facade. `tier` and
// `maxTokens` are optional here and defaulted before reaching a provider.
export interface AiCallOptions {
  userPrompt: string;
  systemPrompt?: string;
  imageBase64?: string;
  imageMediaType?: 'image/png' | 'image/jpeg';
  tier?: ModelTier;
  maxTokens?: number;
  usageSink?: (sample: ClaudeUsageSample) => void;
}

// Normalized request handed to a provider: tier/maxTokens/mediaType resolved.
export interface AiRequest {
  userPrompt: string;
  systemPrompt?: string;
  imageBase64?: string;
  imageMediaType: 'image/png' | 'image/jpeg';
  tier: ModelTier;
  maxTokens: number;
}

export interface AiResult {
  text: string;
  usage: ClaudeUsageSample;
}

export interface AiProvider {
  complete(req: AiRequest): Promise<AiResult>;
}

export function zeroUsage(tier: ModelTier): ClaudeUsageSample {
  return { tier, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
}
