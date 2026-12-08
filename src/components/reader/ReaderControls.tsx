// ============================================================
// ReaderControls — the narration dock under the book.
// Phones: one slim row — previous at the left edge, next at the right,
// and in the middle replay · play · "4 / 7" with the narration language
// and a thin progress line.
//
// Tablets (columnWidth set): a floating dock as wide as the page,
// with the track on top and one row underneath — page and narrator
// state on the left, previous · play · next centred, replay page and
// language on the right.
// ============================================================

import React, { useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Animated } from 'react-native';
import { Play, Pause, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BorderRadius, Spacing, Typography, ReaderTheme } from '../../constants/theme';
import { PlaybackStatus } from '../../store/playbackStore';
import { PageTrack } from '../ui/ProgressBar';

interface ReaderControlsProps {
  status: PlaybackStatus;
  currentPageIndex: number;
  totalPages: number;
  /** Active Reading Appearance (Paper · Moonlight). */
  readerTheme: ReaderTheme;
  /** Language the narrator is reading (or will read) right now. */
  narrationLanguage?: 'en' | 'vi';
  /** Tablets: width of the reading column the dock lines up with. Omit on phones. */
  columnWidth?: number;
  onPlay: () => void;
  onPause: () => void;
  onReplay: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export const ReaderControls: React.FC<ReaderControlsProps> = ({
  status,
  currentPageIndex,
  totalPages,
  readerTheme: t,
  narrationLanguage = 'en',
  columnWidth,
  onPlay,
  onPause,
  onReplay,
  onPrevPage,
  onNextPage,
}) => {
  const insets = useSafeAreaInsets();
  // `t` is the reader theme here, so the translator is `tr`.
  const { t: tr } = useTranslation();
  const languageName = tr(`narrationLanguages.${narrationLanguage}`);
  const isPlaying = status === 'playing' || status === 'loading';
  const atStart = currentPageIndex === 0;
  const atEnd = currentPageIndex >= totalPages - 1;

  const statusText =
    status === 'loading'
      ? tr('controls.statusLoading')
      : status === 'playing'
        ? tr('controls.statusPlaying', { language: languageName })
        : status === 'paused'
          ? tr('controls.statusPaused')
          : status === 'finished'
            ? tr('controls.statusFinished')
            : tr('controls.statusIdle');

  const tablet = typeof columnWidth === 'number' && columnWidth > 0;
  // Larger buttons when the dock has room; narrow tablet windows keep the 48 pt phone size.
  const roomy = tablet && columnWidth! >= 640;
  const btn = roomy ? styles.navBtnLarge : tablet ? null : styles.navBtnCompact;

  const pageText = (
    <Text style={[styles.pageText, tablet && styles.pageTextLarge, { color: t.textSecondary }]}>
      {currentPageIndex + 1} / {totalPages}
    </Text>
  );
  const narrState = (
    <View style={[styles.narrState, tablet && styles.narrStateLeft]} accessibilityLiveRegion="polite">
      {status === 'playing' ? <PulseDot color={t.highlightBar} /> : null}
      <Text style={[styles.narrText, tablet && styles.narrTextLeft, { color: t.textMuted }]}>{statusText}</Text>
    </View>
  );
  const replay = (
    <RoundButton t={t} onPress={onReplay} label={tr('controls.replayPage')} style={btn}>
      <RotateCcw size={tablet ? 20 : 18} color={t.textSecondary} strokeWidth={2} />
    </RoundButton>
  );
  const prevButton = (
    <RoundButton t={t} onPress={onPrevPage} label={tr('controls.previousPage')} disabled={atStart} style={btn}>
      <ChevronLeft size={tablet ? 26 : 22} color={atStart ? t.disabled : t.text} strokeWidth={2} />
    </RoundButton>
  );
  const playButton = (
    <Pressable
      style={({ pressed }) => [
        styles.playBtn,
        roomy && styles.playBtnLarge,
        !tablet && styles.playBtnCompact,
        { backgroundColor: t.primary },
        pressed && styles.pressed,
      ]}
      onPress={isPlaying ? onPause : onPlay}
      accessibilityRole="button"
      accessibilityLabel={
        isPlaying ? tr('controls.pause') : status === 'finished' ? tr('controls.readAgain') : tr('controls.play')
      }
    >
      {isPlaying ? (
        <Pause size={tablet ? 24 : 18} color={t.onPrimary} fill={t.onPrimary} />
      ) : (
        <Play size={tablet ? 24 : 18} color={t.onPrimary} fill={t.onPrimary} style={{ marginLeft: 2 }} />
      )}
    </Pressable>
  );
  const nextButton = (
    <RoundButton t={t} onPress={onNextPage} label={tr('controls.nextPage')} disabled={atEnd} style={btn}>
      <ChevronRight size={tablet ? 26 : 22} color={atEnd ? t.disabled : t.text} strokeWidth={2} />
    </RoundButton>
  );
  // Tablet transport keeps the play control between symmetric page arrows.
  const transport = <>{prevButton}{playButton}{nextButton}</>;
  const langBadge = (
    <View
      style={[styles.langBadge, btn, { borderColor: t.border }]}
      accessible
      accessibilityLabel={tr('controls.narrationLanguage', { language: languageName })}
    >
      <Text
        style={[styles.langText, { color: narrationLanguage === 'vi' ? t.vi : t.textSecondary }]}
        maxFontSizeMultiplier={1.4}
      >
        {narrationLanguage.toUpperCase()}
      </Text>
    </View>
  );

  if (tablet) {
    return (
      <View
        style={[
          styles.dock,
          {
            width: columnWidth,
            backgroundColor: t.controlBg,
            borderColor: t.border,
            marginBottom: Math.max(insets.bottom, Spacing.md),
          },
          t.name === 'paper' ? styles.daylift : null,
        ]}
      >
        <PageTrack total={totalPages} current={currentPageIndex} active={t.highlightBar} inactive={t.dotInactive} />
        <View style={styles.dockRow}>
          <View style={styles.dockSide}>
            {pageText}
            {narrState}
          </View>
          <View style={[styles.dockTransport, !roomy && styles.dockTransportTight]}>{transport}</View>
          <View style={[styles.dockSide, styles.dockSideEnd]}>
            {replay}
            {langBadge}
          </View>
        </View>
      </View>
    );
  }

  // Phone: one slim row. Page arrows sit at the edges (the same place a thumb
  // turns a page); the middle holds replay · play and where you are in the book.
  const progress = totalPages > 1 ? (currentPageIndex + 1) / totalPages : 1;
  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: t.controlBg,
          borderColor: t.border,
          paddingBottom: Math.max(insets.bottom, Spacing.sm),
        },
        t.name === 'paper' ? styles.daylift : null,
      ]}
    >
      <View style={styles.controls}>
        <RoundButton t={t} onPress={onPrevPage} label={tr('controls.previousPage')} disabled={atStart} style={styles.edgeBtn}>
          <ChevronLeft size={24} color={atStart ? t.disabled : t.text} strokeWidth={2.2} />
        </RoundButton>

        <View style={styles.center}>
          <RoundButton t={t} onPress={onReplay} label={tr('controls.replayPage')} style={styles.ghostBtn}>
            <RotateCcw size={17} color={t.textSecondary} strokeWidth={2.2} />
          </RoundButton>
          {playButton}
          <View style={styles.pageBlock}>
            <View style={styles.pageLine}>
              {pageText}
              <Text
                style={[styles.langChip, { color: narrationLanguage === 'vi' ? t.vi : t.textSecondary, borderColor: t.border }]}
                accessibilityLabel={tr('controls.narrationLanguage', { language: languageName })}
                maxFontSizeMultiplier={1.3}
              >
                {narrationLanguage.toUpperCase()}
              </Text>
            </View>
            <View style={[styles.miniTrack, { backgroundColor: t.dotInactive }]}>
              <View style={[styles.miniFill, { width: `${progress * 100}%`, backgroundColor: t.highlightBar }]} />
            </View>
          </View>
        </View>

        <RoundButton t={t} onPress={onNextPage} label={tr('controls.nextPage')} disabled={atEnd} style={styles.edgeBtn}>
          <ChevronRight size={24} color={atEnd ? t.disabled : t.text} strokeWidth={2.2} />
        </RoundButton>
      </View>
    </View>
  );
};

function RoundButton({
  t,
  onPress,
  label,
  disabled,
  style,
  children,
}: {
  t: ReaderTheme;
  onPress: () => void;
  label: string;
  disabled?: boolean;
  style?: object | null;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.navBtn, style, { borderColor: t.border }, pressed && !disabled && styles.pressed]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      {children}
    </Pressable>
  );
}

function PulseDot({ color }: { color: string }) {
  const v = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={[styles.dot, { backgroundColor: color, opacity: v }]} />;
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 6,
    paddingHorizontal: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: BorderRadius.xxl,
    borderTopRightRadius: BorderRadius.xxl,
  },
  // Tablet dock: floats above the safe area, as wide as the page above it.
  dock: {
    alignSelf: 'center',
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.xxl,
  },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  // Equal flex on both sides keeps the transport on the page's centre line.
  dockSide: { flex: 1, minWidth: 0, gap: 2 },
  dockSideEnd: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: Spacing.sm + 4 },
  dockTransport: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  // Narrow split views: leave room for the page and narrator state beside the buttons.
  dockTransportTight: { gap: Spacing.sm },
  daylift: {
    shadowColor: '#2A2214',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 8,
  },
  // On tablets the page count and narration state stay near the buttons, not at the screen edges.
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  pageText: { fontFamily: Typography.serif, fontSize: Typography.sm, fontWeight: '700' },
  pageTextLarge: { fontSize: Typography.base },
  compactPlayPage: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  narrState: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  narrText: { fontSize: Typography.xs, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  narrStateLeft: { alignSelf: 'flex-start' },
  narrTextLeft: { textAlign: 'left', fontSize: Typography.sm },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  center: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // Arrows and replay are quiet (no outline); play is the one solid control.
  edgeBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 0 },
  ghostBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 0 },
  pageBlock: { minWidth: 64, gap: 5 },
  pageLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  langChip: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    borderRadius: 6,
    overflow: 'hidden',
  },
  miniTrack: { height: 3, borderRadius: 1.5, overflow: 'hidden', width: '100%' },
  miniFill: { height: 3, borderRadius: 1.5 },
  navBtnCompact: { width: 36, height: 36, borderRadius: 18 },
  navBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnLarge: { width: 54, height: 54, borderRadius: 27 },
  playBtnLarge: { width: 60, height: 60, borderRadius: 30 },
  playBtnCompact: { width: 40, height: 40, borderRadius: 20, shadowOpacity: 0, elevation: 0 },
  playBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 5,
  },
  langBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
});
