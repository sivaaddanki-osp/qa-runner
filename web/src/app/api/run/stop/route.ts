export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getRunEntry, setRunStatus } from '@/lib/process-registry';

export async function POST(req: NextRequest) {
  const { runId } = (await req.json()) as { runId: string };
  const entry = getRunEntry(runId);
  if (!entry) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

  entry.process.kill('SIGTERM');
  setRunStatus(runId, 'stopped');
  return NextResponse.json({ ok: true });
}
