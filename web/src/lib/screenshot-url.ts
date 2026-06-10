// Maps an absolute runner-side screenshot path to the /api/screenshots route.
// Returns null when the path lives outside .qa-output (e.g. a custom --baseline
// directory) — the screenshots API refuses to serve those.
export function screenshotUrl(absolutePath: string | undefined | null): string | null {
  if (!absolutePath) return null;
  const relative = absolutePath.replace(/\\/g, '/').split('.qa-output/')[1];
  return relative ? `/api/screenshots/${relative}` : null;
}
