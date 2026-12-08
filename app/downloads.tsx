// ============================================================
// Downloads — offline narration on this device.
//
// Storage used (and free on the device), every story with downloaded
// narration (complete or partial), per-story Remove, and Remove all.
// In-progress downloads show here too, with the shared bottom surface.
// ============================================================

import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, CircleCheck, CloudOff, HardDrive, Trash2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { BorderRadius, Layout, Spacing, TouchTarget, Typography } from '../src/constants/theme';
import { createThemedStyles, useTheme } from '../src/theme';
import { Button, EmptyState, IconButton, PaperBackdrop, ProgressBar } from '../src/components/ui';
import { StoryIllustration } from '../src/components/illustrations/StoryIllustration';
import { DownloadDock } from '../src/components/downloads/DownloadDock';
import { useResponsiveLayout } from '../src/hooks/useResponsiveLayout';
import { formatBytes, formatPercent } from '../src/i18n/format';
import { getStoryById, getStoryPalette } from '../src/data/stories';
import { useFreeStoriesStore } from '../src/store/freeStoriesStore';
import { usePreferencesStore } from '../src/store/preferencesStore';
import { removeAllDownloads, removeDownload, storyPlan, useDownloadsStore } from '../src/store/downloadsStore';
import { storageByStory, storyOfflineState, totalStorage } from '../src/services/downloads/audioPlan';
import { getFreeSpace } from '../src/services/downloads/deviceSpace';

export default function DownloadsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const styles = useStyles();
  const { colors, type } = useTheme();
  const { gutter } = useResponsiveLayout();
  const manifest = useDownloadsStore((s) => s.manifest);
  const englishVoice = usePreferencesStore((p) => p.prefs.englishVoice);
  const supported = useDownloadsStore((s) => s.supported);
  useFreeStoriesStore((s) => s.stories); // titles of free stories

  const rows = useMemo(() => {
    const per = storageByStory(manifest);
    return Object.entries(per)
      .map(([id, { bytes }]) => {
        const story = getStoryById(id);
        const state = story ? storyOfflineState(storyPlan(story, manifest), manifest) : null;
        return { id, story, bytes, complete: !!state?.complete, fraction: state && state.total ? state.done / state.total : 0 };
      })
      .sort((a, b) => (manifest.completedAt[b.id] ?? 0) - (manifest.completedAt[a.id] ?? 0));
  }, [manifest, englishVoice]);

  const used = totalStorage(manifest);
  const offlineCount = rows.filter((r) => r.complete).length;
  // Same figure the download check uses (includes space iOS can purge).
  const [free, setFree] = useState<number | null>(null);
  useEffect(() => {
    getFreeSpace().then(setFree);
  }, [used]);

  const confirmRemove = (id: string, title: string) =>
    Alert.alert(t('downloads.removeTitle', { title }), t('downloads.removeMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('downloads.remove'), style: 'destructive', onPress: () => removeDownload(id) },
    ]);
  const confirmRemoveAll = () =>
    Alert.alert(t('downloads.removeAllTitle'), t('downloads.removeAllMessage', { size: formatBytes(used) }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('downloads.removeAll'), style: 'destructive', onPress: () => removeAllDownloads() },
    ]);

  return (
    <View style={styles.screen}>
      <PaperBackdrop />
      <View style={[styles.header, { paddingTop: insets.top + Spacing.xs, paddingHorizontal: Math.max(Spacing.md, gutter - 4) }]}>
        <IconButton onPress={() => router.back()} accessibilityLabel={t('common.back')} variant="outline">
          <ChevronLeft size={20} color={colors.textPrimary} strokeWidth={2.2} />
        </IconButton>
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingHorizontal: gutter, paddingBottom: insets.bottom + 120 }]}>
        <Text style={[type.eyebrow, styles.eyebrow]}>{t('downloads.eyebrow')}</Text>
        <Text style={type.title} accessibilityRole="header">
          {t('downloads.title')}
        </Text>
        <Text style={styles.intro}>{t('downloads.intro')}</Text>

        {!supported ? (
          <EmptyState title={t('downloads.unsupportedTitle')} message={t('downloads.webNote')} />
        ) : (
          <>
            <View
              style={styles.storage}
              accessible
              accessibilityLabel={[
                t('downloads.storageUsed', { size: formatBytes(used) }),
                t('downloads.storageStories', { count: offlineCount }),
                free ? t('downloads.storageFree', { size: formatBytes(free) }) : null,
              ]
                .filter(Boolean)
                .join('. ')}
            >
              <HardDrive size={22} color={colors.accent} />
              <View style={styles.storageText}>
                <Text style={styles.storageMain}>{t('downloads.storageUsed', { size: formatBytes(used) })}</Text>
                <Text style={styles.storageSub}>
                  {[t('downloads.storageStories', { count: offlineCount }), free ? t('downloads.storageFree', { size: formatBytes(free) }) : null]
                    .filter(Boolean)
                    .join(t('common.listSeparator'))}
                </Text>
              </View>
            </View>

            {rows.length === 0 ? (
              <EmptyState
                title={t('downloads.emptyTitle')}
                message={t('downloads.emptyMessage')}
                action={<Button variant="secondary" label={t('downloads.browseLibrary')} onPress={() => router.replace('/library')} />}
              />
            ) : (
              <View style={styles.list}>
                {rows.map((r) => {
                  const title = r.story?.title.en ?? r.id;
                  const status = r.complete
                    ? t('downloads.availableOffline')
                    : t('downloads.partial', { percent: formatPercent(r.fraction) });
                  const palette = getStoryPalette(r.story);
                  return (
                    <View key={r.id} style={styles.row}>
                      <Pressable
                        style={styles.rowMain}
                        onPress={() => r.story && router.push(`/story/${r.id}`)}
                        accessibilityRole="button"
                        accessibilityLabel={`${title}. ${status}. ${formatBytes(r.bytes)}`}
                      >
                        <View style={[styles.thumb, { backgroundColor: palette.sky }]}>
                          {r.story ? <StoryIllustration pageKey={r.story.coverImage} width={48} height={64} /> : null}
                        </View>
                        <View style={styles.rowText}>
                          <Text style={styles.rowTitle} numberOfLines={2}>
                            {title}
                          </Text>
                          <View style={styles.rowStatus}>
                            {r.complete ? (
                              <CircleCheck size={13} color={colors.success} strokeWidth={2.4} />
                            ) : (
                              <CloudOff size={13} color={colors.textMuted} strokeWidth={2.4} />
                            )}
                            <Text style={[styles.rowSub, r.complete && { color: colors.success }]}>{status}</Text>
                            <Text style={styles.rowSub}>{`· ${formatBytes(r.bytes)}`}</Text>
                          </View>
                          {!r.complete ? <ProgressBar value={r.fraction} height={3} /> : null}
                        </View>
                      </Pressable>
                      <Pressable
                        onPress={() => confirmRemove(r.id, title)}
                        accessibilityRole="button"
                        accessibilityLabel={t('downloads.removeA11y', { title })}
                        style={({ pressed }) => [styles.remove, pressed && { opacity: 0.6 }]}
                      >
                        <Trash2 size={18} color={colors.textMuted} />
                      </Pressable>
                    </View>
                  );
                })}
                <Button
                  variant="ghost"
                  label={t('downloads.removeAll')}
                  icon={<Trash2 size={15} color={colors.error} />}
                  textColor={colors.error}
                  onPress={confirmRemoveAll}
                  style={styles.removeAll}
                />
              </View>
            )}
          </>
        )}
      </ScrollView>
      <DownloadDock style={[styles.dock, { bottom: insets.bottom + Spacing.sm }]} />
    </View>
  );
}

const useStyles = createThemedStyles((t) => ({
  screen: { flex: 1, backgroundColor: t.colors.background },
  header: { flexDirection: 'row', justifyContent: 'flex-start' },
  body: { width: '100%', maxWidth: Layout.maxWidth.form, alignSelf: 'center' },
  eyebrow: { color: t.colors.textAccent, marginBottom: 6, marginTop: Spacing.sm },
  intro: { ...t.type.body, marginTop: Spacing.xs, marginBottom: Spacing.lg },
  storage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    backgroundColor: t.colors.surfaceSunken,
    marginBottom: Spacing.lg,
  },
  storageText: { flex: 1, gap: 2 },
  storageMain: { fontSize: Typography.base, fontWeight: '700', color: t.colors.textPrimary },
  storageSub: { fontSize: Typography.sm, color: t.colors.textSecondary },
  list: { gap: Spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: t.colors.border,
    backgroundColor: t.colors.surface,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.sm },
  thumb: { width: 48, height: 64, borderRadius: BorderRadius.sm, overflow: 'hidden' },
  rowText: { flex: 1, gap: 4 },
  rowTitle: { fontSize: Typography.base, fontWeight: '600', color: t.colors.textPrimary },
  rowStatus: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  rowSub: { fontSize: Typography.xs + 1, color: t.colors.textMuted, fontWeight: '600' },
  remove: { width: TouchTarget + 4, height: TouchTarget + 4, alignItems: 'center', justifyContent: 'center' },
  removeAll: { alignSelf: 'center', marginTop: Spacing.md },
  dock: { position: 'absolute', left: 0, right: 0 },
}));
