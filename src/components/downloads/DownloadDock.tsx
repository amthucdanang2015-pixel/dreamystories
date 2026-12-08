// ============================================================
// DownloadDock — the bottom processing surface for downloads.
//
// A compact banner that sits above the tab bar (and at the foot of Story
// Detail / Downloads) while anything is downloading, so the user keeps
// browsing instead of waiting on a modal:
//
//   ↓  Downloading Free stories                       ‖   ✕   ⌃
//      3 of 8 stories · 42%
//      ▬▬▬▬▬▭▭▭▭▭
//
// Tap ⌃ (or the banner) to expand a per-story list with each story's
// progress and Retry for failures. When the batch settles it says how it
// went (and what was skipped and why) until dismissed. After an app
// restart, unfinished downloads come back here paused, with Resume.
// ============================================================

import React from 'react';
import { Alert, Pressable, ScrollView, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import {
  AlertCircle,
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Lock,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { BorderRadius, Spacing, TouchTarget, Typography } from '../../constants/theme';
import { createThemedStyles, useTheme } from '../../theme';
import { ProgressBar } from '../ui';
import { formatPercent } from '../../i18n/format';
import { batchProgress, jobFraction } from '../../services/downloads/audioPlan';
import { getStoryById } from '../../data/stories';
import { useFreeStoriesStore } from '../../store/freeStoriesStore';
import {
  cancelDownloads,
  dismissDownloadBatch,
  pauseDownloads,
  useDownloadsStore,
} from '../../store/downloadsStore';
import { requestDownload } from '../../store/storagePreflightStore';
import { useDownloadDock } from '../../hooks/useStoryDownload';
import { ProgressRing } from './DownloadChip';

export function DownloadDock({ style }: { style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const styles = useStyles();
  const { colors } = useTheme();
  const { height: SH } = useWindowDimensions();
  const batch = useDownloadsStore((s) => s.batch);
  const jobs = useDownloadsStore((s) => s.jobs);
  const manifest = useDownloadsStore((s) => s.manifest);
  const inflight = useDownloadsStore((s) => s.inflight);
  const paused = useDownloadsStore((s) => s.paused);
  const supported = useDownloadsStore((s) => s.supported);
  // Re-render when free stories (titles) arrive.
  useFreeStoriesStore((s) => s.stories);
  const expanded = useDownloadDock((s) => s.expanded);
  const setExpanded = useDownloadDock((s) => s.setExpanded);

  if (!supported || !batch) return null;
  const p = batchProgress(batch, jobs, manifest, inflight);
  if (p.storiesTotal === 0 && p.storiesLocked === 0) return null;

  const titleOf = (id: string) => getStoryById(id)?.title.en ?? id;
  const single = batch.storyIds.length === 1;
  const counts = t('downloads.progressCounts', { done: p.storiesDone, count: p.storiesTotal, percent: p.percent });

  let title: string;
  let subtitle: string;
  let leading: React.ReactNode;
  if (p.settled) {
    if (p.storiesFailed > 0) {
      title = t('downloads.dockFailedTitle', { count: p.storiesFailed });
      subtitle = t('downloads.dockFailedBody', { done: p.storiesDone, count: p.storiesTotal });
      leading = <AlertCircle size={20} color={colors.error} />;
    } else {
      title = single ? t('downloads.dockDoneSingle', { title: titleOf(batch.storyIds[0]) }) : t('downloads.dockDoneTitle', { count: p.storiesDone });
      subtitle = t('downloads.availableOffline');
      leading = <CircleCheck size={20} color={colors.success} />;
    }
  } else {
    title = paused
      ? t('downloads.dockPausedTitle')
      : single
        ? t('downloads.dockDownloadingSingle', { title: titleOf(batch.storyIds[0]) })
        : t(batch.scope === 'premium' ? 'downloads.dockDownloadingPremium' : batch.scope === 'free' ? 'downloads.dockDownloadingFree' : 'downloads.dockDownloadingStories');
    subtitle = single ? formatPercent(p.percent / 100) : counts;
    leading = paused ? <Pause size={20} color={colors.textMuted} /> : <ArrowDownToLine size={20} color={colors.accent} />;
  }

  const skipped: string[] = [];
  if (batch.unavailable.length) skipped.push(t('downloads.skippedUnavailable', { count: batch.unavailable.length }));
  if (batch.alreadyOffline.length) skipped.push(t('downloads.skippedOffline', { count: batch.alreadyOffline.length }));
  if (p.storiesLocked) skipped.push(t('downloads.skippedLocked', { count: p.storiesLocked }));

  const confirmCancel = () =>
    Alert.alert(t('downloads.cancelAllTitle'), t('downloads.cancelAllMessage'), [
      { text: t('downloads.keepDownloading'), style: 'cancel' },
      { text: t('downloads.stopDownloading'), style: 'destructive', onPress: () => cancelDownloads() },
    ]);

  return (
    <View style={[styles.dock, style]}>
      <Pressable
        onPress={() => setExpanded(!expanded)}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${subtitle}`}
        accessibilityHint={expanded ? t('downloads.dockCollapseHint') : t('downloads.dockExpandHint')}
        accessibilityState={{ expanded }}
        style={styles.head}
      >
        <View style={styles.leading}>{leading}</View>
        <View style={styles.text} accessibilityLiveRegion="polite">
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>

        {p.settled ? (
          <>
            {p.storiesFailed > 0 ? (
              <IconAction label={t('downloads.retryAll')} onPress={() => requestDownload({ kind: 'retry' })}>
                <RotateCcw size={18} color={colors.accent} />
              </IconAction>
            ) : null}
            <IconAction label={t('downloads.dismiss')} onPress={dismissDownloadBatch}>
              <X size={18} color={colors.textMuted} />
            </IconAction>
          </>
        ) : (
          <>
            {paused ? (
              <IconAction label={t('downloads.resume')} onPress={() => requestDownload({ kind: 'resume' })}>
                <Play size={18} color={colors.accent} />
              </IconAction>
            ) : (
              <IconAction label={t('downloads.pause')} onPress={pauseDownloads}>
                <Pause size={18} color={colors.accent} />
              </IconAction>
            )}
            <IconAction label={t('downloads.cancelAll')} onPress={confirmCancel}>
              <X size={18} color={colors.textMuted} />
            </IconAction>
          </>
        )}
        {expanded ? <ChevronDown size={18} color={colors.textMuted} /> : <ChevronUp size={18} color={colors.textMuted} />}
      </Pressable>

      {!p.settled ? <ProgressBar value={p.percent / 100} color={paused ? colors.textMuted : colors.accent} height={3} /> : null}

      {expanded ? (
        <ScrollView style={{ maxHeight: Math.round(SH * 0.42) }} contentContainerStyle={styles.list}>
          {batch.storyIds.map((id) => {
            const job = jobs[id];
            if (!job) return null;
            const f = jobFraction(job, manifest, inflight);
            const label =
              job.status === 'done'
                ? t('downloads.availableOffline')
                : job.status === 'failed'
                  ? job.error === 'storage'
                    ? t('downloads.rowFailedStorage')
                    : t('downloads.rowFailed')
                  : job.status === 'locked'
                    ? t('downloads.rowLocked')
                    : job.status === 'queued'
                      ? t('downloads.chipWaiting')
                      : job.status === 'paused'
                        ? t('downloads.chipPaused', { percent: formatPercent(f) })
                        : formatPercent(f);
            return (
              <View key={id} style={styles.item} accessible={job.status !== 'failed'} accessibilityLabel={`${titleOf(id)}, ${label}`}>
                <View style={styles.itemIcon}>
                  {job.status === 'done' ? (
                    <CircleCheck size={16} color={colors.success} />
                  ) : job.status === 'failed' ? (
                    <AlertCircle size={16} color={colors.error} />
                  ) : job.status === 'locked' ? (
                    <Lock size={16} color={colors.textMuted} />
                  ) : (
                    <ProgressRing fraction={f} size={16} color={colors.accent} track={colors.track} />
                  )}
                </View>
                <View style={styles.text}>
                  <Text style={styles.itemTitle} numberOfLines={1}>
                    {titleOf(id)}
                  </Text>
                  <Text style={[styles.itemLabel, job.status === 'failed' && { color: colors.error }]}>{label}</Text>
                </View>
                {job.status === 'failed' ? (
                  <Pressable
                    onPress={() => requestDownload({ kind: 'retry', storyId: id })}
                    accessibilityRole="button"
                    accessibilityLabel={t('downloads.retryStoryA11y', { title: titleOf(id) })}
                    hitSlop={8}
                    style={styles.retry}
                  >
                    <Text style={styles.retryText}>{t('downloads.retry')}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {skipped.length ? <Text style={styles.skipped}>{skipped.join(' · ')}</Text> : null}
          {batch.unavailable.length ? (
            <Text style={styles.skipped}>
              {t('downloads.skippedUnavailableList', {
                titles: batch.unavailable.map(titleOf).join(', '),
              })}
            </Text>
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

function IconAction({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [styles.iconAction, pressed && { opacity: 0.6 }]}
    >
      {children}
    </Pressable>
  );
}

const useStyles = createThemedStyles((t) => ({
  dock: {
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    borderRadius: BorderRadius.lg,
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.border,
    overflow: 'hidden',
    ...t.shadow.card,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.sm,
    minHeight: 60,
  },
  leading: { width: 24, alignItems: 'center' },
  text: { flex: 1, gap: 1, paddingLeft: Spacing.xs },
  title: { fontSize: Typography.sm, fontWeight: '700', color: t.colors.textPrimary },
  subtitle: { fontSize: Typography.xs + 1, color: t.colors.textSecondary, fontVariant: ['tabular-nums'] },
  iconAction: { width: TouchTarget, height: TouchTarget, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, paddingTop: Spacing.xs, gap: Spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 40 },
  itemIcon: { width: 24, alignItems: 'center' },
  itemTitle: { fontSize: Typography.sm, fontWeight: '600', color: t.colors.textPrimary },
  itemLabel: { fontSize: Typography.xs + 1, color: t.colors.textMuted, fontVariant: ['tabular-nums'] },
  retry: { paddingHorizontal: Spacing.sm, minHeight: 36, justifyContent: 'center' },
  retryText: { fontSize: Typography.sm, fontWeight: '700', color: t.colors.accent },
  skipped: { fontSize: Typography.xs + 1, color: t.colors.textMuted, lineHeight: 17 },
}));
