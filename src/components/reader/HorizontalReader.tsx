// ============================================================
// HorizontalReader — the book layout, with a real page turn.
//
// Swipe right-to-left to turn forward, left-to-right to turn back. The page
// folds along a slanted line that follows the finger: the part past the fold
// lifts over (its back shows the page mirrored through the paper), the next
// page shows underneath, and shading on both sides of the crease makes the
// sheet look curved rather than a flat card sliding away.
//
// Buttons and auto-turn animate the same turn. Only swipes call onPageChange.
// ============================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, StyleSheet, LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { StoryPage as StoryPageType, ReadingMode } from '../../types/story';
import { StoryPageView } from './StoryPage';
import { BorderRadius, Spacing, ReaderTheme } from '../../constants/theme';
import { WordDefinition } from '../../data/vocabulary';

interface HorizontalReaderProps {
  pages: StoryPageType[];
  currentPageIndex: number;
  activeSentenceIndex: number;
  activeBilingualPhase: 'en' | 'vi';
  readingMode: ReadingMode;
  /** Active Reading Appearance (Paper · Moonlight). */
  readerTheme: ReaderTheme;
  isLearningMode?: boolean;
  /** Narration is speaking (drives the "reading aloud" indicator). */
  isNarrating?: boolean;
  /** Widest the page may be (the screen's reading column). */
  maxPageWidth?: number;
  /** Side margin between the window edge and the page. */
  margin?: number;
  /** Called only for pages the reader swiped to (not programmatic turns). */
  onPageChange: (index: number) => void;
  onWordSelect?: (definition: WordDefinition) => void;
  onReplaySentence?: (sentenceIndex: number, phase: 'en' | 'vi') => void;
}

const MAX_PAGE_WIDTH = 980;
/** Finger travel (as a share of the page width) for a full turn. */
const DRAG_SPAN = 0.85;
/** Most the fold leans from vertical, when the page is grabbed at its top or bottom edge. */
const MAX_TILT = 22;
/** Lean for button / auto turns: a corner lift from the lower half, like a hand turning it. */
const AUTO_TILT = 12;
/** Where the fold ends, past the spine, so a tilted fold clears the page completely. */
const OVERSHOOT = 0.08;
/** Width of the darkening along the flap's free edge. */
const EDGE = 22;

type TurnDir = 'next' | 'prev';
type Turn = { dir: TurnDir; from: number; byUser: boolean };

export const HorizontalReader: React.FC<HorizontalReaderProps> = ({
  pages,
  currentPageIndex,
  activeSentenceIndex,
  activeBilingualPhase,
  readingMode,
  readerTheme,
  isLearningMode = false,
  isNarrating = false,
  maxPageWidth = MAX_PAGE_WIDTH,
  margin = Spacing.md,
  onPageChange,
  onWordSelect,
  onReplaySentence,
}) => {
  // Size pages from the space actually available between header and controls.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    // A hidden screen (e.g. behind the settings sheet) reports 0x0: keep the last real size.
    if (width <= 0 || height <= 0) return;
    setSize((prev) =>
      prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
        ? prev
        : { width, height }
    );
  }, []);

  const pageWidth = Math.max(0, Math.min((size?.width ?? 0) - margin * 2, maxPageWidth));
  const pageHeight = Math.max(0, (size?.height ?? 0) - Spacing.sm * 3);

  // The page on the table (what the reader sees when no turn is running).
  const [shownIndex, setShownIndex] = useState(currentPageIndex);
  const shownRef = useRef(currentPageIndex);
  const [turn, setTurn] = useState<Turn | null>(null);
  const turnRef = useRef<Turn | null>(null);
  /** A swipe moved the page; wait for the parent to catch up before reconciling. */
  const awaitingParent = useRef<number | null>(null);

  // 0 = flat on the right, 1 = fully turned to the left.
  const progress = useSharedValue(0);
  const tilt = useSharedValue(0);
  /** 1 forward drag, -1 backward drag, 0 none / not allowed. */
  const dragMode = useSharedValue(0);
  const busy = useSharedValue(0);
  const shownSV = useSharedValue(currentPageIndex);
  const countSV = useSharedValue(pages.length);
  useEffect(() => {
    countSV.value = pages.length;
  }, [pages.length, countSV]);

  const beginTurn = useCallback((t: Turn) => {
    turnRef.current = t;
    setTurn(t);
  }, []);

  const finishTurn = useCallback(
    (commit: boolean) => {
      const t = turnRef.current;
      turnRef.current = null;
      if (t && commit) {
        const next = t.dir === 'next' ? t.from + 1 : t.from - 1;
        shownRef.current = next;
        shownSV.value = next;
        setShownIndex(next);
        if (t.byUser) {
          awaitingParent.current = next;
          onPageChange(next);
        }
      }
      setTurn(null);
      busy.value = 0;
    },
    [onPageChange, busy, shownSV]
  );

  const runTurn = useCallback(
    (dir: TurnDir, commit: boolean, velocity = 0) => {
      'worklet';
      const target = dir === 'next' ? (commit ? 1 : 0) : commit ? 0 : 1;
      const remaining = Math.abs(target - progress.value);
      // Fast flicks finish quickly; a slow release settles at a calm pace.
      const base = 160 + remaining * 360;
      const duration = Math.max(140, base - Math.min(Math.abs(velocity), 2500) * 0.06);
      busy.value = 1;
      progress.value = withTiming(
        target,
        { duration, easing: Easing.out(Easing.cubic) },
        (finished) => {
          if (finished) scheduleOnRN(finishTurn, commit);
        }
      );
    },
    [progress, busy, finishTurn]
  );

  // A different story: drop any turn in flight and open at the parent's page.
  const pagesRef = useRef(pages);
  useEffect(() => {
    if (pagesRef.current === pages) return;
    pagesRef.current = pages;
    cancelAnimation(progress);
    turnRef.current = null;
    awaitingParent.current = null;
    busy.value = 0;
    dragMode.value = 0;
    shownRef.current = currentPageIndex;
    shownSV.value = currentPageIndex;
    setShownIndex(currentPageIndex);
    setTurn(null);
  }, [pages, currentPageIndex, progress, busy, dragMode, shownSV]);

  // Parent moved the page (buttons, auto-turn): turn to it.
  useEffect(() => {
    if (awaitingParent.current !== null) {
      // One check only: if the parent settled somewhere else, follow it below.
      const expected = awaitingParent.current;
      awaitingParent.current = null;
      if (currentPageIndex === expected) return;
    }
    if (turnRef.current) return; // re-checked when the running turn ends
    const from = shownRef.current;
    if (currentPageIndex === from) return;
    const step = currentPageIndex - from;
    if (!size || Math.abs(step) !== 1) {
      shownRef.current = currentPageIndex;
      shownSV.value = currentPageIndex;
      setShownIndex(currentPageIndex);
      return;
    }
    const dir: TurnDir = step > 0 ? 'next' : 'prev';
    cancelAnimation(progress);
    progress.value = dir === 'next' ? 0 : 1;
    tilt.value = AUTO_TILT;
    beginTurn({ dir, from, byUser: false });
    runTurn(dir, true);
  }, [currentPageIndex, turn, size, beginTurn, runTurn, progress, tilt, shownSV]);

  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-14, 14])
    .onStart((e) => {
      if (busy.value) {
        dragMode.value = 0;
        return;
      }
      const forward = e.translationX < 0;
      const idx = shownSV.value;
      if (forward ? idx >= countSV.value - 1 : idx <= 0) {
        dragMode.value = 0;
        return;
      }
      dragMode.value = forward ? 1 : -1;
      // Grabbed low → the bottom corner leads; grabbed high → the top corner leads.
      const h = pageHeight > 0 ? pageHeight : 1;
      const rel = Math.max(-1, Math.min(1, (e.y - h / 2) / (h / 2)));
      tilt.value = rel * MAX_TILT;
      progress.value = forward ? 0 : 1;
      scheduleOnRN(beginTurn, { dir: forward ? 'next' : 'prev', from: idx, byUser: true } as Turn);
    })
    .onUpdate((e) => {
      if (!dragMode.value) return;
      const span = Math.max(1, pageWidth * DRAG_SPAN);
      const p = dragMode.value === 1 ? -e.translationX / span : 1 - e.translationX / span;
      progress.value = Math.max(0, Math.min(1, p));
    })
    .onEnd((e) => {
      if (!dragMode.value) return;
      const vx = e.velocityX;
      const forward = dragMode.value === 1;
      dragMode.value = 0;
      // Settle from where the finger let go (a quick flick may end before an update lands).
      const span = Math.max(1, pageWidth * DRAG_SPAN);
      const p = forward ? -e.translationX / span : 1 - e.translationX / span;
      progress.value = Math.max(0, Math.min(1, p));
      const commit = forward
        ? vx < -450 || (progress.value > 0.35 && vx < 450)
        : vx > 450 || (progress.value < 0.65 && vx > -450);
      runTurn(forward ? 'next' : 'prev', commit, vx);
    });

  const renderPage = (index: number) => {
    const item = pages[index];
    if (!item) return null;
    const isCurrent = index === currentPageIndex;
    return (
      <StoryPageView
        page={item}
        pageNumber={index + 1}
        totalPages={pages.length}
        isNarrating={isNarrating && isCurrent}
        animateIllustration={isCurrent}
        activeSentenceIndex={isCurrent ? activeSentenceIndex : -1}
        activeBilingualPhase={activeBilingualPhase}
        readingMode={readingMode}
        readerTheme={readerTheme}
        isLearningMode={isLearningMode}
        pageWidth={pageWidth}
        pageHeight={pageHeight}
        onWordSelect={onWordSelect}
        onReplaySentence={onReplaySentence}
      />
    );
  };

  const ready = !!size && pageWidth > 0 && pageHeight > 0;
  const turningIndex = turn ? (turn.dir === 'next' ? turn.from : turn.from - 1) : -1;
  const underIndex = turn ? (turn.dir === 'next' ? turn.from + 1 : turn.from) : -1;

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.container} onLayout={onLayout}>
        {ready ? (
          <View style={[styles.frame, { width: pageWidth, height: pageHeight }]}>
            <View key={pages[shownIndex]?.id ?? shownIndex}>{renderPage(shownIndex)}</View>
            {turn ? (
              <PageTurnLayer
                width={pageWidth}
                height={pageHeight}
                progress={progress}
                tilt={tilt}
                theme={readerTheme}
                under={renderPage(underIndex)}
                turning={renderPage(turningIndex)}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
};

// ─── The turning sheet ─────────────────────────────────────────
//
// Geometry: the fold is a line through (f, H/2) leaning `angle` degrees from
// vertical. A huge "clipper" view whose right edge sits on that line (and
// clips) holds the turning page left of the fold. The flap is the page
// reflected across the fold, drawn in the same clipper. Everything right of
// the fold shows the page underneath.

function PageTurnLayer({
  width: W,
  height: H,
  progress,
  tilt,
  theme,
  under,
  turning,
}: {
  width: number;
  height: number;
  progress: SharedValue<number>;
  tilt: SharedValue<number>;
  theme: ReaderTheme;
  under: React.ReactNode;
  turning: React.ReactNode;
}) {
  const BIG = Math.ceil(2 * Math.hypot(W, H));
  const ids = useRef(`curl${Math.random().toString(36).slice(2, 8)}`).current;

  // f: fold position at mid-height. angle: fold lean, easing to vertical as the page lands.
  const clipStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const f = W - p * W * (1 + OVERSHOOT);
    const a = tilt.value * (1 - p);
    return { transform: [{ translateX: f + BIG / 2 }, { rotate: `${a}deg` }, { translateX: -BIG / 2 }] };
  });

  // Undo the clipper's transform so the page stays exactly where it lies.
  const keepStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const f = W - p * W * (1 + OVERSHOOT);
    const a = tilt.value * (1 - p);
    return { transform: [{ translateX: -W / 2 }, { rotate: `${-a}deg` }, { translateX: W / 2 - f }] };
  });

  // The same, mirrored across the fold: the back of the lifted part.
  const flapStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const f = W - p * W * (1 + OVERSHOOT);
    const a = tilt.value * (1 - p);
    return {
      opacity: p >= 1 ? 0 : 1,
      transform: [{ translateX: -W / 2 }, { scaleX: -1 }, { rotate: `${-a}deg` }, { translateX: W / 2 - f }],
    };
  });

  // A band in page coordinates whose LEFT edge lies on the fold (the region past it).
  const pastFoldStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const f = W - p * W * (1 + OVERSHOOT);
    const a = tilt.value * (1 - p);
    return { transform: [{ translateX: f - BIG / 2 }, { rotate: `${a}deg` }, { translateX: BIG / 2 }] };
  });

  // Shading on the flap, measured from the fold: a crease shadow and a soft
  // highlight where the sheet bows. The band spans the flap's widest reach (the
  // farther right-hand corner) and fades to nothing at both ends, so it never
  // draws an edge of its own across the sheet. The darker free edge is drawn in
  // page coordinates (along the page's right edge), so it follows the real edge.
  const flapShadeStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const f = W - p * W * (1 + OVERSHOOT);
    const rad = (tilt.value * (1 - p) * Math.PI) / 180;
    const reach = (W - f) * Math.cos(rad) + (H / 2) * Math.abs(Math.sin(rad));
    const s = Math.max(0.02, reach / W);
    return { transform: [{ translateX: (-W / 2) * (1 - s) }, { scaleX: s }] };
  });

  // The flap's shadow on the page below fades in as it lifts and out as it lands.
  const castStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return { opacity: Math.min(1, p * 6) * Math.min(1, (1 - p) * 4) };
  });

  const band = { left: 0, top: H / 2 - BIG, width: BIG, height: BIG * 2 };
  const backTint = theme.name === 'paper' ? 0.84 : 0.8;

  return (
    <View style={[StyleSheet.absoluteFill, styles.turnLayer]} pointerEvents="none">
      {/* Page underneath, with the shadow the lifted sheet casts on it */}
      <View style={styles.sheet}>
        {under}
        <Animated.View style={[styles.abs, band, pastFoldStyle]}>
          <Animated.View style={[styles.abs, { left: 0, top: 0, bottom: 0, width: 56 }, castStyle]}>
            <Svg width={56} height={BIG * 2}>
              <Defs>
                <LinearGradient id={`${ids}c`} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#000" stopOpacity={0.38} />
                  <Stop offset="0.35" stopColor="#000" stopOpacity={0.14} />
                  <Stop offset="1" stopColor="#000" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect x={0} y={0} width={56} height={BIG * 2} fill={`url(#${ids}c)`} />
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>

      {/* Turning sheet: front left of the fold, back folded over it */}
      <Animated.View style={[styles.abs, styles.clip, { left: -BIG, top: H / 2 - BIG, width: BIG, height: BIG * 2 }, clipStyle]}>
        <Animated.View style={[styles.abs, styles.sheet, { left: BIG, top: BIG - H / 2, width: W, height: H }, keepStyle]}>
          {turning}
        </Animated.View>

        {/* Outer view casts the flap's shadow onto the page it lies over; inner clips the sheet */}
        <Animated.View
          style={[
            styles.abs,
            styles.flapShadow,
            { left: BIG, top: BIG - H / 2, width: W, height: H, backgroundColor: theme.page },
            flapStyle,
          ]}
        >
          <View style={[StyleSheet.absoluteFill, styles.sheet]}>
            {turning}
            {/* Paper seen from behind: the print shows through, faintly */}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.page, opacity: backTint }]} />
            <Animated.View style={[styles.abs, band, pastFoldStyle]}>
              <Animated.View style={[styles.abs, { left: 0, top: 0, bottom: 0, width: W }, flapShadeStyle]}>
                <Svg width={W} height={BIG * 2}>
                  <Defs>
                    <LinearGradient id={`${ids}f`} x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor="#000" stopOpacity={0.28} />
                      <Stop offset="0.08" stopColor="#000" stopOpacity={0.07} />
                      <Stop offset="0.2" stopColor="#FFF" stopOpacity={0} />
                      <Stop offset="0.5" stopColor="#FFF" stopOpacity={0.14} />
                      <Stop offset="0.85" stopColor="#FFF" stopOpacity={0} />
                      <Stop offset="1" stopColor="#FFF" stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Rect x={0} y={0} width={W} height={BIG * 2} fill={`url(#${ids}f)`} />
                </Svg>
              </Animated.View>
            </Animated.View>
            {/* The free edge: the page's own right edge, so it stays on the sheet's outline */}
            <View style={[styles.abs, { right: 0, top: 0, bottom: 0, width: EDGE }]}>
              <Svg width={EDGE} height={H}>
                <Defs>
                  <LinearGradient id={`${ids}e`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor="#000" stopOpacity={0} />
                    <Stop offset="1" stopColor="#000" stopOpacity={0.14} />
                  </LinearGradient>
                </Defs>
                <Rect x={0} y={0} width={EDGE} height={H} fill={`url(#${ids}e)`} />
              </Svg>
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.sm },
  frame: { position: 'relative' },
  // The turn stays inside the page: the spine is its left edge.
  turnLayer: { borderRadius: BorderRadius.xxl, overflow: 'hidden' },
  abs: { position: 'absolute' },
  clip: { overflow: 'hidden' },
  sheet: { borderRadius: BorderRadius.xxl, overflow: 'hidden' },
  flapShadow: {
    borderRadius: BorderRadius.xxl,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 10,
  },
});
