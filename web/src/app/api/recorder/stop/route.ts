export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getRecorderEntry, setRecorderStatus, sendRecorderCommand } from '@/lib/recorder-registry';

export async function POST(req: NextRequest) {
  const { sessionId } = (await req.json()) as { sessionId: string };
  const entry = getRecorderEntry(sessionId);
  if (!entry) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

  try {
    // Send graceful stop — bridge emits done content then exits cleanly
    await sendRecorderCommand(sessionId, { type: 'stop' });
  } catch {
    // Bridge unresponsive or already dead — kill it
    try {
      entry.process.kill('SIGTERM');
    } catch {
      // ignore
    }
  }

  setRecorderStatus(sessionId, 'stopped');
  return NextResponse.json({ ok: true });
}
