// ============================================================
// Settings → Offline listening: the way into Downloads, with what is
// stored right now ("12.4 MB · 8 stories available offline").
// ============================================================

import React from 'react';
import { useRouter } from 'expo-router';
import { ArrowDownToLine, ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme';
import { formatBytes } from '../../i18n/format';
import { useDownloadsStore } from '../../store/downloadsStore';
import { totalStorage } from '../../services/downloads/audioPlan';
import { SettingsItem, SettingsRow, SettingsSection } from './SettingsPanel';

export function DownloadsSettingsSection() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const manifest = useDownloadsStore((s) => s.manifest);
  const supported = useDownloadsStore((s) => s.supported);
  if (!supported) return null;
  const used = totalStorage(manifest);
  const stories = Object.keys(manifest.completedAt).length;
  const description = used > 0
    ? t('downloads.settingsSummary', { size: formatBytes(used), count: stories })
    : t('downloads.settingsEmpty');

  return (
    <SettingsSection title={t('downloads.settingsSection')}>
      <SettingsRow
        onPress={() => router.push('/downloads')}
        accessibilityLabel={`${t('downloads.title')}. ${description}`}
      >
        <SettingsItem
          icon={<ArrowDownToLine size={17} color={colors.accent} />}
          label={t('downloads.title')}
          description={description}
          last
        >
          <ChevronRight size={16} color={colors.textMuted} />
        </SettingsItem>
      </SettingsRow>
    </SettingsSection>
  );
}
