// Removes all build artifacts so the next build starts clean: the compiled CLI
// (dist/), the bundled companion UI (web-dist/), and Next's cache (web/.next/).
// Cross-platform (no rm -rf) so it works on Windows too.
import { rmSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

for (const dir of ['dist', 'web-dist', join('web', '.next')]) {
  rmSync(join(root, dir), { recursive: true, force: true });
  console.log(`cleaned ${dir}`);
}
