// Assembles the Next.js standalone build into <root>/web-dist/ so it ships in the
// published package and `qa-runner ui` can launch it with plain node.
//
// Next's `output: 'standalone'` emits web/.next/standalone/ but does NOT copy the
// static assets, so we copy .next/static (and public/, if present) in by hand.
import { cpSync, existsSync, mkdirSync, rmSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = join(root, 'web');
const standalone = join(webDir, '.next', 'standalone');
const dest = join(root, 'web-dist');

if (!existsSync(standalone)) {
  console.error('Standalone build not found. Run `next build` in web/ first.');
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
cpSync(standalone, dest, { recursive: true });

// Static assets live at standalone/web/.next/static because the tracing root is the repo root.
cpSync(join(webDir, '.next', 'static'), join(dest, 'web', '.next', 'static'), { recursive: true });

const publicSrc = join(webDir, 'public');
if (existsSync(publicSrc)) {
  cpSync(publicSrc, join(dest, 'web', 'public'), { recursive: true });
}

console.log('Bundled companion UI → web-dist/web/server.js');
