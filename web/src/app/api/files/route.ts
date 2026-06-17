export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { readFile, writeFile, ROOT_DIR } from '@/lib/file-utils';
import { cliInvocation } from '@/lib/cli-command';

// Test discovery is owned by the CLI (ADR-0006): the UI shells out to
// `qa-runner list --json` rather than re-implementing the walk, so the two can
// never disagree about what counts as a test (which previously hid .qa/ folders).
function listQaFiles(): Promise<string[]> {
  return new Promise((resolveFiles) => {
    const { cmd, baseArgs } = cliInvocation();
    const child = spawn(cmd, [...baseArgs, 'list', '--json'], { cwd: ROOT_DIR, shell: true });
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.on('error', () => resolveFiles([]));
    child.on('close', () => {
      try {
        // The CLI may emit incidental lines (e.g. a one-time Chromium fetch); the
        // JSON payload is the last non-empty line.
        const lastLine = out.trim().split('\n').filter(Boolean).pop() ?? '{}';
        const parsed: unknown = JSON.parse(lastLine);
        if (typeof parsed === 'object' && parsed !== null) {
          const record: Record<string, unknown> = { ...parsed };
          const files = record.files;
          if (Array.isArray(files)) {
            resolveFiles(files.filter((f): f is string => typeof f === 'string'));
            return;
          }
        }
      } catch {
        // fall through to empty
      }
      resolveFiles([]);
    });
  });
}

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

  const files = await listQaFiles();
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
