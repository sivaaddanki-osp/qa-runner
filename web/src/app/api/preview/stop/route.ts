export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getPreviewEntry, removePreview } from '@/lib/preview-registry';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const { sessionId } = (await req.json()) as { sessionId?: string };

  if (!sessionId) {
    return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
  }

  const entry = getPreviewEntry(sessionId);
  if (entry) {
    try { entry.process.stdin?.end(); } catch { /* ignore */ }
    try { entry.process.kill('SIGTERM'); } catch { /* ignore */ }
    removePreview(sessionId);
  }

  return NextResponse.json({ ok: true });
}
