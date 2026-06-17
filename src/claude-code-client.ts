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
 *
 * Runs with `--tools ""` (no tools available) instead of
 * `--dangerously-skip-permissions`. qa-runner only needs a single
 * text/vision completion that returns JSON — it never needs the local agent to
 * run commands or touch files. With zero tools, the agent physically cannot take
 * any action (Bash, Write, Edit, …) even if untrusted page content tried to
 * coerce it, so there is no permission prompt to bypass. The screenshot is still
 * read: an `@path` mention is expanded by the CLI itself, not via a gated tool.
 */
function callClaudeSync(prompt: string, imageBase64?: string): string {
  const id = randomBytes(8).toString('hex');
  const tmpFiles: string[] = [];

  // Build the prompt. Prepend @image.png (a real file mention) so Claude loads the
  // screenshot, but keep the instructions themselves in the prompt body.
  let promptContent = prompt;
  if (imageBase64) {
    const imgPath = join(tmpdir(), `qa-runner-${id}.png`);
    writeFileSync(imgPath, Buffer.from(imageBase64, 'base64'));
    tmpFiles.push(imgPath);
    promptContent = `@${imgPath}\n\n${prompt}`;
  }

  try {
    const claudeCmd = resolveClaudeCmd();
    // Pipe the prompt via stdin rather than passing `@promptFile` as the prompt arg.
    // A `@file` argument is treated by Claude Code as an attached document to discuss,
    // so larger prompts get answered conversationally ("I see you've shared a file…")
    // instead of executed — which breaks our JSON-only contract. Stdin is delivered as
    // the actual prompt, and avoids OS command-line length limits for large snapshots.
    const result = spawnSync(claudeCmd, ['--tools', '', '-p'], {
      input: promptContent,
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024,
      shell: true,
      env: process.env,
    });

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
    return Promise.reject(err instanceof Error ? err : new Error(String(err)));
  }
}
