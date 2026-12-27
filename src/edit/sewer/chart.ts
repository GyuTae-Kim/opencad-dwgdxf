/**
 * 관로 종단도의 그림(SEWER — 812차). 왼쪽 위가 (0, 0)이고 오른쪽과 아래로(음수) 잰 m. 규칙은 모두 정한 것이다
 *  - 가로는 줄기의 처음에서 구간을 따라 잰 거리 그대로이고, 세로는 가로와 세로의 축척의 비만큼 늘인다
 *  - 관은 안쪽의 바닥과 윗면을 그린다. 두께가 종이에서 0.3 mm를 넘으면 바깥도 가늘게. 선은 맨홀의 벽에서 끊기고, 두 벽 사이의 단차가 보인다
 *  - 옆에서 들어오는 관은 그 높이에 동그란 구멍으로
 *  - 표에서 맨홀에 들어오는 값과 나가는 값이 다르면 둘을 나란히 적는다: 왼쪽이 들어오는 것, 오른쪽이 나가는 것
 *  - 세로 기준 높이는 가장 낮은 관의 아래에 드는 좋은 눈금이다. 사람이 정한 것이 관보다 높으면 쓰지 않는다
 */
import type { Vec2 } from '../../core/model';
import { fixed } from '../points/frame';
import { type Leg, topOf } from './levels';

export type Ink = 'land' | 'pipe' | 'thin' | 'hole' | 'line';
export type Item = { k: 'path'; pts: Vec2[]; ink: Ink; shut?: boolean } | { k: 'text'; text: string; at: Vec2; h: number; turn: number; align: 'left' | 'mid' | 'right' };
export interface ChartNode {
  name: string;
  ground: number | null;
  /** 들어오는 구간들 가운데 이 줄기의 것이 아닌 것 */
  others: Leg[];
}
export interface ChartIn {
  title: string;
  notes: string[];
  nodes: ChartNode[];
  /** nodes[i] → nodes[i + 1] */
  legs: Leg[];
  h: number;
  hs: number;
  vs: number;
  /** 사람이 정한 세로 기준 높이 */
  base: number | null;
  /** 맨홀의 지름(m) */
  size: number;
  places: number;
  /** 구간의 글: 관경과 기울기 */
  says: (l: Leg) => string;
  word: (ko: string) => string;
}
export interface Chart {
  items: Item[];
  w: number;
  tall: number;
  base: number;
  /** 사람이 정한 기준 높이가 높아 쓰지 않았다 */
  high: boolean;
}
/** 1 · 2 · 5의 10배수 가운데 v보다 작지 않은 것 */
const nice = (v: number): number => ((p) => [1, 2, 5, 10].map((m) => m * p).find((m) => m >= v * (1 - 1e-9))!)(10 ** Math.floor(Math.log10(v)));
const digits = (step: number): number => [0, 1, 2, 3].find((d) => Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-6) ?? 3;

export function chartOf({ title, notes, nodes, legs, h, hs, vs, base: asked, size, places, says, word }: ChartIn): Chart {
  const items: Item[] = [];
  const text = (t: string, x: number, y: number, o: { h?: number; turn?: number; align?: 'left' | 'mid' | 'right' } = {}): void => void (t && items.push({ k: 'text', text: t, at: { x, y }, h: (o.h ?? 1) * h, turn: o.turn ?? 0, align: o.align ?? 'left' }));
  const path = (ink: Ink, pts: Vec2[], shut = false): void => void (pts.length > 1 && items.push({ k: 'path', pts, ink, ...(shut ? { shut } : {}) }));
  const up = hs / vs;
  const at = [0];
  for (const l of legs) at.push(at.at(-1)! + l.span.long);
  const v = (z: number | null | undefined): string => (z === null || z === undefined ? '' : fixed(z, places));
  /** 들어오는 것과 나가는 것. 같은 글이면 하나만 */
  const pair = (a: string, b: string): string[] => (a && b && a !== b ? [a, b] : [a || b]);
  const cells: { name: string; node?: (i: number) => string[]; span?: (l: Leg) => string }[] = [
    { name: word('구간 거리(m)'), span: (l) => fixed(l.span.long, 2) },
    { name: word('누가거리(m)'), node: (i) => [fixed(at[i]!, 2)] },
    { name: word('지반고(m)'), node: (i) => [v(nodes[i]!.ground)] },
    { name: word('관저고(m)'), node: (i) => pair(v(legs[i - 1]?.down), v(legs[i]?.up)) },
    { name: word('토피(m)'), node: (i) => pair(v(legs[i - 1]?.coverDown), v(legs[i]?.coverUp)) },
    { name: word('관경과 기울기'), span: says },
  ];
  /** 한글과 한자는 넓다 */
  const wideOf = (t: string): number => [...t].reduce((n, ch) => n + (ch.codePointAt(0)! > 0x2e7f ? 1.05 : 0.85), 0) * h;
  const label = cells.reduce((m, c) => Math.max(m, wideOf(c.name)), 11 * h) + 1.4 * h;
  const X = (s: number): number => label + 2 * h + s;
  const right = X(at.at(-1)!) + 3 * h;

  // 높이의 두 끝
  let [lo, hi] = [Infinity, -Infinity];
  const see = (z: number | null): void => void (z !== null && ([lo, hi] = [Math.min(lo, z), Math.max(hi, z)]));
  for (const l of legs) {
    for (const p of l.land ?? []) see(p.z);
    for (const z of [l.up, l.down]) if (z !== null) (see(z - l.pipe.t / 1000), see(z + topOf(l.pipe)));
  }
  for (const n of nodes) (see(n.ground), n.others.forEach((l) => l.down !== null && (see(l.down), see(l.down + topOf(l.pipe)))));
  text(title, 0, -1.6 * h, { h: 1.6 });
  notes.forEach((n, i) => text(n, 0, -(3.8 + 1.8 * i) * h));
  let y = -(4.6 + 1.8 * notes.length) * h;
  if (!(hi >= lo)) return { items: [...items, { k: 'text', text: word('높이를 모름'), at: { x: label, y: y - h }, h, turn: 0, align: 'left' }], w: right, tall: -y + 2 * h, base: 0, high: false };
  const g = nice(0.01 * vs);
  const auto = Math.floor(lo / g - 0.5) * g;
  const high = asked !== null && asked > lo;
  const base = asked === null || high ? auto : asked;
  // 맨홀의 이름이 땅 위에 서는 만큼을 비운다
  const names = nodes.reduce((m, n) => Math.max(m, n.name.length), 1) * 0.85 * h + h;
  const ticks = Math.max(1, Math.ceil((hi - base) / g - 1e-9));
  const top = base + ticks * g;
  y -= names + (top - base) * up;
  const floor = y;
  const Y = (z: number): number => floor + (z - base) * up;

  // 눈금
  path('line', [{ x: label, y: floor }, { x: label, y: Y(top) }]);
  // 눈금이 촘촘하면 글이 겹친다: 몇에 하나만 적는다
  const every = Math.max(1, Math.ceil((1.6 * h) / (g * up)));
  for (let i = 0; i <= ticks; i++) {
    path('line', [{ x: label - 0.6 * h, y: Y(base + i * g) }, { x: label, y: Y(base + i * g) }]);
    if (i % every === 0) text(fixed(base + i * g, Math.max(digits(g), digits(base))), label - h, Y(base + i * g) + (i ? 0 : 0.8 * h), { align: 'right' });
  }

  // 땅
  const land: Vec2[][] = [];
  legs.forEach((l, i) => {
    if (!l.land) return;
    const own = l.land.map((p) => ({ x: X(at[i]! + p.s), y: Y(p.z) }));
    const last = land.at(-1);
    if (last && i && legs[i - 1]!.land) last.push(...own.slice(Math.abs(last.at(-1)!.y - own[0]!.y) < 1e-9 ? 1 : 0));
    else land.push(own);
  });
  for (const l of land) path('land', l);

  // 관: 맨홀의 벽에서 벽까지
  const r = Math.max(size / 2, 0.5 * h);
  legs.forEach((l, i) => {
    if (l.up === null || l.down === null) return;
    const [s0, s1] = [at[i]!, at[i + 1]!];
    const inset = l.span.long > 3 * r ? r : 0;
    const z = (s: number): number => l.up! + ((l.down! - l.up!) * (s - s0)) / (s1 - s0);
    const run = (ink: Ink, off: number): void => path(ink, [s0 + inset, s1 - inset].map((s) => ({ x: X(s), y: Y(z(s) + off) })));
    run('pipe', 0);
    run('pipe', l.pipe.d / 1000);
    if ((l.pipe.t / 1000 / vs) * 1000 >= 0.3) (run('thin', -l.pipe.t / 1000), run('thin', topOf(l.pipe)));
  });
  // 맨홀과 옆에서 들어오는 관
  nodes.forEach((n, i) => {
    const [a, b] = [legs[i - 1], legs[i]];
    const lows = [a?.down, b?.up, ...n.others.map((l) => l.down)].filter((v): v is number => v !== null && v !== undefined);
    const tops = [a && a.down !== null ? a.down + topOf(a.pipe) : null, b && b.up !== null ? b.up + topOf(b.pipe) : null].filter((v): v is number => v !== null);
    const x = X(at[i]!);
    const foot = lows.length ? lows.reduce((m, v) => Math.min(m, v), Infinity) : null;
    const head = n.ground ?? (tops.length ? tops.reduce((m, v) => Math.max(m, v), -Infinity) : null);
    if (foot !== null && head !== null) path('hole', [{ x: x - r, y: Y(head) }, { x: x - r, y: Y(foot) }, { x: x + r, y: Y(foot) }, { x: x + r, y: Y(head) }], true);
    for (const l of n.others) if (l.down !== null) path('pipe', Array.from({ length: 24 }, (_, k) => ((t) => ({ x: x + (l.pipe.d / 2000) * Math.cos(t), y: Y(l.down! + (l.pipe.d / 2000) * (1 + Math.sin(t))) }))((k * Math.PI) / 12)), true);
    path('line', [{ x, y: floor }, { x, y: Y(foot ?? base) }]);
    text(n.name, x, Y(head ?? foot ?? base) + 0.8 * h, { turn: Math.PI / 2 });
  });

  // 표
  // 좁은 구간의 글은 옆으로 밀어 적는다
  const twos = nodes.map((_, i) => cells.some((c) => c.node && c.node(i).length > 1));
  const seat: number[] = [];
  nodes.forEach((_, i) => seat.push(Math.max(X(at[i]!), i ? seat[i - 1]! + (twos[i - 1] ? 1.45 : 0.75) * h + (twos[i] ? 1.45 : 0.75) * h : -Infinity)));
  const end = Math.max(right, seat.at(-1)! + 3 * h);
  const wide = (t: string): number => 0.85 * h * t.length;
  path('line', [{ x: 0, y: floor }, { x: end, y: floor }]);
  let line = floor;
  for (const c of cells) {
    const spans = c.span ? legs.map(c.span) : [];
    /** 한 줄로 들지 않으면 세운다 */
    const stood = c.span ? spans.map((t, i) => wide(t) > seat[i + 1]! - seat[i]! - 0.6 * h) : [];
    const longest = (c.node ? nodes.flatMap((_, i) => c.node!(i)) : spans.filter((_, i) => stood[i])).reduce((m, t) => Math.max(m, wide(t)), 0);
    const tall = Math.max(2.6 * h, longest + 1.2 * h);
    const mid = line - tall / 2;
    text(c.name, 0.6 * h, mid - 0.5 * h);
    if (c.node) nodes.forEach((_, i) => ((l) => l.forEach((t, k) => text(t, seat[i]! + (l.length > 1 ? (k ? 0.75 : -0.75) * h : 0), mid, { turn: Math.PI / 2, align: 'mid' })))(c.node!(i)));
    else spans.forEach((t, i) => text(t, (seat[i]! + seat[i + 1]!) / 2, mid, { turn: stood[i] ? Math.PI / 2 : 0, align: 'mid' }));
    if (c.span) for (const x of seat) path('line', [{ x, y: line }, { x, y: line - tall }]);
    line -= tall;
    path('line', [{ x: 0, y: line }, { x: end, y: line }]);
  }
  for (const x of [0, label, end]) path('line', [{ x, y: floor }, { x, y: line }]);
  return { items, w: end, tall: -line, base, high };
}
