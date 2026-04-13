export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { sendRecorderCommand } from '@/lib/recorder-registry';

/**
 * Forward a command to the recorder bridge and return its response.
 * Body: { sessionId, type, ...args }
 * Supported types: screenshot, navigate, click, scroll, type
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = (await req.json()) as { sessionId?: string } & Record<string, unknown>;
  const { sessionId, ...cmd } = body;

  if (!sessionId) {
    return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
  }

  try {
    const result = await sendRecorderCommand(sessionId, cmd);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
