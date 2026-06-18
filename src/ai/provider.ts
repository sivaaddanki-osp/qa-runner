import { readConfig } from '../config.js';
import type { AiCallOptions, AiProvider, AiRequest, ModelTier, ProviderId } from './types.js';
import { AnthropicProvider } from './anthropic-provider.js';
import { OpenAiProvider } from './openai-provider.js';
import { ClaudeCodeProvider } from './claude-code-provider.js';
import { CopilotCliProvider } from './copilot-cli-provider.js';

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';

function isProviderId(value: unknown): value is ProviderId {
  return (
    value === 'anthropic' || value === 'openai' || value === 'claude-code' || value === 'copilot'
  );
}

// Precedence: explicit env > config file > default. The default is `copilot`:
// the no-key path that reuses the user's local GitHub Copilot CLI login. Users
// with an API key select `anthropic`/`openai` (in the UI, config, or via env).
function resolveProviderId(): ProviderId {
  const env = process.env.QA_RUNNER_PROVIDER;
  if (isProviderId(env)) return env;
  const { provider } = readConfig();
  if (isProviderId(provider)) return provider;
  return 'copilot';
}

function buildProvider(id: ProviderId): AiProvider {
  const cfg = readConfig();
  switch (id) {
    case 'openai': {
      const apiKey = process.env.OPENAI_API_KEY ?? cfg.openaiApiKey;
      if (!apiKey) {
        throw new Error(
          'OpenAI provider selected but no API key found. Set OPENAI_API_KEY or configure it in the UI / ~/.qa-runner/config.json.',
        );
      }
      const baseUrl = process.env.OPENAI_BASE_URL ?? cfg.openaiBaseUrl ?? DEFAULT_OPENAI_BASE_URL;
      return new OpenAiProvider({ apiKey, baseUrl, models: cfg.models });
    }
    case 'claude-code':
      return new ClaudeCodeProvider();
    case 'copilot': {
      const models = cfg.copilotModel
        ? { haiku: cfg.copilotModel, sonnet: cfg.copilotModel }
        : cfg.models;
      return new CopilotCliProvider(models);
    }
    case 'anthropic':
    default:
      return new AnthropicProvider(cfg.models);
  }
}

let cached: AiProvider | null = null;

// Resolved once per process and memoized. The provider/config is fixed for the
// lifetime of a run (CLI runs are separate processes), so this keeps the hot path
// free of per-call disk I/O — matching the original direct-SDK behavior. A run
// never reads ~/.qa-runner/config.json more than once.
export function getProvider(): AiProvider {
  if (cached) return cached;
  cached = buildProvider(resolveProviderId());
  return cached;
}

// Test/seam hook: drop the memoized provider so a later getProvider() re-reads config.
export function resetProviderCache(): void {
  cached = null;
}

/**
 * The single entry point every AI call site uses. Resolves the active provider,
 * normalizes the request (tier/maxTokens/mediaType defaults), emits the usage
 * sample, and returns the model's text. Kept named `callClaudeApi` so existing
 * orchestrator imports stay valid; `callAi` is the provider-neutral alias.
 */
export async function callClaudeApi(opts: AiCallOptions): Promise<string> {
  const req: AiRequest = {
    userPrompt: opts.userPrompt,
    systemPrompt: opts.systemPrompt,
    imageBase64: opts.imageBase64,
    imageMediaType: opts.imageMediaType ?? 'image/png',
    tier: opts.tier ?? 'sonnet',
    maxTokens: opts.maxTokens ?? 1024,
  };
  const { text, usage } = await getProvider().complete(req);
  opts.usageSink?.(usage);
  return text;
}

export const callAi: (opts: AiCallOptions) => Promise<string> = callClaudeApi;

export type { ModelTier };
