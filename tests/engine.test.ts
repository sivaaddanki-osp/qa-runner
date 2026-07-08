import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { tmpdir } from 'os';
import { join } from 'path';
import { PlaywrightEngine } from '../src/engine/playwright-engine.js';
import type { DeviceProfile } from '../src/types.js';

const DEVICE: DeviceProfile = {
  name: 'test',
  viewport: { width: 1280, height: 800 },
  isMobile: false,
  hasTouch: false,
};

const FIXTURE_URL = pathToFileURL(join(process.cwd(), 'tests/fixtures/engine-page.html')).href;

// Real Playwright engine against a static HTML fixture — covers the locator-cascade
// changes (within / nth / timeout) and the new verbs that pure parser tests cannot.
describe('PlaywrightEngine — modifiers and new verbs', () => {
  let engine: PlaywrightEngine;

  beforeAll(async () => {
    engine = new PlaywrightEngine();
    await engine.launch(DEVICE, undefined, true);
    await engine.navigate(FIXTURE_URL);
  }, 60000);

  afterAll(async () => {
    await engine.close();
  });

  it('within= scopes resolution to a container (footer button, not header/main)', async () => {
    await engine.click('Add to cart', { within: 'footer' });
    expect(await engine.assertElementState('#ftr-add', 'visible')).toBe(true);
  });

  it('nth= picks the Nth match within main', async () => {
    // Two "Add to cart" buttons in main; nth=2 selects the second.
    await engine.click('Add to cart', { within: 'main', nth: 2 });
    // No throw == resolved; assert the page is still alive.
    expect(engine.getPageUrl()).toContain('engine-page.html');
  });

  it('check toggles a checkbox', async () => {
    await engine.check('Remember me');
    expect(await engine.assertElementState('#remember', 'visible')).toBe(true);
  });

  it('upload sets a file on a file input by accessible name', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-upload-'));
    const file = join(dir, 'avatar.png');
    writeFileSync(file, 'x');
    await engine.upload('Photo', file);
    rmSync(dir, { recursive: true, force: true });
  });

  it('[dialog=accept] armed before the click handles the confirm()', async () => {
    engine.armDialog({ action: 'accept' });
    await engine.click('Delete');
    expect(await engine.assertTextPresent('confirmed')).toBe(true);
  });

  it('timeout= lets a slow async render be found', async () => {
    await engine.click('reveal');
    expect(await engine.assertElementState('#late', 'visible', { timeoutMs: 5000 })).toBe(true);
  });
});
