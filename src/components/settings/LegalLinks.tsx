// ============================================================
// Settings → one line under General: Terms of Service · Privacy Policy.
// Both leave the app for a web page, so they sit behind the grown-up check.
// ============================================================

import React from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Spacing, Typography } from '../../constants/theme';
import { createThemedStyles } from '../../theme';
import { useParentalGate } from '../payment/ParentalGate';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

import { LEGAL_URLS } from '../../constants/iap';

export const TERMS_OF_SERVICE_URL = LEGAL_URLS.terms;
export const PRIVACY_POLICY_URL = LEGAL_URLS.privacy;

export function LegalLinks() {
  const { t } = useTranslation();
  const styles = useStyles();
  const { gutter } = useResponsiveLayout();
  const { guard, gate } = useParentalGate();

  const open = (url: string) =>
    guard(async () => {
      try {
        await Linking.openURL(url);
      } catch {
        // Nothing useful to show; the link simply didn't open.
      }
    }, t('parentalGate.reasonWebPage'));

  return (
    <View style={[styles.row, { paddingHorizontal: gutter }]}>
      <Pressable
        onPress={() => open(TERMS_OF_SERVICE_URL)}
        accessibilityRole="link"
        accessibilityHint={t('settings.legalLinkHint')}
        hitSlop={8}
      >
        <Text style={styles.link}>{t('settings.termsOfService')}</Text>
      </Pressable>
      <Text style={styles.separator}>·</Text>
      <Pressable
        onPress={() => open(PRIVACY_POLICY_URL)}
        accessibilityRole="link"
        accessibilityHint={t('settings.legalLinkHint')}
        hitSlop={8}
      >
        <Text style={styles.link}>{t('settings.privacyPolicy')}</Text>
      </Pressable>
      {gate}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  link: {
    fontSize: Typography.base,
    fontWeight: '500', color: t.colors.textPrimary,
    opacity: 0.7,
  },
  separator: { fontSize: Typography.sm, color: t.colors.textMuted },
}));
