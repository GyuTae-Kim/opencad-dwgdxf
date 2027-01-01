/**
 * 바깥 포장과 경계석의 물량(PAVEQTY — 828차). 화면을 모른다. 자리와 길이는 mm, 넓이는 mm². AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이고, 한 장의 크기 · 줄눈 · 버리는 몫 · 켜의 두께 · 경계석의 폭은 앱이 정하지 않는다
 *  - 면마다 자재 하나다. 안에 홀로 든 도형(맨홀 · 나무 둘레 · 기둥)은 자재를 정하지 않았으면 빼고 「≥」로 말한다. 빼기로 한 것도 사람이 정한 넓이보다 작으면 빼지 않는다
 *  - 경계석은 두 자재가 맞닿은 선이다. 선 하나를 두 면이 나눠 가지므로 한 번만 센다. 두 줄로 그린 경계석(좁은 띠)은 한 줄로 보고, 마주 본 두 줄의 너머가 그 짝이다
 *  - 길이는 경계석의 가운데 줄에서 잰다: 선에서 어느 쪽에 놓이는지에 따라 호의 반지름과 귀의 두 변이 달라진다
 *  - 굽은 데 = 호 · 타원 · 스플라인과, 0.2° ~ 15°씩 한쪽으로 잇달아 꺾인 3 m까지의 선들(이웃한 것보다 훨씬 길면 곧은 변이다). 15° 넘게 꺾인 데가 귀다
 *  - 모르는 면에 닿은 선은 길이에 넣지 않고 따로 말한다
 * 일의 양: 토막의 수, 띠의 토막마다 그 둘레의 토막
 */
import type { Vec2 } from '../../core/model';
import { Grid, add, cross, dot, far, sub, unit } from '../runs/plane';
import { type Net, type Side, along } from './net';
import type { Read } from './read';

/** 경계석의 두 줄 사이로 보는 폭 · 겹쳐 그린 두 줄의 실오라기(mm) */
const [NARROW, HAIR] = [320, 4];
const DEG = Math.PI / 180;
/** 한 줄로 보는 꺾임 · 굽은 데의 꺾임 · 귀 */
const [STRAIGHT, CORNER] = [0.2 * DEG, 15 * DEG];
/** 굽은 데를 꺾은선으로 그렸다고 보는 가장 긴 선(mm) */
const CHORD = 3000;

/** pave = 포장, hole = 빼는 것(맨홀 · 나무 · 기둥), wall = 건물이나 담장 */
export type Role = 'pave' | 'hole' | 'wall';
/** 깔거나 다지는 켜 하나. t = 다진 뒤의 두께(mm), more = 다져 줄어드는 몫(%) */
export interface Bed {
  id: string;
  name: string;
  t: number | null;
  more: number | null;
}
export interface Kind {
  id: string;
  name: string;
  role: Role;
  /** 물매(%). 비우면 평면 넓이다 */
  slope: number | null;
  /** 한 장의 크기와 줄눈(mm), 버리는 몫(%). 장수로 시키지 않는 자재면 모두 비운다 */
  w: number | null;
  h: number | null;
  joint: number | null;
  waste: number | null;
  beds: Bed[];
}
export interface Kerb {
  id: string;
  name: string;
  /** 한 개의 길이와 폭, 줄눈(mm) */
  long: number | null;
  wide: number | null;
  joint: number | null;
  /** 굽은 데에서 쓰는 한 개의 길이와, 그것을 쓰는 가장 큰 반지름(mm). 반지름이 0이면 쓰지 않는다 */
  short: number | null;
  radius: number | null;
  /** 모서리석의 한 변(mm). 0이면 쓰지 않는다 */
  corner: number | null;
  waste: number | null;
}
/** 자재의 짝마다: 어느 경계석을 쓰고(없으면 null), 그린 선의 어느 쪽에 놓는지(자재의 id. 빈 글이면 선이 가운데) */
export interface Match {
  a: string;
  b: string;
  kerb: string | null;
  side: string;
}
/** 바깥(면이 아닌 데) */
export const OUT = 'out';
/** 둘러싼 포장에 넣음 · 세지 않음 */
export const [KEEP, SKIP] = ['+', '-'] as const;

export interface PaveIn {
  net: Net;
  reads: readonly (Read | null)[];
  /** 토막마다 그린 것의 블록과 도면층 */
  inkOf: (side: Side) => { layer: string; name: string } | null;
  kinds: readonly Kind[];
  /** 읽은 것(Read.key)마다의 자재 */
  by: ReadonlyMap<string, string>;
  /** 사람이 면 하나에 정한 것 */
  hands: readonly { p: Vec2; kind: string }[];
  /** 이보다 작은 것은 빼지 않는다(mm²). null이면 정하지 않음 */
  least: number | null;
  matches: readonly Match[];
  kerbs: readonly Kerb[];
}
export interface Plot {
  /** 면의 번호(1부터)와 net의 차례 */
  no: number;
  i: number;
  kind: string | null;
  read: Read | null;
  /** 넓이: 안에 든 도형을 뺀 것. 넣기로 한 것은 든다 */
  area: number;
  loops: Vec2[][];
  at: Vec2;
  /** 다른 면 안에 홀로 든 도형 */
  isle: boolean;
  /** 무엇인지 모르는 도형이나 뺄지 정하지 않은 것이 안에 들었다 */
  least: boolean;
  /** 사람이 이 면에 따로 정했다 */
  hand: boolean;
}
/** 한 짝에 놓인 토막: 그린 선과, 경계석의 가운데 줄의 길이 */
export interface Bit {
  pts: Vec2[];
  a: Vec2;
  b: Vec2;
  ta: Vec2;
  tb: Vec2;
  long: number;
  radius: number | null;
  turn: number;
  /** 왼쪽과 오른쪽의 자재 */
  u: string;
  v: string;
  /** 경계석의 가운데 줄이 그린 선에서 왼쪽으로 얼마나 비켰는지 */
  off: number;
  /** 두 줄로 그린 것의 폭 */
  drawn: number | null;
  /** 띠를 따라 이미 셈한 가운데 줄의 길이. 갈림길에서는 이웃한 변이 다른 줄의 것이라 이은 뒤에는 모른다 */
  heart?: number;
}
export interface Pair {
  a: string;
  b: string;
  straight: number;
  curve: number;
  /** 두 줄로 그린 데의 폭들(가장 좁은 것과 넓은 것) */
  drawn: [number, number] | null;
  lines: Vec2[][];
  /** 폭을 넣지 않아 가운데 줄의 길이를 모른다 */
  blind: boolean;
}
/** 귀와 귀 사이나 끝까지 한 줄로 이어진 것. short = 짧은 것을 쓰는 굽은 데 */
export interface Run {
  long: number;
  short: boolean;
  /** 고리로 닫혀 끝이 없다 */
  shut: boolean;
  /** 두 끝이 귀인지 */
  ends: number;
}
export interface KerbSum {
  straight: number;
  curve: number;
  runs: Run[];
  corners: { p: Vec2; turn: number }[];
  blind: boolean;
}
export interface Pave {
  plots: Plot[];
  pairs: Pair[];
  kerbs: Map<string, KerbSum>;
  /** 모르는 면에 닿은 선 */
  dark: { pts: Vec2[]; long: number }[];
  /** 둘레: 자재마다 다른 자재나 바깥과 맞닿은 길이(그린 선에서) */
  rims: Map<string, number>;
}
export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function paveOf(inp: PaveIn): Pave {
  const { net, kinds, by } = inp;
  const { areas, sides } = net;
  const known = (id: string | undefined): string | null => (id !== undefined && (id === KEEP || id === SKIP || kinds.some((k) => k.id === id)) ? id : null);
  const sidesOf = areas.map((): number[] => []);
  sides.forEach((s, i) => s.l !== s.r && (sidesOf[s.l]!.push(i), sidesOf[s.r]!.push(i)));
  const hand = new Map<number, string>();
  for (const x of inp.hands) ((k) => k > 0 && known(x.kind) !== null && hand.set(k, x.kind))(areaAt(net, x.p));

  // --- 좁은 띠, 안에 홀로 든 도형 ---------------------------------------------------------------
  const unread = (i: number): boolean => !inp.reads[i] && !hand.has(i);
  const isHair = (i: number): boolean => i > 0 && areas[i]!.wide < HAIR;
  const strip = areas.map((a, i) => i > 0 && (isHair(i) || (unread(i) && a.wide < NARROW && a.area > 5 * a.wide ** 2)));
  // 돌의 줄눈까지 그린 경계석에서 귀의 네모난 돌도 띠의 것이다: 띠의 짧은 끝에 꼭 맞닿았다
  for (let moved = true; moved; ) {
    moved = false;
    for (const s of sides) for (const [i, j] of [[s.l, s.r], [s.r, s.l]] as const) if (i && !strip[i] && strip[j] && !isHair(j) && unread(i) && areas[i]!.wide < NARROW && s.long < 1.1 * shortOf(net, sidesOf[j]!)) strip[i] = moved = true;
  }
  const isBand = (i: number): boolean => strip[i]!;
  const members = new Map<number, number[]>();
  areas.forEach((a, i) => i && ((l) => (l ? void l.push(i) : void members.set(a.comp, [i])))(members.get(a.comp)));
  /** 두른 선들이 한 블록이나 한 도면층의 것이면 그 이름 */
  const drawnBy = (list: readonly number[], head = ''): Read | null => {
    const inks = list.map((k) => inp.inkOf(sides[k]!)).filter((x) => x !== null);
    const [x] = inks;
    if (!x) return null;
    if (x.name && inks.every((y) => y.name === x.name)) return { key: `${head}b:${x.name}`, say: x.name, from: 'line', why: null };
    return inks.every((y) => y.layer === x.layer) ? { key: `${head}l:${x.layer}`, say: x.layer, from: 'line', why: null } : null;
  };
  interface Isle {
    host: number;
    /** 대표하는 면과, 그 안의 모든 면 */
    i: number;
    all: number[];
    area: number;
    read: Read | null;
  }
  const isles: Isle[] = [];
  const isleOf = new Map<number, Isle>();
  /** 그 묶음 안의 면과, 다시 그 안에 든 것들 */
  const under = (comp: number): number[] => (members.get(comp) ?? []).flatMap((i) => [i, ...areas[i]!.inner.flatMap((x) => under(x.comp))]);
  const order = areas.map((_, i) => i).slice(1).sort((p, q) => areas[q]!.area - areas[p]!.area);
  for (const host of order)
    for (const { comp, area } of areas[host]!.inner) {
      const all = under(comp);
      if (!all.length || isleOf.has(host) || !all.every(unread)) continue;
      const own = members.get(comp)!;
      const rim = sidesOf[host]!.filter((k) => own.includes(sides[k]!.l === host ? sides[k]!.r : sides[k]!.l));
      const read = drawnBy(rim, 'i');
      if (own.every(isBand) && !read?.key.startsWith('ib:')) continue;
      const isle: Isle = { host, i: own.reduce((m, i) => (areas[i]!.area > areas[m]!.area ? i : m)), all, area, read };
      isles.push(isle);
      for (const i of all) isleOf.set(i, isle);
    }
  const readOf = (i: number): Read | null => inp.reads[i] ?? (isleOf.get(i) ?? { read: drawnBy(sidesOf[i]!) }).read;
  const kindOf = areas.map((_, i): string | null => {
    if (!i) return OUT;
    const isle = isleOf.get(i);
    const at = isle ? isle.i : i;
    const r = readOf(at);
    return hand.get(at) ?? (r && !r.why ? known(by.get(r.key)) : null);
  });
  const band = areas.map((_, i) => isBand(i) && !isleOf.has(i));
  const role = (id: string | null): Role | null => kinds.find((k) => k.id === id)?.role ?? null;

  // --- 면 --------------------------------------------------------------------------------------
  const extra = new Map<number, { area: number; open: boolean }>();
  const keeps = (x: Isle): boolean => ((k) => k === KEEP || (role(k) === 'hole' && inp.least !== null && x.area < inp.least))(kindOf[x.i]!);
  for (const x of isles) {
    const had = extra.get(x.host) ?? { area: 0, open: false };
    const k = kindOf[x.i]!;
    extra.set(x.host, { area: had.area + (keeps(x) ? x.area : 0), open: had.open || k === null || (role(k) === 'hole' && inp.least === null) });
  }
  const list = areas.flatMap((a, i): Plot[] => {
    const isle = isleOf.get(i);
    if (!i || band[i] || (isle && isle.i !== i)) return [];
    const e = extra.get(i);
    return [{ no: 0, i, kind: kindOf[i]!, read: readOf(i), area: (isle ? isle.area : a.area) + (e?.area ?? 0), loops: isle ? [ringOf(net, isle.host, members.get(a.comp)!)] : a.loops, at: a.at, isle: !!isle, least: !!e?.open, hand: hand.has(i) }];
  });
  // 위에 있는 것부터, 1 m 안은 한 줄로 보고 왼쪽부터
  const tall = list.map((p) => ({ p, y: p.loops[0]!.reduce((m, q) => Math.max(m, q.y), -Infinity), x: p.loops[0]!.reduce((m, q) => Math.min(m, q.x), Infinity) })).sort((p, q) => q.y - p.y);
  const rows = tall.reduce<(typeof tall)[]>((l, s) => (l.length && l.at(-1)![0]!.y - s.y < 1000 ? l.at(-1)!.push(s) : l.push([s]), l), []);
  const plots = rows.flatMap((l) => l.sort((p, q) => p.x - q.x).map((x) => x.p));
  plots.forEach((p, i) => (p.no = i + 1));

  // --- 두 자재 사이의 토막 -------------------------------------------------------------------------
  const sideOf = (u: string, v: string): { off: number; blind: boolean } => {
    const m = inp.matches.find((x) => pairKey(x.a, x.b) === pairKey(u, v));
    if (!m?.side || (m.side !== u && m.side !== v)) return { off: 0, blind: false };
    const wide = inp.kerbs.find((k) => k.id === m.kerb)?.wide ?? null;
    return wide === null ? { off: 0, blind: true } : { off: m.side === u ? wide / 2 : -wide / 2, blind: false };
  };
  const bits: Bit[] = [];
  const dark: Pave['dark'] = [];
  const rims = new Map<string, number>();
  const rim = (id: string, long: number): void => void (id !== OUT && rims.set(id, (rims.get(id) ?? 0) + long));
  const put = ({ heart, ...b }: Omit<Bit, 'a' | 'b' | 'u' | 'v'>, u: string | null, v: string | null, hair = false): void => {
    if (u === v && u !== null) return;
    if (u === null || v === null) return void dark.push({ pts: b.pts, long: b.long });
    if (u === KEEP || v === KEEP || u === SKIP || v === SKIP) return;
    // 실오라기 너머의 것도 바로 맞닿은 것이다
    if (hair) (rim(u, b.long), rim(v, b.long));
    bits.push({ ...b, ...(b.drawn === null || heart === undefined ? {} : { heart }), off: b.drawn === null ? sideOf(u, v).off : b.off, a: b.pts[0]!, b: b.pts.at(-1)!, u, v });
  };
  // 둘레는 저마다의 겉선에서: 두 줄로 그린 경계석의 안과 밖은 길이가 다르다
  for (const s of sides) {
    const same = s.l === s.r || (isleOf.has(s.l) && isleOf.get(s.l) === isleOf.get(s.r)) || [s.l, s.r].some((i) => (band[i] && isHair(i)) || kindOf[i] === KEEP);
    if (!same) for (const [i, o] of [[s.l, s.r], [s.r, s.l]] as const) if (!band[i] && kindOf[i] && (band[o] || kindOf[o] !== kindOf[i])) rim(kindOf[i]!, s.long);
  }
  for (const s of sides) {
    if (s.l === s.r || band[s.l] || band[s.r] || (isleOf.has(s.l) && isleOf.get(s.l) === isleOf.get(s.r))) continue;
    put({ pts: s.pts, ta: s.ta, tb: s.tb, long: s.long, radius: s.radius, turn: s.turn, off: 0, drawn: null }, kindOf[s.l]!, kindOf[s.r]!);
  }
  for (const b of bandBits(net, band)) put(b, kindOf[b.over]!, kindOf[b.near]!, b.drawn === null);

  // --- 짝과 경계석 --------------------------------------------------------------------------------
  const pairs = new Map<string, Pair>();
  const kerbs = new Map<string, KerbSum>();
  const groups = new Map<string, Bit[]>();
  const kerbAt = (b: Bit): string | null => ((id) => (inp.kerbs.some((k) => k.id === id) ? id! : null))(inp.matches.find((m) => pairKey(m.a, m.b) === pairKey(b.u, b.v))?.kerb);
  for (const b of bits) ((k) => ((l) => (l ? void l.push(b) : void groups.set(k, [b])))(groups.get(k)))(kerbAt(b) ?? pairKey(b.u, b.v));
  for (const [id, own] of groups) {
    const kerb = inp.kerbs.find((k) => k.id === id);
    const sum: KerbSum = { straight: 0, curve: 0, runs: [], corners: [], blind: false };
    for (const { list: chain, shut } of chainsOf(own)) {
      const { parts, corners, runs } = measure(chain, shut, kerb?.radius ?? 0);
      sum.corners.push(...corners);
      sum.runs.push(...runs);
      for (const { bit, curve, long } of parts) {
        const key = pairKey(bit.u, bit.v);
        const blind = bit.drawn === null && sideOf(bit.u, bit.v).blind;
        let p = pairs.get(key);
        if (!p) pairs.set(key, (p = { a: key.split('|')[0]!, b: key.split('|')[1]!, straight: 0, curve: 0, drawn: null, lines: [], blind }));
        for (const x of [p, sum]) x[curve ? 'curve' : 'straight'] += long;
        sum.blind ||= blind;
        p.lines.push(bit.pts);
        if (bit.drawn !== null) p.drawn = p.drawn ? [Math.min(p.drawn[0], bit.drawn), Math.max(p.drawn[1], bit.drawn)] : [bit.drawn, bit.drawn];
      }
    }
    if (kerb) kerbs.set(id, sum);
  }
  return { plots, pairs: [...pairs.values()], kerbs, dark, rims };
}
const areaAt = (net: Net, p: Vec2): number => net.areas.findIndex((a, i) => i > 0 && a.loops.reduce((on, l) => (within(l, p) ? !on : on), false));
function within(l: readonly Vec2[], { x, y }: Vec2): boolean {
  let on = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i]!.y > y !== l[j]!.y > y && x < ((l[j]!.x - l[i]!.x) * (y - l[i]!.y)) / (l[j]!.y - l[i]!.y) + l[i]!.x) on = !on;
  return on;
}
/** 띠의 폭: 두른 변 가운데 가장 짧은 것(나눠 그린 것은 잇지 않는다) */
const shortOf = (net: Net, own: readonly number[]): number => own.reduce((m, k) => Math.min(m, net.sides[k]!.long), Infinity);
/** 안에 든 묶음의 바깥 고리 */
function ringOf(net: Net, host: number, own: readonly number[]): Vec2[] {
  const outer = own.map((i) => net.areas[i]!.loops[0]!);
  const hit = net.areas[host]!.loops.slice(1).find((l) => outer.some((o) => l.some((p) => o.some((q) => far(p, q) < 1e-6))));
  return hit ? [...hit].reverse() : outer[0]!;
}

// --- 두 줄로 그린 경계석 ---------------------------------------------------------------------------

type BandBit = Omit<Bit, 'a' | 'b' | 'u' | 'v'> & { near: number; over: number };
const flip = (s: Side): Side => ({ ...s, l: s.r, r: s.l, pts: [...s.pts].reverse(), turn: -s.turn, ta: { x: -s.tb.x, y: -s.tb.y }, tb: { x: -s.ta.x, y: -s.ta.y } });
const centreOf = (s: Side): Vec2 => ((way) => add(s.pts[0]!, { x: -s.ta.y * way, y: s.ta.x * way }, s.radius!))(Math.sign(s.turn));
const bend = (p: Vec2, q: Vec2): number => Math.atan2(cross(p, q), dot(p, q));
/** 좁은 띠의 두 줄에서 한 줄만 남긴다. 왼쪽이 띠이고, 그 너머의 면(over)과 오른쪽의 면(near)이 짝이다 */
function bandBits(net: Net, band: readonly boolean[]): BandBit[] {
  const list = net.sides.flatMap((s) => (band[s.l] !== band[s.r] ? [band[s.l] ? s : flip(s)] : []));
  if (!list.length) return [];
  const most = 1.5 * NARROW;
  const grid = new Grid<{ k: number; a: Vec2; b: Vec2 }>(NARROW);
  list.forEach((s, k) => s.pts.slice(1).forEach((b, i) => grid.put({ k, a: s.pts[i]!, b }, s.pts[i]!, b)));
  /** 그 자리에서 띠를 가로질러 처음 만나는 줄 */
  const hit = (s: Side, f: number): { k: number; d: number } | null => {
    const { p, t } = along(s, f);
    const n = { x: -t.y, y: t.x };
    let best: { k: number; d: number } | null = null;
    for (const { k, a, b } of grid.near(p, add(p, n, most))) {
      const [x, y] = [cross(n, sub(a, p)), cross(n, sub(b, p))];
      if (x > 0 === y > 0) continue;
      const d = dot(n, add(a, sub(b, a), x / (x - y))) - dot(n, p);
      // 호를 편 꺾은선은 그 호의 안쪽에 0.5 mm까지 비켜 있다: 제 줄에 닿은 것으로 보지 않는다
      if (d > (list[k] === s ? 2 : 0.2) && d <= most && (!best || d < best.d)) best = { k, d };
    }
    // 호를 편 꺾은선은 호보다 안쪽이다: 참 거리로
    const to = best && list[best.k]!;
    if (best && to?.radius) {
      const c = centreOf(to);
      const [x, y] = [dot(n, sub(c, p)), cross(n, sub(c, p))];
      const h = Math.sqrt(Math.max(0, to.radius ** 2 - y * y));
      best.d = Math.abs(x - h - best.d) < Math.abs(x + h - best.d) ? x - h : x + h;
    }
    return best;
  };
  // 마주 본 줄의 점들을 비춘 데에서 나눈다
  const ends = new Grid<Vec2>(NARROW);
  for (const s of list) ends.put(s.pts[0]!, s.pts[0]!, s.pts[0]!);
  const parts = list.map((s) => {
    const fs = new Set([0, 1]);
    const round = s.radius ? { r: s.radius, way: Math.sign(s.turn) } : null;
    const c = round && centreOf(s);
    if (s.radius !== 0)
      for (let i = 1; i < s.pts.length; i++)
        for (const q of ends.near(sub(s.pts[i - 1]!, { x: most, y: most }), add(s.pts[i]!, { x: most, y: most }))) {
          const f = c && round ? ((x) => (x < 0 ? x + 2 * Math.PI : x) / Math.abs(s.turn))(round.way * bend(sub(s.pts[0]!, c), sub(q, c))) : dot(s.ta, sub(q, s.pts[0]!)) / (s.long || 1);
          if (f * s.long > 1 && f * s.long < s.long - 1) fs.add(f);
        }
    const at = [...fs].sort((x, y) => x - y).filter((f, i, l) => !i || f === 1 || (f - l[i - 1]!) * s.long > 1);
    return at.slice(1).map((f1, i) => ({ f0: at[i]!, f1, hit: hit(s, (at[i]! + f1) / 2) }));
  });
  // 띠를 왼쪽에 두고 둘레를 따라간다. 폭만 한 짧은 끝에서 줄이 나뉜다
  const at = new Map<string, number[]>();
  const key = (p: Vec2): string => `${p.x},${p.y}`;
  list.forEach((s, k) => ((l) => (l ? void l.push(k) : void at.set(key(s.pts[0]!), [k])))(at.get(key(s.pts[0]!))));
  const chain = list.map(() => -1);
  const walks: number[][] = [];
  const used = new Set<number>();
  list.forEach((_, k0) => {
    if (used.has(k0)) return;
    const walk: number[] = [];
    for (let k: number | undefined = k0; k !== undefined && !used.has(k); k = ((s: Side) => at.get(key(s.pts.at(-1)!))?.filter((j) => !used.has(j)).sort((x, y) => bend(s.tb, list[y]!.ta) - bend(s.tb, list[x]!.ta))[0])(list[k]!)) (used.add(k), walk.push(k));
    walks.push(walk);
  });
  let no = 0;
  const order: number[][] = [];
  /** 줄마다 두 끝에서 꺾인 각. 짧은 끝과 만나는 데는 0 */
  const ties = list.map((): [number, number] => [0, 0]);
  for (const walk of walks) {
    const joint = walk.map((k, i) => bend(list[k]!.tb, list[walk[(i + 1) % walk.length]!]!.ta));
    // 곧게 이어지는 토막들을 한 변으로: 짧은 끝도 나눠 그릴 수 있다
    const at0 = Math.max(0, joint.findIndex((t) => Math.abs(t) >= CORNER) + 1) % walk.length;
    const runs: number[][] = [];
    for (let n = 0; n < walk.length; n++) ((i) => (n && Math.abs(joint[(i - 1 + walk.length) % walk.length]!) < CORNER ? void runs.at(-1)!.push(i) : void runs.push([i])))((at0 + n) % walk.length);
    const width = (r: readonly number[]): number => r.reduce((m, i) => parts[walk[i]!]!.reduce((n, x) => (x.hit ? Math.min(n, x.hit.d) : n), m), Infinity);
    const capped = new Set(runs.flatMap((r, n) => ((long, prev, next) => (r.every((i) => list[walk[i]!]!.radius === null && parts[walk[i]!]!.every((x) => !x.hit)) && joint[(r[0]! - 1 + walk.length) % walk.length]! > 1 && joint[r.at(-1)!]! > 1 && long <= 1.2 * Math.min(width(prev), width(next)) ? r : []))(r.reduce((m, i) => m + list[walk[i]!]!.long, 0), runs.at(n - 1)!, runs[(n + 1) % runs.length]!)));
    const cap = walk.map((_, i) => capped.has(i));
    const from = Math.max(0, cap.indexOf(true));
    walk.forEach((k, i) => ((j) => !cap[i] && !cap[j] && ([ties[k]![1], ties[walk[j]!]![0]] = [joint[i]!, joint[i]!]))((i + 1) % walk.length));
    let now: number[] = [];
    for (let i = 0; i < walk.length; i++) {
      const j = (from + i) % walk.length;
      if (!cap[j]) now.push(walk[j]!);
      if ((cap[j] || i === walk.length - 1) && now.length) {
        for (const k of now) chain[k] = no;
        order.push(now);
        (no++, (now = []));
      }
    }
  }
  const out: BandBit[] = [];
  order.forEach((own, me) => {
    const all = own.flatMap((k) => parts[k]!.map((x) => ({ ...x, k })));
    // 바깥쪽 귀와 갈림길의 입에는 마주 본 줄이 없다: 앞의 짝과 뒤의 짝이 반씩 나눠 갖는다
    for (let i = 0; i < all.length; i++) {
      if (all[i]!.hit) continue;
      let j = i;
      while (j < all.length && !all[j]!.hit) j++;
      const [prev, next] = [all[i - 1]?.hit ?? all[j]?.hit ?? null, all[j]?.hit ?? all[i - 1]?.hit ?? null];
      const size = (x: (typeof all)[number]): number => (x.f1 - x.f0) * list[x.k]!.long;
      let left = all.slice(i, j).reduce((n, x) => n + size(x), 0) / 2;
      for (; i < j; i++) {
        const x = all[i]!;
        const long = size(x);
        if (left > 1e-6 && left < long - 1e-6 && prev !== next) {
          const f = x.f0 + ((x.f1 - x.f0) * left) / long;
          all.splice(i, 1, { ...x, f1: f, hit: prev }, { ...x, f0: f, hit: next });
          [i, j] = [i + 1, j + 1];
        } else x.hit = left >= long - 1e-6 || prev === next ? prev : next;
        left -= long;
      }
    }
    all.forEach((x) => {
      const [s, got] = [list[x.k]!, x.hit];
      if (!got) return;
      const other = chain[got.k]!;
      if (other < me) return;
      const part = other === me ? 0.5 : 1;
      const f = x.f1 - x.f0;
      const n = s.radius === null ? 1 : Math.max(2, Math.ceil((Math.abs(s.turn) * f) / (4 * DEG)));
      const pts = f === 1 ? s.pts : Array.from({ length: n + 1 }, (_, j) => along(s, x.f0 + (f * j) / n).p);
      const off = got.d / 2;
      const heart = Math.max(0, s.long * f - off * s.turn * f - (x.f0 > 0 ? 0 : less(off, ties[x.k]![0])) - (x.f1 < 1 ? 0 : less(off, ties[x.k]![1]))) * part;
      out.push({ pts, heart, long: s.long * f * part, radius: s.radius, turn: s.turn * f, ta: along(s, x.f0).t, tb: along(s, x.f1).t, off, drawn: got.d < HAIR ? null : got.d, near: s.r, over: list[got.k]!.r });
    });
  });
  return out;
}

/** 귀에서 가운데 줄이 그린 선보다 짧아지는 만큼 */
const less = (off: number, t: number): number => (Math.abs(t) > 2.6 ? 0 : off * Math.tan(t / 2));

// --- 한 줄로 이은 경계석 ---------------------------------------------------------------------------

const turned = (b: Bit): Bit => ({ ...b, pts: [...b.pts].reverse(), a: b.b, b: b.a, ta: { x: -b.tb.x, y: -b.tb.y }, tb: { x: -b.ta.x, y: -b.ta.y }, turn: -b.turn, u: b.v, v: b.u, off: -b.off });
/** 끝이 맞닿은 토막들을 잇는다. 셋 넘게 만나는 데에서는 곧게 이어지는 둘만 */
function chainsOf(given: readonly Bit[]): { list: Bit[]; shut: boolean }[] {
  const bits = given.flatMap(slices);
  const spots = new Grid<{ p: Vec2; ends: { i: number; end: 0 | 1 }[] }>(50);
  const node = (p: Vec2): { p: Vec2; ends: { i: number; end: 0 | 1 }[] } => {
    for (const x of spots.near({ x: p.x - 2, y: p.y - 2 }, { x: p.x + 2, y: p.y + 2 })) if (far(x.p, p) < 2) return x;
    const x = { p, ends: [] };
    spots.put(x, p, p);
    return x;
  };
  const nodes = new Set<ReturnType<typeof node>>();
  bits.forEach((b, i) => [b.a, b.b].forEach((p, end) => ((x) => (nodes.add(x), x.ends.push({ i, end: end as 0 | 1 })))(node(p))));
  const link = new Map<string, { i: number; end: 0 | 1 }>();
  const join = (x: { i: number; end: 0 | 1 }, y: { i: number; end: 0 | 1 }): void => void (link.set(`${x.i},${x.end}`, y), link.set(`${y.i},${y.end}`, x));
  /** 그 끝에서 바깥으로 나가는 방향 */
  const away = ({ i, end }: { i: number; end: 0 | 1 }): Vec2 => (end ? bits[i]!.tb : { x: -bits[i]!.ta.x, y: -bits[i]!.ta.y });
  for (const { ends } of nodes) {
    if (ends.length === 2) join(ends[0]!, ends[1]!);
    if (ends.length < 3) continue;
    const some = ends.flatMap((x, n) => ends.slice(n + 1).map((y) => ({ x, y, t: Math.abs(bend(away(x), ((v) => ({ x: -v.x, y: -v.y }))(away(y)))) }))).filter((z) => z.t < CORNER).sort((p, q) => p.t - q.t);
    for (const { x, y } of some) if (!link.has(`${x.i},${x.end}`) && !link.has(`${y.i},${y.end}`)) join(x, y);
  }
  const used = new Set<number>();
  const out: { list: Bit[]; shut: boolean }[] = [];
  const go = (i0: number, end0: 0 | 1): void => {
    const list: Bit[] = [];
    let [i, end, shut] = [i0, end0, false];
    for (;;) {
      used.add(i);
      list.push(end ? turned(bits[i]!) : bits[i]!);
      const to = link.get(`${i},${end ? 0 : 1}`);
      if (!to) break;
      if (used.has(to.i)) {
        shut = to.i === i0 && to.end === end0;
        break;
      }
      [i, end] = [to.i, to.end];
    }
    out.push({ list, shut });
  };
  bits.forEach((_, i) => ([0, 1] as const).forEach((end) => !used.has(i) && !link.has(`${i},${end}`) && go(i, end)));
  bits.forEach((_, i) => !used.has(i) && go(i, 0));
  return out;
}
/** 타원과 스플라인은 잘게 나눠 저마다의 반지름으로 본다 */
function slices(b: Bit): Bit[] {
  if (b.radius !== 0 || b.pts.length < 4) return [b];
  const step = Math.max(1, Math.ceil((b.pts.length - 1) / 16));
  const long = b.pts.slice(1).reduce((n, p, i) => n + far(p, b.pts[i]!), 0) || 1;
  const way = (i: number): Vec2 => (i === 0 ? b.ta : i === b.pts.length - 1 ? b.tb : unit(sub(b.pts[i + 1]!, b.pts[i - 1]!)));
  const out: Bit[] = [];
  for (let i = 0; i < b.pts.length - 1; i += step) {
    const j = Math.min(i + step, b.pts.length - 1);
    const pts = b.pts.slice(i, j + 1);
    const d = [way(i), ...pts.slice(1).map((p, k) => sub(p, pts[k]!)), way(j)];
    const share = pts.slice(1).reduce((n, p, k) => n + far(p, pts[k]!), 0) / long;
    out.push({ ...b, pts, a: pts[0]!, b: pts.at(-1)!, ta: way(i), tb: way(j), long: b.long * share, ...(b.heart === undefined ? {} : { heart: b.heart * share }), turn: d.slice(1).reduce((n, v, k) => n + bend(d[k]!, v), 0) });
  }
  return out;
}
interface Part {
  bit: Bit;
  curve: boolean;
  /** 가운데 줄의 반지름과 길이 */
  radius: number;
  long: number;
}
/** 이은 줄에서 굽은 데와 귀를 가리고, 가운데 줄의 길이를 낸다. 짧은 것을 쓰는 반지름마다 한 줄씩 나눈다 */
function measure(given: readonly Bit[], shut: boolean, tight: number): { parts: Part[]; corners: { p: Vec2; turn: number }[]; runs: Run[] } {
  // 1 cm보다 짧은 토막의 방향은 믿을 수 없다: 꺾임을 보지 않고, 길이만 앞의 것과 같은 줄에 더한다
  const tiny = (b: Bit): boolean => b.long < 10 && given.some((x) => x.long >= 10);
  const list: (Bit & { bits: Bit[] })[] = given.flatMap((b) => (tiny(b) ? [] : [{ ...b, bits: [] }]));
  given.forEach((b, i) => tiny(b) && list[Math.max(0, given.slice(0, i).filter((x) => !tiny(x)).length - 1)]!.bits.push(b));
  const n = list.length;
  const joint = list.map((b, i) => (i < n - 1 || (shut && n > 1) ? bend(b.tb, list[(i + 1) % n]!.ta) : 0));
  // 곧게 이어지는 선들을 한 변으로 묶어, 조금씩 잇달아 꺾인 변을 굽은 데로 본다
  const leg = list.map((_, i) => i);
  for (let i = 1; i < n; i++) if (list[i]!.radius === null && list[i - 1]!.radius === null && Math.abs(joint[i - 1]!) < STRAIGHT) leg[i] = leg[i - 1]!;
  const legs = [...new Set(leg)].map((id) => ((own) => ({ own, line: list[own[0]!]!.radius === null, long: own.reduce((m, i) => m + list[i]!.long, 0), next: joint[own.at(-1)!]! }))(leg.flatMap((x, i) => (x === id ? [i] : []))));
  const m = legs.length;
  const ring = shut && m > 1;
  const gentle = (k: number): number => ((v) => (Math.abs(v) >= STRAIGHT && Math.abs(v) < CORNER ? v : 0))(legs[k]?.next ?? 0);
  const before = (k: number): number => (k > 0 || ring ? gentle((k - 1 + m) % m) : 0);
  const near = (k: number, d: 1 | -1): number => (ring ? (k + d + m) % m : k + d);
  const whole = legs.map((x, k) => x.line && before(k) * gentle(k) > 0 && x.long <= CHORD && x.long <= 1.5 * Math.max(legs[near(k, -1)]!.long, legs[near(k, 1)]!.long));
  // 맨 끝의 짧은 선도 굽은 데의 것이다. 거기 이어진 긴 변은 아니다
  const tail = (x: (typeof legs)[number], k: number): boolean => !!whole[k] && x.long <= 1.5 * legs[k]!.long;
  const curve = legs.map((x, k) => !x.line || whole[k]! || (!!gentle(k) && tail(x, near(k, 1))) || (!!before(k) && tail(x, near(k, -1))));
  /** 꺾은선으로 그린 굽은 데의 반지름: 변의 길이 ÷ 그 변이 도는 각. 꺾인 각은 이웃한 두 변이 반씩, 곧은 변과 만나는 데서는 통째로 */
  const round = legs.map((x, k) => ((share) => (curve[k] ? x.long / (share(before(k), near(k, -1)) + share(gentle(k), near(k, 1)) || 1e-9) : Infinity))((t: number, o: number) => Math.abs(t) * (curve[o] ? 0.5 : 1)));
  const legAt = new Map(legs.flatMap((x, k) => x.own.map((i) => [i, k] as const)));
  const sharp = (v: number): boolean => Math.abs(v) >= CORNER;
  const parts = list.map((b, i): Part & { from: boolean; to: boolean } => {
    const k = legAt.get(i)!;
    const [t0, t1] = [i || shut ? joint[(i - 1 + n) % n]! : 0, joint[i]!];
    const r0 = b.radius === null ? round[k]! : b.radius || Math.abs(b.long / (b.turn || 1e-9));
    const way = b.radius === null ? before(k) || gentle(k) : b.turn;
    const radius = Math.max(0, r0 - b.off * Math.sign(way));
    const long = b.radius === null ? b.long : Math.max(0, b.long - b.off * b.turn);
    return { bit: b, curve: curve[k]!, radius, long: b.heart ?? Math.max(0, long - less(b.off, t0) - less(b.off, t1)), from: sharp(t0), to: sharp(t1) };
  });
  const corners = joint.flatMap((t, i) => (sharp(t) ? [{ p: list[i]!.b, turn: t }] : []));
  // --- 귀와 귀 사이마다 한 줄씩. 고리는 귀나 바뀌는 데에서 시작한다
  const short = (x: Part): boolean => x.curve && tight > 0 && x.radius <= tight + 1;
  const cut = (i: number): boolean => parts[i]!.to || short(parts[i]!) !== short(parts[(i + 1) % n]!);
  const start = shut ? parts.findIndex((_, i) => cut(i)) + 1 : 0;
  const runs: Run[] = [];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    const x = parts[i]!;
    if (!k || cut((i - 1 + n) % n)) runs.push({ long: 0, short: short(x), shut: shut && start === 0 && !parts.some((_, j) => cut(j)), ends: Number(x.from) });
    const run = runs.at(-1)!;
    run.long += list[i]!.bits.reduce((v, b) => v + (b.heart ?? b.long), x.long);
    if (x.to) run.ends++;
  }
  return { parts: parts.flatMap((x, i) => [x, ...list[i]!.bits.map((bit): Part => ({ bit, curve: x.curve, radius: x.radius, long: bit.heart ?? bit.long }))]), corners, runs };
}

// --- 시키는 수 -------------------------------------------------------------------------------------

const up = (v: number): number => Math.max(0, Math.ceil(v * (1 - 1e-12) - 1e-9));
export type Lack = 'w' | 'h' | 'joint' | 'waste' | 'long' | 'wide' | 'short' | 'radius' | 'corner';
/** 장수를 셈하는 자재에서 빈 값. 크기도 줄눈도 넣지 않았으면 장수로 시키지 않는 것이다 */
export const sheetLacks = (k: Kind): Lack[] => (k.w === null && k.h === null ? [] : (['w', 'h', 'joint', 'waste'] as const).filter((x) => k[x] === null));
/** 드는 장수: 줄눈까지 한 장이 덮는 넓이로 나누고 버리는 몫을 더해 올린다 */
export const sheetCount = (k: Kind, area: number): number | null => (k.w === null || k.h === null || k.joint === null || k.waste === null ? null : up((area / ((k.w + k.joint) * (k.h + k.joint))) * (1 + k.waste / 100)));
/** 기운 넓이 */
export const onSlope = (k: Kind, area: number): number => area * Math.hypot(1, (k.slope ?? 0) / 100);
/** 켜 하나의 부피(mm³): 다지기 전의 것. 비었으면 null */
export const bedVolume = (b: Bed, area: number): number | null => (b.t === null || b.more === null ? null : area * b.t * (1 + b.more / 100));
/** 경계석의 개수를 셈하는 데 빈 값 */
export function kerbLacks(k: Kerb, sum: KerbSum | undefined): Lack[] {
  const curved = !!sum && sum.curve > 0;
  return [...(['long', 'joint', 'waste'] as const).filter((x) => k[x] === null), ...(sum?.blind ? (['wide'] as const) : []), ...(curved && k.radius === null ? (['radius'] as const) : []), ...(curved && k.radius && k.short === null ? (['short'] as const) : []), ...(sum?.corners.length && k.corner === null ? (['corner'] as const) : [])];
}
export interface Stones {
  long: number;
  short: number;
  corner: number;
}
/** 시키는 개수: 줄마다 따로 이어 남는 토막을 다른 줄에 쓰지 않고, 버리는 몫을 더해 올린다. 모서리석을 쓰면 귀마다 하나이고 두 변에서 그만큼을 뺀다 */
export function stonesOf(k: Kerb, sum: KerbSum): Stones | null {
  if (kerbLacks(k, sum).length) return null;
  const n = { long: 0, short: 0 };
  for (const r of sum.runs) {
    const one = (r.short ? k.short! : k.long!) + k.joint!;
    const left = r.long - r.ends * k.corner!;
    if (left > 1) n[r.short ? 'short' : 'long'] += up((left + (r.shut ? 0 : k.joint!)) / one);
  }
  const more = 1 + k.waste! / 100;
  return { long: up(n.long * more), short: up(n.short * more), corner: k.corner ? sum.corners.length : 0 };
}
