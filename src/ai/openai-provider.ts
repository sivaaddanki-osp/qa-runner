import type { AiProvider, AiRequest, AiResult, ClaudeUsageSample, ModelTier } from './types.js';

const DEFAULT_MODELS: Record<ModelTier, string> = {
  haiku: 'gpt-4o-mini',
  sonnet: 'gpt-4o',
};

export interface OpenAiConfig {
  apiKey: string;
  baseUrl: string;
  models?: Partial<Record<ModelTier, string>>;
}

interface TextPart {
  type: 'text';
  text: string;
}
interface ImagePart {
  type: 'image_url';
  image_url: { url: string };
}
type ContentPart = TextPart | ImagePart;

interface ChatMessage {
  role: 'system' | 'user';
  content: string | ContentPart[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function extractText(data: unknown): string {
  if (!isRecord(data)) return '';
  const { choices } = data;
  if (!Array.isArray(choices) || choices.length === 0) return '';
  const first: unknown = choices[0];
  if (!isRecord(first)) return '';
  const { message } = first;
  if (!isRecord(message)) return '';
  const { content } = message;
  return typeof content === 'string' ? content.trim() : '';
}

function extractUsage(data: unknown, tier: ModelTier): ClaudeUsageSample {
  let inputTokens = 0;
  let outputTokens = 0;
  if (isRecord(data) && isRecord(data.usage)) {
    const { prompt_tokens: prompt, completion_tokens: completion } = data.usage;
    if (typeof prompt === 'number') inputTokens = prompt;
    if (typeof completion === 'number') outputTokens = completion;
  }
  return { tier, inputTokens, outputTokens, cacheReadTokens: 0, cacheCreationTokens: 0 };
}

/**
 * OpenAI-compatible provider over the Chat Completions API via native fetch (no
 * SDK dependency). Because `baseUrl`, `apiKey`, and the tier→model map are all
 * config-driven, this one class also serves Azure OpenAI, GitHub Models, and
 * local OpenAI-compatible servers — only the baseUrl/key/model differ.
 */
export class OpenAiProvider implements AiProvider {
  private readonly apiKey: string;

  private readonly baseUrl: string;

  private readonly models: Record<ModelTier, string>;

  constructor(cfg: OpenAiConfig) {
    this.apiKey = cfg.apiKey;
    this.baseUrl = cfg.baseUrl.replace(/\/$/, '');
    this.models = {
      haiku: cfg.models?.haiku ?? DEFAULT_MODELS.haiku,
      sonnet: cfg.models?.sonnet ?? DEFAULT_MODELS.sonnet,
    };
  }

  async complete(req: AiRequest): Promise<AiResult> {
    const userContent: ContentPart[] = [];
    if (req.imageBase64) {
      userContent.push({
        type: 'image_url',
        image_url: { url: `data:${req.imageMediaType};base64,${req.imageBase64}` },
      });
    }
    userContent.push({ type: 'text', text: req.userPrompt });

    const messages: ChatMessage[] = [];
    if (req.systemPrompt) messages.push({ role: 'system', content: req.systemPrompt });
    messages.push({ role: 'user', content: userContent });

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.models[req.tier],
        max_tokens: req.maxTokens,
        messages,
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`OpenAI-compatible API error ${res.status}: ${detail}`);
    }

    const data: unknown = await res.json();
    return { text: extractText(data), usage: extractUsage(data, req.tier) };
  }
}
