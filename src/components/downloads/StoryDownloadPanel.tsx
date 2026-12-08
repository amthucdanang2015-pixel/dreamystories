// ============================================================
// StoryDownloadPanel — "Listen offline" on Story Detail.
//
// One card that always answers two questions: can I listen without
// internet right now, and what can I do about it?
//   Not downloaded → narration needs internet · [Download]
//   Downloading    → progress bar + % · [Pause] [Cancel]
//   Paused         → % · [Resume] [Cancel]
//   Failed         → what went wrong · [Try again]
//   Downloaded     → ✓ Available offline (size) · [Remove download]
//   No narration   → nothing to download (on-device voices)
//   Incomplete     → some narration missing, can't be saved offline
//   Premium locked → Premium needed to stream or download · [See Premium]
// ============================================================

import React from 'react';
import { Alert, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertCircle, ArrowDownToLine, CircleCheck, CloudOff, Lock, Pause, Play, Trash2, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import type { Story } from '../../types/story';
import { BorderRadius, Spacing, Typography } from '../../constants/theme';
import { createThemedStyles, useTheme } from '../../theme';
import { Button, ProgressBar } from '../ui';
import { formatBytes, formatPercent } from '../../i18n/format';
import { useStoryDownload } from '../../hooks/useStoryDownload';
import { paywallHref } from '../../hooks/usePremiumGate';
import { useDownloadsStore } from '../../store/downloadsStore';
import { cancelDownloads, pauseDownloads, removeDownload } from '../../store/downloadsStore';
import { requestDownload } from '../../store/storagePreflightStore';

export function StoryDownloadPanel({ story }: { story: Story }) {
  const { t } = useTranslation();
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { status, fraction, bytes, supported } = useStoryDownload(story);
  const error = useDownloadsStore((s) => s.jobs[story.id]?.error);
  const ICON = 18;

  if (!supported) {
    // Web: no offline storage; keep the old "needs internet" line.
    if (!story.online) return null;
    return (
      <Row icon={<CloudOff size={ICON} color={colors.textMuted} />} title={t('downloads.onlineTitle')} body={t('downloads.webNote')} />
    );
  }

  const pct = formatPercent(fraction);
  const confirmRemove = () =>
    Alert.alert(t('downloads.removeTitle', { title: story.title.en }), t('downloads.removeMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('downloads.remove'), style: 'destructive', onPress: () => removeDownload(story.id) },
    ]);

  switch (status) {
    case 'unavailable':
      return (
        <Row
          icon={<CloudOff size={ICON} color={colors.textMuted} />}
          title={t('downloads.unavailableTitle')}
          body={t('downloads.unavailableBody')}
        />
      );
    case 'incomplete':
      return (
        <Row
          icon={<CloudOff size={ICON} color={colors.textMuted} />}
          title={t('downloads.incompleteTitle')}
          body={t('downloads.incompleteBody')}
        />
      );
    case 'locked':
      return (
        <Row
          icon={<Lock size={ICON} color={colors.textAccent} />}
          title={t('downloads.lockedTitle')}
          body={t('downloads.lockedBody')}
          actions={
            <Button
              variant="secondary"
              label={t('downloads.seePremium')}
              onPress={() => router.push(paywallHref('premium_story', story.id))}
            />
          }
        />
      );
    case 'notDownloaded':
      return (
        <Row
          icon={<ArrowDownToLine size={ICON} color={colors.accent} />}
          title={t('downloads.onlineTitle')}
          body={t('downloads.notDownloadedBody')}
          actions={
            <Button
              variant="secondary"
              label={t('downloads.download')}
              icon={<ArrowDownToLine size={16} color={colors.accent} />}
              onPress={() => requestDownload({ kind: 'story', story })}
              accessibilityHint={t('downloads.downloadHint')}
            />
          }
        />
      );
    case 'queued':
    case 'downloading':
    case 'paused':
      return (
        <Row
          icon={status === 'paused' ? <Pause size={ICON} color={colors.textMuted} /> : <ArrowDownToLine size={ICON} color={colors.accent} />}
          title={
            status === 'queued'
              ? t('downloads.waitingTitle')
              : status === 'paused'
                ? t('downloads.pausedTitle', { percent: pct })
                : t('downloads.downloadingTitle', { percent: pct })
          }
          body={t('downloads.inProgressBody')}
          progress={fraction}
          actions={
            <>
              {status === 'paused' ? (
                <Button variant="secondary" label={t('downloads.resume')} icon={<Play size={15} color={colors.accent} />} onPress={() => requestDownload({ kind: 'resume' })} />
              ) : (
                <Button variant="secondary" label={t('downloads.pause')} icon={<Pause size={15} color={colors.accent} />} onPress={pauseDownloads} />
              )}
              <Button variant="ghost" label={t('downloads.cancel')} icon={<X size={15} color={colors.accent} />} onPress={() => cancelDownloads(story.id)} />
            </>
          }
        />
      );
    case 'failed':
      return (
        <Row
          icon={<AlertCircle size={ICON} color={colors.error} />}
          title={t('downloads.failedTitle')}
          body={error === 'storage' ? t('downloads.failedStorage') : t('downloads.failedNetwork')}
          progress={fraction}
          tone="error"
          actions={
            <>
              <Button variant="secondary" label={t('downloads.retry')} onPress={() => requestDownload({ kind: 'retry', storyId: story.id })} />
              <Button variant="ghost" label={t('downloads.cancel')} onPress={() => cancelDownloads(story.id)} />
            </>
          }
        />
      );
    case 'downloaded':
      return (
        <Row
          icon={<CircleCheck size={ICON} color={colors.success} />}
          title={t('downloads.availableOffline')}
          body={t('downloads.downloadedBody', { size: formatBytes(bytes) })}
          tone="success"
          actions={
            <Button
              variant="ghost"
              label={t('downloads.removeDownload')}
              icon={<Trash2 size={15} color={colors.accent} />}
              onPress={confirmRemove}
            />
          }
        />
      );
  }
}

function Row({
  icon,
  title,
  body,
  actions,
  progress,
  tone = 'default',
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  actions?: React.ReactNode;
  progress?: number;
  tone?: 'default' | 'success' | 'error';
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View
      style={[styles.card, tone === 'success' && { borderColor: colors.success }, tone === 'error' && { borderColor: colors.error }]}
    >
      {/* Title + explanation are read as one item; progress changes are announced politely. */}
      <View style={styles.head} accessible accessibilityLabel={`${title}. ${body}`} accessibilityLiveRegion="polite">
        <View style={styles.icon}>{icon}</View>
        <View style={styles.text}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>{body}</Text>
        </View>
      </View>
      {progress !== undefined ? (
        <View style={styles.progress}>
          <ProgressBar value={progress} color={tone === 'error' ? colors.error : colors.accent} />
        </View>
      ) : null}
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  card: {
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  head: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  icon: { paddingTop: 1 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: Typography.base, fontWeight: '700', color: t.colors.textPrimary },
  body: { fontSize: Typography.sm, lineHeight: 19, color: t.colors.textSecondary },
  progress: { paddingLeft: 18 + Spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingLeft: 18 + Spacing.sm },
}));
