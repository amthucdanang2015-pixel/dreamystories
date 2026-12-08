// ============================================================
// Scene motion — React layer
//
// <SceneMotion active> runs one looping clock (LOOP_MS) on the UI thread
// while its page is the one open in the reader, the app is not asking
// for reduced motion, and it is mounted. Inside a scene, wrap a drawn
// layer in <M a={motionFn} o={[pivotX, pivotY]}> to animate it: the
// clock drives the group's native `matrix` and `opacity` props, so no
// React re-render happens per frame. Without an active clock (covers,
// thumbnails, the paywall, offscreen pages, reduce motion) <M> renders a
// plain group and the art stays exactly as drawn.
// ============================================================

import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { G } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { LOOP_MS, MotionFn, poseMatrix } from './motionMath';

export * from './motionMath';

const Clock = React.createContext<SharedValue<number> | null>(null);

/** Live system "Reduce Motion" setting (true = keep art static). */
function useReduceMotion(): boolean {
  const [reduce, setReduce] = React.useState(true);
  React.useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(v))
      .catch(() => alive && setReduce(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** Provides the loop clock to the scene's <M> layers while `active`. */
export function SceneMotion({ active, children }: { active: boolean; children: React.ReactNode }) {
  const reduce = useReduceMotion();
  const t = useSharedValue(0);
  const running = active && !reduce;

  React.useEffect(() => {
    if (!running) return;
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: LOOP_MS, easing: Easing.linear }), -1, false);
    return () => {
      cancelAnimation(t);
      t.value = 0;
    };
  }, [running, t]);

  return <Clock.Provider value={running ? t : null}>{children}</Clock.Provider>;
}

const AnimatedG = Animated.createAnimatedComponent(G);

function MovingGroup({
  t,
  a,
  ox,
  oy,
  children,
}: {
  t: SharedValue<number>;
  a: MotionFn;
  ox: number;
  oy: number;
  children: React.ReactNode;
}) {
  const animatedProps = useAnimatedProps(() => {
    const pose = a(t.value);
    return { matrix: poseMatrix(pose, ox, oy), opacity: pose.o ?? 1 };
  });
  // `matrix` is the native prop react-native-svg renders a group's transform from.
  return <AnimatedG animatedProps={animatedProps as never}>{children}</AnimatedG>;
}

/**
 * An animated layer. `a` maps the loop clock to a pose offset; `o` is the
 * pivot for rotation and scale, in scene units (usually a character's feet).
 * Without `a` (a part that holds still on this page) it is a plain group.
 */
export function M({ a, o, children }: { a?: MotionFn; o?: readonly [number, number]; children: React.ReactNode }) {
  const t = React.useContext(Clock);
  if (!t || !a) return <G>{children}</G>;
  return (
    <MovingGroup t={t} a={a} ox={o?.[0] ?? 0} oy={o?.[1] ?? 0}>
      {children}
    </MovingGroup>
  );
}
