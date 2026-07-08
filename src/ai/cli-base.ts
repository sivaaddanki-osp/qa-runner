import { spawn } from 'child_process';
import { writeFileSync, unlinkSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomBytes } from 'crypto';

/**
 * Resolves a globally-installed CLI binary name. On Windows, npm global shims
 * (e.g. `copilot.cmd`) live in %APPDATA%\npm which may not be on cmd.exe's PATH
 * when spawned from Node, so we probe known locations before the bare name.
 */
export function resolveBin(name: string): string {
  if (process.platform !== 'win32') return name;
  const candidates = [
    process.env.APPDATA ? join(process.env.APPDATA, 'npm', `${name}.cmd`) : '',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'npm', `${name}.cmd`) : '',
    process.env.APPDATA ? join(process.env.APPDATA, 'npm', name) : '',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? name;
}

// Bounded concurrency for CLI subprocesses. Each agent CLI call cold-starts a
// heavyweight process, so we run a few in parallel (restoring the orchestrator's
// pipelining) without spawning dozens at once. Tunable via env.
const MAX_CONCURRENCY = (() => {
  const n = Number(process.env.QA_RUNNER_CLI_CONCURRENCY);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 4;
})();

let active = 0;
const waiters: Array<() => void> = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENCY) {
    await new Promise<void>((resolve) => {
      waiters.push(resolve);
    });
  }
  active += 1;
  try {
    return await fn();
  } finally {
    active -= 1;
    const next = waiters.shift();
    if (next) next();
  }
}

export interface CliPromptOptions {
  cmd: string;
  args: string[];
  prompt: string;
  imageBase64?: string;
  imageMediaType?: 'image/png' | 'image/jpeg';
}

function spawnOnce(cmd: string, args: string[], input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { shell: true, env: process.env });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (err: Error) => {
      reject(
        new Error(
          `Failed to spawn ${cmd}: ${err.message}. Make sure it is installed and on your PATH.`,
        ),
      );
    });
    child.on('close', (code: number | null) => {
      const out = stdout.trim();
      const err = stderr.trim();
      if ((code ?? 1) !== 0) {
        reject(new Error(`${cmd} exited with code ${code ?? 'unknown'}: ${err}`));
      } else if (out === '') {
        // Some agent CLIs (e.g. an unauthenticated GitHub Copilot CLI) print an
        // error to stderr and still exit 0. Surface that as a failure instead of
        // returning "" — otherwise the empty text is parsed as a failed AI
        // evaluation and silently fails every step.
        reject(
          new Error(
            `${cmd} produced no output${err ? `: ${err}` : ''}. ` +
              `If this is an authentication error, log in to the CLI or configure an API-key provider.`,
          ),
        );
      } else {
        resolve(out);
      }
    });
    child.stdin?.write(input);
    child.stdin?.end();
  });
}

/**
 * Runs an agent CLI in single-shot mode: pipes the prompt on stdin and resolves
 * with trimmed stdout. ASYNC (non-blocking `spawn`, not `spawnSync`) so calls
 * pipeline and overlap browser work the way the API providers do — a blocking
 * `spawnSync` here serializes everything and freezes the event loop. Runs under a
 * concurrency cap. A screenshot, if present, is written to a temp file and
 * referenced with an `@path` mention the CLI expands itself.
 */
export function runCliPrompt(opts: CliPromptOptions): Promise<string> {
  return withSlot(async () => {
    const id = randomBytes(8).toString('hex');
    const tmpFiles: string[] = [];

    let promptContent = opts.prompt;
    if (opts.imageBase64) {
      const ext = opts.imageMediaType === 'image/jpeg' ? 'jpg' : 'png';
      const imgPath = join(tmpdir(), `qa-runner-${id}.${ext}`);
      writeFileSync(imgPath, Buffer.from(opts.imageBase64, 'base64'));
      tmpFiles.push(imgPath);
      promptContent = `@${imgPath}\n\n${opts.prompt}`;
    }

    try {
      return await spawnOnce(opts.cmd, opts.args, promptContent);
    } finally {
      for (const f of tmpFiles) {
        try {
          unlinkSync(f);
        } catch {
          /* ignore */
        }
      }
    }
  });
}
