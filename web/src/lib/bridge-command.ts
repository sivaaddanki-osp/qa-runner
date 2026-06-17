// Resolves how to spawn a bundled bridge script (recorder/preview) from a web API route.
//
// In the published companion UI, `qa-runner ui` sets QA_RUNNER_PACKAGE_DIR to the package
// root, where the bridges are compiled to dist/bridges/*.js and run with plain `node`. The
// bridges ship inside the qa-runner package — NOT the user's project — so resolving them
// relative to the project dir (ROOT_DIR) is wrong. In local dev the var is unset, so we
// fall back to running the TypeScript source via tsx from the repo root.
import { join } from 'path';

export function bridgeInvocation(name: 'recorder' | 'preview'): { cmd: string; args: string[] } {
  const packageDir = process.env.QA_RUNNER_PACKAGE_DIR;
  if (packageDir) {
    return { cmd: 'node', args: [join(packageDir, 'dist', 'bridges', `${name}-bridge.js`)] };
  }
  return { cmd: 'npx', args: ['tsx', join('src', 'bridges', `${name}-bridge.ts`)] };
}
