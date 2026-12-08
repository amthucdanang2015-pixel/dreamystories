// ============================================================
// DownloadChip — the compact per-story download control on story cards.
//
// Icon + short word, so the state reads at a glance and never by colour
// alone:   ↓ Download · ◔ 42% · ‖ Paused · ! Retry · ✓ Offline · ☁̸ No download
// Tapping: Download starts it, a running one opens the bottom download
// surface (pause / cancel live there), Paused resumes, Retry retries.
// Locked premium stories show nothing here: the cover already says
// "Premium", and Story Detail explains downloads.
// ============================================================

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { AlertCircle, ArrowDownToLine, CircleCheck, CloudOff, Pause } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import type { Story } from '../../types/story';
import { Typography } from '../../constants/theme';
import { createThemedStyles, useTheme } from '../../theme';
import { formatPercent } from '../../i18n/format';
import { useDownloadDock, useStoryDownload } from '../../hooks/useStoryDownload';
import { requestDownload } from '../../store/storagePreflightStore';

export function ProgressRing({ fraction, size = 16, color, track }: { fraction: number; size?: number; color: string; track: string }) {
  const stroke = 2.2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <Svg width={size} height={size} accessibilityElementsHidden importantForAccessibility="no">
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={stroke}
        fill="none"
        strokeDasharray={`${c} ${c}`}
        strokeDashoffset={c * (1 - f)}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}

export function DownloadChip({ story }: { story: Story }) {
  const { t } = useTranslation();
  const styles = useStyles();
  const { colors } = useTheme();
  const { status, fraction, supported } = useStoryDownload(story);
  const expandDock = useDownloadDock((s) => s.setExpanded);
  if (!supported || status === 'locked') return null;

  const pct = formatPercent(fraction);
  const ICON = 14;
  let icon: React.ReactNode;
  let label: string;
  let a11y: string;
  let color = colors.textMuted;
  let onPress: (() => void) | undefined;

  switch (status) {
    case 'notDownloaded':
      color = colors.accent;
      icon = <ArrowDownToLine size={ICON} color={color} strokeWidth={2.4} />;
      label = t('downloads.chipDownload');
      a11y = t('downloads.chipDownloadA11y', { title: story.title.en });
      onPress = () => requestDownload({ kind: 'story', story });
      break;
    case 'queued':
    case 'downloading':
      color = colors.accent;
      icon = <ProgressRing fraction={fraction} size={ICON} color={color} track={colors.track} />;
      label = status === 'queued' ? t('downloads.chipWaiting') : pct;
      a11y = status === 'queued' ? t('downloads.chipWaitingA11y') : t('downloads.chipDownloadingA11y', { percent: pct });
      onPress = () => expandDock(true);
      break;
    case 'paused':
      icon = <Pause size={ICON} color={color} strokeWidth={2.4} />;
      label = t('downloads.chipPaused', { percent: pct });
      a11y = t('downloads.chipPausedA11y', { percent: pct });
      onPress = () => requestDownload({ kind: 'resume' });
      break;
    case 'failed':
      color = colors.error;
      icon = <AlertCircle size={ICON} color={color} strokeWidth={2.4} />;
      label = t('downloads.chipRetry');
      a11y = t('downloads.chipRetryA11y');
      onPress = () => requestDownload({ kind: 'retry', storyId: story.id });
      break;
    case 'downloaded':
      color = colors.success;
      icon = <CircleCheck size={ICON} color={color} strokeWidth={2.4} />;
      label = t('downloads.chipOffline');
      a11y = t('downloads.availableOffline');
      break;
    default:
      // unavailable / incomplete: say so, quietly; nothing to tap.
      icon = <CloudOff size={ICON} color={color} strokeWidth={2.2} />;
      label = t('downloads.chipNoDownload');
      a11y = status === 'unavailable' ? t('downloads.unavailableA11y') : t('downloads.incompleteA11y');
  }

  const body = (
    <View style={styles.row}>
      {icon}
      <Text style={[styles.label, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );

  if (!onPress) {
    return (
      <View accessible accessibilityLabel={a11y} style={styles.hit}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [styles.hit, pressed && { opacity: 0.6 }]}
    >
      {body}
    </Pressable>
  );
}

const useStyles = createThemedStyles(() => ({
  hit: { minHeight: 28, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  label: { fontSize: Typography.xs + 1, fontWeight: '700' },
}));
