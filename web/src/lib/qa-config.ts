import { homedir } from 'os';
import { join } from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

// Machine-level BYOK config, shared in spirit with the CLI's src/config.ts.
// Kept as a small standalone copy here so the Next build does not need to reach
// into the root package's source tree. Keep these fields in sync with src/config.ts.
export type ProviderId = 'anthropic' | 'openai' | 'claude-code' | 'copilot';

export interface QaConfig {
  provider?: ProviderId;
  anthropicApiKey?: string;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  copilotModel?: string;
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

export function configPath(): string {
  return join(homedir(), '.qa-runner', 'config.json');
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
    return {};
  }
}

export function writeConfig(patch: QaConfig): void {
  const merged: QaConfig = { ...readConfig(), ...patch };
  mkdirSync(join(homedir(), '.qa-runner'), { recursive: true });
  writeFileSync(configPath(), `${JSON.stringify(merged, null, 2)}\n`, 'utf-8');
}
