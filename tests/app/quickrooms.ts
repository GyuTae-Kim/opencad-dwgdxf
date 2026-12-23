/**
 * 776차 시험의 셈: 벽을 바둑판으로 놓은 평면도에서 빠른 측정이 말해야 하는 값. 벽은 저마다 다른 객체이고 든 곳(맨 위 · 블록 · 겹친 블록 · 다중 삽입의 칸)과
 * 모양(선 · 호 · 폴리선 · 타원호 · 스플라인), 보이는지(끔 · 동결 · 뷰포트 동결 · 숨김 · 자르기)가 다르다. 소스의 셈을 쓰지 않는다: 넓이와 둘레는 벽의
 * 식을 적분하고, 보이지 않는 벽이 이은 칸들을 한 자리로 본다. 사이 거리는 모든 벽을 훑는다
 */
import type { Picker } from '../../src/app/pick';
import type { Gap, Held, Region } from '../../src/app/quickmeasure';
import { packLw } from '../../src/core/lwpoly';
import { pack3 } from '../../src/core/flat3';
import { type CadDocument, type Entity, type InsertEntity, MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { applyOps } from '../../src/edit/session';
import { setXclipOps } from '../../src/edit/xclip';
import { FORMS, H, type Move, type Pt, TAU, cellsOf, define, insertOf, mover, of, pick, pickerOf, put, randomPut, roll } from './nestmodel';

const SHAPE = ['선', '선', '호', '폴리선', '타원호', '스플라인'] as const;
export const HOLDERS = ['맨 위', '블록', '겹친 블록', '다중 삽입'] as const;
export const STATES = ['보임', '끔', '동결', '뷰포트 동결', '숨김', '잘림'] as const;
/** 벽 하나: 바둑판의 이웃한 두 점을 잇는 곡선 p(t), t = 0 ~ 1. turn은 가운데에서 잰 같은 곡선, cells는 양쪽 칸(바깥은 -1) */
export interface Wall { p: (t: number) => Pt; turn: (t: number) => Pt; straight: boolean; round?: { r: number; sweep: number }; seen: boolean; state: string; ends: [number, number]; cells: [number, number]; len: number; area: number; label: string }
export interface Plan { doc: CadDocument; pk: Picker; walls: Wall[]; nx: number; ny: number; at: (x: number, y: number) => Pt; xs: number[]; ys: number[]; islands: { cell: number; c: Pt; r: number }[]; view: [number, number, number, number]; frozen: Set<string>; label: string }

/** 도면의 점 at에서 d만큼 떨어진 점을 담은 블록의 점으로(평면에서). 측량 좌표에서도 모양이 흔들리지 않게 떨어진 만큼은 따로 옮긴다 */
function inverse(m: Move): (at: Pt, d?: Pt) => Pt {
  const [o, x, y] = [m.p([0, 0, 0]), m.d([1, 0, 0]), m.d([0, 1, 0])];
  const [a, b, c, d] = [x[0], y[0], x[1], y[1]];
  const det = a * d - b * c;
  const lin = (u: number, v: number): Pt => ({ x: (d * u - b * v) / det, y: (a * v - c * u) / det });
  return (q, by = { x: 0, y: 0 }) => {
    const [s, t] = [lin(q.x - o[0], q.y - o[1]), lin(by.x, by.y)];
    return { x: s.x + t.x, y: s.y + t.y };
  };
}
const base = (type: string, layer: string) => ({ ...entityDefaults(), type, handle: H(), layer });
const V = (q: Pt) => ({ x: q.x, y: q.y, z: 0 });

/** 넓이 적분(벽을 따라 (x dy − y dx)/2, 원점 o)과 길이: 심프슨 */
function integrate(p: (t: number) => Pt, o: Pt): [number, number] {
  const n = 400;
  const e = 1e-5;
  let [A, L] = [0, 0];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) / (3 * n);
    const [q, a, b] = [p(t), p(t - e), p(t + e)];
    const [dx, dy] = [(b.x - a.x) / (2 * e), (b.y - a.y) / (2 * e)];
    A += (w * ((q.x - o.x) * dy - (q.y - o.y) * dx)) / 2;
    L += w * Math.hypot(dx, dy);
  }
  return [A, L];
}

export function makePlan(big: boolean, more: { holders?: readonly string[]; hidden?: number } = {}): Plan {
  const doc = createNewDocument('metric');
  for (const [name, on, frozen] of [['OFF', false, false], ['ICE', true, true], ['VP', true, false]] as const) doc.layers.set(tableKey(name), { ...doc.layers.get('0')!, name, handle: H(), off: !on, frozen });
  const [nx, ny] = [2 + Math.floor(roll() * 3), 2 + Math.floor(roll() * 3)];
  const steps = (n: number): number[] => Array.from({ length: n }).reduce<number[]>((l) => [...l, l.at(-1)! + of(8, 40)], [0]);
  const [xs, ys] = [steps(nx), steps(ny)];
  const w = pick([0, 0, Math.PI / 2, of(0, TAU)]);
  const o = { x: of(-50, 50) + (big ? 412345.678 : 0), y: of(-50, 50) + (big ? 4123456.789 : 0) };
  const at = (x: number, y: number): Pt => ({ x: o.x + x * Math.cos(w) - y * Math.sin(w), y: o.y + x * Math.sin(w) + y * Math.cos(w) });
  // 담는 곳마다 놓는 셈 하나(다중 삽입은 첫 칸 말고 다른 칸이 벽의 자리에 온다)
  const spots: { holder: string; m: Move; even: boolean; list: Entity[]; lay: () => void }[] = [];
  for (const holder of more.holders ?? HOLDERS) {
    const list: Entity[] = [];
    if (holder === '맨 위') {
      spots.push({ holder, m: { p: (v) => v, d: (v) => v }, even: true, list, lay: () => put(doc, ...list) });
      continue;
    }
    const form = pick(FORMS.filter((f) => f !== '기욺'));
    const p = randomPut(form, holder === '다중 삽입', big);
    if (holder === '다중 삽입') [p.dx, p.dy] = [3000, 3000];
    const name = `B${spots.length}`;
    let m = holder === '다중 삽입' ? mover(p, 1, 1) : [...cellsOf(p)][0]!;
    let even = form !== '다름';
    let top = name;
    if (holder === '겹친 블록') {
      const inner = pick(FORMS.filter((f) => f !== '기욺'));
      const q = randomPut(inner, false, false);
      const [a, b] = [mover(q), m];
      m = { p: (v) => b.p(a.p(v)), d: (v) => b.d(a.d(v)) };
      even &&= inner !== '다름';
      top = `O${spots.length}`;
      define(doc, top, [insertOf(name, q)]);
    }
    define(doc, name, list);
    spots.push({ holder, m, even, list, lay: () => put(doc, insertOf(top, p)) });
  }
  const walls: Wall[] = [];
  const cutters: { name: string; at: Pt }[] = [];
  const add = (i0: number, j0: number, i1: number, j1: number, cells: [number, number]): void => {
    const [a, b] = [at(xs[i0]!, ys[j0]!), at(xs[i1]!, ys[j1]!)];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const v = { x: -u.y, y: u.x };
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const spot = pick(spots);
    const inv = inverse(spot.m);
    /** mid에서 d만큼 떨어진 점을 담은 블록의 점으로 */
    const back = (d: Pt): Pt => inv(mid, d);
    let kind: string = pick(SHAPE);
    if (!spot.even && (kind === '호' || kind === '폴리선')) kind = '타원호';
    const h = of(0.4, 1.5) * pick([-1, 1]);
    const state = roll() < (more.hidden ?? 0.25) ? pick(STATES.slice(1)) : '보임';
    const layer = state === '끔' ? 'OFF' : state === '동결' ? 'ICE' : state === '뷰포트 동결' ? 'VP' : '0';
    const b0 = { ...base('LINE', layer), ...(state === '숨김' ? { invisible: true } : {}) };
    /** 벽을 따라 s, 옆으로 d(mid에서) */
    const to = (s: number, d: number): Pt => ({ x: u.x * s + v.x * d, y: u.y * s + v.y * d });
    let p: Wall['p'];
    let e: object;
    let round: Wall['round'];
    if (kind === '선') {
      p = (t) => to(L * (t - 0.5), 0);
      e = { ...b0, start: V(back(p(0))), end: V(back(p(1))) };
    } else if (kind === '호' || kind === '폴리선') {
      // 현 L, 높이 h인 호
      const r = (L * L) / 8 / Math.abs(h) + Math.abs(h) / 2;
      const half = Math.asin(L / 2 / r);
      const s = Math.sign(h);
      p = (t) => to(r * Math.sin(half * (2 * t - 1)), s * (r * Math.cos(half * (2 * t - 1)) - r * Math.cos(half)));
      const [la, lb, lm] = [back(p(0)), back(p(1)), back(p(0.5))];
      const lc = back(to(0, -s * r * Math.cos(half)));
      // 담은 블록에서 왼쪽으로 도는지
      const left = (lm.x - la.x) * (lb.y - la.y) - (lm.y - la.y) * (lb.x - la.x) > 0;
      const ang = (q: Pt): number => (Math.atan2(q.y - lc.y, q.x - lc.x) + TAU) % TAU;
      if (kind === '호') e = { ...b0, type: 'ARC', center: V(lc), radius: Math.hypot(la.x - lc.x, la.y - lc.y), startAngle: left ? ang(la) : ang(lb), endAngle: left ? ang(lb) : ang(la) };
      else {
        const bulge = Math.tan(half / 2) * (left ? 1 : -1);
        e = { ...b0, type: 'LWPOLYLINE', ...packLw([{ ...la, bulge, startWidth: 0, endWidth: 0 }, { ...lb, bulge: 0, startWidth: 0, endWidth: 0 }]), closed: false, plinegen: false, constantWidth: 0, elevation: 0 };
      }
      round = { r, sweep: half * 2 };
    } else if (kind === '타원호') {
      const k = Math.PI / 4;
      const [A, B] = [L / 2 / Math.cos(k), h / (1 - Math.sin(k))];
      const cy = -B * Math.sin(k);
      const f = (th: number): Pt => to(A * Math.cos(th), cy + B * Math.sin(th));
      p = (t) => f(Math.PI - k - t * (Math.PI - 2 * k));
      // 담은 블록의 켤레 반지름에서 주축을 구한다
      const c = back(to(0, cy));
      const [q1, q2] = [f(0), f(Math.PI / 2)].map((q) => { const z = back(q); return { x: z.x - c.x, y: z.y - c.y }; }) as [Pt, Pt];
      const t0 = Math.atan2(2 * (q1.x * q2.x + q1.y * q2.y), q1.x ** 2 + q1.y ** 2 - q2.x ** 2 - q2.y ** 2) / 2;
      const axis = (t: number): Pt => ({ x: q1.x * Math.cos(t) + q2.x * Math.sin(t), y: q1.y * Math.cos(t) + q2.y * Math.sin(t) });
      let [M, tm] = [axis(t0), t0];
      let N = axis(t0 + Math.PI / 2);
      if (Math.hypot(M.x, M.y) < Math.hypot(N.x, N.y)) [M, N, tm] = [N, back2(M), t0 + Math.PI / 2];
      const left = M.x * N.y - M.y * N.x > 0;
      // 매개변수: 제 곡선의 th → 주축에서 (th − tm), 오른쪽으로 돌면 부호를 바꾼다
      const [s0, s1] = [k - tm, Math.PI - k - tm].map((z) => (left ? z : -z)) as [number, number];
      const mod = (z: number): number => ((z % TAU) + TAU) % TAU;
      e = { ...b0, type: 'ELLIPSE', center: V(c), majorAxis: V(M), ratio: Math.hypot(N.x, N.y) / Math.hypot(M.x, M.y), startParam: mod(left ? s0 : s1), endParam: mod(left ? s1 : s0) };
    } else {
      const c = [to(-L / 2, 0), to(-L / 6, h * 1.3), to(L / 6, h * 0.4), to(L / 2, 0)] as const;
      p = (t) => {
        const f = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
        return { x: c.reduce((s, q, i) => s + q.x * f[i]!, 0), y: c.reduce((s, q, i) => s + q.y * f[i]!, 0) };
      };
      e = { ...b0, type: 'SPLINE', flags: 0, degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1], controlVerts: pack3(c.map((q) => V(back(q)))), fitVerts: new Float64Array(0), knotTolerance: 1e-10, controlTolerance: 1e-10, fitTolerance: 1e-10 };
    }
    if (state === '잘림') {
      // 이 벽만 담은 블록을 벽이 없는 네모로 자른다
      const name = `C${cutters.length}`;
      cutters.push({ name, at: inv(mid) });
      spot.list.push(insertOf(name, { at: [0, 0, 0], s: [1, 1, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 }));
      define(doc, name, [e as Entity]);
    } else spot.list.push(e as Entity);
    const o0 = at(0, 0);
    const [area, len] = integrate(p, { x: o0.x - mid.x, y: o0.y - mid.y });
    walls.push({ p: (t) => { const q = p(t); return { x: mid.x + q.x, y: mid.y + q.y }; }, turn: p, straight: kind === '선', ...(round ? { round } : {}), seen: state === '보임', state, ends: [j0 * (nx + 1) + i0, j1 * (nx + 1) + i1], cells, len, area, label: `${kind} ${spot.holder} ${state}` });
  };
  const cell = (i: number, j: number): number => (i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i);
  // 가로 벽의 왼쪽은 위 칸, 세로 벽의 왼쪽은 왼 칸
  for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) add(i, j, i + 1, j, [cell(i, j), cell(i, j - 1)]);
  for (let i = 0; i <= nx; i++) for (let j = 0; j < ny; j++) add(i, j, i, j + 1, [cell(i - 1, j), cell(i, j)]);
  // 칸 안의 섬
  const islands: Plan['islands'] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (roll() < 0.25) {
    const r = of(0.4, 1);
    const c = at((xs[i]! + xs[i + 1]!) / 2, (ys[j]! + ys[j + 1]!) / 2);
    const spot = pick(spots.filter((s) => s.even));
    if (!spot) continue;
    const lc = inverse(spot.m)(c);
    const edge = inverse(spot.m)(c, { x: r, y: 0 });
    spot.list.push({ ...base('CIRCLE', '0'), center: V(lc), radius: Math.hypot(edge.x - lc.x, edge.y - lc.y) } as unknown as Entity);
    islands.push({ cell: cell(i, j), c, r });
  }
  // 재지 않는 것: 글자와 점
  spots[0]!.list.push({ ...base('TEXT', '0'), insert: V(inverse(spots[0]!.m)(at(xs[1]! * 0.7, ys[1]! * 0.7))), height: 1, text: 'AB', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as unknown as Entity);
  for (const s of spots) s.lay();
  for (const s of spots) for (const e of s.list) if (e.type === 'INSERT' && /^C\d+$/.test((e as InsertEntity).block)) {
    const c = cutters.find((q) => q.name === (e as InsertEntity).block)!;
    const owner = s.holder === '맨 위' ? MODEL_SPACE : [...doc.blocks].find(([, b]) => b.entities === s.list)![0];
    doc.entityIndex.set(e.handle, e);
    // 벽에서 멀리 떨어진 네모
    applyOps(doc, setXclipOps(doc, e as InsertEntity, owner, [{ x: c.at.x + 500, y: c.at.y + 500 }, { x: c.at.x + 501, y: c.at.y + 501 }], H));
  }
  const corners = [at(0, 0), at(xs.at(-1)!, 0), at(0, ys.at(-1)!), at(xs.at(-1)!, ys.at(-1)!)];
  const [cx, cy] = [corners.map((q) => q.x), corners.map((q) => q.y)];
  const view: Plan['view'] = [Math.min(...cx) - 60, Math.min(...cy) - 60, Math.max(...cx) + 60, Math.max(...cy) + 60];
  const frozen = new Set(['VP'].map(tableKey));
  const pk = pickerOf(doc);
  pk.live = { version: () => 1, layers: new Map([...doc.layers].map(([k, l]) => [k, { on: !l.off, frozen: l.frozen }])), vpFrozen: () => undefined } as never;
  return { doc, pk: pk.through(frozen), walls, nx, ny, at, xs, ys, islands, view, frozen, label: `${big ? '측량 ' : ''}${nx}×${ny}` };
}
const back2 = (q: Pt): Pt => ({ x: -q.x, y: -q.y });

/** 칸 c를 둘러싼 자리: 보이지 않는 벽이 이은 칸들의 넓이와 둘레. 바깥으로 이어졌으면 null */
export function wantRegion({ walls, islands }: Plan, c: number): { a: number; per: number } | null {
  const group = new Set([c]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const { seen, cells: [a, b] } of walls) if (!seen && group.has(a) !== group.has(b)) grew = !!group.add(a) && !!group.add(b);
  }
  if (group.has(-1)) return null;
  let [a, per] = [0, 0];
  for (const w of walls) {
    const [l, r] = w.cells.map((k) => group.has(k)) as [boolean, boolean];
    if (l === r) continue;
    a += l ? w.area : -w.area;
    per += w.len;
  }
  for (const i of islands) if (group.has(i.cell)) {
    a -= Math.PI * i.r * i.r;
    per += TAU * i.r;
  }
  return { a, per };
}

/** 점 q에서 u로 처음 만나는 보이는 것까지의 거리: 모든 벽을 촘촘히 훑고 부호가 바뀌는 자리를 좁힌다 */
export function wantHit({ walls, islands, view }: Plan, q: Pt, u: Pt): number {
  let best = Infinity;
  const all: { p: (t: number) => Pt; n: number }[] = [...walls.filter((w) => w.seen).map((w) => ({ p: w.p, n: w.straight ? 1 : 24 })), ...islands.map(({ c, r }) => ({ p: (t: number) => ({ x: c.x + r * Math.cos(t * TAU), y: c.y + r * Math.sin(t * TAU) }), n: 64 }))];
  for (const { p, n } of all) {
    const f = (t: number): number => { const z = p(t); return u.x * (z.y - q.y) - u.y * (z.x - q.x); };
    let [t0, f0] = [0, f(0)];
    for (let i = 1; i <= n; i++) {
      const t1 = i / n;
      const f1 = f(t1);
      if (f0 * f1 <= 0) {
        let [a, b] = [t0, t1];
        for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (f(m) * f0 > 0) a = m; else b = m; }
        const z = p((a + b) / 2);
        const d = (z.x - q.x) * u.x + (z.y - q.y) * u.y;
        if (d > 0 && d < best) best = d;
      }
      [t0, f0] = [t1, f1];
    }
  }
  const z = { x: q.x + u.x * best, y: q.y + u.y * best };
  return z.x >= view[0] && z.x <= view[2] && z.y >= view[1] && z.y <= view[3] ? best : Infinity;
}

/** 벽 k의 끝에서 이어진 보이는 벽과 이루는 각들(작은 차례). 양쪽에서 가장 가까운 것만, 180도보다 작은 것만 */
export function wantCorners({ walls }: Plan, k: number): number[] {
  const out: number[] = [];
  const dir = (w: Wall, end: 0 | 1): Pt => {
    const [a, b] = [w.turn(end), w.turn(end ? 1 - 1e-6 : 1e-6)];
    return { x: b.x - a.x, y: b.y - a.y };
  };
  const me = walls[k]!;
  for (const end of [0, 1] as const) {
    const a = dir(me, end);
    const turns = walls.flatMap((w, i) => (i === k || !w.seen ? [] : ([0, 1] as const).filter((q) => w.ends[q] === me.ends[end]).map((q) => { const b = dir(w, q); const z = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y); return z < 0 ? z + TAU : z; }))).sort((x, y) => x - y);
    if (!turns.length) continue;
    const [first, last] = [turns[0]!, TAU - turns.at(-1)!];
    if (first < Math.PI - 1e-4) out.push(first);
    if (last < Math.PI - 1e-4 && !(turns.length === 1 && first < Math.PI)) out.push(last);
  }
  return out.sort((x, y) => x - y);
}

const near = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
/** 한 도면에서 자리 몇 곳을 견준다. 어긋난 것을 적어 준다 */
export interface Look { gaps(p: Pt): Gap[]; held(p: Pt): Held | null; region(p: Pt): Region | null }
export function compare(plan: Plan, look: (tol: number, ax: Pt) => Look, big: boolean, n: number, count: Record<string, number>): string[] {
  const bad: string[] = [];
  const tol = big ? 3e-6 : 1e-6;
  const hit = (k: string): void => void (count[k] = (count[k] ?? 0) + 1);
  const say = (what: string, got: unknown, want: unknown): void => void bad.push(`${plan.label} ${what}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
  for (let s = 0; s < n; s++) {
    const [i, j] = [Math.floor(roll() * plan.nx), Math.floor(roll() * plan.ny)];
    const mix = (l: number[], k: number): number => l[k]! + (l[k + 1]! - l[k]!) * pick([of(0.24, 0.4), of(0.6, 0.76)]);
    const p = plan.at(mix(plan.xs, i), mix(plan.ys, j));
    const g = pick([0, 0, of(0, 1)]);
    const ax = { x: Math.cos(g), y: Math.sin(g) };
    const q = look(0.05, ax);
    // 닫힌 자리
    const [r, wr] = [q.region(p), wantRegion(plan, j * plan.nx + i)];
    hit(wr ? '닫힌 자리' : '열린 자리');
    if (!r !== !wr || (r && wr && !(near(r.a, wr.a, tol) && near(r.per, wr.per, tol)))) say(`넓이 (${i}, ${j})`, r && [r.a, r.per], wr && [wr.a, wr.per]);
    // 사이 거리
    const gaps = q.gaps(p);
    const slant = gaps.find((x) => x.kind === 'slant');
    for (const [kind, u] of [['x', ax], ['y', { x: -ax.y, y: ax.x }]] as const) {
      const want = wantHit(plan, p, u) + wantHit(plan, p, { x: -u.x, y: -u.y });
      const got = gaps.find((x) => x.kind === kind);
      hit(want < Infinity ? '사이 거리' : '사이 거리 없음');
      if (got ? !near(got.d, want, tol) : want < Infinity && !slant) say(`${kind} (${p.x}, ${p.y})`, got?.d ?? null, want);
    }
    if (slant) {
      hit('수직 거리');
      const u = { x: (slant.b.x - slant.a.x) / slant.d, y: (slant.b.y - slant.a.y) / slant.d };
      const want = wantHit(plan, p, u) + wantHit(plan, p, back2(u));
      if (!near(slant.d, want, tol)) say('수직', slant.d, want);
    }
    // 올라간 벽
    const k = Math.floor(roll() * plan.walls.length);
    const w = plan.walls[k]!;
    const on = w.p(of(0.3, 0.7));
    const h = q.held({ x: on.x + of(-0.01, 0.01), y: on.y + of(-0.01, 0.01) });
    hit(w.seen ? '보이는 벽' : '안 보이는 벽');
    const got = h && [h.length, h.r ?? 0, h.sweep ?? 0, ...h.corners.map((c) => c.angle).sort((x, y) => x - y)];
    const want = w.seen ? [w.len, w.round?.r ?? 0, w.round?.sweep ?? 0, ...wantCorners(plan, k)] : null;
    if (!got !== !want || (got && want && (got.length !== want.length || got.some((v, z) => !near(v!, want[z]!, z > 2 ? 2e-5 : 2 * tol))))) say(`벽 ${w.label}`, got, want);
    if (h?.corners.some((c) => c.right !== Math.abs(c.angle - Math.PI / 2) < 1e-5)) say('직각', h.corners, '');
    if (h?.corners.some((c) => c.right)) hit('직각');
  }
  return bad;
}
