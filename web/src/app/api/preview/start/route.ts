export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import { registerPreview, removePreview, handlePreviewData } from '@/lib/preview-registry';
import { ROOT_DIR } from '@/lib/file-utils';
import { bridgeInvocation } from '@/lib/bridge-command';

export async function POST(): Promise<NextResponse> {
  const sessionId = randomBytes(4).toString('hex');

  const { cmd, args } = bridgeInvocation('preview');

  const child = spawn(cmd, args, {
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

  // Spawn failure: tear the session down so pending interact calls reject promptly
  // (and the client's preview start/navigate surfaces the error) instead of hanging.
  child.on('error', (err) => {
    process.stderr.write(`[preview-bridge spawn error] ${err.message}\n`);
    removePreview(sessionId);
  });

  child.on('close', () => {
    removePreview(sessionId);
  });

  return NextResponse.json({ sessionId });
}
