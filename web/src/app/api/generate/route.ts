export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { randomBytes } from 'crypto';
import { ROOT_DIR } from '@/lib/file-utils';
import { cliInvocation } from '@/lib/cli-command';

// Delegates to the qa-runner CLI `generate --description-file` so generation uses
// whatever AI provider the user configured (Anthropic / OpenAI / Claude Code /
// Copilot), instead of hardcoding the `claude` CLI. The web build stays
// decoupled from the root package's source.
function runGenerate(descriptionPath: string, outputPath: string, baseUrl: string): Promise<void> {
  const { cmd, baseArgs } = cliInvocation();
  const args = [
    ...baseArgs,
    'generate',
    '--description-file',
    descriptionPath,
    '--base-url',
    baseUrl,
    '--output',
    outputPath,
  ];

  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT_DIR, env: process.env, shell: true });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Generation timed out after 120s'));
    }, 120000);
    child.on('close', (code) => {
      clearTimeout(timer);
      if ((code ?? 1) !== 0) reject(new Error(stderr.trim() || `generate exited with code ${String(code)}`));
      else resolve();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export async function POST(req: NextRequest) {
  const { description, baseUrl } = (await req.json()) as { description: string; baseUrl?: string };
  if (!description?.trim()) return NextResponse.json({ error: 'Missing description' }, { status: 400 });

  const url = baseUrl || 'http://localhost:3000';
  const id = randomBytes(4).toString('hex');
  const tmpDir = join(ROOT_DIR, '.qa-output', `gen-${id}`);
  const descriptionPath = join(tmpDir, 'description.txt');
  const outputPath = join(tmpDir, 'generated.qa.md');

  try {
    mkdirSync(tmpDir, { recursive: true });
    writeFileSync(descriptionPath, description, 'utf-8');
    await runGenerate(descriptionPath, outputPath, url);
    const content = readFileSync(outputPath, 'utf-8').trim();
    return NextResponse.json({ content });
  } catch (err) {
    return NextResponse.json({ error: `Generation error: ${String(err)}` }, { status: 500 });
  } finally {
    try {
      rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}
