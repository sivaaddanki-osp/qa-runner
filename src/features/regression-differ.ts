import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from 'fs';
import { join, basename } from 'path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import type { RegressionDiff } from '../types.js';

function readPng(filePath: string): PNG {
  return PNG.sync.read(readFileSync(filePath));
}

function writePng(filePath: string, png: PNG): void {
  writeFileSync(filePath, PNG.sync.write(png));
}

export function saveBaseline(screenshotDir: string, baselineDir: string): void {
  mkdirSync(baselineDir, { recursive: true });
  if (!existsSync(screenshotDir)) return;
  for (const file of readdirSync(screenshotDir)) {
    if (file.endsWith('.png')) {
      writeFileSync(join(baselineDir, file), readFileSync(join(screenshotDir, file)));
    }
  }
}

export function diffScreenshots(
  screenshotDir: string,
  baselineDir: string,
  diffDir: string,
): RegressionDiff[] {
  mkdirSync(diffDir, { recursive: true });
  if (!existsSync(screenshotDir) || !existsSync(baselineDir)) return [];

  const diffs: RegressionDiff[] = [];

  for (const file of readdirSync(baselineDir)) {
    if (!file.endsWith('.png')) {
      // skip non-PNG files
    } else {
      const baselinePath = join(baselineDir, file);
      const currentPath = join(screenshotDir, file);

      if (existsSync(currentPath)) {
        const baseline = readPng(baselinePath);
        const current = readPng(currentPath);

        const dimensionsMatch =
          baseline.width === current.width && baseline.height === current.height;

        if (dimensionsMatch) {
          const { width, height } = baseline;
          const diff = new PNG({ width, height });

          const diffPixels = pixelmatch(baseline.data, current.data, diff.data, width, height, {
            threshold: 0.1,
          });

          const diffPercent = parseFloat(((diffPixels / (width * height)) * 100).toFixed(2));

          if (diffPercent > 0.5) {
            const diffPath = join(diffDir, `diff-${basename(file)}`);
            writePng(diffPath, diff);
            diffs.push({
              screenshotName: basename(file, '.png'),
              baselinePath,
              currentPath,
              diffPath,
              diffPercent,
              diffPixels,
            });
          }
        }
      }
    }
  }

  return diffs;
}
