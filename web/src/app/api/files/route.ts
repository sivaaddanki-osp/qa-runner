export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { findQaFiles, readFile, writeFile } from '@/lib/file-utils';

export async function GET(req: NextRequest) {
  const path = req.nextUrl.searchParams.get('path');

  if (path) {
    try {
      const content = readFile(path);
      return NextResponse.json({ content });
    } catch {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }
  }

  const files = findQaFiles();
  return NextResponse.json({ files });
}

export async function PUT(req: NextRequest) {
  const { path, content } = (await req.json()) as { path: string; content: string };
  if (!path || typeof content !== 'string') {
    return NextResponse.json({ error: 'Missing path or content' }, { status: 400 });
  }
  try {
    writeFile(path, content);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 400 });
  }
}
