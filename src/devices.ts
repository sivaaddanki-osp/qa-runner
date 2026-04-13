import type { DeviceProfile } from './types.js';

export const DEVICE_PROFILES: Record<string, DeviceProfile> = {
  // Desktop
  desktop: {
    name: 'Desktop Chrome',
    viewport: { width: 1280, height: 800 },
    isMobile: false,
    hasTouch: false,
  },
  'desktop-hd': {
    name: 'Desktop HD',
    viewport: { width: 1920, height: 1080 },
    isMobile: false,
    hasTouch: false,
  },

  // Mobile — uses Playwright built-in device names
  'iphone-14-pro': {
    name: 'iPhone 14 Pro',
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
    playwrightDevice: 'iPhone 14 Pro',
  },
  'iphone-se': {
    name: 'iPhone SE',
    viewport: { width: 375, height: 667 },
    isMobile: true,
    hasTouch: true,
    playwrightDevice: 'iPhone SE',
  },
  'pixel-7': {
    name: 'Pixel 7',
    viewport: { width: 412, height: 915 },
    isMobile: true,
    hasTouch: true,
    playwrightDevice: 'Pixel 7',
  },
  'galaxy-s23': {
    name: 'Galaxy S23',
    viewport: { width: 360, height: 780 },
    isMobile: true,
    hasTouch: true,
    playwrightDevice: 'Galaxy S23',
  },

  // Tablet
  'ipad-air': {
    name: 'iPad Air',
    viewport: { width: 820, height: 1180 },
    isMobile: true,
    hasTouch: true,
    playwrightDevice: 'iPad (gen 7)',
  },
  'surface-pro': {
    name: 'Surface Pro 7',
    viewport: { width: 912, height: 1368 },
    isMobile: false,
    hasTouch: true,
    playwrightDevice: 'Microsoft Edge',
  },
};

export const DEVICE_GROUPS: Record<string, string[]> = {
  desktop: ['desktop'],
  mobile: ['iphone-14-pro', 'pixel-7'],
  tablet: ['ipad-air'],
  all: ['desktop', 'iphone-14-pro', 'pixel-7', 'ipad-air'],
};

export function resolveDevices(flag: string, deviceOverride?: string): DeviceProfile[] {
  if (deviceOverride) {
    // Try exact match first, then case-insensitive
    const key = Object.keys(DEVICE_PROFILES).find(
      (k) =>
        k === deviceOverride ||
        DEVICE_PROFILES[k].name.toLowerCase() === deviceOverride.toLowerCase(),
    );
    if (key) return [DEVICE_PROFILES[key]];
    // Fall back to a synthetic profile using the Playwright device name
    return [
      {
        name: deviceOverride,
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        playwrightDevice: deviceOverride,
      },
    ];
  }

  const group = DEVICE_GROUPS[flag.toLowerCase()];
  if (group) return group.map((k) => DEVICE_PROFILES[k]);

  // Try single device key
  const single = DEVICE_PROFILES[flag.toLowerCase()];
  if (single) return [single];

  // Default to desktop
  return [DEVICE_PROFILES.desktop];
}
