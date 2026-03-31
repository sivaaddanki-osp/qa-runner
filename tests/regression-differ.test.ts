import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, rmSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';
import { diffScreenshots, saveBaseline } from '../src/features/regression-differ.js';

const TMP = join(process.cwd(), '.tmp-test-differ');

function makePng(r: number, g: number, b: number): Buffer {
  const png = new PNG({ width: 10, height: 10 });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = r;
    png.data[i + 1] = g;
    png.data[i + 2] = b;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

beforeEach(() => {
  mkdirSync(join(TMP, 'baseline'), { recursive: true });
  mkdirSync(join(TMP, 'current'), { recursive: true });
  mkdirSync(join(TMP, 'diffs'), { recursive: true });
});

afterEach(() => {
  rmSync(TMP, { recursive: true, force: true });
});

describe('diffScreenshots', () => {
  it('returns empty array when no screenshots match', () => {
    const diffs = diffScreenshots(join(TMP, 'current'), join(TMP, 'baseline'), join(TMP, 'diffs'));
    expect(diffs).toEqual([]);
  });

  it('returns no diffs for identical images', () => {
    const img = makePng(100, 100, 100);
    writeFileSync(join(TMP, 'baseline', 'shot.png'), img);
    writeFileSync(join(TMP, 'current', 'shot.png'), img);

    const diffs = diffScreenshots(join(TMP, 'current'), join(TMP, 'baseline'), join(TMP, 'diffs'));
    expect(diffs).toHaveLength(0);
  });

  it('detects a significant difference between two different images', () => {
    writeFileSync(join(TMP, 'baseline', 'shot.png'), makePng(0, 0, 0));
    writeFileSync(join(TMP, 'current', 'shot.png'), makePng(255, 255, 255));

    const diffs = diffScreenshots(join(TMP, 'current'), join(TMP, 'baseline'), join(TMP, 'diffs'));
    expect(diffs).toHaveLength(1);
    expect(diffs[0].screenshotName).toBe('shot');
    expect(diffs[0].diffPercent).toBeGreaterThan(0.5);
  });

  it('skips images with different dimensions', () => {
    const small = new PNG({ width: 5, height: 5 });
    writeFileSync(join(TMP, 'baseline', 'shot.png'), PNG.sync.write(small));
    writeFileSync(join(TMP, 'current', 'shot.png'), makePng(255, 0, 0));

    const diffs = diffScreenshots(join(TMP, 'current'), join(TMP, 'baseline'), join(TMP, 'diffs'));
    expect(diffs).toHaveLength(0);
  });

  it('skips baseline files that have no matching current screenshot', () => {
    writeFileSync(join(TMP, 'baseline', 'missing.png'), makePng(0, 0, 0));
    const diffs = diffScreenshots(join(TMP, 'current'), join(TMP, 'baseline'), join(TMP, 'diffs'));
    expect(diffs).toHaveLength(0);
  });

  it('ignores non-PNG files in baseline', () => {
    writeFileSync(join(TMP, 'baseline', 'notes.txt'), 'not a png');
    const diffs = diffScreenshots(join(TMP, 'current'), join(TMP, 'baseline'), join(TMP, 'diffs'));
    expect(diffs).toHaveLength(0);
  });
});

describe('saveBaseline', () => {
  it('copies PNG files to baseline directory', () => {
    const src = join(TMP, 'screenshots');
    const dest = join(TMP, 'saved-baseline');
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, 'test.png'), makePng(0, 128, 255));

    saveBaseline(src, dest);

    expect(existsSync(join(dest, 'test.png'))).toBe(true);
  });

  it('does nothing when screenshot dir does not exist', () => {
    expect(() => saveBaseline(join(TMP, 'nonexistent'), join(TMP, 'dest'))).not.toThrow();
  });
});
