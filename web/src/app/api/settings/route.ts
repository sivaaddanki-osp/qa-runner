export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { readConfig, writeConfig } from '@/lib/qa-config';
import type { ProviderId, QaConfig } from '@/lib/qa-config';

function isProviderId(value: unknown): value is ProviderId {
  return (
    value === 'anthropic' || value === 'openai' || value === 'claude-code' || value === 'copilot'
  );
}

function trimmed(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

// Returns the non-secret config so the UI can prefill, plus booleans for whether
// each key is configured (the keys themselves are never sent back to the client).
export async function GET() {
  const cfg = readConfig();
  return NextResponse.json({
    provider: cfg.provider ?? 'copilot',
    hasAnthropicKey: Boolean(cfg.anthropicApiKey || process.env.ANTHROPIC_API_KEY),
    hasOpenaiKey: Boolean(cfg.openaiApiKey || process.env.OPENAI_API_KEY),
    openaiBaseUrl: cfg.openaiBaseUrl ?? '',
    copilotModel: cfg.copilotModel ?? '',
    // Back-compat with the original first-run prompt.
    hasApiKey: Boolean(cfg.anthropicApiKey || process.env.ANTHROPIC_API_KEY),
  });
}

interface SettingsBody {
  provider?: unknown;
  // New unified key field; ANTHROPIC_API_KEY kept for back-compat.
  anthropicApiKey?: unknown;
  ANTHROPIC_API_KEY?: unknown;
  openaiApiKey?: unknown;
  openaiBaseUrl?: unknown;
  copilotModel?: unknown;
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as SettingsBody;
  const patch: QaConfig = {};

  if (isProviderId(body.provider)) patch.provider = body.provider;

  // Secrets are only written when the user actually typed a value — a blank
  // field means "leave the saved key unchanged" (the UI never prefills secrets).
  const anthropicKey = trimmed(body.anthropicApiKey) ?? trimmed(body.ANTHROPIC_API_KEY);
  if (anthropicKey) patch.anthropicApiKey = anthropicKey;
  const openaiKey = trimmed(body.openaiApiKey);
  if (openaiKey) patch.openaiApiKey = openaiKey;

  const openaiBaseUrl = trimmed(body.openaiBaseUrl);
  if (openaiBaseUrl) patch.openaiBaseUrl = openaiBaseUrl;
  const copilotModel = trimmed(body.copilotModel);
  if (copilotModel) patch.copilotModel = copilotModel;

  if (Object.keys(patch).length > 0) {
    writeConfig(patch);
    if (patch.anthropicApiKey) process.env.ANTHROPIC_API_KEY = patch.anthropicApiKey;
    if (patch.openaiApiKey) process.env.OPENAI_API_KEY = patch.openaiApiKey;
  }

  return NextResponse.json({ ok: true });
}
