export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { ROOT_DIR } from '@/lib/file-utils';

const ENV_LOCAL = join(ROOT_DIR, 'web', '.env.local');

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Record<string, string>;

  let existing = existsSync(ENV_LOCAL) ? readFileSync(ENV_LOCAL, 'utf-8') : '';

  for (const [key, value] of Object.entries(body)) {
    if (!value) continue;
    const regex = new RegExp(`^${key}=.*$`, 'm');
    const line = `${key}=${value}`;
    if (regex.test(existing)) {
      existing = existing.replace(regex, line);
    } else {
      existing += (existing.endsWith('\n') ? '' : '\n') + line + '\n';
    }
  }

  writeFileSync(ENV_LOCAL, existing, 'utf-8');
  return NextResponse.json({ ok: true });
}
