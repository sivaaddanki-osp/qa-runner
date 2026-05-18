export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getRunEntry } from '@/lib/process-registry';

interface InteractBody {
  runId: string;
  action: 'approve' | 'deny';
}

export async function POST(req: NextRequest) {
  const { runId, action } = (await req.json()) as InteractBody;
  const entry = getRunEntry(runId);

  if (!entry) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 });
  }

  const stdin = entry.process.stdin;
  if (!stdin || !stdin.writable) {
    return NextResponse.json({ error: 'Process stdin not available' }, { status: 500 });
  }

  const response = action === 'approve' ? '__HEAL_RESPONSE__:approve' : '__HEAL_RESPONSE__:deny';

  try {
    stdin.write(`${response}\n`);
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to write to process: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
