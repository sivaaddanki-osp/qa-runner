export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { ROOT_DIR } from '@/lib/file-utils';

export async function GET(req: NextRequest) {
  const runId = req.nextUrl.searchParams.get('runId') ?? '';
  if (!runId) return NextResponse.json({ error: 'Missing runId' }, { status: 400 });

  const reportPath = join(ROOT_DIR, '.qa-output', runId, 'qa-report.json');

  if (!existsSync(reportPath)) {
    return NextResponse.json({ error: 'Report not found' }, { status: 404 });
  }

  try {
    const content = readFileSync(reportPath, 'utf-8');
    const report = JSON.parse(content) as unknown;
    return NextResponse.json(report);
  } catch {
    return NextResponse.json({ error: 'Failed to parse report' }, { status: 500 });
  }
}
