export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import { join } from 'path';
import { registerPreview, removePreview, handlePreviewData } from '@/lib/preview-registry';
import { ROOT_DIR } from '@/lib/file-utils';

export async function POST(): Promise<NextResponse> {
  const sessionId = randomBytes(4).toString('hex');
  const bridgePath = join(ROOT_DIR, 'web', 'scripts', 'preview-bridge.ts');

  const child = spawn('npx', ['tsx', bridgePath], {
    cwd: ROOT_DIR,
    env: process.env,
    shell: true,
  });

  registerPreview(sessionId, {
    process: child,
    pending: new Map(),
  });

  let lineBuffer = '';
  child.stdout.on('data', (data: Buffer) => {
    lineBuffer += data.toString();
    const lines = lineBuffer.split('\n');
    lineBuffer = lines.pop() ?? '';
    for (const line of lines) {
      handlePreviewData(sessionId, line);
    }
  });

  child.stderr.on('data', (data: Buffer) => {
    process.stderr.write(`[preview-bridge stderr] ${data.toString()}`);
  });

  child.on('close', () => {
    removePreview(sessionId);
  });

  return NextResponse.json({ sessionId });
}
