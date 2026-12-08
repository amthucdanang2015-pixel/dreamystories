import React from 'react';
import { Image, View } from 'react-native';
import { useTheme } from '../../theme';

/**
 * Small copy of the app icon (assets/images/icon.png, the brand's source of
 * truth), resized for in-app use. The artwork is shown as-is: never redrawn,
 * rounded or cropped.
 */
const ICON = require('../../../assets/images/brand-icon.png');

/** Container proportions, so every size reads as the same tile. */
const TILE_RADIUS = 0.24; // ≈ BorderRadius.lg at the 44pt About size
const TILE_PADDING = 0.12;

/**
 * The Dreamy Stories brand icon. Decorative: hidden from screen readers.
 *
 * - Light: the icon sits in a subtle rounded-square parchment tile, so the
 *   night-sky artwork doesn't read as a hard dark square on paper.
 * - Dark, and always-night surfaces (`surface="night"`, e.g. the paywall):
 *   the icon on its own; its glow carries it, so no tile or border.
 *
 * `size` is the outer box in both cases, so layouts don't shift.
 */
export function BrandMark({ size = 30, surface = 'theme' }: { size?: number; surface?: 'theme' | 'night' }) {
  const { isDark, colors } = useTheme();
  const framed = surface === 'theme' && !isDark;
  const pad = framed ? Math.round(size * TILE_PADDING) : 0;
  const icon = size - pad * 2;
  return (
    <View
      style={[
        { width: size, height: size, alignItems: 'center', justifyContent: 'center' },
        framed && { borderRadius: Math.round(size * TILE_RADIUS), backgroundColor: colors.surfaceSunken },
      ]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <Image source={ICON} style={{ width: icon, height: icon, borderWidth: 1, borderColor: '#bc7070ff', borderRadius: 3, overflow: 'hidden' }} resizeMode="contain" fadeDuration={0} />
    </View>
  );
}
