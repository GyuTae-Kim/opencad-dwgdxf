/**
 * 방의 전개도 그림(ROOMELEV — 819차): 벽의 왼쪽 끝과 바닥이 만나는 데가 (0, 0)인 mm 좌표. 화면을 모른다. 규칙은 모두 정한 것이다
 *  - 벽의 테두리(바닥과 천장), 문 · 창 · 트인 데의 테두리와 부호, 튀어나온 데의 모서리 줄, 문에서 끊긴 걸레받이와 몰딩, 가로와 세로 치수, 제목
 *  - 높이를 모르는 문과 창은 그리지 않고 그 자리에 「?」를 적는다. 짐작한 높이로 그리지 않는다. 문의 폭은 알므로 걸레받이는 끊는다
 *  - 펼쳐 이으면 벽마다의 글자를 위에 적고, 벽과 벽 사이의 줄이 방의 구석이다. 왼쪽의 세로 치수는 첫 벽의 것이라, 문과 창마다 높이(H)와 바닥에서의 높이(FL+)를 부호 밑에 적는다
 */
import type { Vec2 } from '../../core/model';
import type { HoleKind } from '../wallqty/read';
import type { Step } from './walls';

/** 폭과 높이는 mm. z0 = 바닥에서 아래 끝까지, z1 = 위 끝까지. 모르면 null */
export interface OpenSpec {
  x0: number;
  x1: number;
  kind: HoleKind;
  z0: number | null;
  z1: number | null;
  mark: string;
}
export interface WallSpec {
  letter: string;
  w: number;
  steps: Step[];
  opens: OpenSpec[];
}
export interface ElevSpec {
  name: string;
  walls: WallSpec[];
  /** 천장 높이, 걸레받이와 몰딩의 높이(없으면 0) */
  tall: number;
  skirt: number;
  mould: number;
  /** 축척의 분모. 글자 높이를 정한다 */
  scale: number;
  dims: boolean;
  /** 마감의 글을 넣는다 */
  said: boolean;
  /** 마감의 글: 벽 · 걸레받이 · 천장. 없으면 빈 글 */
  stuff: { wall: string; base: string; ceiling: string };
}
/** 그림의 갈래마다 제 도면층에 놓는다 */
export const PARTS = ['wall', 'edge', 'door', 'window', 'base', 'text', 'dim'] as const;
export type Part = (typeof PARTS)[number];
export interface Picture {
  boxes: { x0: number; y0: number; x1: number; y1: number; on: Part }[];
  lines: { a: Vec2; b: Vec2; on: Part }[];
  /** 가운데(mid)나 왼쪽에 맞춘 글. at = 글의 가운데 높이 */
  words: { text: string; at: Vec2; h: number; mid: boolean }[];
  /** 가로 치수의 줄(벽에 가까운 것부터): 바닥에서 재고 y에 놓는다 */
  flats: { y: number; at: number[] }[];
  /** 세로 치수의 줄: 왼쪽 끝에서 재고 x에 놓는다 */
  uprights: { x: number; at: number[] }[];
}
/** 글자 높이(mm): 종이에서 2.5 mm */
export const textTall = (scale: number): number => 2.5 * scale;
type Bit = [number, number];
/** 구간에서 구간들을 뺀 것 */
export function without(a: number, b: number, by: readonly Bit[]): Bit[] {
  let out: Bit[] = [[a, b]];
  for (const [p, q] of by) out = out.flatMap(([x, y]): Bit[] => (q <= x || p >= y ? [[x, y]] : [...(p > x ? [[x, p] as Bit] : []), ...(q < y ? [[q, y] as Bit] : [])]));
  return out.filter(([x, y]) => y - x > 0.5);
}
/** 차례로 늘어놓고 0.5 mm 안의 것은 하나로 */
export const apart = (l: readonly number[]): number[] => [...l].sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1]! > 0.5);
/** 글의 어림한 폭 */
export const wideOf = (s: string, h: number): number => [...s].reduce((n, c) => n + (c.codePointAt(0)! > 0x2e80 ? 1.05 : 0.75), 0) * h;
/** 높이를 알아 그릴 수 있는 것. 천장보다 높으면 천장까지 */
export const drawable = (o: OpenSpec, tall: number): { z0: number; z1: number } | null => (o.kind === 'unsure' || o.z0 === null || o.z1 === null || o.z0 >= tall || o.z1 - o.z0 <= 0 ? null : { z0: o.z0, z1: Math.min(tall, o.z1) });

export function drawElev(s: ElevSpec, words: { base: string; mould: string; ceiling: string; wall: string }): Picture {
  const { tall, skirt, mould } = s;
  const th = textTall(s.scale);
  const out: Picture = { boxes: [], lines: [], words: [], flats: [], uprights: [] };
  const strip = s.walls.length > 1;
  const long = s.walls.reduce((n, w) => n + w.w, 0);
  const xs: number[] = [0];
  const ends: number[] = [0];
  const levels: number[] = [0, tall];
  let left = '';
  let ox = 0;
  if (strip) out.boxes.push({ x0: 0, y0: 0, x1: long, y1: tall, on: 'wall' });
  for (const [i, w] of s.walls.entries()) {
    const x = (v: number): number => ox + v;
    if (!strip) out.boxes.push({ x0: 0, y0: 0, x1: w.w, y1: tall, on: 'wall' });
    else if (i) out.lines.push({ a: { x: ox, y: 0 }, b: { x: ox, y: tall }, on: 'wall' });
    const seen = w.opens.map((o) => ({ o, z: drawable(o, tall) }));
    for (const { o, z } of seen) {
      const c = x((o.x0 + o.x1) / 2);
      xs.push(x(o.x0), x(o.x1));
      if (!z) {
        out.words.push({ text: `${o.mark} ?`.trim(), at: { x: c, y: tall / 2 }, h: th, mid: true });
        continue;
      }
      const on: Part = o.kind === 'door' ? 'door' : o.kind === 'window' ? 'window' : 'edge';
      out.boxes.push({ x0: x(o.x0), y0: z.z0, x1: x(o.x1), y1: z.z1, on });
      if (!i) levels.push(z.z0, z.z1);
      if (o.kind === 'open') out.lines.push({ a: { x: x(o.x0), y: z.z0 }, b: { x: x(o.x1), y: z.z1 }, on }, { a: { x: x(o.x0), y: z.z1 }, b: { x: x(o.x1), y: z.z0 }, on });
      const lines = [...(o.mark ? [o.mark] : []), ...(strip && s.dims ? [`H${Math.round(o.z1! - o.z0!)}`, ...(z.z0 > 0.5 ? [`FL+${Math.round(z.z0)}`] : [])] : [])];
      lines.forEach((text, n) => out.words.push({ text, at: { x: c, y: (z.z0 + z.z1) / 2 + ((lines.length - 1) / 2 - n) * 1.6 * th }, h: th, mid: true }));
    }
    // 모서리 줄: 문과 창에 가린 데는 긋지 않는다
    for (const at of apart(w.steps.map((q) => q.x)))
      if (at > 0.5 && at < w.w - 0.5) {
        for (const [p, q] of without(0, tall, seen.flatMap(({ o, z }): Bit[] => (z && o.x0 < at - 0.5 && o.x1 > at + 0.5 ? [[z.z0, z.z1]] : [])))) out.lines.push({ a: { x: x(at), y: p }, b: { x: x(at), y: q }, on: 'edge' });
        xs.push(x(at));
      }
    // 걸레받이와 몰딩: 거기까지 내려오거나 올라간 문과 창에서 끊긴다
    const foot = (o: OpenSpec): boolean => o.kind === 'door' || o.kind === 'open' || o.kind === 'unsure' || (o.z0 !== null && o.z0 < skirt);
    if (skirt > 0 && skirt < tall) for (const [p, q] of without(0, w.w, w.opens.filter(foot).map((o): Bit => [o.x0, o.x1]))) out.lines.push({ a: { x: x(p), y: skirt }, b: { x: x(q), y: skirt }, on: 'base' });
    if (mould > 0 && mould < tall - skirt) for (const [p, q] of without(0, w.w, seen.flatMap(({ o, z }): Bit[] => (z && z.z1 > tall - mould ? [[o.x0, o.x1]] : [])))) out.lines.push({ a: { x: x(p), y: tall - mould }, b: { x: x(q), y: tall - mould }, on: 'base' });
    // 벽의 마감: 문도 창도 없는 가장 넓은 데에. 들지 않으면 제목 밑에
    if (s.stuff.wall) {
      const free = without(0, w.w, w.opens.map((o): Bit => [o.x0, o.x1])).reduce<Bit>((m, b) => (b[1] - b[0] > m[1] - m[0] + 0.5 ? b : m), [0, 0]);
      if (free[1] - free[0] > wideOf(s.stuff.wall, th) + th) out.words.push({ text: s.stuff.wall, at: { x: x((free[0] + free[1]) / 2), y: 0.62 * tall }, h: th, mid: true });
      else left = `${words.wall} ${s.stuff.wall}`;
    }
    if (strip) out.words.push({ text: w.letter, at: { x: ox + w.w / 2, y: tall + 1.8 * th }, h: 1.4 * th, mid: true });
    ox += w.w;
    xs.push(ox);
    ends.push(ox);
  }
  const row = 3.2 * th;
  let deep = 0;
  if (s.dims) {
    const all = [apart(xs), ...(strip ? [apart(ends)] : []), [0, long]].filter((l, i, rows) => !i || l.length !== rows[i - 1]!.length);
    out.flats = all.map((at, i) => ({ y: -(i + 1) * row, at }));
    // 치수가 한 줄뿐인 벽도 제목은 다른 벽과 같은 높이에
    deep = (strip ? 3 : 2) * row;
    const ys = apart(levels);
    out.uprights = [...(ys.length > 2 ? [{ x: -row, at: ys }] : []), { x: ys.length > 2 ? -2 * row : -row, at: [0, tall] }];
  }
  const y = -deep - 3 * th;
  out.words.push({ text: `${[s.name, strip ? s.walls.map((w) => w.letter).join('\u00b7') : s.walls[0]!.letter].filter(Boolean).join(' ')}  1/${s.scale}`, at: { x: 0, y }, h: 1.4 * th, mid: false });
  const under = [left, ...(skirt > 0 ? [[words.base, s.stuff.base, `H${Math.round(skirt)}`].filter(Boolean).join(' ')] : s.stuff.base ? [`${words.base} ${s.stuff.base}`] : []), ...(mould > 0 ? [`${words.mould} H${Math.round(mould)}`] : []), ...(s.stuff.ceiling ? [`${words.ceiling} ${s.stuff.ceiling}`] : [])].filter(Boolean);
  if (under.length) out.words.push({ text: under.join(' / '), at: { x: 0, y: y - 2.2 * th }, h: th, mid: false });
  return out;
}

// --- 평면의 방향 표시 ----------------------------------------------------------------------------

/** 벽 하나를 바라보는 표시: 동그라미의 가운데(방의 자리에서 잰 것)와 바라보는 쪽. 모두 도면의 방향으로 놓인 mm */
export interface SignSpec {
  letter: string;
  at: Vec2;
  look: Vec2;
  /** 글자 높이: 작은 방에서는 동그라미들이 겹치지 않게 작다 */
  h: number;
}
export interface SignPicture {
  rounds: { c: Vec2; r: number }[];
  /** 벽을 가리키는 채운 세모 */
  heads: [Vec2, Vec2, Vec2][];
  words: { text: string; at: Vec2; h: number }[];
}
/** 동그라미의 반지름은 글자 높이의 이만큼 */
export const ROUND = 1.3;
export function drawSigns(signs: readonly SignSpec[]): SignPicture {
  const out: SignPicture = { rounds: [], heads: [], words: [] };
  for (const { letter, at, look, h } of signs) {
    const r = ROUND * h;
    const p = (f: number, s: number): Vec2 => ({ x: at.x + look.x * f + look.y * s, y: at.y + look.y * f - look.x * s });
    out.rounds.push({ c: at, r });
    // 동그라미에 닿는 두 줄이 만나는 데가 끝이다
    out.heads.push([p(Math.SQRT2 * r, 0), p(Math.SQRT1_2 * r, Math.SQRT1_2 * r), p(Math.SQRT1_2 * r, -Math.SQRT1_2 * r)]);
    out.words.push({ text: letter, at, h });
  }
  return out;
}
