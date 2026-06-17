import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { ensureChromium } from './browser-install.js';
import { loadApiKeyIntoEnv } from './config.js';

// dist/ui-command.js when published (tsx runs the .ts in src/ during dev).
const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(here, '..');

function serverEntry(): string {
  return join(packageRoot, 'web-dist', 'web', 'server.js');
}

function openBrowser(url: string): void {
  if (process.platform === 'win32') {
    // The empty string is the window title `start` expects before the URL.
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

export interface UiOptions {
  port: number;
  open: boolean;
}

// Boots the bundled companion UI against the current working directory.
export async function startUi(opts: UiOptions): Promise<void> {
  const entry = serverEntry();
  if (!existsSync(entry)) {
    process.stderr.write(
      `Companion UI build not found at ${entry}.\n` +
        'Build it first (in the qa-runner package): npm run build\n',
    );
    process.exit(1);
  }

  const projectDir = process.cwd();
  loadApiKeyIntoEnv();
  // Fetch Chromium up front so the first run inside the UI does not stall.
  await ensureChromium();

  const url = `http://127.0.0.1:${opts.port}`;
  process.stdout.write(`\n  qa-runner UI  →  ${url}\n  Project       :  ${projectDir}\n\n`);

  const child = spawn('node', [entry], {
    cwd: join(packageRoot, 'web-dist', 'web'),
    env: {
      ...process.env,
      PORT: String(opts.port),
      HOSTNAME: '127.0.0.1',
      QA_RUNNER_PROJECT_DIR: projectDir,
      QA_RUNNER_CLI: join(packageRoot, 'dist', 'cli.js'),
      // Where the compiled bridge scripts (dist/bridges/*.js) live, so the recorder
      // and preview API routes can spawn them from the package rather than the project.
      QA_RUNNER_PACKAGE_DIR: packageRoot,
    },
    stdio: 'inherit',
  });

  if (opts.open) {
    // Give the server a moment to bind the port before opening a browser at it.
    setTimeout(() => openBrowser(url), 1500);
  }

  child.on('close', (code) => process.exit(code ?? 0));
}
