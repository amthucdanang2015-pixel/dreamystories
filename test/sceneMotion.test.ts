/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOOP_MS,
  both,
  bob,
  breathe,
  delay,
  drift,
  hops,
  keys,
  poseMatrix,
  seg,
  sway,
  track,
} from '../src/components/illustrations/motionMath.ts';

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

test('scene loops are about three seconds', () => {
  assert.equal(LOOP_MS, 3000);
});

test('seg and keys interpolate and clamp', () => {
  assert.equal(seg(-1, 0, 1), 0);
  assert.equal(seg(2, 0, 1), 1);
  assert.equal(seg(0.5, 0, 1), 0.5);
  assert.equal(keys(0, [0, 0.5, 1], [0, 10, 0]), 0);
  assert.equal(keys(0.5, [0, 0.5, 1], [0, 10, 0]), 10);
  assert.ok(close(keys(0.25, [0, 0.5, 1], [0, 10, 0]), 5));
  assert.equal(keys(2, [0, 1], [3, 7]), 7);
});

test('identity pose gives the identity matrix', () => {
  assert.deepEqual(poseMatrix({}, 40, 80), [1, 0, -0, 1, 0, 0]);
});

test('rotation and scale pivot on the origin', () => {
  const [a, b, c, d, e, f] = poseMatrix({ r: 90, s: 2 }, 10, 20);
  // The pivot maps onto itself.
  assert.ok(close(a * 10 + c * 20 + e, 10));
  assert.ok(close(b * 10 + d * 20 + f, 20));
  // A point right of the pivot rotates below it, twice as far.
  assert.ok(close(a * 11 + c * 20 + e, 10));
  assert.ok(close(b * 11 + d * 20 + f, 22));
});

test('recipes rest at the start and end of the loop', () => {
  const fns = [
    sway(8, 2, 0.3),
    bob(3, 3, 0.1),
    breathe(0.05),
    drift(20, -5),
    both(sway(4), bob(2)),
    track([0, 0.5, 1], { x: [0, 10, 0], o: [1, 0.2, 1] }),
  ];
  for (const fn of fns) {
    for (const t of [0, 1]) {
      const p = fn(t);
      for (const [k, rest] of [['x', 0], ['y', 0], ['r', 0], ['s', 1], ['sx', 1], ['sy', 1], ['o', 1]] as const) {
        const v = p[k];
        if (v !== undefined) assert.ok(close(v, rest, 1e-6), `${k}=${v} at t=${t}`);
      }
    }
  }
});

test('hops leave the ground and land again', () => {
  const fn = hops(10, [[0.2, 0.4]]);
  assert.equal(fn(0.1).y, 0);
  assert.ok(close(fn(0.3).y ?? 0, -10));
  assert.equal(fn(0.6).y, 0);
});
