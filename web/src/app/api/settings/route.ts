export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { readConfig, writeConfig } from '@/lib/qa-config';

// Reports whether a BYOK key is configured (drives the first-run prompt).
export async function GET() {
  const { anthropicApiKey } = readConfig();
  return NextResponse.json({ hasApiKey: Boolean(anthropicApiKey || process.env.ANTHROPIC_API_KEY) });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { ANTHROPIC_API_KEY?: string };
  const apiKey = body.ANTHROPIC_API_KEY;

  if (typeof apiKey === 'string' && apiKey.trim()) {
    const trimmed = apiKey.trim();
    // Persist to ~/.qa-runner/config.json and apply to the running server so the
    // next spawned `qa-runner run` (which inherits process.env) sees it without a restart.
    writeConfig({ anthropicApiKey: trimmed });
    process.env.ANTHROPIC_API_KEY = trimmed;
  }

  return NextResponse.json({ ok: true });
}
