/**
 * 블록이 아니라 동그라미와 선과 글로 그린 기호를 하나 고르면 같은 것을 모두 찾는다(RUNQTY — 804차). 돌리거나 뒤집거나 크기를 바꾼 것도 같은 기호다. 정한 것이다.
 *  - 고른 것의 동그라미 · 호 · 선 · 글의 자리가 모두 맞아야 한다. 글은 내용까지 같아야 한다. 곁에 다른 것이 더 있어도 된다(배관 위의 밸브)
 *  - 같은 자리에 두 번 그린 것은 하나다. 고른 것 자신도 센다
 *  - 일의 양: 중심이 되는 꼴 하나와 같은 갈래의 것마다, 그 둘레의 것 몇 개로 돌린 각을 정하고 나머지를 자리에서 찾는다
 */
import type { Vec2 } from '../../core/model';

export type Shape = { on: string; k: 'c'; c: Vec2; r: number } | { on: string; k: 'a'; c: Vec2; r: number; p: Vec2; q: Vec2 } | { on: string; k: 'l'; p: Vec2; q: Vec2 } | { on: string; k: 't'; c: Vec2; text: string; h: number };
export interface Alike {
  at: Vec2;
  on: string[];
}

const spot = (s: Shape): Vec2 => (s.k === 'l' ? { x: (s.p.x + s.q.x) / 2, y: (s.p.y + s.q.y) / 2 } : s.c);
const far = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
/** 닮음 변환: 배율 · 돌린 각 · 뒤집음 */
interface Move {
  from: Vec2;
  to: Vec2;
  s: number;
  a: number;
  flip: boolean;
}
const go = (m: Move, p: Vec2): Vec2 => {
  const [x, y] = [(p.x - m.from.x) * m.s, (p.y - m.from.y) * m.s * (m.flip ? -1 : 1)];
  return { x: m.to.x + x * Math.cos(m.a) - y * Math.sin(m.a), y: m.to.y + x * Math.sin(m.a) + y * Math.cos(m.a) };
};
const angle = (a: Vec2, b: Vec2): number => Math.atan2(b.y - a.y, b.x - a.x);

/** all에서 picked(고른 객체들)와 같은 꼴을. all은 그 공간의 것 모두 */
export function findAlike(all: readonly Shape[], picked: ReadonlySet<string>): Alike[] {
  const own = all.filter((s) => picked.has(s.on));
  if (!own.length) return [];
  const rank = { c: 0, a: 1, l: 2, t: 3 };
  const big = (s: Shape): number => (s.k === 'l' ? far(s.p, s.q) : s.k === 't' ? 0 : s.r);
  const lead = own.reduce((m, s) => (rank[s.k] - rank[m.k] || big(m) - big(s)) < 0 ? s : m);
  const from = spot(lead);
  const size = Math.max(...own.flatMap((s) => (s.k === 'l' ? [far(from, s.p), far(from, s.q)] : [far(from, spot(s)) + (s.k === 't' ? 0 : s.r)])), 1e-9);
  // 자리마다 찾는 칸
  const cell = size;
  const cells = new Map<string, Shape[]>();
  for (const s of all) ((k) => ((l) => (l ? void l.push(s) : void cells.set(k, [s])))(cells.get(k)))(`${s.k} ${Math.floor(spot(s).x / cell)} ${Math.floor(spot(s).y / cell)}`);
  const near = (k: Shape['k'], c: Vec2, r: number): Shape[] => {
    const out: Shape[] = [];
    for (let i = Math.floor((c.x - r) / cell); i <= Math.floor((c.x + r) / cell); i++) for (let j = Math.floor((c.y - r) / cell); j <= Math.floor((c.y + r) / cell); j++) for (const s of cells.get(`${k} ${i} ${j}`) ?? []) if (far(spot(s), c) <= r) out.push(s);
    return out;
  };
  const tight = 0.02;
  /** 그 꼴이 옮긴 자리에 있는 것 */
  const seat = (s: Shape, m: Move): Shape | undefined => {
    const tol = tight * size * m.s;
    const at = go(m, spot(s));
    // 글은 뒤집은 기호에서도 바로 쓰여, 상자의 가운데가 글자 높이의 몇 할쯤 비킨다
    return near(s.k, at, s.k === 't' ? Math.max(4 * tol, 0.35 * s.h * m.s) : tol).find((x) => {
      if (s.k === 't') return x.k === 't' && x.text === s.text;
      if (s.k === 'c') return x.k === 'c' && Math.abs(x.r - s.r * m.s) <= tol;
      const [p, q] = [go(m, s.p), go(m, s.q)];
      const ends = (x.k === 'l' || x.k === 'a') && ((far(x.p, p) <= tol && far(x.q, q) <= tol) || (far(x.p, q) <= tol && far(x.q, p) <= tol));
      return ends && (s.k !== 'a' || (x.k === 'a' && Math.abs(x.r - s.r * m.s) <= tol));
    });
  };
  // 돌린 각을 알려 줄 것: 가운데에서 가장 먼 것. 선은 제 방향이 있다
  const rest = own.filter((s) => s !== lead);
  const guide = rest.map((s) => ({ s, p: s.k === 'l' ? (far(from, s.p) >= far(from, s.q) ? s.p : s.q) : s.k === 'a' ? s.p : spot(s) })).reduce<{ s: Shape; p: Vec2 } | null>((m, x) => (!m || far(from, x.p) > far(from, m.p) + 1e-9 ? x : m), null);
  const out: Alike[] = [];
  const taken = new Map<string, Vec2[]>();
  const put = (x: Shape, m: Move): boolean => {
    const got = own.map((s) => (s === lead ? x : seat(s, m)));
    if (got.some((g) => !g)) return false;
    const at = go(m, from);
    const tol = tight * size * m.s;
    const key = (i: number, j: number): string => `${Math.floor(at.x / cell) + i} ${Math.floor(at.y / cell) + j}`;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (taken.get(key(i, j))?.some((p) => far(p, at) <= 2 * tol)) return true;
    ((l) => (l ? void l.push(at) : void taken.set(key(0, 0), [at])))(taken.get(key(0, 0)));
    out.push({ at, on: [...new Set(got.map((g) => g!.on))] });
    return true;
  };
  for (const x of all) {
    if (x.k !== lead.k) continue;
    if (lead.k === 't') {
      if ((x as typeof lead).text === lead.text) put(x, { from, to: spot(x), s: 1, a: 0, flip: false });
      continue;
    }
    const s = big(x) / big(lead);
    if (!(s > 1e-3) || s > 1e3) continue;
    const to = spot(x);
    const turns: { a: number; flip: boolean }[] = [];
    if (lead.k === 'l' && x.k === 'l') for (const flip of [false, true]) for (const a of [angle(x.p, x.q), angle(x.q, x.p)]) turns.push({ flip, a: flip ? a + angle(lead.p, lead.q) : a - angle(lead.p, lead.q) });
    else if (!guide || far(from, guide.p) <= 2 * tight * size) turns.push({ flip: false, a: 0 });
    else {
      const [d, b] = [far(from, guide.p) * s, angle(from, guide.p)];
      const tol = 2 * tight * size * s;
      const reach = guide.s.k === 'l' ? d + (far(guide.s.p, guide.s.q) * s) / 2 : guide.s.k === 'a' ? d + guide.s.r * s : d;
      for (const g of near(guide.s.k, to, reach + tol)) {
        if (g === x || (g.k === 't' && guide.s.k === 't' && g.text !== guide.s.text)) continue;
        for (const p of g.k === 'l' || g.k === 'a' ? [g.p, g.q] : [spot(g)]) if (Math.abs(far(to, p) - d) <= tol) turns.push({ flip: false, a: angle(to, p) - b }, { flip: true, a: angle(to, p) + b });
      }
    }
    for (const t of turns) if (put(x, { from, to, s, ...t })) break;
  }
  return out;
}
