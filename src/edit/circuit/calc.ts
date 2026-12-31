/**
 * 회로와 분전반의 부하(CIRCUITS — 822차): 기구 종류마다의 용량, 회로의 합과 전류, 상마다의 나눔, 전압 강하, 회로의 번호, 방마다 나누기. 화면을 모른다. 규칙은 모두 정한 것이고, 어느 규정의 값도 앱이 넣지 않는다
 *  - 용량은 0.1 VA까지의 정수로 더한다: 적은 수를 더한 것이 적은 합계다. W는 넣은 역률로 나누고, 역률을 넣지 않았으면 1로 본다
 *  - 역률이 다른 것들의 VA도 그대로 더한다: 실제보다 작지 않다
 *  - 모르는 용량은 0으로 더하지 않고 수를 센다. 그런 것이 있으면 합은 「적어도」다
 */
import type { Vec2 } from '../../core/model';
import { far } from '../runs/plane';
import type { Way } from './net';

/** open = 속에 든 기구를 하나씩 세는 블록(823차) */
export type Role = 'load' | 'pass' | 'panel' | 'off' | 'open';
export type Cls = 'light' | 'outlet' | 'other';
export const CLASSES: readonly Cls[] = ['light', 'outlet', 'other'];
/** 기구 한 종류 */
export interface Kind {
  role: Role;
  cls: Cls;
  /** 하나의 용량. null이면 모른다 */
  size: number | null;
  unit: 'VA' | 'W';
  pf: number | null;
  /** 모든 상을 쓴다(삼상, 단상 삼선의 양쪽 선) */
  every: boolean;
  /** 천장이나 바닥에서 기구까지 오르내리는 길이(m) */
  rise: number;
}
/** 상의 수와 이름. 단상 이선 · 단상 삼선 · 삼상 사선 */
export type System = 'one' | 'split' | 'three';
export const PHASES: Record<System, readonly string[]> = { one: ['L'], split: ['L1', 'L2'], three: ['R', 'S', 'T'] };

/** 하나의 용량(0.1 VA). 모르면 null */
export const tenthsOf = (k: Pick<Kind, 'size' | 'unit' | 'pf'>): number | null => (k.size === null ? null : Math.round((k.size * 10) / (k.unit === 'W' ? (k.pf ?? 1) : 1)));

export interface Load {
  /** 종류마다의 수 */
  items: { kind: string; n: number; each: number | null }[];
  n: number;
  /** 0.1 VA: 아는 것의 합과, 그 가운데 모든 상을 쓰는 것 */
  sum: number;
  every: number;
  /** 용량을 모르는 기구의 수 */
  dark: number;
}
export function loadOf(kinds: Readonly<Record<string, Kind>>, list: readonly string[]): Load {
  const by = new Map<string, number>();
  for (const k of list) by.set(k, (by.get(k) ?? 0) + 1);
  const items = [...by].map(([kind, n]) => ({ kind, n, each: tenthsOf(kinds[kind]!) }));
  const add = (f: (x: (typeof items)[number]) => boolean): number => items.reduce((s, x) => s + (f(x) ? x.n * (x.each ?? 0) : 0), 0);
  return { items, n: list.length, sum: add(() => true), every: add((x) => kinds[x.kind]!.every), dark: items.reduce((s, x) => s + (x.each === null ? x.n : 0), 0) };
}

/** 한 회로의 전류(A): 가장 많이 흐르는 상의 것. volt = 상 전압 */
export const ampsOf = (l: Pick<Load, 'sum' | 'every'>, phases: number, volt: number): number => (l.sum - l.every + l.every / phases) / 10 / volt;

export interface Drop {
  /** V와 %. 저항을 모르는 굵기가 길에 있으면 null */
  v: number | null;
  rate: number | null;
  /** 저항을 모르는 굵기들 */
  lack: string[];
  /** 식에 적는 굵기마다의 길이(m)와 저항 */
  legs: { size: string; m: number; ohm: number | null }[];
  /** 오가는 두 선이면 2, 모든 상을 쓰는 회로면 1 */
  k: number;
}
/** 길의 끝에 회로의 전류가 모두 흐른다고 보고 셈한 전압 강하: 실제보다 작지 않다. rise = 오르내리는 길이(m), ohm = 굵기마다의 저항(Ω/km) */
export function dropOf(way: Way, rise: number, amps: number, volt: number, every: boolean, ohm: Readonly<Record<string, number>>): Drop {
  // 오르내리는 몫은 길의 마지막 굵기로
  const legs = way.legs.map((l) => ({ size: l.size, m: l.len / 1000, ohm: ohm[l.size] ?? null }));
  if (legs[0]) legs[0].m += rise;
  const lack = legs.filter((l) => l.ohm === null && l.m > 1e-6).map((l) => l.size);
  const k = every ? 1 : 2;
  const v = lack.length ? null : legs.reduce((s, l) => s + (k * amps * (l.ohm ?? 0) * l.m) / 1000, 0);
  return { v, rate: v === null ? null : (v / volt) * 100, lack, legs, k };
}

/** 상마다의 부하(0.1 VA). at = 회로마다의 상 */
export function phaseSums(list: readonly { load: Pick<Load, 'sum' | 'every'>; ph: number }[], phases: number): number[] {
  const out = Array.from({ length: phases }, () => 0);
  for (const { load, ph } of list) {
    out[ph] = out[ph]! + load.sum - load.every;
    for (let i = 0; i < phases; i++) out[i] = out[i]! + load.every / phases;
  }
  return out;
}
/** 치우친 몫(%): 가장 큰 상과 가장 작은 상의 차를 상의 평균으로 나눈다 */
export const unevenOf = (sums: readonly number[]): number => ((avg) => (avg > 0 ? ((sums.reduce((m, v) => Math.max(m, v), -Infinity) - sums.reduce((m, v) => Math.min(m, v), Infinity)) / avg) * 100 : 0))(sums.reduce((a, b) => a + b, 0) / sums.length);
/** 회로에 상을 준다. turn = 번호의 차례로 돌아가며, even = 부하가 큰 회로부터 가장 덜 찬 상에. 사람이 정한 것(own)은 그대로 */
export function phasesFor(list: readonly { load: Pick<Load, 'sum' | 'every'>; own: number | null }[], phases: number, how: 'turn' | 'even'): number[] {
  const at = list.map((c) => (c.own !== null && c.own < phases ? c.own : -1));
  if (how === 'turn') return at.map((v, i) => (v < 0 ? i % phases : v));
  const sums = phaseSums(list.flatMap((c, i) => (at[i]! < 0 ? [] : [{ load: c.load, ph: at[i]! }])), phases);
  const order = list.map((_, i) => i).filter((i) => at[i]! < 0).sort((a, b) => list[b]!.load.sum - list[b]!.load.every - (list[a]!.load.sum - list[a]!.load.every) || a - b);
  for (const i of order) {
    const ph = sums.reduce((m, v, k) => (v < sums[m]! - 1e-9 ? k : m), 0);
    at[i] = ph;
    sums[ph] = sums[ph]! + list[i]!.load.sum - list[i]!.load.every;
  }
  return at;
}

/** 간선으로 이어진 분전반들의 나무(823차) */
export interface Tree {
  /** 분전반마다 그 아래의 분전반들 */
  kids: number[][];
  /** 아래의 것부터 위로 가는 차례 */
  order: number[];
  /** 이어졌으나 더하지 않는 무리: ring = 고리로 이어짐, top = 어느 것이 맨 위인지 모름 */
  stuck: { why: 'ring' | 'top'; of: number[] }[];
}
/** 간선으로 이어진 무리들. 홀로인 분전반은 들지 않는다 */
export function groupsOf(n: number, links: readonly (readonly number[])[]): number[][] {
  const up = Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (const l of links) for (const x of l) up[root(x)] = root(l[0]!);
  const by = new Map<number, number[]>();
  up.forEach((_, i) => ((r) => ((l) => (l ? void l.push(i) : void by.set(r, [i])))(by.get(r)))(root(i)));
  return [...by.values()].filter((g) => g.length > 1);
}
/** links = 간선마다 닿은 분전반들. tops = 사람이 맨 위라고 한 것, like = 이름이 맨 위라고 말하는 것. 무리에 맨 위가 하나로 정해질 때만 나무가 된다. 같은 둘을 이은 간선이 둘이면 하나로 본다 */
export function treeOf(n: number, links: readonly (readonly number[])[], tops: ReadonlySet<number>, like: ReadonlySet<number>): Tree {
  const list = [...new Map(links.map((l) => [...new Set(l)].sort((a, b) => a - b)).filter((l) => l.length > 1).map((l) => [l.join(), l])).values()];
  const at = Array.from({ length: n }, (_, i) => list.flatMap((l, k) => (l.includes(i) ? [k] : [])));
  const out: Tree = { kids: at.map(() => []), order: [], stuck: [] };
  const seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    if (seen.has(i)) continue;
    const of = [i];
    const used = new Set<number>();
    seen.add(i);
    for (let k = 0; k < of.length; k++) for (const l of at[of[k]!]!) (used.add(l), list[l]!.forEach((x) => seen.has(x) || (seen.add(x), of.push(x))));
    const [own, named] = [tops, like].map((s) => of.filter((x) => s.has(x)));
    const top = of.length === 1 ? i : own!.length ? (own!.length === 1 ? own![0]! : -1) : named!.length === 1 ? named![0]! : -1;
    // 분전반과 간선을 마디로 보면, 고리가 없을 때 닿은 데의 수가 마디의 수보다 하나 적다
    const ring = [...used].reduce((s, l) => s + list[l]!.length, 0) >= of.length + used.size;
    if (ring || top < 0) {
      out.stuck.push({ why: ring ? 'ring' : 'top', of: of.sort((a, b) => a - b) });
      out.order.push(...of);
      continue;
    }
    const down = [top];
    const had = new Set(down);
    for (let k = 0; k < down.length; k++) for (const l of at[down[k]!]!) for (const x of list[l]!) if (!had.has(x)) (had.add(x), out.kids[down[k]!]!.push(x), down.push(x));
    out.order.push(...down.reverse());
  }
  return out;
}
/** 아래 분전반의 상마다의 부하가 위 분전반의 상에 어떻게 놓이는지. 같은 상이면 상마다, 단상 2선이면 위의 한 상(ph)에. 그 밖은 도면이 말하지 않는다: null */
export const phasesUp = (sums: readonly number[], phases: number, ph: number): number[] | null => (sums.length === phases ? [...sums] : sums.length === 1 ? Array.from({ length: phases }, (_, i) => (i === ph ? sums[0]! : 0)) : null);

export interface Rule {
  /** 번호의 앞에 적는 말 */
  pre: string;
  /** 회로 하나의 가장 많은 기구와 가장 큰 용량(VA). null이면 정하지 않음 */
  n: number | null;
  va: number | null;
  /** 수용률(%). null이면 곱하지 않음 */
  use: number | null;
}
/** 부하가 가장 큰 갈래. 같으면 수가 많은 것 */
export function classOf(kinds: Readonly<Record<string, Kind>>, load: Load): Cls {
  const score = (c: Cls): [number, number] => load.items.reduce<[number, number]>(([v, n], x) => (kinds[x.kind]!.cls === c ? [v + x.n * (x.each ?? 0), n + x.n] : [v, n]), [0, 0]);
  return CLASSES.reduce((m, c) => (([a, an], [b, bn]) => (a > b || (a === b && an > bn) ? c : m))(score(c), score(m)));
}
/**
 * 회로의 번호. 이미 받은 번호(was — 도면에 넣은 글이나 사람이 적은 것)는 그대로 두고, 새 회로에는 빈 번호 가운데 가장 작은 것을 준다. 둘이 같은 번호를 받았으면 앞의 것이 갖는다
 * each = 갈래마다 1부터. 아니면 갈래와 상관없이 이어서
 */
export function numbersFor(list: readonly { cls: Cls; was: string }[], rules: Readonly<Record<Cls, Rule>>, each: boolean): string[] {
  const taken = new Set<string>();
  const out = list.map(({ was }) => (was && !taken.has(was) ? (taken.add(was), was) : ''));
  /** 이미 쓴 번호의 수들. 이어서 매길 때는 앞의 말이 달라도 같은 수를 쓰지 않는다 */
  const used = new Set([...taken].flatMap((t) => ((m) => (m ? [each ? t : m[0]] : []))(/\d+$/.exec(t))));
  const next = new Map<string, number>();
  return out.map((no, i) => {
    if (no) return no;
    const { pre } = rules[list[i]!.cls];
    const key = each ? pre : '';
    for (let n = next.get(key) ?? 1; ; n++) {
      if (used.has(each ? `${pre}${n}` : String(n))) continue;
      next.set(key, n + 1);
      return `${pre}${n}`;
    }
  });
}

/** 방과 갈래마다 회로로 나눈다: 분전반에서 가까운 것부터 가장 가까운 기구를 이어 가며, 가장 많은 수나 가장 큰 용량을 넘기 전에 끊는다. 가장 적은 회로라고 약속하지 않는다 */
export function splitRooms(list: readonly { at: Vec2; cls: Cls; room: number; each: number | null }[], from: Vec2, rules: Readonly<Record<Cls, Rule>>): number[][] {
  const by = new Map<string, number[]>();
  list.forEach((x, i) => ((k) => ((l) => (l ? void l.push(i) : void by.set(k, [i])))(by.get(k)))(`${x.room} ${x.cls}`));
  return [...by.values()].flatMap((own) => {
    const { n, va } = rules[list[own[0]!]!.cls];
    const [out, left] = [[] as number[][], new Set(own)];
    let at = from;
    let [now, sum] = [[] as number[], 0];
    while (left.size) {
      const i = [...left].reduce((m, k) => (far(list[k]!.at, at) < far(list[m]!.at, at) - 1e-9 ? k : m));
      left.delete(i);
      const w = list[i]!.each ?? 0;
      if (now.length && ((n !== null && now.length >= n) || (va !== null && sum + w > va * 10))) {
        out.push(now);
        [now, sum] = [[], 0];
      }
      now.push(i);
      sum += w;
      at = list[i]!.at;
    }
    if (now.length) out.push(now);
    return out;
  });
}
