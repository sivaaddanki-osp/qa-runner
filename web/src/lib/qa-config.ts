import { homedir } from 'os';
import { join } from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

// Machine-level BYOK config, shared in spirit with the CLI's src/config.ts.
// Kept as a small standalone copy here so the Next build does not need to reach
// into the root package's source tree.
export interface QaConfig {
  anthropicApiKey?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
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
    const key = parsed.anthropicApiKey;
    return { anthropicApiKey: typeof key === 'string' ? key : undefined };
  } catch {
    return {};
  }
}

export function writeConfig(patch: QaConfig): void {
  const merged: QaConfig = { ...readConfig(), ...patch };
  mkdirSync(join(homedir(), '.qa-runner'), { recursive: true });
  writeFileSync(configPath(), `${JSON.stringify(merged, null, 2)}\n`, 'utf-8');
}
