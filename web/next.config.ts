import type { NextConfig } from 'next';
import { join } from 'path';

const config: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  // Self-contained server bundle so `qa-runner ui` can boot it with plain `node`.
  output: 'standalone',
  // Silence the "multiple lockfiles" workspace root warning
  outputFileTracingRoot: join(__dirname, '../'),
};

export default config;
