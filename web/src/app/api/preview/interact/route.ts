export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { sendCommand } from '@/lib/preview-registry';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = (await req.json()) as { sessionId?: string } & Record<string, unknown>;
  const { sessionId, ...cmd } = body;

  if (!sessionId) {
    return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
  }

  try {
    const result = await sendCommand(sessionId, cmd);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
