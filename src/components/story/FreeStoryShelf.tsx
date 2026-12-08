// ============================================================
// FreeStoryShelf — the Library's single free collection.
//
// Every free story (the former "Free" and "Online" shelves) now comes from
// one Cloudinary catalogue. This section owns its header, a short intro
// strip, and the states of an online shelf: loading (skeleton covers), error
// (retry), empty, and "showing the saved copy" when a refresh failed.
// ============================================================

import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, Text, View } from 'react-native';
import { BookOpen, CloudOff, Headphones, RefreshCw, Sparkles } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { BorderRadius, Spacing, Typography } from '../../constants/theme';
import { createThemedStyles, useTheme } from '../../theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { Button, SectionHeader, type SectionCollapse } from '../ui';
import type { FreeStoriesStatus } from '../../store/freeStoriesStore';
import { SHELF_NOTE_ICON, ShelfNote } from './ShelfNote';

const COVER_RATIO = 1.34;

export function FreeStoryShelf({
  count,
  status,
  refreshing,
  stale,
  catalogEmpty,
  onRetry,
  collapse,
  collapsed,
  cardWidth,
  columns,
  gap,
  children,
}: {
  /** Free stories visible with the current filters. */
  count: number;
  status: FreeStoriesStatus;
  refreshing: boolean;
  /** Showing the device copy because a refresh failed. */
  stale: boolean;
  /** The catalogue loaded but holds no stories. */
  catalogEmpty: boolean;
  onRetry: () => void;
  collapse?: SectionCollapse;
  collapsed: boolean;
  cardWidth: number;
  columns: number;
  gap: number;
  /** The story grid (rendered by the Library so cards match other shelves). */
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const styles = useStyles();
  const { colors } = useTheme();
  const { gutter } = useResponsiveLayout();
  const loading = status === 'idle' || status === 'loading';
  const failed = status === 'error';

  const title = t('library.freeShelfTitle');
  const eyebrow = loading
    ? t('library.freeShelfLoadingEyebrow')
    : failed || catalogEmpty
      ? t('library.freeShelfEyebrowPlain')
      : t('library.freeShelfEyebrow', { count });

  return (
    <View style={styles.section}>
      <SectionHeader eyebrow={eyebrow} title={title} collapse={loading || failed ? undefined : collapse} />

      {collapsed && !loading && !failed ? null : (
        <>
          {/* The one thing to know: reading works offline, only the audio streams.
              Shown once stories are on screen (the loading/error states say the rest). */}
          {!loading && !failed && !catalogEmpty ? (
            <ShelfNote
              accessibilityLabel={t('library.freeShelfNoteA11y')}
              items={[
                {
                  icon: <BookOpen {...SHELF_NOTE_ICON} color={colors.accent} />,
                  label: t('library.freeShelfNoteRead'),
                },
                {
                  icon: <Headphones {...SHELF_NOTE_ICON} color={colors.textMuted} />,
                  label: t('library.freeShelfNoteAudio'),
                },
              ]}
            />
          ) : null}

          {stale && !loading ? (
            <Pressable
              onPress={onRetry}
              disabled={refreshing}
              accessibilityRole="button"
              accessibilityLabel={t('library.freeShelfStaleA11y')}
              style={({ pressed }) => [styles.stale, { marginHorizontal: gutter }, pressed && { opacity: 0.7 }]}
            >
              {refreshing ? (
                <ActivityIndicator size="small" color={colors.textMuted} />
              ) : (
                <RefreshCw size={13} color={colors.textMuted} strokeWidth={2.2} />
              )}
              <Text style={styles.staleText}>{t('library.freeShelfStale')}</Text>
            </Pressable>
          ) : null}

          {loading ? (
            <SkeletonGrid cardWidth={cardWidth} columns={columns} gap={gap} />
          ) : failed ? (
            <ShelfMessage
              icon={<CloudOff size={26} color={colors.textMuted} strokeWidth={1.8} />}
              title={t('library.freeShelfErrorTitle')}
              message={t('library.freeShelfErrorMessage')}
              actionLabel={t('online.retry')}
              busy={refreshing}
              onAction={onRetry}
            />
          ) : catalogEmpty ? (
            <ShelfMessage
              icon={<Sparkles size={26} color={colors.textMuted} strokeWidth={1.8} />}
              title={t('library.freeShelfEmptyTitle')}
              message={t('library.freeShelfEmptyMessage')}
              actionLabel={t('online.retry')}
              busy={refreshing}
              onAction={onRetry}
            />
          ) : (
            children
          )}
        </>
      )}
    </View>
  );
}

/** Placeholder covers in the shelf's own grid, gently pulsing. */
function SkeletonGrid({ cardWidth, columns, gap }: { cardWidth: number; columns: number; gap: number }) {
  const { t } = useTranslation();
  const styles = useStyles();
  const { gutter } = useResponsiveLayout();
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const n = Math.max(2, columns * 2);
  return (
    <View
      style={[styles.grid, { gap, paddingHorizontal: gutter }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('library.freeShelfLoadingA11y')}
    >
      {Array.from({ length: n }, (_, i) => (
        <Animated.View key={i} style={{ width: cardWidth, opacity: pulse }}>
          <View style={[styles.skelCover, { height: Math.round(cardWidth * COVER_RATIO) }]} />
          <View style={[styles.skelLine, { width: '45%', marginTop: Spacing.sm + 2 }]} />
          <View style={[styles.skelLine, styles.skelTitle, { width: '88%' }]} />
          <View style={[styles.skelLine, { width: '62%' }]} />
        </Animated.View>
      ))}
    </View>
  );
}

function ShelfMessage({
  icon,
  title,
  message,
  actionLabel,
  busy,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  message: string;
  actionLabel: string;
  busy: boolean;
  onAction: () => void;
}) {
  const styles = useStyles();
  const { type } = useTheme();
  const { gutter } = useResponsiveLayout();
  return (
    <View style={[styles.message, { marginHorizontal: gutter }]} accessibilityLiveRegion="polite">
      {icon}
      <Text style={[type.heading, styles.messageTitle]}>{title}</Text>
      <Text style={styles.messageText}>{message}</Text>
      <Button label={actionLabel} variant="secondary" onPress={onAction} loading={busy} disabled={busy} />
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  section: { marginBottom: Spacing.lg + 4 },
  stale: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.xs + 2,
    minHeight: 32,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.md,
  },
  staleText: { fontSize: Typography.xs, fontWeight: '600', color: t.colors.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.lg },
  skelCover: { borderRadius: BorderRadius.lg, backgroundColor: t.colors.surfaceMuted },
  skelLine: { height: 10, borderRadius: 5, marginTop: 7, backgroundColor: t.colors.surfaceMuted },
  skelTitle: { height: 14, borderRadius: 7, marginTop: 9 },
  message: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  messageTitle: { textAlign: 'center', marginTop: Spacing.xs },
  messageText: {
    maxWidth: 420,
    textAlign: 'center',
    fontSize: Typography.base,
    lineHeight: 22,
    color: t.colors.textSecondary,
    marginBottom: Spacing.xs,
  },
}));
