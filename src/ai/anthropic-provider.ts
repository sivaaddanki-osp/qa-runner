import Anthropic from '@anthropic-ai/sdk';
import { callClaude } from '../claude-code-client.js';
import type { AiProvider, AiRequest, AiResult, ModelTier } from './types.js';
import { zeroUsage } from './types.js';

const DEFAULT_MODELS: Record<ModelTier, string> = {
  haiku: 'claude-haiku-4-5-20251001',
  sonnet: 'claude-sonnet-4-6',
};

/**
 * Anthropic provider. With ANTHROPIC_API_KEY set it calls the hosted SDK
 * (vision blocks + ephemeral system-prompt caching + real token usage). With no
 * key it falls back to the local `claude` CLI subprocess — preserving the
 * historical default behavior so existing setups keep working untouched.
 */
export class AnthropicProvider implements AiProvider {
  private client: Anthropic | null = null;

  private readonly models: Record<ModelTier, string>;

  constructor(models?: Partial<Record<ModelTier, string>>) {
    this.models = {
      haiku: models?.haiku ?? DEFAULT_MODELS.haiku,
      sonnet: models?.sonnet ?? DEFAULT_MODELS.sonnet,
    };
  }

  private getClient(): Anthropic | null {
    if (!process.env.ANTHROPIC_API_KEY) return null;
    if (!this.client) this.client = new Anthropic();
    return this.client;
  }

  async complete(req: AiRequest): Promise<AiResult> {
    const client = this.getClient();

    if (!client) {
      const combined = req.systemPrompt
        ? `${req.systemPrompt}\n\n${req.userPrompt}`
        : req.userPrompt;
      const text = await callClaude(combined, req.imageBase64);
      return { text, usage: zeroUsage(req.tier) };
    }

    const content: Anthropic.MessageParam['content'] = [];
    if (req.imageBase64) {
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: req.imageMediaType, data: req.imageBase64 },
      });
    }
    content.push({ type: 'text', text: req.userPrompt });

    const system: Anthropic.TextBlockParam[] | undefined = req.systemPrompt
      ? [{ type: 'text', text: req.systemPrompt, cache_control: { type: 'ephemeral' } }]
      : undefined;

    const msg = await client.messages.create({
      model: this.models[req.tier],
      max_tokens: req.maxTokens,
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content }],
    });

    const block = msg.content.find((b) => b.type === 'text');
    const text = block && block.type === 'text' ? block.text.trim() : '';

    return {
      text,
      usage: {
        tier: req.tier,
        inputTokens: msg.usage.input_tokens,
        outputTokens: msg.usage.output_tokens,
        cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0,
        cacheCreationTokens: msg.usage.cache_creation_input_tokens ?? 0,
      },
    };
  }
}
