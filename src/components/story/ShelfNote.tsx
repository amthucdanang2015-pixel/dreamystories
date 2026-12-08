// ============================================================
// ShelfNote — one quiet line of facts under a Library section header,
// e.g. "📖 Read offline · 🎧 Audio needs internet". Icons carry the meaning
// at a glance; the whole line is read as a single sentence by screen readers.
// ============================================================

import React from 'react';
import { Text, View } from 'react-native';
import { Spacing, Typography } from '../../constants/theme';
import { createThemedStyles } from '../../theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

export interface ShelfNoteItem {
  icon: React.ReactNode;
  label: string;
}

export function ShelfNote({ items, accessibilityLabel }: { items: ShelfNoteItem[]; accessibilityLabel: string }) {
  const styles = useStyles();
  const { gutter } = useResponsiveLayout();
  return (
    <View style={[styles.row, { paddingHorizontal: gutter }]} accessible accessibilityLabel={accessibilityLabel}>
      {items.map((item, i) => (
        <React.Fragment key={item.label}>
          {i > 0 ? <Text style={styles.dot}>·</Text> : null}
          <View style={styles.item}>
            {item.icon}
            <Text style={styles.label}>{item.label}</Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

/** Icon size and stroke that sit on the note's x-height. */
export const SHELF_NOTE_ICON = { size: 13, strokeWidth: 2.2 } as const;

const useStyles = createThemedStyles((t) => ({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: Spacing.xs + 2,
    rowGap: 2,
    // Sits close under the header: it belongs to it, not to the grid.
    marginTop: -(Spacing.xs + 2),
    marginBottom: Spacing.md,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  label: { fontSize: Typography.xs + 1, fontWeight: '600', color: t.colors.textSecondary },
  dot: { fontSize: Typography.xs + 1, fontWeight: '700', color: t.colors.textMuted },
}));
