// ============================================================
// SectionDownloadBar — "Download all" for a Library section.
//
//   idle     "4 of 15 stories offline"                [↓ Download all]
//   running  "Downloading 3 of 8 stories · 42%"  ▬▬▬▭▭  [‖ Pause]
//   paused   "Paused · 3 of 8 stories · 42%"          [▶ Resume]
//   all done "✓ All 15 stories available offline"
//   locked   "Premium needed to download"              [See Premium]
// Stories with no downloadable narration are named as such, never
// counted as failures, and never block the progress.
// ============================================================

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowDownToLine, CircleCheck, Lock, Pause, Play } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import type { Story } from '../../types/story';
import { BorderRadius, Spacing, Typography, TouchTarget } from '../../constants/theme';
import { createThemedStyles, useTheme } from '../../theme';
import { ProgressBar } from '../ui';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useSectionDownload } from '../../hooks/useStoryDownload';
import { paywallHref } from '../../hooks/usePremiumGate';
import { pauseDownloads, useDownloadsStore } from '../../store/downloadsStore';
import { requestDownload } from '../../store/storagePreflightStore';

export function SectionDownloadBar({ stories, scope }: { stories: Story[]; scope: 'free' | 'premium' }) {
  const { t } = useTranslation();
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { gutter } = useResponsiveLayout();
  const supported = useDownloadsStore((s) => s.supported);
  const info = useSectionDownload(stories, scope);
  if (!supported || stories.length === 0) return null;

  const running = info.active && !info.settled;
  const progressText = running
    ? t('downloads.progressCounts', { done: info.storiesDone, count: info.storiesTotal, percent: info.percent })
    : '';

  let summary: string;
  let icon: React.ReactNode = null;
  let action: { label: string; icon: React.ReactNode; onPress: () => void; a11y?: string } | null = null;

  if (running && info.paused) {
    summary = t('downloads.sectionPaused', { progress: progressText });
    action = { label: t('downloads.resume'), icon: <Play size={14} color={colors.accent} />, onPress: () => requestDownload({ kind: 'resume' }) };
  } else if (running) {
    summary = t('downloads.sectionDownloading', { progress: progressText });
    action = { label: t('downloads.pause'), icon: <Pause size={14} color={colors.accent} />, onPress: pauseDownloads };
  } else if (info.remaining > 0) {
    summary = t('downloads.sectionOffline', { done: info.offline, count: info.downloadable });
    action = {
      label: t('downloads.downloadAll'),
      icon: <ArrowDownToLine size={14} color={colors.accent} />,
      onPress: () => requestDownload({ kind: 'section', stories, scope }),
      a11y: t('downloads.downloadAllA11y', { count: info.remaining }),
    };
  } else if (info.locked > 0 && info.offline < info.downloadable) {
    summary = t('downloads.sectionLocked');
    icon = <Lock size={13} color={colors.textAccent} strokeWidth={2.4} />;
    action = {
      label: t('downloads.seePremium'),
      icon: null,
      onPress: () => router.push(paywallHref('library')),
    };
  } else if (info.downloadable > 0 && info.offline === info.downloadable) {
    summary = t('downloads.sectionAllOffline', { count: info.offline });
    icon = <CircleCheck size={13} color={colors.success} strokeWidth={2.4} />;
  } else {
    summary = t('downloads.sectionOffline', { done: info.offline, count: info.downloadable });
  }

  const note = info.unavailable > 0 ? t('downloads.sectionUnavailable', { count: info.unavailable }) : null;

  return (
    <View style={[styles.wrap, { marginHorizontal: gutter }]}>
      <View style={styles.row}>
        <View
          style={styles.text}
          accessible
          accessibilityLabel={[summary, note].filter(Boolean).join('. ')}
          accessibilityLiveRegion="polite"
        >
          <View style={styles.summaryRow}>
            {icon}
            <Text style={styles.summary} numberOfLines={2}>
              {summary}
            </Text>
          </View>
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
        {action ? (
          <Pressable
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.a11y ?? action.label}
            hitSlop={6}
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
          >
            {action.icon}
            <Text style={styles.buttonText}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {running ? <ProgressBar value={info.percent / 100} color={colors.accent} height={4} /> : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  wrap: {
    marginBottom: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    backgroundColor: t.colors.surfaceSunken,
    gap: Spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  text: { flex: 1, gap: 2 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summary: { flexShrink: 1, fontSize: Typography.sm, fontWeight: '600', color: t.colors.textPrimary },
  note: { fontSize: Typography.xs + 1, color: t.colors.textMuted },
  button: {
    minHeight: TouchTarget - 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.pill,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  buttonText: { fontSize: Typography.sm, fontWeight: '700', color: t.colors.accent },
}));
