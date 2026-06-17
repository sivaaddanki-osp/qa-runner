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

  if (!filePath) {
    return NextResponse.json({ error: 'Missing filePath' }, { status: 400 });
  }

  const runId = randomBytes(4).toString('hex');
  const outputDir = join(ROOT_DIR, '.qa-output', runId);
  try {
    mkdirSync(outputDir, { recursive: true });
  } catch (err) {
    return NextResponse.json(
      { error: `Could not create output directory: ${String(err)}` },
      { status: 500 },
    );
  }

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
  if (options.group) args.push('--group', options.group);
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

  // Spawn failure (binary missing, CLI path wrong, etc.): surface it on the stream
  // and mark the run errored instead of leaving the client watching a dead run.
  child.on('error', (err) => {
    emitLine(runId, `Failed to launch the qa-runner CLI: ${err.message}`);
    setRunStatus(runId, 'error');
    emitLine(runId, '__PROCESS_EXIT__:1');
  });

  child.on('close', (code) => {
    if (lineBuffer) emitLine(runId, lineBuffer);
    setRunStatus(runId, code === 0 ? 'done' : 'error');
    emitLine(runId, `__PROCESS_EXIT__:${code ?? 1}`);
  });

  return NextResponse.json({ runId });
}
