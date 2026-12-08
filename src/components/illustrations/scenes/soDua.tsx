// Sọ Dừa — honeyed late-morning in a northern village: stepped terraces of
// rice, rammed-clay walls with tiled caps, and a grassy goat hill crowned by
// one flat-tiered shade tree. Signature: the round brown coconut-shell boy
// with a tiny sprout and a warm tan face, a bamboo flute trailing music
// notes, plump cream goats, and clay-red pots, jars and gateways.

import React from 'react';
import { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import {
  Bird,
  Cloud,
  Figure,
  Finish,
  Glow,
  Grass,
  Hut,
  Ridge,
  SceneCtx,
  Sky,
  StoryScenes,
  Sun,
  rng,
} from '../kit';
import { M, MotionFn, both, bob, drift, ease, flicker, hops, seg, sway, track } from '../motion';

// ─── Characters & colours ─────────────────────────────────────

const HERO = { top: '#F3E6C8', bottom: '#D9C69E', hairStyle: 'topknot' as const };
const OFFICIAL = { ...HERO, hat: 'khan' as const, hatColor: '#2E2A3E' };
const MOTHER = {
  top: '#7A5536',
  bottom: '#5A3E28',
  hair: '#CFCAC2',
  hairStyle: 'bun' as const,
  hat: 'khan' as const,
  hatColor: '#1E1712',
  dress: true,
};
const YOUNGEST = { top: '#EBA9A6', bottom: '#C98482', hairStyle: 'braid' as const, dress: true };
const SIS_TEAL = { top: '#3AA39C', bottom: '#2A7C76', hairStyle: 'bun' as const, dress: true };
const SIS_PLUM = { top: '#8E4C7E', bottom: '#6C3660', hairStyle: 'bob' as const, dress: true };
const RICH = {
  top: '#2C3E74',
  bottom: '#1E2C56',
  hairStyle: 'short' as const,
  hat: 'khan' as const,
  hatColor: '#15110E',
  beard: '#2A2018',
  dress: true,
};
const VILLAGER = { top: '#9A6A44', bottom: '#6E4C30', hat: 'nonla' as const, hatColor: '#E6D29C' };

const SHELL = '#8A5A34';
const SHELL_DARK = '#6A4224';
const SHELL_LIGHT = '#B07A4A';
const FACE = '#DCAA72';
const CLAY = '#C67C4E';
const CLAY_DARK = '#A35E36';
const TILE = '#8E4A30';
const THATCH = '#C2A060';
const GOAT = '#F1E8D6';
const GOAT_DARK = '#C9BBA0';
const TREE_DEEP = '#5C7032';
const TREE = '#7E9442';
const TREE_LIGHT = '#A9BA66';
const TRUNK = '#6E4E32';
const TERRACES = ['#B5C46E', '#9DB25A', '#C3CF84', '#8AA24E'];
const NOTE = '#7A4A2A';
const GOLD = '#F2C14E';

// ─── Local helpers ────────────────────────────────────────────

/** The coconut-shell boy: round brown shell, tiny sprout, warm tan face. (x, y) = base centre. */
function Coconut({ x, y, s = 1, flip = false, rot = 0, opacity = 1, roll }: { x: number; y: number; s?: number; flip?: boolean; rot?: number; opacity?: number; roll?: MotionFn }) {
  return (
    <G transform={`translate(${x},${y}) scale(${flip ? -s : s},${s})`} opacity={opacity}>
      <Ellipse cx={0} cy={0.5} rx={13} ry={2.6} fill="#3A2618" opacity={0.18} />
      <G transform={`rotate(${rot},0,-13)`}>
        <M a={roll} o={[0, -13]}>
        <Ellipse cx={0} cy={-13} rx={14} ry={13} fill={SHELL} />
        <Path d="M-9,-3 Q-13,-13 -8,-23 M9,-3 Q13,-13 8,-23" stroke={SHELL_DARK} strokeWidth={0.9} fill="none" opacity={0.6} />
        <Path d="M-11,-18 Q-6,-25 1,-25" stroke={SHELL_LIGHT} strokeWidth={2.6} strokeLinecap="round" fill="none" />
        <Path d="M0,-26 Q-1,-30 2,-33" stroke="#6A7C38" strokeWidth={1.4} strokeLinecap="round" fill="none" />
        <Path d="M2,-33 Q8,-37 10,-31 Q5,-30 2,-33 Z" fill="#94B050" />
        <Ellipse cx={1} cy={-11.5} rx={8.4} ry={6.8} fill={FACE} />
        <Circle cx={-2.4} cy={-13} r={1.4} fill="#2A1A10" />
        <Circle cx={4} cy={-13} r={1.4} fill="#2A1A10" />
        <Circle cx={-2} cy={-13.5} r={0.5} fill="#FFFFFF" />
        <Circle cx={4.4} cy={-13.5} r={0.5} fill="#FFFFFF" />
        <Path d="M-1.6,-9.6 Q0.8,-7 3.4,-9.6" stroke="#5A3020" strokeWidth={1} strokeLinecap="round" fill="none" />
        <Ellipse cx={-5} cy={-10} rx={1.7} ry={1} fill="#E58C7A" opacity={0.6} />
        <Ellipse cx={7} cy={-10} rx={1.7} ry={1} fill="#E58C7A" opacity={0.6} />
        </M>
      </G>
    </G>
  );
}

/** Half a coconut shell with its white lining. (x, y) = base centre. */
function HalfShell({ x, y, s = 1, rot = 0 }: { x: number; y: number; s?: number; rot?: number }) {
  return (
    <G transform={`translate(${x},${y}) rotate(${rot}) scale(${s})`}>
      <Path d="M-13,-9 Q-13,1 0,1 Q13,1 13,-9 Z" fill={SHELL} />
      <Ellipse cx={0} cy={-9} rx={13} ry={3.4} fill="#F6EBD8" />
      <Path d="M-9,-5 Q-3,-2 3,-3" stroke={SHELL_LIGHT} strokeWidth={1.6} strokeLinecap="round" fill="none" />
    </G>
  );
}

/** Stepped rice terraces receding downhill, each with a light earthen lip. */
function Terraces({ c, y, rows = 5, step = 14, seed = 3 }: { c: SceneCtx; y: number; rows?: number; step?: number; seed?: number }) {
  const r = rng(seed);
  return (
    <G>
      {Array.from({ length: rows }, (_, i) => {
        const yy = y + i * step * (1 + i * 0.25);
        const a = (4 + r() * 7) * (i % 2 ? -1 : 1);
        const top = `M-20,${yy} Q${c.W * 0.25},${yy - a} ${c.W * 0.5},${yy} T${c.W + 20},${yy}`;
        return (
          <G key={i}>
            <Path d={`${top} L${c.W + 20},${c.H + 2} L-20,${c.H + 2} Z`} fill={TERRACES[i % TERRACES.length]} />
            <Path d={top} stroke="#EDE2AE" strokeWidth={1.2 + i * 0.3} fill="none" opacity={0.65} />
            {Array.from({ length: 6 + i * 2 }, (_, k) => {
              const tx = r() * c.W;
              const ty = yy + 4 + r() * step * 0.6;
              return <Path key={k} d={`M${tx},${ty} l-1,-3 M${tx + 2},${ty} l1,-3.4`} stroke={TREE_DEEP} strokeWidth={0.9} strokeLinecap="round" opacity={0.45} />;
            })}
          </G>
        );
      })}
    </G>
  );
}

/** Flat, tiered shade tree on the goat hill. (x, y) = trunk base. */
function ShadeTree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <G transform={`translate(${x},${y}) scale(${s})`}>
      <Ellipse cx={0} cy={1} rx={40} ry={5} fill="#3A2618" opacity={0.16} />
      <Path d="M-5,0 Q-3,-30 -1,-52 L3,-52 Q4,-30 7,0 Z" fill={TRUNK} />
      <Path d="M0,-38 Q-14,-44 -24,-50 M2,-42 Q16,-48 26,-56" stroke={TRUNK} strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <Ellipse cx={0} cy={-52} rx={46} ry={10} fill={TREE_DEEP} />
      <Ellipse cx={3} cy={-62} rx={38} ry={9} fill={TREE} />
      <Ellipse cx={-2} cy={-72} rx={28} ry={8} fill={TREE} />
      <Ellipse cx={0} cy={-80} rx={16} ry={6} fill={TREE_LIGHT} />
      <Ellipse cx={-16} cy={-64} rx={14} ry={3} fill={TREE_LIGHT} opacity={0.8} />
      <Ellipse cx={18} cy={-54} rx={12} ry={2.6} fill={TREE_LIGHT} opacity={0.6} />
    </G>
  );
}

/** Plump cream goat. (x, y) = feet centre, faces right. */
function Goat({ x, y, s = 1, flip = false, graze = false, head }: { x: number; y: number; s?: number; flip?: boolean; graze?: boolean; head?: MotionFn }) {
  const hx = graze ? 15 : 16;
  const hy = graze ? -7 : -24;
  return (
    <G transform={`translate(${x},${y}) scale(${flip ? -s : s},${s})`}>
      <Ellipse cx={0} cy={0.5} rx={14} ry={2.4} fill="#3A2618" opacity={0.14} />
      {[-10, -5, 4, 9].map((lx) => (
        <Rect key={lx} x={lx - 1.5} y={-11} width={3} height={11} rx={1.5} fill={GOAT_DARK} />
      ))}
      <Path d="M-13,-19 q-4,-3 -3,-7" stroke={GOAT_DARK} strokeWidth={2} strokeLinecap="round" fill="none" />
      <Ellipse cx={0} cy={-15} rx={14} ry={9} fill={GOAT} />
      {/* neck and head pivot at the shoulders */}
      <M a={head} o={[8, -19]}>
      <Path d={`M8,-19 Q${hx - 2},${(hy - 19) / 2} ${hx},${hy}`} stroke={GOAT} strokeWidth={7} strokeLinecap="round" fill="none" />
      <Ellipse cx={hx + 2} cy={hy} rx={5.6} ry={4.4} fill={GOAT} />
      <Path d={`M${hx - 2},${hy - 3} q-6,-1 -7,3 q4,0 7,-1 Z`} fill={GOAT_DARK} />
      <Path d={`M${hx},${hy - 4} q1,-6 -3,-8`} stroke="#B49A70" strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <Circle cx={hx + 3} cy={hy - 1} r={0.9} fill="#2A1A10" />
      <Path d={`M${hx + 4},${hy + 4} l-1,4 l2,-1 Z`} fill={GOAT_DARK} />
      </M>
    </G>
  );
}

/** Bamboo flute. (x, y) = centre. */
function Flute({ x, y, s = 1, rot = 0 }: { x: number; y: number; s?: number; rot?: number }) {
  return (
    <G transform={`translate(${x},${y}) rotate(${rot}) scale(${s})`}>
      <Rect x={-16} y={-1.7} width={32} height={3.4} rx={1.7} fill="#D2AC66" />
      <Rect x={-13} y={-1.7} width={1.3} height={3.4} fill="#9A7440" />
      <Rect x={11} y={-1.7} width={1.3} height={3.4} fill="#9A7440" />
      {[-8, -3.5, 1, 5.5].map((hx) => (
        <Circle key={hx} cx={hx} cy={0} r={0.75} fill="#5A3A20" />
      ))}
    </G>
  );
}

/** A small drift of music notes. (x, y) = lowest note head. */
function Notes({ x, y, s = 1, color = NOTE, opacity = 0.85 }: { x: number; y: number; s?: number; color?: string; opacity?: number }) {
  return (
    <G transform={`translate(${x},${y}) scale(${s})`} opacity={opacity}>
      <Ellipse cx={0} cy={0} rx={2.8} ry={2.2} fill={color} />
      <Path d="M2.5,0 L2.5,-11 Q6,-9 7,-5" stroke={color} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      <Ellipse cx={11} cy={-12} rx={2.6} ry={2} fill={color} />
      <Ellipse cx={19} cy={-15} rx={2.6} ry={2} fill={color} />
      <Path d="M13.4,-12 L13.4,-23 L21.4,-26 L21.4,-15" stroke={color} strokeWidth={1.2} strokeLinejoin="round" fill="none" />
      <Path d="M13.4,-22 L21.4,-25" stroke={color} strokeWidth={2.4} />
      <Ellipse cx={-4} cy={-22} rx={2} ry={1.6} fill={color} opacity={0.7} />
      <Path d="M-2.2,-22 L-2.2,-30" stroke={color} strokeWidth={1} opacity={0.7} />
    </G>
  );
}

/** Rammed-clay wall with a tiled cap. (x, y) = left end of ground line. */
function ClayWall({ x, y, w, h = 26 }: { x: number; y: number; w: number; h?: number }) {
  return (
    <G>
      <Rect x={x} y={y - h} width={w} height={h} fill={CLAY} />
      {[0.3, 0.6].map((t) => (
        <Rect key={t} x={x} y={y - h + h * t} width={w} height={1.2} fill={CLAY_DARK} opacity={0.4} />
      ))}
      <Rect x={x - 3} y={y - h - 5} width={w + 6} height={6} rx={2} fill={TILE} />
      {Array.from({ length: Math.floor(w / 8) }, (_, i) => (
        <Circle key={i} cx={x + 4 + i * 8} cy={y - h + 1} r={2} fill={TILE} />
      ))}
    </G>
  );
}

/** Clay gateway with a little tiled roof. (x, y) = ground centre. */
function Gate({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <G transform={`translate(${x},${y}) scale(${s})`}>
      <Rect x={-24} y={-42} width={9} height={42} fill={CLAY} />
      <Rect x={15} y={-42} width={9} height={42} fill={CLAY} />
      <Rect x={-24} y={-44} width={48} height={5} fill={CLAY_DARK} />
      <Path d="M-34,-42 Q-30,-46 -32,-50 Q0,-44 32,-50 Q30,-46 34,-42 Q0,-46 -34,-42 Z" fill={TILE} />
      <Path d="M-20,-56 Q0,-51 20,-56 L24,-48 Q0,-44 -24,-48 Z" fill={TILE} />
    </G>
  );
}

/** Earthen pot / jar; `gold` heaps it with gold. (x, y) = base centre. */
function Pot({ x, y, s = 1, color = CLAY, gold = false }: { x: number; y: number; s?: number; color?: string; gold?: boolean }) {
  return (
    <G transform={`translate(${x},${y}) scale(${s})`}>
      <Ellipse cx={0} cy={0.5} rx={10} ry={2} fill="#3A2618" opacity={0.16} />
      {gold ? (
        <G>
          <Circle cx={-4} cy={-21} r={3.4} fill={GOLD} />
          <Circle cx={3} cy={-22} r={3.8} fill="#F7D67A" />
          <Circle cx={0} cy={-25} r={3.2} fill={GOLD} />
        </G>
      ) : null}
      <Path d="M-6,-19 Q-13,-14 -11,-6 Q-9,0 0,0 Q9,0 11,-6 Q13,-14 6,-19 Z" fill={color} />
      <Rect x={-7} y={-21} width={14} height={3.4} rx={1.7} fill={CLAY_DARK} />
      <Path d="M-9,-10 Q0,-7 9,-10" stroke="#F0C9A0" strokeWidth={1} fill="none" opacity={0.5} />
    </G>
  );
}

/** Plump pink pig. (x, y) = feet centre, faces right. */
function Pig({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <G transform={`translate(${x},${y}) scale(${flip ? -s : s},${s})`}>
      <Ellipse cx={0} cy={0.5} rx={12} ry={2} fill="#3A2618" opacity={0.14} />
      {[-7, -3, 4, 8].map((lx) => (
        <Rect key={lx} x={lx - 1.5} y={-6} width={3} height={6} rx={1.4} fill="#D88A8A" />
      ))}
      <Path d="M-12,-10 q-4,-2 -2,-5 q2,0 0,2" stroke="#D88A8A" strokeWidth={1.2} fill="none" strokeLinecap="round" />
      <Ellipse cx={0} cy={-10} rx={12} ry={8} fill="#EBA8A4" />
      <Circle cx={11} cy={-12} r={5.6} fill="#EBA8A4" />
      <Ellipse cx={16} cy={-11} rx={2.4} ry={2} fill="#D88A8A" />
      <Path d="M8,-16 L10,-21 L13,-16 Z" fill="#D88A8A" />
      <Circle cx={12.4} cy={-13.6} r={0.9} fill="#2A1A10" />
    </G>
  );
}

/** Stack of peach silk rolls. (x, y) = base centre. */
function SilkStack({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const rows = [
    [-12, 0],
    [0, 0],
    [12, 0],
    [-6, -8],
    [6, -8],
    [0, -16],
  ];
  return (
    <G transform={`translate(${x},${y}) scale(${s})`}>
      {rows.map(([rx, ry], i) => (
        <G key={i}>
          <Rect x={rx - 6} y={ry - 8} width={12} height={8} rx={4} fill={i % 2 ? '#F2B49C' : '#F6C4AA'} />
          <Circle cx={rx} cy={ry - 4} r={2} fill="#E0957A" />
        </G>
      ))}
    </G>
  );
}

/** Rice parcel wrapped in a leaf and tied with twine. (x, y) = centre. */
function Parcel({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <G transform={`translate(${x},${y}) scale(${s})`}>
      <Rect x={-6} y={-4.5} width={12} height={9} rx={2.4} fill="#7E9A48" />
      <Rect x={-0.6} y={-4.5} width={1.2} height={9} fill="#D8BC80" />
      <Rect x={-6} y={-0.6} width={12} height={1.2} fill="#D8BC80" />
    </G>
  );
}

/** Woven rice basket. (x, y) = base centre. */
function RiceBasket({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <G transform={`translate(${x},${y}) scale(${s})`}>
      <Path d="M-6,-9 Q0,-18 6,-9" stroke="#8A6A3A" strokeWidth={1.3} fill="none" />
      <Path d="M-8,-9 Q-9,-2 -5,0 L5,0 Q9,-2 8,-9 Z" fill="#C9A060" />
      <Path d="M-8,-5 Q0,-3 8,-5" stroke="#9A7440" strokeWidth={0.9} fill="none" />
    </G>
  );
}

/** Low bush to hide behind. (x, y) = base centre. */
function Bush({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <G transform={`translate(${x},${y}) scale(${s})`}>
      <Ellipse cx={-12} cy={-9} rx={14} ry={10} fill={TREE_DEEP} />
      <Ellipse cx={8} cy={-12} rx={16} ry={13} fill={TREE} />
      <Ellipse cx={20} cy={-6} rx={10} ry={7} fill={TREE_DEEP} />
      <Ellipse cx={4} cy={-19} rx={7} ry={3} fill={TREE_LIGHT} />
      <Rect x={-26} y={-4} width={56} height={4} rx={2} fill={TREE_DEEP} />
    </G>
  );
}

/** Small 4-point sparkle. */
function Sparkle({ x, y, r = 4, color }: { x: number; y: number; r?: number; color: string }) {
  return (
    <Path
      d={`M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r} Z`}
      fill={color}
    />
  );
}

/** Red and gold paper bunting for the wedding. */
function Bunting({ x1, x2, y, sag = 10 }: { x1: number; x2: number; y: number; sag?: number }) {
  const n = Math.floor((x2 - x1) / 14);
  return (
    <G>
      <Path d={`M${x1},${y} Q${(x1 + x2) / 2},${y + sag * 2} ${x2},${y}`} stroke="#8A4A2E" strokeWidth={0.9} fill="none" />
      {Array.from({ length: n }, (_, i) => {
        const t = (i + 0.5) / n;
        const px = x1 + (x2 - x1) * t;
        const py = y + sag * 4 * t * (1 - t);
        return <Path key={i} d={`M${px - 4},${py} L${px + 4},${py} L${px},${py + 8} Z`} fill={i % 2 ? GOLD : '#C8463E'} />;
      })}
    </G>
  );
}

// ─── Motion helpers ───────────────────────────────────────────

/** Rise by dy (and dx) and fade out inside [a, b], then fade back in at rest. */
function rise(dy: number, a: number, b: number, dx = 0): MotionFn {
  return (t: number) => {
    'worklet';
    const u = ease(seg(t, a, b));
    const moving = t < b ? 1 : 0;
    return {
      x: dx * u * moving,
      y: -dy * u * moving,
      o: t < b ? 1 - seg(t, a + (b - a) * 0.6, b) : seg(t, b, b + 0.15),
    };
  };
}

/** A grazing goat dips its head to nibble twice, starting at `at`. */
const nibble = (at: number): MotionFn =>
  track([0, at, at + 0.08, at + 0.16, at + 0.24, at + 0.32, 1], { r: [0, 0, 6, 0, 6, 0, 0] });

/** A lamp flame that wavers and stretches softly. */
const waver: MotionFn = both(sway(5, 3), (t: number) => {
  'worklet';
  return { sy: 1 + 0.12 * Math.sin(Math.PI * 2 * 5 * t) * Math.sin(Math.PI * t) };
});

// ─── Scenes ───────────────────────────────────────────────────

const cover = (c: SceneCtx) => (
  <G>
    <Sky c={c} top={c.p.sky} mid="#F6E2B8" bottom={c.p.skyLow} />
    <Glow c={c} name="sun" cx={274} cy={92} r={160} color={c.p.glow} opacity={0.85} />
    <Sun cx={274} cy={92} r={20} color="#FFF3D2" />
    <Cloud x={92} y={84} s={1.1} color="#FBF0DA" opacity={0.9} />
    <Ridge c={c} y={178} amp={20} seed={4} color="#CBC08C" opacity={0.85} />
    <Terraces c={c} y={186} rows={6} step={13} seed={5} />
    <Hut x={58} y={204} s={0.7} wall={CLAY} roof={THATCH} door="#6A4226" />
    <Hut x={316} y={198} s={0.55} wall={CLAY} roof={THATCH} door="#6A4226" />
    <Path d="M-20,372 L-20,300 Q90,248 200,254 Q300,260 380,288 L380,372 Z" fill={c.p.ground} />
    <Path d="M40,276 Q130,254 220,258" stroke="#BCCB78" strokeWidth={3} fill="none" opacity={0.7} strokeLinecap="round" />
    <ShadeTree x={290} y={286} s={1.35} />
    <Goat x={90} y={316} s={1.15} graze />
    <Goat x={322} y={322} s={0.95} flip graze />
    <Goat x={240} y={306} s={0.8} flip />
    <Glow c={c} name="boy" cx={176} cy={262} r={60} color={c.p.glow} opacity={0.55} />
    <Coconut x={174} y={298} s={2.2} />
    <Flute x={216} y={294} s={1.15} rot={-12} />
    <Notes x={218} y={262} />
    <Notes x={238} y={224} s={0.8} opacity={0.7} />
    <Notes x={196} y={196} s={0.65} opacity={0.55} />
    <Bird x={110} y={130} s={0.8} color={NOTE} />
    <Bird x={128} y={140} s={0.6} color={NOTE} wing="down" />
    <Grass c={c} y={300} seed={12} color={c.p.groundDeep} count={14} />
    <Finish c={c} vignette={0.24} />
  </G>
);

const pages = [
  // 1 — the old mother outside her clay cottage, hugging the smiling coconut baby
  (c: SceneCtx) => (
    <G>
      <Sky c={c} top={c.p.sky} bottom={c.p.skyLow} />
      <Glow c={c} name="sun" cx={290} cy={40} r={110} color={c.p.glow} opacity={0.7} />
      <Ridge c={c} y={120} amp={12} seed={2} color="#CBC08C" opacity={0.8} />
      <Terraces c={c} y={128} rows={4} step={12} seed={8} />
      <Rect x={0} y={178} width={c.W} height={64} fill="#D9AE7E" />
      <ClayWall x={-4} y={180} w={56} h={22} />
      <Hut x={104} y={180} s={1.55} wall={CLAY} roof={THATCH} door="#6A4226" />
      <Pot x={62} y={190} s={0.9} />
      <Pot x={76} y={194} s={0.7} color={CLAY_DARK} />
      <Path d="M0,200 Q120,192 360,206" stroke="#C49466" strokeWidth={1.2} fill="none" opacity={0.6} />
      <Glow c={c} name="love" cx={200} cy={170} r={56} color={c.p.glow} opacity={0.8} />
      {/* Mother rocks the coconut baby in her arms; he wiggles and giggles. */}
      <M a={sway(3, 1)} o={[196, 214]}>
        <Figure x={196} y={214} s={1.12} {...MOTHER} pose="hold" />
        <Coconut x={203} y={192} s={0.72} rot={-6} roll={sway(6, 3)} />
      </M>
      {/* Little hearts float up and fade. */}
      <M a={rise(10, 0.1, 0.6, 3)}>
        <Path d="M228,150 c-3,-4 -9,-1 -6,3 l6,6 l6,-6 c3,-4 -3,-7 -6,-3 Z" fill="#E58C7A" opacity={0.8} />
      </M>
      <M a={rise(10, 0.35, 0.82, 3)}>
        <Path d="M242,136 c-2,-3 -6,-1 -4,2 l4,4 l4,-4 c2,-3 -2,-5 -4,-2 Z" fill="#E58C7A" opacity={0.6} />
      </M>
      <M a={both(drift(14, -4), bob(2, 3))}>
        <Bird x={250} y={60} s={0.7} color={NOTE} />
      </M>
      <Grass c={c} y={204} seed={4} color="#A88458" count={8} height={6} />
      <Finish c={c} vignette={0.22} />
    </G>
  ),
  // 2 — the coconut boy rolls among the goats; the rich man stares from his clay gate
  (c: SceneCtx) => (
    <G>
      <Sky c={c} top={c.p.sky} bottom={c.p.skyLow} />
      <Glow c={c} name="sun" cx={70} cy={36} r={100} color={c.p.glow} opacity={0.7} />
      <Cloud x={190} y={46} s={0.8} color="#FBF0DA" opacity={0.85} />
      <Terraces c={c} y={112} rows={3} step={12} seed={11} />
      <Path d="M-20,250 L-20,150 Q120,120 250,150 Q310,164 380,176 L380,250 Z" fill={c.p.ground} />
      <ClayWall x={262} y={178} w={110} h={24} />
      <Gate x={300} y={180} s={1.05} />
      {/* The rich man leans forward to stare; his surprise marks pop. */}
      <M a={track([0, 0.3, 0.5, 0.8, 1], { r: [0, 0, -4, -4, 0] })} o={[300, 180]}>
        <Figure x={300} y={180} s={0.95} {...RICH} pose="out" flip />
      </M>
      <M a={track([0, 0.3, 0.4, 0.5, 1], { s: [1, 1, 1.25, 1, 1] })} o={[300, 112]}>
        <Path d="M292,112 l2,-8 M300,110 l0,-9 M308,112 l-2,-8" stroke={c.p.accent} strokeWidth={1.6} strokeLinecap="round" />
      </M>
      {/* The goats graze and frisk. */}
      <Goat x={62} y={176} s={1.05} graze head={nibble(0.1)} />
      <M a={hops(5, [[0.5, 0.7]])} o={[118, 206]}>
        <Goat x={118} y={206} s={1.15} head={sway(5, 2)} />
      </M>
      <Goat x={226} y={208} s={1} flip graze head={nibble(0.45)} />
      <Goat x={196} y={164} s={0.8} flip head={track([0, 0.2, 0.35, 0.6, 0.75, 1], { r: [0, 0, -8, -8, 0, 0] })} />
      {/* The coconut boy rolls ahead and back, his speed lines trailing. */}
      <M a={track([0, 0.1, 0.4, 0.55, 0.9, 1], { x: [0, 0, 18, 18, 0, 0], o: [0.8, 0.8, 1, 0.2, 0.2, 0.8] })}>
        <Path d="M138,190 l-16,0 M140,196 l-22,0 M138,202 l-14,0" stroke="#F6EBD8" strokeWidth={1.6} strokeLinecap="round" opacity={0.8} />
      </M>
      <M a={track([0, 0.1, 0.4, 0.55, 0.9, 1], { x: [0, 0, 18, 18, 0, 0] })}>
        <Coconut x={168} y={212} s={1.15} rot={18} roll={track([0, 0.1, 0.4, 0.55, 0.9, 1], { r: [0, 0, 60, 60, 0, 0] })} />
      </M>
      <Path d="M150,214 q-10,-3 -18,0" stroke={c.p.groundDeep} strokeWidth={1.2} fill="none" opacity={0.5} />
      <Grass c={c} y={180} seed={14} color={c.p.groundDeep} count={12} />
      <Finish c={c} vignette={0.22} />
    </G>
  ),
  // 3 — the older sisters turn up their noses; the youngest kneels to share a rice parcel
  (c: SceneCtx) => (
    <G>
      <Sky c={c} top={c.p.sky} bottom={c.p.skyLow} />
      <Glow c={c} name="sun" cx={300} cy={44} r={100} color={c.p.glow} opacity={0.7} />
      <Ridge c={c} y={118} amp={12} seed={6} color="#CBC08C" opacity={0.8} />
      <Terraces c={c} y={124} rows={3} step={12} seed={13} />
      <Path d="M-20,250 L-20,166 Q140,150 380,170 L380,250 Z" fill={c.p.ground} />
      <Path d="M-20,214 Q80,190 180,198 Q260,204 380,190 L380,206 Q260,220 180,214 Q80,208 -20,230 Z" fill="#D9B784" />
      <ShadeTree x={322} y={176} s={0.9} />
      {/* The older sisters toss their heads and lean away, baskets and all. */}
      <M a={track([0, 0.15, 0.35, 0.7, 0.9, 1], { r: [0, 0, -5, -5, 0, 0] })} o={[72, 206]}>
        <G transform="rotate(-4,72,206)">
          <Figure x={72} y={206} s={1.02} {...SIS_TEAL} pose="hold" flip />
        </G>
        <RiceBasket x={62} y={184} s={0.9} />
      </M>
      <M a={track([0, 0.22, 0.42, 0.75, 0.95, 1], { r: [0, 0, -5, -5, 0, 0] })} o={[112, 202]}>
        <G transform="rotate(-4,112,202)">
          <Figure x={112} y={202} s={1} {...SIS_PLUM} pose="down" flip />
        </G>
      </M>
      <RiceBasket x={124} y={204} s={0.9} />
      {/* The youngest leans in kindly and holds out the rice parcel. */}
      <M a={track([0, 0.15, 0.4, 0.75, 0.95, 1], { r: [0, 0, 4, 4, 0, 0] })} o={[222, 214]}>
        <Figure x={222} y={214} s={1.05} {...YOUNGEST} pose="out" sitting />
      </M>
      <RiceBasket x={206} y={216} s={0.9} />
      <M a={track([0, 0.15, 0.4, 0.75, 0.95, 1], { x: [0, 0, 6, 6, 0, 0], y: [0, 0, 2, 2, 0, 0] })}>
        <Parcel x={246} y={188} s={1} />
      </M>
      {/* The coconut boy bounces with joy at her kindness. */}
      <M a={hops(5, [[0.45, 0.6], [0.62, 0.77]])} o={[272, 214]}>
        <Coconut x={272} y={214} s={1.05} flip roll={sway(6, 2)} />
      </M>
      <Goat x={300} y={216} s={0.75} flip graze head={nibble(0.2)} />
      <Grass c={c} y={190} seed={9} color={c.p.groundDeep} count={10} />
      <Finish c={c} vignette={0.22} />
    </G>
  ),
  // 4 — a gentle young man plays the flute under the shade tree; the youngest peeks in wonder
  (c: SceneCtx) => (
    <G>
      <Sky c={c} top={c.p.sky} mid="#F6E2B8" bottom={c.p.skyLow} />
      <Glow c={c} name="sun" cx={180} cy={30} r={120} color={c.p.glow} opacity={0.7} />
      <Terraces c={c} y={118} rows={3} step={12} seed={17} />
      <Path d="M-20,250 L-20,170 Q100,138 220,146 Q300,152 380,172 L380,250 Z" fill={c.p.ground} />
      <ShadeTree x={150} y={176} s={1.45} />
      <Glow c={c} name="music" cx={150} cy={150} r={70} color={c.p.glow} opacity={0.6} />
      {/* He sways gently as he plays the flute. */}
      <M a={sway(2.5, 2)} o={[140, 190]}>
        <Figure x={140} y={190} s={1.05} {...HERO} pose="hold" sitting />
        <Flute x={154} y={146} s={0.75} rot={-14} />
      </M>
      {/* Music notes drift up and away, one after another. */}
      <M a={rise(10, 0.05, 0.5, 6)}>
        <Notes x={172} y={130} />
      </M>
      <M a={rise(10, 0.25, 0.7, 6)}>
        <Notes x={196} y={104} s={0.8} opacity={0.7} />
      </M>
      <M a={rise(10, 0.4, 0.84, 6)}>
        <Notes x={218} y={84} s={0.6} opacity={0.5} />
      </M>
      {/* The goats graze, nodding along. */}
      <Goat x={62} y={196} s={0.9} graze head={nibble(0.1)} />
      <Goat x={90} y={214} s={0.75} flip graze head={nibble(0.5)} />
      {/* The youngest rises on tiptoe behind the bush to peek, then ducks back. */}
      <M a={track([0, 0.15, 0.35, 0.75, 0.92, 1], { y: [0, 0, -5, -5, 0, 0], r: [0, 0, -3, -3, 0, 0] })} o={[276, 196]}>
        <Figure x={276} y={196} s={0.98} {...YOUNGEST} pose="hold" flip />
      </M>
      <Bush x={272} y={202} s={1.1} />
      <M a={flicker(0.3, 1)} o={[250, 140]}>
        <Sparkle x={250} y={140} r={3} color="#FFF4D2" />
      </M>
      <M a={track([0, 0.4, 0.65, 0.9, 1], { o: [1, 1, 0.3, 1, 1] })} o={[238, 160]}>
        <Sparkle x={238} y={160} r={2} color="#FFF4D2" />
      </M>
      <Grass c={c} y={196} seed={19} color={c.p.groundDeep} count={10} />
      <Finish c={c} vignette={0.22} />
    </G>
  ),
  // 5 — the clay courtyard full of wedding gifts: gold, peach silk, fat pigs
  (c: SceneCtx) => (
    <G>
      <Sky c={c} top={c.p.sky} bottom={c.p.skyLow} />
      <Glow c={c} name="sun" cx={180} cy={20} r={130} color={c.p.glow} opacity={0.7} />
      <Ridge c={c} y={96} amp={10} seed={3} color="#CBC08C" opacity={0.7} />
      <ClayWall x={-4} y={132} w={368} h={34} />
      <Gate x={180} y={134} s={1.2} />
      <Rect x={0} y={132} width={c.W} height={110} fill="#D6A678" />
      {[150, 172, 200].map((yy) => (
        <Path key={yy} d={`M0,${yy} L${c.W},${yy}`} stroke="#BE8C5E" strokeWidth={1} opacity={0.6} />
      ))}
      <Glow c={c} name="gold" cx={176} cy={176} r={40} color={GOLD} opacity={0.55} />
      <Pot x={176} y={194} s={1.5} gold />
      {/* The gold glints. */}
      <M a={track([0, 0.1, 0.2, 0.3, 1], { s: [1, 1, 1.5, 1, 1] })} o={[160, 148]}>
        <Sparkle x={160} y={148} r={3} color="#FFF4D2" />
      </M>
      <M a={track([0, 0.5, 0.6, 0.7, 1], { s: [1, 1, 1.5, 1, 1] })} o={[194, 152]}>
        <Sparkle x={194} y={152} r={2.4} color="#FFF4D2" />
      </M>
      <SilkStack x={124} y={196} s={1.1} />
      <SilkStack x={226} y={198} s={1} />
      {/* The fat pigs trot on the spot and snuffle about. */}
      <M a={both(bob(1.2, 4), sway(3, 2))} o={[92, 220]}>
        <Pig x={92} y={220} s={0.95} />
      </M>
      <M a={both(bob(1.2, 4, 0.12), drift(5, 0))} o={[150, 224]}>
        <Pig x={150} y={224} s={0.9} />
      </M>
      <M a={both(bob(1.2, 4, 0.25), drift(-5, 0))} o={[212, 226]}>
        <Pig x={212} y={226} s={0.9} flip />
      </M>
      <M a={both(bob(1.2, 4, 0.37), sway(-3, 2))} o={[262, 220]}>
        <Pig x={262} y={220} s={0.85} flip />
      </M>
      {/* The rich man throws up his hands in amazement; mother and son look on proudly. */}
      <M a={hops(4, [[0.2, 0.4], [0.45, 0.65]])} o={[300, 206]}>
        <Figure x={300} y={206} s={1.05} {...RICH} pose="up" flip />
      </M>
      <M a={sway(2, 1)} o={[46, 208]}>
        <Figure x={46} y={208} s={1} {...MOTHER} pose="down" />
      </M>
      <M a={hops(4, [[0.6, 0.78]])} o={[70, 210]}>
        <Coconut x={70} y={210} s={0.65} roll={sway(8, 1)} />
      </M>
      <Finish c={c} vignette={0.22} />
    </G>
  ),
  // 6 — wedding feast: the shell opens in a soft glow and a young man steps out
  (c: SceneCtx) => (
    <G>
      <Sky c={c} top={c.p.sky} mid="#F7E0B0" bottom={c.p.skyLow} />
      <Terraces c={c} y={110} rows={2} step={12} seed={21} />
      <ClayWall x={-4} y={142} w={368} h={24} />
      <Rect x={0} y={140} width={c.W} height={102} fill="#D9AE7E" />
      <Bunting x1={-4} x2={364} y={30} sag={14} />
      {/* Guests cheer; mother waves. */}
      <M a={bob(2, 2)} o={[60, 174]}>
        <Figure x={44} y={170} s={0.85} {...VILLAGER} pose="up" />
        <Figure x={74} y={174} s={0.8} {...SIS_TEAL} pose="down" flip />
      </M>
      <M a={bob(2, 2, 0.25)} o={[314, 174]}>
        <Figure x={300} y={170} s={0.85} {...VILLAGER} pose="up" flip />
      </M>
      <M a={sway(4, 2)} o={[330, 174]}>
        <Figure x={330} y={174} s={0.82} {...MOTHER} pose="wave" flip />
      </M>
      <Rect x={28} y={196} width={74} height={12} rx={3} fill="#B04A36" />
      <Circle cx={46} cy={194} r={5} fill="#F6EBD8" />
      <Circle cx={66} cy={194} r={5} fill="#E9B44C" />
      <Circle cx={86} cy={194} r={5} fill="#9DB25A" />
      <Glow c={c} name="open" cx={170} cy={150} r={96} color={c.p.glow} opacity={1} />
      {/* The soft light around the opening shell swells and its rays turn slowly. */}
      <M a={both(sway(8, 1), track([0, 0.3, 0.6, 1], { s: [1, 1.08, 1.08, 1] }))} o={[170, 150]}>
        <Circle cx={170} cy={150} r={34} fill="#FFF6DC" opacity={0.5} />
        {Array.from({ length: 10 }, (_, i) => {
          const a = (i / 10) * Math.PI * 2;
          return (
            <Path key={i} d={`M${170 + Math.cos(a) * 44},${150 + Math.sin(a) * 44} L${170 + Math.cos(a) * 58},${150 + Math.sin(a) * 58}`} stroke="#FFF1C4" strokeWidth={2} strokeLinecap="round" opacity={0.8} />
          );
        })}
      </M>
      {/* The two shell halves rock open wider as he steps out and waves. */}
      <M a={track([0, 0.1, 0.35, 0.75, 0.95, 1], { r: [0, 0, -10, -10, 0, 0] })} o={[140, 204]}>
        <HalfShell x={140} y={204} s={1.1} rot={-16} />
      </M>
      <M a={track([0, 0.1, 0.35, 0.75, 0.95, 1], { r: [0, 0, 10, 10, 0, 0] })} o={[202, 204]}>
        <HalfShell x={202} y={204} s={1.1} rot={16} />
      </M>
      <M a={both(track([0, 0.15, 0.35, 0.75, 0.95, 1], { y: [0, 0, -4, -4, 0, 0] }), sway(2, 2))} o={[170, 200]}>
        <Figure x={170} y={200} s={1.15} {...HERO} pose="wave" />
      </M>
      <M a={flicker(0.3, 2)}>
        <Sparkle x={140} y={120} r={4} color="#FFFFFF" />
        <Sparkle x={204} y={110} r={3} color="#FFFFFF" />
        <Sparkle x={128} y={160} r={2.4} color="#FFFFFF" />
      </M>
      {/* The youngest gazes on as a heart floats up. */}
      <M a={sway(-2, 1)} o={[248, 206]}>
        <Figure x={248} y={206} s={1.05} {...YOUNGEST} pose="hold" flip />
      </M>
      <M a={rise(10, 0.2, 0.75, 2)}>
        <Path d="M262,128 c-3,-4 -9,-1 -6,3 l6,6 l6,-6 c3,-4 -3,-7 -6,-3 Z" fill="#E58C7A" />
      </M>
      <Finish c={c} vignette={0.2} />
    </G>
  ),
  // 7 — daytime study: low desk, scrolls, a little oil lamp; his wife sews nearby
  (c: SceneCtx) => (
    <G>
      <Rect x={0} y={0} width={c.W} height={c.H} fill="#D7A272" />
      {[40, 80, 120].map((yy) => (
        <Rect key={yy} x={0} y={yy} width={c.W} height={1.4} fill={CLAY_DARK} opacity={0.25} />
      ))}
      <Rect x={124} y={28} width={112} height={72} rx={4} fill="#8A5A3A" />
      <G>
        <Rect x={130} y={34} width={100} height={60} fill={c.p.sky} />
        <Rect x={130} y={70} width={100} height={24} fill={TERRACES[0]} />
        <Path d="M130,78 Q180,72 230,80" stroke="#EDE2AE" strokeWidth={1} fill="none" />
        <Path d="M130,86 Q180,92 230,84" stroke="#EDE2AE" strokeWidth={1} fill="none" />
        <Circle cx={204} cy={50} r={8} fill="#FFF3D2" />
        {[146, 164, 182, 200, 218].map((bx) => (
          <Rect key={bx} x={bx - 1.4} y={34} width={2.8} height={60} fill="#8A5A3A" />
        ))}
      </G>
      <Rect x={0} y={170} width={c.W} height={72} fill="#B9845A" />
      <Rect x={0} y={170} width={c.W} height={3} fill="#9A6A44" />
      <Rect x={40} y={162} width={210} height={12} rx={4} fill="#C9A86A" opacity={0.6} />
      <Rect x={108} y={176} width={110} height={8} rx={2} fill="#7A4E30" />
      <Rect x={114} y={184} width={6} height={20} fill="#6A4226" />
      <Rect x={206} y={184} width={6} height={20} fill="#6A4226" />
      <Glow c={c} name="lamp" cx={200} cy={164} r={60} color={c.p.glow} opacity={0.85} />
      <Ellipse cx={200} cy={174} rx={7} ry={2.6} fill={CLAY_DARK} />
      <Path d="M193,174 Q200,166 207,174 Z" fill={CLAY} />
      {/* The little lamp flame wavers. */}
      <M a={waver} o={[200, 166]}>
        <Path d="M200,166 Q197,160 200,154 Q203,160 200,166 Z" fill="#F7B54A" />
      </M>
      <Rect x={124} y={170} width={30} height={6} rx={1} fill="#F6EBD8" />
      <Rect x={122} y={169} width={3} height={8} rx={1.5} fill="#8A5A3A" />
      <Rect x={153} y={169} width={3} height={8} rx={1.5} fill="#8A5A3A" />
      <Rect x={172} y={168} width={8} height={8} rx={1} fill="#3A2618" />
      <Path d="M184,170 L188,156" stroke="#5A3A20" strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M188,170 L191,157" stroke="#5A3A20" strokeWidth={1.4} strokeLinecap="round" />
      {[20, 34, 48].map((sx, i) => (
        <G key={sx}>
          <Rect x={sx} y={150 - i * 2} width={8} height={24 + i * 2} rx={3} fill="#EADBB8" />
          <Rect x={sx} y={150 - i * 2} width={8} height={3} rx={1.5} fill="#B04A36" />
        </G>
      ))}
      {/* He nods over his scroll as he reads; she draws her needle and thread up and down. */}
      <M a={track([0, 0.2, 0.3, 0.5, 0.6, 1], { r: [0, 0, 3, 3, 0, 0] })} o={[128, 204]}>
        <Figure x={128} y={204} s={1.1} {...HERO} pose="hold" sitting />
      </M>
      <M a={sway(-1.5, 2)} o={[286, 206]}>
        <Figure x={286} y={206} s={1.05} {...YOUNGEST} pose="hold" sitting flip />
      </M>
      <Rect x={258} y={182} width={18} height={8} rx={3} fill="#EBA9A6" opacity={0.8} />
      <M a={track([0, 0.25, 0.5, 0.75, 1], { sy: [1, 1.25, 1, 1.25, 1] })} o={[268, 182]}>
        <Path d="M268,182 Q262,168 270,160" stroke="#F6EBD8" strokeWidth={0.8} fill="none" />
      </M>
      <Finish c={c} vignette={0.26} />
    </G>
  ),
  // 8 — home by the rice fields: forgiving smiles, shy sisters, mother at the gate
  (c: SceneCtx) => (
    <G>
      <Sky c={c} top={c.p.sky} mid="#F6E2B8" bottom={c.p.skyLow} />
      <Glow c={c} name="sun" cx={200} cy={40} r={130} color={c.p.glow} opacity={0.75} />
      <Sun cx={200} cy={40} r={14} color="#FFF3D2" />
      <Ridge c={c} y={112} amp={12} seed={7} color="#CBC08C" opacity={0.8} />
      <Terraces c={c} y={120} rows={3} step={13} seed={23} />
      <Rect x={0} y={176} width={c.W} height={66} fill="#D9AE7E" />
      <ClayWall x={270} y={180} w={100} h={24} />
      <Gate x={310} y={182} s={1} />
      {/* Mother waves warmly from the gate. */}
      <M a={sway(4, 2)} o={[310, 182]}>
        <Figure x={310} y={182} s={0.92} {...MOTHER} pose="wave" flip />
      </M>
      <Pot x={262} y={190} s={0.8} />
      {/* The shy sisters bow their heads a little lower, one then the other. */}
      <M a={track([0, 0.15, 0.35, 0.65, 0.85, 1], { r: [0, 0, 5, 5, 0, 0] })} o={[60, 212]}>
        <G transform="rotate(12,60,212)">
          <Figure x={60} y={212} s={1} {...SIS_TEAL} pose="down" />
        </G>
      </M>
      <M a={track([0, 0.25, 0.45, 0.72, 0.92, 1], { r: [0, 0, 5, 5, 0, 0] })} o={[100, 212]}>
        <G transform="rotate(12,100,212)">
          <Figure x={100} y={212} s={1} {...SIS_PLUM} pose="down" />
        </G>
      </M>
      <Glow c={c} name="couple" cx={190} cy={170} r={70} color={c.p.glow} opacity={0.5} />
      {/* He reaches out to forgive them; his wife nods along beside him. */}
      <M a={track([0, 0.2, 0.4, 0.7, 0.9, 1], { r: [0, 0, -4, -4, 0, 0] })} o={[176, 214]}>
        <Figure x={176} y={214} s={1.12} {...OFFICIAL} pose="out" flip />
      </M>
      <M a={track([0, 0.3, 0.42, 0.54, 0.66, 1], { r: [0, 0, -3, 0, -3, 0] })} o={[212, 214]}>
        <Figure x={212} y={214} s={1.06} {...YOUNGEST} pose="down" flip />
      </M>
      <M a={both(drift(16, -4), bob(2, 3))}>
        <Bird x={110} y={56} s={0.8} color={NOTE} />
      </M>
      <M a={both(drift(16, -4), bob(2, 3, 0.3))}>
        <Bird x={128} y={66} s={0.6} color={NOTE} wing="down" />
      </M>
      <Grass c={c} y={204} seed={27} color="#A88458" count={8} height={6} />
      <Finish c={c} vignette={0.22} />
    </G>
  ),
];


export const SO_DUA: StoryScenes = { cover, pages };
