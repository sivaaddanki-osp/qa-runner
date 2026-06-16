import { createRequire } from 'module';
import { existsSync } from 'fs';
import { spawn } from 'child_process';
import { chromium } from 'playwright-core';

const requireModule = createRequire(import.meta.url);

// Browsers are deliberately NOT bundled (playwright-core ships no binaries). They
// are fetched on demand into the shared ~/.cache/ms-playwright cache, pinned to the
// installed playwright-core version so revisions match what playwright-core expects.

function playwrightCoreVersion(): string {
  const pkg: unknown = requireModule('playwright-core/package.json');
  if (typeof pkg === 'object' && pkg !== null && 'version' in pkg) {
    const { version } = pkg as Record<'version', unknown>;
    if (typeof version === 'string') return version;
  }
  throw new Error('Could not read playwright-core version');
}

export function isChromiumInstalled(): boolean {
  try {
    const path = chromium.executablePath();
    return path !== '' && existsSync(path);
  } catch {
    return false;
  }
}

// Downloads the Chromium build matching the installed playwright-core version,
// streaming progress to the parent stdio. Rejects on a non-zero exit.
export function installChromium(): Promise<void> {
  const version = playwrightCoreVersion();
  process.stdout.write(`Installing Chromium for Playwright (v${version})…\n`);
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['-y', `playwright@${version}`, 'install', 'chromium'], {
      stdio: 'inherit',
      shell: true,
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Browser install exited with code ${code}`));
    });
  });
}

// Ensures Chromium is available. When missing: auto-installs if allowed, otherwise
// throws with the manual command. Returns true when a browser is ready to launch.
export async function ensureChromium(autoInstall = true): Promise<boolean> {
  if (isChromiumInstalled()) return true;
  if (!autoInstall) {
    throw new Error('Chromium is not installed. Run: npx playwright install chromium');
  }
  await installChromium();
  return isChromiumInstalled();
}
