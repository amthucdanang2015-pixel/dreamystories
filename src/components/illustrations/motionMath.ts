// ============================================================
// Scene motion — pure math (worklets)
//
// Every page animation is driven by one clock t ∈ [0, 1) that loops
// every LOOP_MS. A MotionFn maps t to a Pose (offsets from the drawn
// rest position), so a layer at t = 0 sits exactly where the static art
// draws it. These helpers run on the UI thread ('worklet') and are also
// plain functions, so they are unit tested in Node (test/sceneMotion.test.ts).
// ============================================================

/** Length of one scene loop. Each page replays its action from the start. */
export const LOOP_MS = 3000;

/** Offsets from the rest pose. Rotation in degrees; scale factors multiply. */
export interface Pose {
  x?: number;
  y?: number;
  r?: number;
  s?: number;
  sx?: number;
  sy?: number;
  o?: number;
}

export type MotionFn = (t: number) => Pose;

const TAU = Math.PI * 2;

/** Progress of t through the window [a, b], clamped to 0…1. */
export function seg(t: number, a: number, b: number): number {
  'worklet';
  if (b <= a) return t >= b ? 1 : 0;
  const u = (t - a) / (b - a);
  return u < 0 ? 0 : u > 1 ? 1 : u;
}

/** Smooth ease-in-out (sine). */
export function ease(u: number): number {
  'worklet';
  return 0.5 - 0.5 * Math.cos(Math.PI * u);
}

/** Seamless oscillation: n whole cycles per loop, starting at 0. */
export function wave(t: number, n = 1, phase = 0): number {
  'worklet';
  return Math.sin(TAU * (n * t + phase));
}

/** A single 0 → 1 → 0 bump inside [a, b], zero outside. */
export function bump(t: number, a: number, b: number): number {
  'worklet';
  if (t <= a || t >= b) return 0;
  return Math.sin(Math.PI * ((t - a) / (b - a)));
}

/**
 * Keyframe track: times (ascending, 0…1) and values of the same length.
 * Eased between keys; holds the first / last value outside the range.
 */
export function keys(t: number, times: readonly number[], values: readonly number[]): number {
  'worklet';
  const n = times.length;
  if (n === 0) return 0;
  if (t <= times[0]) return values[0];
  for (let i = 1; i < n; i++) {
    if (t <= times[i]) {
      const u = ease(seg(t, times[i - 1], times[i]));
      return values[i - 1] + (values[i] - values[i - 1]) * u;
    }
  }
  return values[n - 1];
}

/**
 * Affine matrix [a, b, c, d, e, f] (SVG order) for a pose whose rotation
 * and scale pivot on (ox, oy), followed by the (x, y) offset.
 */
export function poseMatrix(p: Pose, ox: number, oy: number): number[] {
  'worklet';
  const rad = ((p.r ?? 0) * Math.PI) / 180;
  const s = p.s ?? 1;
  const sx = s * (p.sx ?? 1);
  const sy = s * (p.sy ?? 1);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const a = cos * sx;
  const b = sin * sx;
  const c = -sin * sy;
  const d = cos * sy;
  const e = (p.x ?? 0) + ox - (a * ox + c * oy);
  const f = (p.y ?? 0) + oy - (b * ox + d * oy);
  return [a, b, c, d, e, f];
}

// ─── Motion recipes ───────────────────────────────────────────
// Small factories for common actions. Each returns a worklet MotionFn
// that is at rest (identity pose) at t = 0 and t = 1.

/** Rock back and forth by ±deg, n times per loop. Pair with an origin. */
export function sway(deg: number, n = 1, phase = 0): MotionFn {
  return (t: number) => {
    'worklet';
    return { r: deg * (wave(t, n, phase) - Math.sin(TAU * phase)) };
  };
}

/** Float up and down by ±px, n times per loop. */
export function bob(px: number, n = 1, phase = 0): MotionFn {
  return (t: number) => {
    'worklet';
    return { y: -px * (wave(t, n, phase) - Math.sin(TAU * phase)) };
  };
}

/** Gentle breathing: vertical stretch around an origin at the feet. */
export function breathe(amount = 0.03, n = 1): MotionFn {
  return (t: number) => {
    'worklet';
    return { sy: 1 + amount * 0.5 * (1 - Math.cos(TAU * n * t)) };
  };
}

/** Drift sideways (and optionally up) and back once per loop. */
export function drift(dx: number, dy = 0, n = 1): MotionFn {
  return (t: number) => {
    'worklet';
    const u = 0.5 - 0.5 * Math.cos(TAU * n * t);
    return { x: dx * u, y: dy * u };
  };
}

/** Hops of height h, each spanning one window of `windows` [[a, b], …]. */
export function hops(h: number, windows: ReadonlyArray<readonly [number, number]>, squash = 0.08): MotionFn {
  return (t: number) => {
    'worklet';
    let y = 0;
    let sy = 1;
    for (let i = 0; i < windows.length; i++) {
      const w = windows[i];
      const k = bump(t, w[0], w[1]);
      y -= h * k;
      // A short crouch just before take-off and on landing.
      const pre = bump(t, w[0] - 0.06, w[0] + 0.02);
      const land = bump(t, w[1] - 0.02, w[1] + 0.06);
      sy -= squash * (pre + land);
    }
    return { y, sy };
  };
}

/** Twinkle / pulse of opacity between lo and 1, n times per loop. */
export function flicker(lo = 0.4, n = 2, phase = 0): MotionFn {
  return (t: number) => {
    'worklet';
    const v = 0.5 + 0.5 * Math.cos(TAU * (n * t + phase));
    return { o: lo + (1 - lo) * v };
  };
}

/** Scripted keyframe action: shared times, optional tracks per channel. */
export function track(times: readonly number[], ch: {
  x?: readonly number[];
  y?: readonly number[];
  r?: readonly number[];
  s?: readonly number[];
  sx?: readonly number[];
  sy?: readonly number[];
  o?: readonly number[];
}): MotionFn {
  const { x, y, r, s, sx, sy, o } = ch;
  return (t: number) => {
    'worklet';
    const p: Pose = {};
    if (x) p.x = keys(t, times, x);
    if (y) p.y = keys(t, times, y);
    if (r) p.r = keys(t, times, r);
    if (s) p.s = keys(t, times, s);
    if (sx) p.sx = keys(t, times, sx);
    if (sy) p.sy = keys(t, times, sy);
    if (o) p.o = keys(t, times, o);
    return p;
  };
}

/** Combine several motions on one layer (offsets add, scales multiply, opacities multiply). */
export function both(...fns: MotionFn[]): MotionFn {
  return (t: number) => {
    'worklet';
    const out: Pose = {};
    for (let i = 0; i < fns.length; i++) {
      const p = fns[i](t);
      if (p.x !== undefined) out.x = (out.x ?? 0) + p.x;
      if (p.y !== undefined) out.y = (out.y ?? 0) + p.y;
      if (p.r !== undefined) out.r = (out.r ?? 0) + p.r;
      if (p.s !== undefined) out.s = (out.s ?? 1) * p.s;
      if (p.sx !== undefined) out.sx = (out.sx ?? 1) * p.sx;
      if (p.sy !== undefined) out.sy = (out.sy ?? 1) * p.sy;
      if (p.o !== undefined) out.o = (out.o ?? 1) * p.o;
    }
    return out;
  };
}

/** Shift a motion in time (fraction of the loop), wrapping around (so it may not rest at t = 0; for staggered oscillations prefer the recipes' phase). */
export function delay(fn: MotionFn, by: number): MotionFn {
  return (t: number) => {
    'worklet';
    let u = t - by;
    u = u - Math.floor(u);
    return fn(u);
  };
}
