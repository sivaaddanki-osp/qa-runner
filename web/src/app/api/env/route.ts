export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { ROOT_DIR } from '@/lib/file-utils';

// The project's canonical, gitignored test-target secret file. Tests reference its
// values via ${VAR}; the CLI auto-loads it on every run (lowest precedence).
function envFilePath(): string {
  return join(ROOT_DIR, '.qa', '.env');
}

export async function GET() {
  const path = envFilePath();
  const content = existsSync(path) ? readFileSync(path, 'utf-8') : '';
  return NextResponse.json({ content, path });
}

export async function POST(req: NextRequest) {
  const { content } = (await req.json()) as { content?: string };
  if (typeof content !== 'string') {
    return NextResponse.json({ error: 'Missing content' }, { status: 400 });
  }
  const path = envFilePath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf-8');
  return NextResponse.json({ ok: true });
}
