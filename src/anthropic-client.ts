import Anthropic from '@anthropic-ai/sdk';
import { callClaude as callClaudeSubprocess } from './claude-code-client.js';

let anthropicClient: Anthropic | null = null;

function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (!anthropicClient) anthropicClient = new Anthropic();
  return anthropicClient;
}

export type ModelTier = 'haiku' | 'sonnet';

const MODEL_IDS: Record<ModelTier, string> = {
  haiku: 'claude-haiku-4-5-20251001',
  sonnet: 'claude-sonnet-4-6',
};

// One token-usage measurement per API call, emitted via ClaudeCallOptions.usageSink.
// Defined here (not in telemetry) so the telemetry module depends on the client,
// never the other way around.
export interface ClaudeUsageSample {
  tier: ModelTier;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

export interface ClaudeCallOptions {
  userPrompt: string;
  systemPrompt?: string;
  imageBase64?: string;
  imageMediaType?: 'image/png' | 'image/jpeg';
  tier?: ModelTier;
  maxTokens?: number;
  usageSink?: (sample: ClaudeUsageSample) => void;
}

/**
 * Calls Claude via the Anthropic SDK when ANTHROPIC_API_KEY is set, or falls
 * back to the `claude` CLI subprocess when no API key is available.
 *
 * The `systemPrompt` is sent as a cached system message (ephemeral 5-min TTL).
 * Keep it stable across calls in a run (instructions, JSON schema, project
 * context) so successive calls hit the cache. Put the per-call variable text
 * (the step, the ARIA tree, the failure message) in `userPrompt`.
 *
 * Caching only activates above Anthropic's minimum token threshold; below it
 * the cache_control hint is silently ignored.
 */
export async function callClaudeApi(opts: ClaudeCallOptions): Promise<string> {
  const { userPrompt, systemPrompt, imageBase64, tier = 'sonnet', maxTokens = 1024 } = opts;
  const client = getClient();

  if (!client) {
    const combined = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;
    const result = await callClaudeSubprocess(combined, imageBase64);
    // The CLI subprocess reports no token usage — count the call with zeros.
    opts.usageSink?.({
      tier,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
    });
    return result;
  }

  const content: Anthropic.MessageParam['content'] = [];

  if (imageBase64) {
    content.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: opts.imageMediaType ?? 'image/png',
        data: imageBase64,
      },
    });
  }

  content.push({ type: 'text', text: userPrompt });

  const system: Anthropic.TextBlockParam[] | undefined = systemPrompt
    ? [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }]
    : undefined;

  const msg = await client.messages.create({
    model: MODEL_IDS[tier],
    max_tokens: maxTokens,
    ...(system ? { system } : {}),
    messages: [{ role: 'user', content }],
  });

  opts.usageSink?.({
    tier,
    inputTokens: msg.usage.input_tokens,
    outputTokens: msg.usage.output_tokens,
    cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0,
    cacheCreationTokens: msg.usage.cache_creation_input_tokens ?? 0,
  });

  const block = msg.content.find((b) => b.type === 'text');
  return block && block.type === 'text' ? block.text.trim() : '';
}
