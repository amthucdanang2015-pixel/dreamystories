// ============================================================
// English Voice — Kokoro AI Voice (default, recommended) or the original
// English recordings. Each option is a radio row with its own description;
// selection is shown by a sage ring, a filled radio and a bold title (never
// colour alone) and announced via accessibilityState.checked.
// Saved immediately; an open reader uses it from the next sentence played.
// Vietnamese narration is not affected.
// ============================================================

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BorderRadius, Spacing, Typography } from '../../constants/theme';
import { createThemedStyles } from '../../theme';
import { usePreferencesStore } from '../../store/preferencesStore';
import { ENGLISH_VOICES, type EnglishVoice } from '../../services/englishVoice';

export function EnglishVoicePicker() {
  const { t } = useTranslation();
  const styles = useStyles();
  const value = usePreferencesStore((s) => s.prefs.englishVoice);
  const setEnglishVoice = usePreferencesStore((s) => s.setEnglishVoice);

  const copy: Record<EnglishVoice, { title: string; description: string; badge?: string }> = {
    kokoro: {
      title: t('settings.englishVoiceKokoro'),
      description: t('settings.englishVoiceKokoroDescription'),
      badge: t('settings.englishVoiceRecommended'),
    },
    original: {
      title: t('settings.englishVoiceOriginal'),
      description: t('settings.englishVoiceOriginalDescription'),
    },
  };

  return (
    <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel={t('settings.englishVoice')}>
      {ENGLISH_VOICES.map((voice) => {
        const selected = value === voice;
        const { title, description, badge } = copy[voice];
        return (
          <Pressable
            key={voice}
            onPress={() => setEnglishVoice(voice)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            accessibilityLabel={badge ? `${title}, ${badge}` : title}
            accessibilityHint={description}
            style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.pressed]}
          >
            <View style={[styles.radio, selected && styles.radioSelected]}>
              {selected ? <View style={styles.radioDot} /> : null}
            </View>
            <View style={styles.text}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, selected && styles.titleSelected]} maxFontSizeMultiplier={1.6}>
                  {title}
                </Text>
                {badge ? (
                  <Text style={styles.badge} maxFontSizeMultiplier={1.4}>
                    {badge}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.description} maxFontSizeMultiplier={1.6}>
                {description}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  list: { gap: Spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    borderColor: t.colors.border,
  },
  optionSelected: { borderColor: t.colors.primary, borderWidth: 2.5, padding: 11 },
  pressed: { opacity: 0.85 },
  radio: {
    width: 20,
    height: 20,
    marginTop: 1,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: t.colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: t.colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: t.colors.primary },
  text: { flex: 1, minWidth: 0, gap: 3 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  title: { fontSize: Typography.base, fontWeight: '500', color: t.colors.textPrimary },
  titleSelected: { fontWeight: '700' },
  badge: {
    fontSize: Typography.xs,
    fontWeight: '700',
    color: t.colors.onPrimary,
    backgroundColor: t.colors.primary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: BorderRadius.pill,
    overflow: 'hidden',
  },
  description: { fontSize: Typography.sm, color: t.colors.textSecondary, lineHeight: 19 },
}));
