export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';
import { ROOT_DIR } from '@/lib/file-utils';

function resolveClaudeCmd(): string {
  if (process.platform !== 'win32') return 'claude';
  const candidates = [
    process.env.APPDATA ? join(process.env.APPDATA, 'npm', 'claude.cmd') : '',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'npm', 'claude.cmd') : '',
    process.env.APPDATA ? join(process.env.APPDATA, 'npm', 'claude') : '',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? 'claude';
}

// Use async spawn + stdin to avoid cmd.exe argument length limits on Windows
function callClaude(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const cmd = resolveClaudeCmd();

    const child = spawn(cmd, ['--print', '--output-format', 'text'], {
      cwd: ROOT_DIR,
      env: process.env,
      shell: true,
    });

    let stdout = '';
    let stderr = '';

    child.stdout?.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });

    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Claude CLI timed out after 120s'));
    }, 120000);

    child.on('close', (code) => {
      clearTimeout(timer);
      if ((code ?? 1) !== 0) {
        reject(new Error(stderr.trim() || `Claude exited with code ${String(code)}`));
      } else {
        resolve(stdout.trim());
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    // Pipe prompt via stdin — avoids Windows cmd.exe argument parsing issues
    child.stdin?.write(prompt);
    child.stdin?.end();
  });
}

export async function POST(req: NextRequest) {
  const { description, baseUrl } = (await req.json()) as { description: string; baseUrl?: string };
  if (!description?.trim()) return NextResponse.json({ error: 'Missing description' }, { status: 400 });

  const url = baseUrl || 'http://localhost:3000';

  const prompt = `Generate a .qa.md test file for the following QA scenario.

Description: ${description}
App base URL: ${url}

Rules:
- Use ONLY these step types: Navigate to <path>, Click: <visible text or aria-label>, Fill <field label>: <value>, Assert: <what should be visible/true>, Screenshot: <name>
- Keep each assertion specific and observable (not vague)
- Navigate before clicking or asserting on a new page
- Use realistic user flows
- Include 2-4 tests covering the described scenario
- Do NOT wrap output in markdown code blocks

Output ONLY valid .qa.md content starting with the frontmatter block:

---
suite: Suite Name
base_url: ${url}
---

## Test: Test Name
priority: medium

- Navigate to /
`;

  try {
    let content = await callClaude(prompt);
    // Strip markdown code fences if Claude wrapped it anyway
    content = content.replace(/^```(?:markdown|yaml|md)?\n?/, '').replace(/\n?```$/, '').trim();
    return NextResponse.json({ content });
  } catch (err) {
    return NextResponse.json({ error: `Claude CLI error: ${String(err)}` }, { status: 500 });
  }
}
