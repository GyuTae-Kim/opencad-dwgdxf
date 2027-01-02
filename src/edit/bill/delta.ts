/**
 * 두 판의 내역에서 늘고 준 것(BILLQTY의 견주기 — 833차): 품목마다 앞 · 늘어난 것 · 줄어든 것 · 뒤와 그 금액. 화면을 모른다. 자리를 겹치는 셈은 overlay.ts. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 늘고 준 것을 상쇄하지 않는다: 벽 10 m를 헐고 다른 데에 10 m를 세우면 차이는 0이라도 늘어난 것 10과 줄어든 것 10이다
 *  - 앞 + 늘어난 것 − 줄어든 것 = 뒤가 끝자리까지 같다. 수량과 금액을 모두 정수로 셈한다
 *  - 자리는 같은데 양만 다른 것과, 몇 mm 비켜 생긴 차이와, 자릿수를 맞추며 남은 것은 「같은 자리에서」로 따로 적고 늘거나 준 것에 넣는다
 *  - 물량의 차이는 앞 판의 단가로, 단가의 차이는 뒤 판의 물량으로 셈한다: 더하면 금액의 차이다
 *  - 한쪽에서 읽지 못한 데는 늘거나 준 것이 아닐 수 있다: 그 양을 따로 세어 「적어도」나 「모름」으로 말한다
 */
import type { Vec2 } from '../../core/model';
import type { Piece } from '../zone/cut';
import { apportion } from '../zone/cut';
import { type Bill, type BillOpts, type Item, type Take, cashOf, dec, norm, text, unitPrice } from './calc';
import { type Shape, overlay } from './overlay';

/** 늘거나 준 것 하나. q = 수량(정수, 자릿수는 내역서의 것) */
export interface Spot {
  side: 'was' | 'now';
  q: bigint;
  /** 자리는 같고 양만 다르다 */
  same: boolean;
  /** 다른 판에서 읽지 못한 데다: 늘거나 준 것이 아닐 수 있다 */
  dark: boolean;
  shape: Shape;
}
export interface Row {
  key: string;
  trade: string;
  /** 두 판의 이름. 하나만 있으면 그것 */
  name: string;
  spec: string;
  was: Item | null;
  now: Item | null;
  unit: string;
  /** 앞 · 뒤의 수량(글). 모르면 null */
  a: string | null;
  b: string | null;
  up: bigint;
  down: bigint;
  /** up과 down 가운데 같은 자리에서 양만 바뀐 것 */
  upSame: bigint;
  downSame: bigint;
  /** up과 down 가운데 다른 판에서 읽지 못한 데의 것 */
  upDark: bigint;
  downDark: bigint;
  /** 자리를 모르는 물량이 있다: 늘고 준 것이 서로 지워졌을 수 있다 */
  blind: boolean;
  /** 차이를 어떻게 말할지: 꼭 그 값 · 이보다 작지 않음 · 이보다 크지 않음 · 모름 */
  sure: 'exact' | 'least' | 'most' | 'none';
  spots: Spot[];
  /** 몇 mm 비켰지만 같은 것으로 본 수 */
  moved: number;
  /** 앞 · 뒤의 단가와 금액, 늘고 준 것의 금액(앞의 단가로), 단가가 바뀌어 생긴 차이. 단가가 없으면 null */
  p0: string | null;
  p1: string | null;
  cash: { a: bigint; up: bigint; down: bigint; price: bigint; b: bigint } | null;
  /** 앞 판에 단가가 없어 뒤 판의 것으로 셈했다 */
  lent: boolean;
}
export interface Delta {
  rows: Row[];
  /** 금액을 아는 줄들의 합 */
  cash: { a: bigint; up: bigint; down: bigint; price: bigint; b: bigint };
  /** 금액이 없는 줄 */
  open: number;
  /** 금액의 자릿수 */
  p: number;
}
export interface DeltaIn {
  was: Bill;
  now: Bill;
  /** 앞 판의 단가로 다시 셈한 앞 판 */
  priced: Bill;
  opts: BillOpts;
  /** 그 물량의 자리(mm, 두 판이 한 좌표) */
  on: (t: Take, side: 'was' | 'now') => Piece[] | null;
  /** 같은 것으로 보는 거리(mm) */
  tol: number;
  /** 사람이 짝지은 품목: 앞의 것과 뒤의 것의 이름표(Item.ids). 화면의 언어를 따르지 않는다 */
  pairs: readonly (readonly [string, string])[];
  /** 그 자리를 다른 판에서 읽지 못했는지 */
  dark: (t: Take, side: 'was' | 'now', shape: Shape, piece: Piece) => boolean;
  /** 한쪽에서만 세지 못한 것이 있는 기능: 그 품목의 차이는 꼭 그 값이 아니다 */
  gaps: (t: Take, side: 'was' | 'now') => boolean;
}

const abs = (v: bigint): bigint => (v < 0n ? -v : v);
const ints = (s: string | null): bigint => (s === null ? 0n : dec(s)!.n);
/** 벽의 두께를 적은 규격(200 mm · 200 · 250 mm): 두께가 하나라도 같으면 한 품목으로 본다 */
const thicks = (s: string): number[] | null => ((m) => (m ? m[1]!.split('\u00b7').map(Number) : null))(/^((?:\d+(?:\.\d+)?)(?: \u00b7 \d+(?:\.\d+)?)*) mm$/.exec(s.trim()));

/** 두 판의 품목을 짝짓는다: 사람이 지은 짝, 이름 · 규격 · 단위가 같은 것, 이름이 같고 두께가 하나라도 같은 벽 */
export function paired(was: readonly Item[], now: readonly Item[], pairs: DeltaIn['pairs']): [Item | null, Item | null][] {
  const left = new Set(was);
  const mates = new Map<Item, Item>();
  const take = (b: Item, a: Item | undefined): void => void (a && left.delete(a) && mates.set(b, a));
  const key = (x: Item): string => `${norm(x.name)}|${norm(x.spec)}|${x.unit === 't' ? 'kg' : x.unit}`;
  for (const b of now) ((p) => p && take(b, was.find((a) => left.has(a) && a.ids.includes(p[0]))))(pairs.find((p) => b.ids.includes(p[1])));
  const held = new Set(was.filter((a) => pairs.some((p) => a.ids.includes(p[0]))));
  const free = (b: Item, is: (a: Item) => boolean): void => void (!mates.has(b) && take(b, was.find((a) => left.has(a) && !held.has(a) && is(a))));
  for (const b of now) free(b, (a) => a.key === b.key);
  for (const b of now) free(b, (a) => key(a) === key(b));
  for (const b of now) ((t) => t && free(b, (a) => a.unit === b.unit && norm(a.name) === norm(b.name) && !!thicks(a.spec)?.some((v) => t.includes(v))))(thicks(b.spec));
  return [...now.map((b): [Item | null, Item | null] => [mates.get(b) ?? null, b]), ...[...left].map((a): [Item, null] => [a, null])];
}

/** 수량에 단가를 곱한 금액: 내역서와 꼭 같은 끝맺음 */
function money(q: bigint, x: Item, o: BillOpts): bigint {
  const { price } = x;
  const one = o.split ? price!.one : unitPrice(price);
  return one !== null ? cashOf(q, one, o) : price!.p.reduce<bigint>((n, v) => n + (v === null ? 0n : cashOf(q, v, o)), 0n);
}

export function deltaOf(inp: DeltaIn): Delta {
  const { opts, on, dark } = inp;
  const items = (b: Bill): Item[] => b.groups.flatMap((g) => g.items);
  const old = new Map(items(inp.priced).map((x) => [x.key, x]));
  const one10 = 10n ** BigInt(opts.places);
  const step = dec(opts.step) ?? { n: 1n, p: 0 };
  const rows = paired(items(inp.was), items(inp.now), inp.pairs).map(([was, now]): Row => {
    const x = (now ?? was)!;
    const [QA, QB] = [ints(was?.qty ?? null), ints(now?.qty ?? null)];
    /** 그 품목의 물량마다의 자리. v는 기능이 잰 그대로다: 끝맺은 합으로 고쳐 견주면 그대로인 것도 끝자리가 달라진다. by = 그 v를 물량(0.001을 1로)으로 바꾸는 배수 */
    const lay = (it: Item | null, side: 'was' | 'now'): { list: Piece[]; by: number[]; from: Take[]; all: number } => {
      const list: Piece[] = [];
      const by: number[] = [];
      const from: Take[] = [];
      for (const t of it?.takes ?? []) {
        const q = Math.round((t.qty ?? 0) * 1000);
        if (!q) continue;
        const own = on(t, side);
        const sum = own?.reduce((n, p) => n + p.v, 0) ?? 0;
        for (const p of own && sum > 0 ? own : [{ k: 'lost', id: '', v: 1 } as Piece]) {
          if (!(p.v > 0)) continue;
          const w = sum > 0 && own ? q / sum : q;
          list.push(p.k === 'lost' ? { ...p, v: p.v * w } : p);
          by.push(p.k === 'lost' ? 1 : w);
          from.push(t);
        }
      }
      return { list, by, from, all: list.reduce((n, p, i) => n + p.v * by[i]!, 0) };
    };
    const [A, B] = [lay(was, 'was'), lay(now, 'now')];
    const got = overlay(A.list, B.list, inp.tol);
    const whole = (x.unit === '장' || x.unit === '개') && QA % one10 === 0n && QB % one10 === 0n ? one10 : 1n;
    const ends = ([[A, got.was, QA, 'was'], [B, got.now, QB, 'now']] as const).map(([side, half, Q, name]) => {
      const bits = half.bits.flatMap((b) => (b.v > 0 ? [{ ...b, v: b.v * side.by[b.i]! }] : []));
      // 자리를 모르는 것은 합만 견준다: 많은 쪽의 나머지
      const lost = Math.max(0, half.lost - (name === 'was' ? got.now : got.was).lost);
      const keep = Math.max(0, side.all - bits.reduce((n, b) => n + b.v, 0) - lost);
      const q = side.all > 0 ? apportion(Q, [...bits.map((b) => b.v), lost, keep], whole) : [...bits.map(() => 0n), 0n, Q];
      return { lost: q[bits.length]!, spots: bits.flatMap((b, i): Spot[] => (q[i]! > 0n ? [{ side: name, q: q[i]!, same: b.same, dark: !b.same && dark(side.from[b.i]!, name, b.shape, side.list[b.i]!), shape: b.shape }] : [])) };
    });
    const sum = (l: readonly Spot[]): bigint => l.reduce((n, s) => n + s.q, 0n);
    const [down, up] = ends.map((e) => sum(e.spots) + e.lost) as [bigint, bigint];
    const [downSame, upSame] = ends.map((e) => sum(e.spots.filter((s) => s.same)) + e.lost) as [bigint, bigint];
    // 같은 자리의 것끼리 남은 차이
    const rest = QB - QA - up + down;
    const spots = ends.flatMap((e) => e.spots);
    const [upDark, downDark] = (['now', 'was'] as const).map((n) => sum(spots.filter((s) => s.dark && s.side === n))) as [bigint, bigint];
    const row = { up: up + (rest > 0n ? rest : 0n), down: down + (rest < 0n ? -rest : 0n), upSame: upSame + (rest > 0n ? rest : 0n), downSame: downSame + (rest < 0n ? -rest : 0n) };
    const unknown = (was && was.sum === null) || (now && now.sum === null);
    const short = (it: Item | null, side: 'was' | 'now'): boolean => !!it?.takes.some((t) => inp.gaps(t, side));
    const [low, high] = [upDark > 0n || short(was, 'was'), downDark > 0n || short(now, 'now')];
    // --- 금액: 물량의 차이는 앞의 단가로, 단가의 차이는 뒤의 물량으로
    const had = was && old.get(was.key);
    const first = had?.price && had.unit === x.unit ? had : null;
    const last = now?.price ? now : null;
    const [p, n] = [first ?? last, last ?? (now ? null : first)];
    const cash = ((): Row['cash'] => {
      if (unknown || !p || (now && !n)) return null;
      const a = was ? money(QA, p, opts) : 0n;
      const mid = now ? money(QB, p, opts) : 0n;
      const b = now ? money(QB, n!, opts) : 0n;
      const diff = mid - a;
      let d = row.down > 0n ? money(row.down, p, opts) : 0n;
      let u = d + diff;
      if (row.up === 0n || u < 0n) [u, d] = [0n, d - u];
      return { a, up: u, down: d, price: b - mid, b };
    })();
    return {
      key: `${was?.key ?? ''}>${now?.key ?? ''}`, trade: x.trade, name: x.name, spec: x.spec, was, now, unit: x.unit, a: was ? was.qty : null, b: now ? now.qty : null, ...row, upDark, downDark,
      blind: got.was.lost > 0 || got.now.lost > 0, sure: unknown || (low && high) ? 'none' : high ? 'least' : low ? 'most' : 'exact', spots, moved: Math.max(got.was.moved.size, got.now.moved.size),
      p0: first ? unitPrice(first.price) : p ? unitPrice(p.price) : null, p1: n ? unitPrice(n.price) : null, cash, lent: !first && !!was && !!p,
    };
  });
  const add = (of: (c: NonNullable<Row['cash']>) => bigint): bigint => rows.reduce((n, r) => n + (r.cash ? of(r.cash) : 0n), 0n);
  return { rows, cash: { a: add((c) => c.a), up: add((c) => c.up), down: add((c) => c.down), price: add((c) => c.price), b: add((c) => c.b) }, open: rows.filter((r) => !r.cash).length, p: step.p };
}
/** 바뀐 것이 있는 줄인지 */
export const isChanged = (r: Row): boolean => r.up > 0n || r.down > 0n || r.a !== r.b || (r.cash !== null && r.cash.price !== 0n) || r.sure === 'none';
/** 부호가 있는 글 */
export const signed = (v: bigint, p: number, plus = true): string => `${v < 0n ? '\u2212' : plus && v > 0n ? '+' : ''}${text(abs(v), p)}`;
export const centreOf = (s: Shape): Vec2 => (s.k === 'dot' ? s.at : ((l) => ({ x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length }))(s.k === 'line' ? s.pts : s.quads.flat()));
