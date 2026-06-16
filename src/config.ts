import { homedir } from 'os';
import { join } from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

// User-level config for the bring-your-own-key (BYOK) model. Lives outside any
// project so the key is set once per machine, not per repo. The companion UI
// (qa-runner ui) writes here via /api/settings; the CLI reads it on every run.
export interface QaConfig {
  anthropicApiKey?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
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
    const key = parsed.anthropicApiKey;
    return { anthropicApiKey: typeof key === 'string' ? key : undefined };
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

// Populates process.env.ANTHROPIC_API_KEY from the user config when it is not
// already set. Precedence: existing env (shell or --env file) always wins.
export function loadApiKeyIntoEnv(): void {
  if (process.env.ANTHROPIC_API_KEY) return;
  const { anthropicApiKey } = readConfig();
  if (anthropicApiKey) process.env.ANTHROPIC_API_KEY = anthropicApiKey;
}
