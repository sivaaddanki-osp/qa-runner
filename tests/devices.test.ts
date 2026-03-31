import { describe, it, expect } from 'vitest';
import { resolveDevices, DEVICE_PROFILES, DEVICE_GROUPS } from '../src/devices.js';

describe('resolveDevices', () => {
  it('returns desktop profile for "desktop"', () => {
    const devices = resolveDevices('desktop');
    expect(devices).toHaveLength(1);
    expect(devices[0].name).toBe('Desktop Chrome');
    expect(devices[0].isMobile).toBe(false);
  });

  it('returns 2 mobile profiles for "mobile"', () => {
    const devices = resolveDevices('mobile');
    expect(devices.length).toBeGreaterThanOrEqual(2);
    expect(devices.every((d) => d.isMobile)).toBe(true);
  });

  it('returns tablet profiles for "tablet"', () => {
    const devices = resolveDevices('tablet');
    expect(devices.length).toBeGreaterThanOrEqual(1);
  });

  it('returns all profiles for "all"', () => {
    const devices = resolveDevices('all');
    expect(devices.length).toBe(DEVICE_GROUPS.all.length);
  });

  it('resolves a specific device by exact profile key', () => {
    const devices = resolveDevices('desktop', 'iphone-14-pro');
    expect(devices).toHaveLength(1);
    expect(devices[0].name).toBe('iPhone 14 Pro');
  });

  it('resolves a specific device by display name (case-insensitive)', () => {
    const devices = resolveDevices('desktop', 'pixel 7');
    expect(devices).toHaveLength(1);
    expect(devices[0].name).toBe('Pixel 7');
  });

  it('creates a synthetic profile for unknown device names', () => {
    const devices = resolveDevices('desktop', 'Galaxy S24 Ultra');
    expect(devices).toHaveLength(1);
    expect(devices[0].name).toBe('Galaxy S24 Ultra');
    expect(devices[0].playwrightDevice).toBe('Galaxy S24 Ultra');
  });

  it('falls back to desktop for unknown group flag', () => {
    const devices = resolveDevices('unknown-flag');
    expect(devices).toHaveLength(1);
    expect(devices[0].name).toBe('Desktop Chrome');
  });

  it('all desktop profiles have isMobile=false', () => {
    const desktops = resolveDevices('desktop');
    expect(desktops.every((d) => !d.isMobile)).toBe(true);
  });

  it('all profiles have a non-empty viewport', () => {
    for (const profile of Object.values(DEVICE_PROFILES)) {
      expect(profile.viewport.width).toBeGreaterThan(0);
      expect(profile.viewport.height).toBeGreaterThan(0);
    }
  });
});
