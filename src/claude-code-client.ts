import { spawnSync } from 'child_process';
import { writeFileSync, unlinkSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomBytes } from 'crypto';

/**
 * Resolves the `claude` executable path.
 * On Windows, npm global binaries (e.g. claude.cmd) live in %APPDATA%\npm which
 * may not be on cmd.exe's PATH when spawned from Node. We probe known locations
 * before falling back to the bare name.
 */
function resolveClaudeCmd(): string {
  if (process.platform !== 'win32') return 'claude';
  const candidates = [
    process.env.APPDATA ? join(process.env.APPDATA, 'npm', 'claude.cmd') : '',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'npm', 'claude.cmd') : '',
    process.env.APPDATA ? join(process.env.APPDATA, 'npm', 'claude') : '',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  return found ?? 'claude';
}

/**
 * Calls the `claude` CLI (Claude Code) in non-interactive mode.
 * Uses --dangerously-skip-permissions so Claude auto-approves reading
 * the temp files we create (prompt text + screenshot PNG).
 */
function callClaudeSync(prompt: string, imageBase64?: string): string {
  const id = randomBytes(8).toString('hex');
  const tmpFiles: string[] = [];

  // Build prompt file content — prepend @image.png so Claude loads it first
  let promptContent = prompt;
  if (imageBase64) {
    const imgPath = join(tmpdir(), `qa-runner-${id}.png`);
    writeFileSync(imgPath, Buffer.from(imageBase64, 'base64'));
    tmpFiles.push(imgPath);
    promptContent = `@${imgPath}\n\n${prompt}`;
  }

  const promptPath = join(tmpdir(), `qa-runner-${id}.txt`);
  writeFileSync(promptPath, promptContent, 'utf-8');
  tmpFiles.push(promptPath);

  try {
    const claudeCmd = resolveClaudeCmd();
    const result = spawnSync(
      claudeCmd,
      ['--dangerously-skip-permissions', '-p', `@${promptPath}`],
      {
        encoding: 'utf-8',
        maxBuffer: 10 * 1024 * 1024,
        shell: true,
        env: process.env,
      },
    );

    if (result.error) {
      throw new Error(
        `Failed to spawn claude CLI: ${result.error.message}. Make sure Claude Code is installed and on your PATH.`,
      );
    }
    if (result.status !== 0) {
      throw new Error(`claude CLI exited with code ${result.status}: ${result.stderr}`);
    }

    return result.stdout.trim();
  } finally {
    for (const f of tmpFiles) {
      try {
        unlinkSync(f);
      } catch {
        /* ignore */
      }
    }
  }
}

export function callClaude(prompt: string, imageBase64?: string): Promise<string> {
  try {
    return Promise.resolve(callClaudeSync(prompt, imageBase64));
  } catch (err) {
    return Promise.reject(err);
  }
}
