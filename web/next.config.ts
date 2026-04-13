import type { NextConfig } from 'next';
import { join } from 'path';

const config: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  // Silence the "multiple lockfiles" workspace root warning
  outputFileTracingRoot: join(__dirname, '../'),
};

export default config;
