// ============================================================
// StorageCheckModal — shown only when a download needs a decision:
//
//   Not enough space   nothing is downloaded; numbers (size · free ·
//                      still needed), how to free space, and for
//                      "Download all" the stories that fit right now.
//   Space running low  the download fits but < 1 GB would be left;
//                      numbers (size · free now · free after), Download /
//                      Not now. Shown once per session.
//
// Rendered once in the root layout; driven by storagePreflightStore.
// ============================================================

import React from 'react';
import { Modal, Platform, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle, HardDrive } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { BorderRadius, Spacing, Typography } from '../../constants/theme';
import { createThemedStyles, useTheme } from '../../theme';
import { Button } from '../ui';
import { formatBytes } from '../../i18n/format';
import { downloadWhatFits, useStoragePreflight } from '../../store/storagePreflightStore';
import { useDownloadsStore } from '../../store/downloadsStore';

export function StorageCheckModal() {
  const { t } = useTranslation();
  const styles = useStyles();
  const { colors, type } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const check = useStoragePreflight((s) => s.check);
  const dismiss = useStoragePreflight((s) => s.dismiss);
  const hasDownloads = useDownloadsStore((s) => Object.keys(s.manifest.clips).length > 0);
  if (!check) return null;

  const insufficient = check.verdict === 'insufficient';
  const approx = check.estimate.estimatedClips > 0;
  const size = formatBytes(check.estimate.bytes);
  const sizeLabel = approx ? t('storage.approx', { size }) : size;

  const title = insufficient
    ? check.batch
      ? t('storage.noSpaceTitleAll')
      : t('storage.noSpaceTitleOne')
    : t('storage.lowTitle');
  const body = insufficient
    ? check.batch
      ? t('storage.noSpaceBodyAll')
      : t('storage.noSpaceBodyOne', { title: check.storyTitle ?? '' })
    : check.batch
      ? t('storage.lowBodyAll')
      : t('storage.lowBodyOne', { title: check.storyTitle ?? '' });

  const rows: Array<[string, string, boolean?]> = insufficient
    ? [
        [check.batch ? t('storage.rowSizeAll') : t('storage.rowSizeOne'), sizeLabel],
        [t('storage.rowFree'), formatBytes(check.free)],
        [t('storage.rowShortfall'), formatBytes(check.shortfall ?? 0), true],
      ]
    : [
        [check.batch ? t('storage.rowSizeAll') : t('storage.rowSizeOne'), sizeLabel],
        [t('storage.rowFreeNow'), formatBytes(check.free)],
        [t('storage.rowFreeAfter'), formatBytes(check.freeAfter ?? 0), true],
      ];

  const manage = () => {
    dismiss();
    router.push('/downloads');
  };
  const proceed = () => {
    const run = check.proceed;
    dismiss();
    run();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss} statusBarTranslucent>
      <View style={styles.scrim}>
        <ScrollView
          contentContainerStyle={[styles.scrimContent, { paddingTop: insets.top + Spacing.md, paddingBottom: insets.bottom + Spacing.md }]}
          bounces={false}
        >
          <View style={styles.card} accessibilityViewIsModal>
            <View style={[styles.badge, { backgroundColor: insufficient ? colors.surfaceSunken : colors.goldHalo }]}>
              {insufficient ? (
                <HardDrive size={26} color={colors.error} strokeWidth={2} />
              ) : (
                <AlertTriangle size={26} color={colors.warning} strokeWidth={2} />
              )}
            </View>
            <Text style={[type.heading, styles.title]} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.body}>{body}</Text>

            {/* The numbers, easy to scan; read as one sentence by screen readers. */}
            <View style={styles.table} accessible accessibilityLabel={rows.map(([k, v]) => `${k}: ${v}`).join('. ')}>
              {rows.map(([k, v, strong]) => (
                <View key={k} style={styles.row}>
                  <Text style={styles.rowLabel}>{k}</Text>
                  <Text style={[styles.rowValue, strong && { color: insufficient ? colors.error : colors.warning }]}>{v}</Text>
                </View>
              ))}
            </View>

            {insufficient ? (
              <Text style={styles.hint}>
                {Platform.OS === 'ios' ? t('storage.freeUpHintIos') : t('storage.freeUpHintAndroid')}
              </Text>
            ) : null}

            <View style={styles.actions}>
              {insufficient ? (
                <>
                  {check.fit ? (
                    <Button
                      label={t('storage.downloadFits', { count: check.fit.stories.length, size: formatBytes(check.fit.bytes) })}
                      onPress={downloadWhatFits}
                      accessibilityHint={t('storage.downloadFitsHint')}
                    />
                  ) : null}
                  {hasDownloads ? (
                    <Button
                      variant={check.fit ? 'secondary' : 'primary'}
                      label={t('storage.manageDownloads')}
                      onPress={manage}
                    />
                  ) : null}
                  <Button variant="ghost" label={check.fit || hasDownloads ? t('common.cancel') : t('storage.ok')} onPress={dismiss} />
                </>
              ) : (
                <>
                  <Button label={t('storage.downloadAnyway', { size })} onPress={proceed} />
                  <Button variant="ghost" label={t('storage.notNow')} onPress={dismiss} />
                </>
              )}
            </View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((t) => ({
  scrim: { flex: 1, backgroundColor: t.colors.scrim },
  scrimContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: t.colors.surface,
    borderRadius: BorderRadius.xxl,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
    alignItems: 'center',
  },
  badge: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.sm },
  title: { textAlign: 'center' },
  body: { fontSize: Typography.base, lineHeight: 22, color: t.colors.textSecondary, textAlign: 'center', marginTop: Spacing.xs },
  table: {
    alignSelf: 'stretch',
    marginTop: Spacing.md,
    borderRadius: BorderRadius.lg,
    backgroundColor: t.colors.surfaceSunken,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: 6,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.sm },
  rowLabel: { flexShrink: 1, fontSize: Typography.sm, color: t.colors.textSecondary },
  rowValue: { fontSize: Typography.base, fontWeight: '700', color: t.colors.textPrimary, fontVariant: ['tabular-nums'] },
  hint: { fontSize: Typography.sm, lineHeight: 19, color: t.colors.textMuted, textAlign: 'center', marginTop: Spacing.md },
  actions: { alignSelf: 'stretch', marginTop: Spacing.md, gap: Spacing.xs },
}));
