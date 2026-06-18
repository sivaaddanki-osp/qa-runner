import { homedir } from 'os';
import { join } from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import type { ProviderId } from './ai/types.js';

// User-level config for the bring-your-own-key (BYOK) model. Lives outside any
// project so the key is set once per machine, not per repo. The companion UI
// (qa-runner ui) writes here via /api/settings; the CLI reads it on every run.
export interface QaConfig {
  // Which AI provider to use. Unset → anthropic (which itself falls back to the
  // local `claude` CLI when no key is present).
  provider?: ProviderId;
  anthropicApiKey?: string;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  // Copilot exposes its own model slugs; a single override applied to both tiers.
  copilotModel?: string;
  // Per-tier model id overrides for the active provider.
  models?: { haiku?: string; sonnet?: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asProvider(value: unknown): ProviderId | undefined {
  return value === 'anthropic' ||
    value === 'openai' ||
    value === 'claude-code' ||
    value === 'copilot'
    ? value
    : undefined;
}

function asModels(value: unknown): { haiku?: string; sonnet?: string } | undefined {
  if (!isRecord(value)) return undefined;
  const haiku = asString(value.haiku);
  const sonnet = asString(value.sonnet);
  if (haiku === undefined && sonnet === undefined) return undefined;
  return { haiku, sonnet };
}

export function configDir(): string {
  return join(homedir(), '.qa-runner');
}

export function configPath(): string {
  return join(configDir(), 'config.json');
}

export function readConfig(): QaConfig {
  const path = configPath();
  if (!existsSync(path)) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf-8'));
    if (!isRecord(parsed)) return {};
    return {
      provider: asProvider(parsed.provider),
      anthropicApiKey: asString(parsed.anthropicApiKey),
      openaiApiKey: asString(parsed.openaiApiKey),
      openaiBaseUrl: asString(parsed.openaiBaseUrl),
      copilotModel: asString(parsed.copilotModel),
      models: asModels(parsed.models),
    };
  } catch {
    // Malformed config is treated as empty rather than crashing a run.
    return {};
  }
}

export function writeConfig(patch: QaConfig): void {
  const merged: QaConfig = { ...readConfig(), ...patch };
  mkdirSync(configDir(), { recursive: true });
  writeFileSync(configPath(), `${JSON.stringify(merged, null, 2)}\n`, 'utf-8');
}

// Populates provider API keys from the user config into process.env when not
// already set. Precedence: existing env (shell or --env file) always wins. The
// OpenAI provider reads config directly too, but mirroring into env keeps a
// single source of truth for SDKs that read it (e.g. the Anthropic SDK).
export function loadApiKeyIntoEnv(): void {
  const { anthropicApiKey, openaiApiKey, openaiBaseUrl } = readConfig();
  if (!process.env.ANTHROPIC_API_KEY && anthropicApiKey) {
    process.env.ANTHROPIC_API_KEY = anthropicApiKey;
  }
  if (!process.env.OPENAI_API_KEY && openaiApiKey) {
    process.env.OPENAI_API_KEY = openaiApiKey;
  }
  if (!process.env.OPENAI_BASE_URL && openaiBaseUrl) {
    process.env.OPENAI_BASE_URL = openaiBaseUrl;
  }
}
