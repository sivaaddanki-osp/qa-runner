export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { registerRun, emitLine, setRunStatus } from '@/lib/process-registry';
import { ROOT_DIR } from '@/lib/file-utils';
import { cliInvocation } from '@/lib/cli-command';
import type { RunOptions } from '@/types/qa-runner';

interface StartBody {
  filePath: string;
  options: RunOptions;
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as StartBody;
  const { filePath, options } = body;

  const runId = randomBytes(4).toString('hex');
  const outputDir = join(ROOT_DIR, '.qa-output', runId);
  mkdirSync(outputDir, { recursive: true });

  const reportPath = join('.qa-output', runId, 'qa-report.json');

  const { cmd, baseArgs } = cliInvocation();
  const args: string[] = [
    ...baseArgs,
    'run',
    filePath,
    '--output', reportPath.replace(/\\/g, '/'),
    '--engine', options.engine,
    '--devices', options.devices,
    '--format', 'json',
  ];

  if (options.device) args.push('--device', options.device);
  if (!options.headless) args.push('--no-headless');
  if (options.disableCors) args.push('--disable-cors');
  if (options.visual) args.push('--visual');
  if (!options.heal) args.push('--no-heal');
  if (options.heal) args.push('--heal-confirm');
  if (options.watch) args.push('--watch');
  if (options.network) args.push('--network', options.network);
  if (options.tag) args.push('--tag', options.tag);
  if (options.route) args.push('--route', options.route);
  if (options.env) args.push('--env', options.env);

  const child = spawn(cmd, args, {
    cwd: ROOT_DIR,
    env: process.env,
    shell: true,
  });

  registerRun(runId, {
    process: child,
    status: 'running',
    watchMode: options.watch,
    lines: [],
    listeners: [],
    startTime: Date.now(),
    filePath,
  });

  let lineBuffer = '';

  function handleData(data: Buffer) {
    lineBuffer += data.toString();
    const lines = lineBuffer.split('\n');
    lineBuffer = lines.pop() ?? '';
    for (const line of lines) {
      emitLine(runId, line);
    }
  }

  child.stdout.on('data', handleData);
  child.stderr.on('data', handleData);

  child.on('close', (code) => {
    if (lineBuffer) emitLine(runId, lineBuffer);
    setRunStatus(runId, code === 0 ? 'done' : 'error');
    emitLine(runId, `__PROCESS_EXIT__:${code}`);
  });

  return NextResponse.json({ runId });
}
