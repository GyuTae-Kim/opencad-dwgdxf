/**
 * 새 판이 통째로 돌아가 있을 때 몇 도 돌았는지 찾는 셈(781차): 가로 · 세로를 바꿔 놓은 배치, 진북에 맞춰 기울인 배치도. 화면과 앱을 모른다.
 * AutoCAD에 같은 기능이 없어 모두 정한 것이다. 돌리지 않은 자리에서 맞지 않을 때만 부른다(roomrecall.ts).
 *
 *  - 어림: 이름 글 둘을 이은 선이 지금 도면의 같은 이름 둘을 이은 선으로 옮겨 가려면 몇 도 돌고 얼마나 옮겨야 하는지를 센다. 다른 이름들도 그만큼 돌고 옮긴
 *    자리에 있는 것만 남긴다. 이름이 없는 도면은 도면 범위의 가로 · 세로가 맞을 때 90° · 180° · 270°만 본다
 *  - 맞춤: 어림한 자리의 방을 재어 넓이 · 둘레 · 안쪽 도형이 앞과 같은 방 둘의 가운데로 각과 옮김을 꼭 맞게 정한다. 돌린 뒤 이름 글만 바로 세워도 되고,
 *    방 하나로는 각을 정하지 않는다
 *  - 따라가는 조건: 같은 각과 같은 옮김으로 모양과 이름이 모두 그대로인 방이 셋 이상(방이 둘뿐이면 둘 다)이고 잰 방의 절반 이상. 그 방들이 한 줄로 놓였으면
 *    잰 방이 모두 맞거나 이름 글까지 그 각으로 함께 돌았어야 한다: 거울로 뒤집은 판에서도 한 줄은 180° 돌린 것과 같다
 *  - 다른 각이나 다른 옮김도 그 절반 넘게 맞으면(병실이 되풀이되는 평면, 180° 돌려도 같은 평면) 모든 방을 본다. 하나만 빠짐없이 맞으면 그것이다. 그래도
 *    여럿이면 이름 글이 그 각으로 함께 돌아 제자리에 있는 것 하나를 고른다. 글을 바로 세워 두었으면 알 수 없는 것이라 따라가지 않는다
 *  - 거울로 뒤집힌 판은 따라가지 않는다: 문이 열리는 쪽까지 뒤바뀐 다른 세대일 때가 많다. 이름 글로 알아보면 그렇다고만 말한다
 */
import type { Box } from '../edit/geom/math';
import type { KeptRoom, Shift } from './roomkeep';
import { type NowRoom, nameKey, planOf, sameShape, sameSize, shiftPt } from './roompast';
import type { Pt } from './view';

/** 도면에 적힌 이름 글의 자리들. corners는 글자 상자의 네 구석(왼쪽 아래부터 반시계) */
export type Names = ReadonlyMap<string, readonly { c: Pt; h: number; corners: readonly Pt[] }[]>;
/** 재어 본 자리: 모양과 이름, 그 자리 안의 점인지 */
export interface Seen extends NowRoom {
  inside: (p: Pt) => boolean;
}
export interface Asked {
  rooms: readonly KeptRoom[];
  /** 그 가운데 먼저 재어 볼 방들 */
  some: readonly KeptRoom[];
  names: Names;
  /** 앞 도면의 1이 지금 얼마일 수 있는지 */
  scales: readonly number[];
  /** 앞 도면과 지금 도면의 범위 */
  was: Box | null;
  now: Box | null;
  look: (k: KeptRoom, p: Pt, t: Shift) => Seen | null;
  /** 기울인 판에서 벽이 이만큼 비켜도 같은 자리로 본다(좌표를 반올림해 적은 만큼 — 782차) */
  e: number;
  /** 돌리지 않은 자리에서 모양과 이름이 그대로인 방의 수(some 가운데) */
  flat: number;
  pause: () => Promise<unknown>;
}
/** 돌린 자리, 돌아간 듯하지만 어느 쪽인지 모름, 거울로 뒤집힌 듯함 */
export type Turned = { to: Shift; found: number } | 'vague' | 'flip' | null;

const DEG = 180 / Math.PI;
/** 이보다 조금 돈 것은 이름 글이 조금 비킨 것이다(도) */
const LEAST = 0.1;
/** 어림에 쓸 이름과 맞는지 볼 이름, 재어 볼 어림의 수 */
const [FEW, TESTS, TRIES] = [12, 40, 8];
/** 짝지어 볼 이름 쌍의 수. 하나는 끝까지 본다 */
const PAIRS = 200_000;

/** 목록의 곳곳에서 고른 most개 */
export const spread = <T>(list: readonly T[], most: number): T[] => (list.length <= most ? [...list] : Array.from({ length: most }, (_, i) => list[Math.floor((i * list.length) / most)]!));
export const middle = (b: Box): Pt => ({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const gap = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
/** -180 초과 180 이하의 도 */
export const round = (deg: number): number => deg - 360 * Math.ceil((deg - 180) / 360);
/** 선 ab를 선 pq로 돌리는 각(도) */
export const turnTo = (a: Pt, b: Pt, p: Pt, q: Pt): number => round((Math.atan2(q.y - p.y, q.x - p.x) - Math.atan2(b.y - a.y, b.x - a.x)) * DEG);
/** 점 o를 점 c로 보내는 돌림. 기울었으면 여유 e를 싣는다 */
function turnAt(s: number, r: number, o: Pt, c: Pt, e: number): Shift {
  const q = shiftPt({ s, x: 0, y: 0, r }, o);
  return { s, x: c.x - q.x, y: c.y - q.y, ...(r ? { r } : {}), ...(e && r % 90 ? { e } : {}) };
}

interface Row {
  c: Pt;
  /** 돌린 뒤 글을 바로 세우면 글의 가운데가 비키는 만큼 */
  slack: number;
  /** 지금 도면의 같은 이름들, x의 차례 */
  at: readonly Pt[];
}
interface Guess {
  t: Shift;
  /** 그 자리에 이름이 있는 줄의 수 */
  n: number;
}

/** x의 차례로 놓인 점들 가운데 p에서 r 안에 있는 것이 있는지. 두 갈래로 찾아 같은 이름이 많아도 그 세로줄만 본다 */
function nearby(at: readonly Pt[], p: Pt, r: number): boolean {
  let [lo, hi] = [0, at.length];
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (at[m]!.x < p.x - r) lo = m + 1;
    else hi = m;
  }
  for (let i = lo; i < at.length && at[i]!.x <= p.x + r; i++) if (gap(at[i]!, p) <= r) return true;
  return false;
}

/**
 * 이름 글로 어림한 돌림들, 많이 맞는 것부터. flip이면 앞 도면을 거울로 뒤집어 본다.
 * 일의 양: 이름 쌍마다 지금 도면의 같은 이름 쌍(PAIRS까지, 적어도 한 쌍은 모두), 길이가 맞은 쌍마다 이름 TESTS개
 */
async function guess(q: Asked, flip: boolean): Promise<Guess[]> {
  const rows: Row[] = [];
  for (const k of q.rooms) {
    const at = k.text && k.drawn ? q.names.get(nameKey(k.drawn)) : undefined;
    if (at) rows.push({ c: flip ? { x: -k.text!.c.x, y: k.text!.c.y } : k.text!.c, slack: k.text!.h * (1 + k.drawn.length / 2), at: at.map((x) => x.c).sort((a, b) => a.x - b.x) });
  }
  // 드문 이름부터: 짝지을 것이 적다
  rows.sort((a, b) => a.at.length - b.at.length);
  const few = rows.slice(0, FEW);
  const tests = spread(rows, TESTS);
  const least = Math.max(2, 0.4 * tests.length);
  const seen = new Set<string>();
  const out: Guess[] = [];
  let work = 0;
  // 이름마다 가장 먼 이름, 3분의 1쯤 먼 이름, 3분의 2쯤 먼 이름과 짝짓는다: 구석의 방 하나가 바뀌어도 나머지로 찾는다
  const pairs = few.flatMap((a) => {
    const by = few.filter((x) => x !== a).sort((x, y) => gap(y.c, a.c) - gap(x.c, a.c));
    return [...new Set([0, 1, 2].map((k) => by[Math.floor((k * by.length) / 3)]))].flatMap((b) => (b ? [{ a, b }] : []));
  });
  for (const [no, { a, b }] of pairs.entries()) {
    const [long, slack] = [gap(a.c, b.c), a.slack + b.slack];
    // 가까운 두 이름은 글이 조금만 비켜도 각이 크게 달라진다
    if (long < 2 * slack || (work && work + a.at.length * b.at.length > PAIRS)) continue;
    work += a.at.length * b.at.length;
    for (const p of a.at) {
      await q.pause();
      for (const z of b.at)
        for (const s of q.scales) {
          if (Math.abs(gap(p, z) - s * long) > s * slack) continue;
          const r = turnTo(a.c, b.c, p, z);
          if (!flip && Math.abs(r) < LEAST) continue;
          const t = turnAt(s, r, mid(a.c, b.c), mid(p, z), q.e);
          const cell = 4 * s * slack;
          const key = [no, s, Math.round(r / 2), Math.round((p.x + z.x) / cell), Math.round((p.y + z.y) / cell)].join(' ');
          if (seen.has(key)) continue;
          seen.add(key);
          let n = 0;
          for (const [i, x] of tests.entries()) {
            if (i - n > tests.length - least) break;
            if (nearby(x.at, shiftPt(t, x.c), 2 * s * x.slack)) n++;
          }
          if (n >= least) out.push({ t, n });
        }
    }
  }
  return out.sort((a, b) => b.n - a.n);
}

/** 도면 범위로 어림한 돌림: 가로 · 세로가 맞는 90°의 배수만 */
function byBounds({ was, now, scales, e }: Asked): Shift[] {
  if (!was || !now) return [];
  const [w, h, W, H] = [was.maxX - was.minX, was.maxY - was.minY, now.maxX - now.minX, now.maxY - now.minY];
  const out: Shift[] = [];
  for (const [r, x, y] of [[90, h, w], [-90, h, w], [180, w, h]] as const)
    for (const s of scales) if (Math.abs(s * x - W) <= 1e-4 * W && Math.abs(s * y - H) <= 1e-4 * H) out.push(turnAt(s, r, middle(was), middle(now), e));
  return out;
}

/** 어림한 자리에서 찾은 앞 방과 같은 크기의 방 */
export interface Met {
  k: KeptRoom;
  m: Seen;
}

/** 지금 방의 가운데: 앞 도면의 축으로 돌려 두른 네모의 가운데를 지금 자리로 되돌린 것 */
const coreOf = (m: Seen, r: number): Pt => shiftPt({ s: 1, x: 0, y: 0, r }, middle(m.turned(r)));

/** 두 방의 가운데로 각과 옮김을 꼭 맞춘다. 네모의 가운데가 각에 따라 조금 달라지므로 되풀이한다 */
export function aim(a: Met, b: Met, { s, r: from = 0 }: Shift, e: number): Shift {
  const [p, q] = [middle(a.k.box), middle(b.k.box)];
  let r = from;
  for (let i = 0; i < 30; i++) {
    const next = turnTo(p, q, coreOf(a.m, r), coreOf(b.m, r));
    const d = Math.abs(round(next - r));
    r = next;
    if (d < 1e-11) break;
  }
  const right = 90 * Math.round(r / 90);
  if (Math.abs(r - right) < 6e-5) r = round(right);
  return turnAt(s, r, mid(p, q), mid(coreOf(a.m, r), coreOf(b.m, r)), e);
}

interface Rated {
  t: Shift;
  /** 모양과 이름이 모두 그대로인 방의 수 */
  n: number;
  /** 그 방들의 가운데가 한 줄에 놓였는지 */
  line: boolean;
}

/** 점들이 한 줄에 놓였는지 */
export function inLine(pts: readonly Pt[]): boolean {
  const far = (p: Pt): Pt => pts.reduce((m, q) => (gap(p, q) > gap(p, m) ? q : m), p);
  if (!pts.length) return true;
  const a = far(pts[0]!);
  const b = far(a);
  const d = gap(a, b);
  return pts.every((p) => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) <= 1e-3 * d * d);
}

/** 이름 글이 도면과 함께 움직였는지: 앞 글이 옮겨 갈 자리에 같은 이름이 그 각으로 놓인 방이 둘 이상이고 절반을 넘는다. 앞 글은 바로 서 있었다고 본다 */
export function alongWith(some: readonly KeptRoom[], names: Names, t: Shift): boolean {
  let [all, n] = [0, 0];
  for (const k of some) {
    const at = k.text && k.drawn ? names.get(nameKey(k.drawn)) : undefined;
    if (!at) continue;
    all++;
    const c = shiftPt(t, k.text!.c);
    const near = at.filter((x) => gap(x.c, c) <= k.text!.h * t.s);
    if (near.some(({ corners: [a, b] }) => Math.abs(round(turnTo({ x: 0, y: 0 }, { x: 1, y: 0 }, a!, b!) - (t.r ?? 0))) < 1)) n++;
  }
  return n > 1 && 2 * n > all;
}

class Finder {
  /** 한 방을 앞서 재어 본 자리들 */
  private readonly had = new Map<KeptRoom, { s: number; m: Seen }[]>();
  constructor(private readonly q: Asked) {}

  private look(k: KeptRoom, p: Pt, t: Shift): Seen | null {
    const list = this.had.get(k) ?? [];
    const old = list.find((x) => x.s === t.s && x.m.inside(p));
    if (old) return old.m;
    const m = this.q.look(k, p, t);
    if (m) this.had.set(k, [...list, { s: t.s, m }]);
    return m;
  }

  /** 모양과 이름이 그대로 그 자리에 있는지 */
  private async fits(k: KeptRoom, t: Shift): Promise<boolean> {
    await this.q.pause();
    const m = this.look(k, shiftPt(t, k.seed), t);
    if (!m || !sameShape(k, m, t)) return false;
    const [a, b] = [nameKey(k.drawn), nameKey(m.drawn)];
    // 이름이 여럿인 방은 글이 조금만 비켜도 다른 것이 골라진다: 앞 이름이 그 안에 있으면 된다
    return a === b || !a || !b || !!this.q.names.get(a)?.some((x) => m.inside(x.c));
  }

  /** 어림한 자리에서 같은 크기의 방 둘을 찾아 꼭 맞추고, 맞는 방을 센다 */
  async settle(t: Shift): Promise<Rated | null> {
    const { some, pause } = this.q;
    const met: Met[] = [];
    for (const [i, k] of some.entries()) {
      // 하나도 맞지 않는 자리는 끝까지 재지 않는다
      if (i >= 5 && !met.length) return null;
      if (!k.ok) continue;
      await pause();
      const m = this.look(k, shiftPt(t, k.seed), t);
      if (m && sameSize(k, m, t.s, t.e)) met.push({ k, m });
    }
    const pairs = met.flatMap((a, i) => met.slice(i + 1).map((b) => ({ a, b, d: gap(middle(a.k.box), middle(b.k.box)) })));
    let best: { t: Shift; n: number } | null = null;
    for (const { a, b } of pairs.filter((x) => x.d > 0).sort((x, y) => y.d - x.d).slice(0, 6)) {
      const to = aim(a, b, t, this.q.e);
      const n = met.filter(({ k, m }) => sameShape(k, m, to)).length;
      if (n > (best?.n ?? 1)) best = { t: to, n };
      if (n === met.length) break;
    }
    // 돌지 않은 자리는 돌리지 않은 판의 길이 이미 보았다
    if (!best || Math.abs(best.t.r ?? 0) < LEAST / 10) return null;
    const fit: Pt[] = [];
    for (const k of some) if (k.ok && (await this.fits(k, best.t))) fit.push(middle(k.box));
    return { t: best.t, n: fit.length, line: inLine(fit) };
  }

  along = (t: Shift): boolean => alongWith(this.q.some, this.q.names, t);

  /** 잰 방이 빠짐없이 그대로인지 */
  async whole(t: Shift): Promise<boolean> {
    for (const k of this.q.rooms) if (k.ok && !(await this.fits(k, t))) return false;
    return true;
  }
}

/** 새 판이 몇 도 돌아 어디로 옮겨졌는지 찾는다. 돌아간 판이 아니면 null */
export async function findTurn(q: Asked): Promise<Turned> {
  const asked = q.some.filter((k) => k.ok).length;
  // 방 하나로는 각을 정하지 않는다
  if (asked < 2) return null;
  const size = q.rooms.reduce((m, k) => Math.max(m, gap(middle(k.box), middle(q.rooms[0]!.box))), 0);
  const alike = (a: Shift, b: Shift): boolean => Math.abs(round(a.r! - b.r!)) < 1e-3 && Math.abs(a.s - b.s) <= 1e-6 * a.s && gap(shiftPt(a, middle(q.rooms[0]!.box)), shiftPt(b, middle(q.rooms[0]!.box))) <= 1e-3 * size * a.s;
  const named = await guess(q, false);
  const finder = new Finder(q);
  const rated: Rated[] = [];
  let tries = 0;
  const tried: Shift[] = [];
  for (const t of [...byBounds(q), ...named.map((g) => g.t)]) {
    // 같은 각에서 글자 몇 개만큼 비킨 어림은 같은 자리로 맞춰진다
    if (tried.some((o) => Math.abs(round(o.r! - t.r!)) < 3 && nearTo(o, t, q))) continue;
    if (tries++ >= TRIES) break;
    tried.push(t);
    const got = await finder.settle(t);
    if (got && !rated.some((o) => alike(o.t, got.t))) rated.push(got);
  }
  const enough = Math.max(Math.min(asked, 3), asked / 2);
  const best = (): Rated | undefined => rated.sort((a, b) => b.n - a.n).find((o) => o.n >= enough && (!o.line || o.n === asked || finder.along(o.t)));
  const first = best();
  if (first) {
    // 평면이 대칭이면 더 돌려도 맞는다. 이름 글의 자리로는 그 각이 나오지 않으므로 따로 본다
    for (const o of [middle(planOf(q.rooms)), ...(q.was ? [middle(q.was)] : [])])
      for (const d of [90, -90, 180]) {
        const got = await finder.settle(turnAt(first.t.s, round(first.t.r! + d), o, shiftPt(first.t, o), q.e));
        if (got && !rated.some((x) => alike(x.t, got.t))) rated.push(got);
      }
    const top = best()!;
    const found = top.n / asked;
    if (2 * q.flat > top.n) return null;
    const close = rated.filter((o) => 2 * o.n > top.n);
    if (close.length === 1) return { to: top.t, found };
    const full: Rated[] = [];
    for (const o of close) if (await finder.whole(o.t)) full.push(o);
    const one = full.length === 1 ? full : (full.length ? full : close).filter((o) => finder.along(o.t));
    return one.length === 1 ? { to: one[0]!.t, found: one[0]!.n / asked } : 'vague';
  }
  return asked > 2 && (await flipped(q, named[0]?.n ?? 0, enough)) ? 'flip' : null;
}

/** 거울로 뒤집힌 판인지: 이름 글이 돌린 것(n)보다 많이 맞고, 그 자리의 방들도 크기가 앞과 같다 */
async function flipped(q: Asked, n: number, enough: number): Promise<boolean> {
  const best = (await guess(q, true))[0];
  if (!best || best.n <= n) return false;
  let same = 0;
  for (const k of q.some) {
    if (!k.ok) continue;
    await q.pause();
    const { minX, minY, maxX, maxY } = k.box;
    const m = q.look({ ...k, box: { minX: -maxX, minY, maxX: -minX, maxY } }, shiftPt(best.t, { x: -k.seed.x, y: k.seed.y }), best.t);
    if (m && sameSize(k, m, best.t.s, best.t.e)) same++;
  }
  return same >= enough;
}

/** 두 어림이 방 하나보다 가까운지 */
function nearTo(a: Shift, b: Shift, { some }: Asked): boolean {
  const k = some[0]!.box;
  return gap(shiftPt(a, middle(k)), shiftPt(b, middle(k))) <= 0.25 * a.s * Math.min(k.maxX - k.minX, k.maxY - k.minY);
}

