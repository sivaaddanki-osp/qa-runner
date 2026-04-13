export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { readFile, writeFile } from '@/lib/file-utils';

export async function POST(req: NextRequest) {
  const { filePath, originalStep, healedStep } = (await req.json()) as {
    filePath: string;
    originalStep: string;
    healedStep: string;
  };

  if (!filePath || !originalStep || !healedStep) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
  }

  try {
    const content = readFile(filePath);
    if (!content.includes(originalStep)) {
      return NextResponse.json({ error: 'Original step not found in file' }, { status: 404 });
    }
    const updated = content.replace(originalStep, healedStep);
    writeFile(filePath, updated);
    return NextResponse.json({ ok: true, newContent: updated });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
