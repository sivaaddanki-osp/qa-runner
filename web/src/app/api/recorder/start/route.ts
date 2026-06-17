export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import {
  registerRecorder,
  handleRecorderData,
  setRecorderStatus,
  emitRecorderLine,
} from '@/lib/recorder-registry';
import { ROOT_DIR } from '@/lib/file-utils';
import { bridgeInvocation } from '@/lib/bridge-command';

export async function POST(req: NextRequest) {
  const { baseUrl, disableCors } = (await req.json()) as {
    baseUrl: string;
    disableCors?: boolean;
  };
  if (!baseUrl) return NextResponse.json({ error: 'Missing baseUrl' }, { status: 400 });

  const sessionId = randomBytes(4).toString('hex');

  const { cmd, args: bridgeArgs } = bridgeInvocation('recorder');
  const args = [...bridgeArgs, baseUrl];
  if (disableCors) args.push('--disable-cors');

  const child = spawn(cmd, args, {
    cwd: ROOT_DIR,
    env: process.env,
    shell: true,
  });

  registerRecorder(sessionId, {
    process: child,
    status: 'recording',
    lines: [],
    listeners: [],
    doneContent: null,
    pending: new Map(),
  });

  let lineBuffer = '';
  child.stdout.on('data', (data: Buffer) => {
    lineBuffer += data.toString();
    const lines = lineBuffer.split('\n');
    lineBuffer = lines.pop() ?? '';
    for (const line of lines) {
      // Route: command responses go to pending promises, events go to SSE listeners
      handleRecorderData(sessionId, line);
    }
  });

  child.stderr.on('data', (data: Buffer) => {
    process.stderr.write(`[recorder-bridge stderr] ${data.toString()}`);
  });

  child.on('error', (err) => {
    emitRecorderLine(sessionId, `Failed to start recorder: ${err.message}`);
    setRecorderStatus(sessionId, 'done');
    emitRecorderLine(sessionId, '__RECORDER_EXIT__');
  });

  child.on('close', () => {
    if (lineBuffer) handleRecorderData(sessionId, lineBuffer);
    setRecorderStatus(sessionId, 'done');
    emitRecorderLine(sessionId, '__RECORDER_EXIT__');
  });

  return NextResponse.json({ sessionId });
}
