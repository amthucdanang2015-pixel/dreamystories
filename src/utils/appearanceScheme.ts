// ============================================================
// App Appearance → colour scheme, and the splash background.
// Pure (type-only imports) so it is unit-tested with `node --test`.
// ============================================================

import type { AppAppearance, ColorScheme } from '../constants/theme';

/** Follow System / Light / Dark resolved against the device setting. */
export function resolveScheme(pref: AppAppearance, system: string | null | undefined): ColorScheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return system === 'dark' ? 'dark' : 'light';
}

/**
 * Splash background: the deep blue-violet night sky of the app icon. The
 * splash is one design whatever the device or App Appearance
 * (docs/SPLASH_APPEARANCE.md): this must equal the expo-splash-screen
 * backgroundColor in app.json and `splashNight` in
 * scripts/splash/generate-splash.swift, which the artwork is drawn for.
 */
export const SPLASH_BACKGROUND = '#121452';
