/**
 * 784차: 한 줄 위에서 일부만 겹친 선의 견줌 도면. 답은 지은 표에서 바로 낸다: 직선과 원(줄)마다 눈금을 긋고, 눈금에서 눈금까지의 토막을 여러 객체로 나눠 그린 뒤 칸마다
 * 덮은 겹의 수를 센다. 앱의 규칙(방향 · 나무 · 공차)은 쓰지 않는다. 가까이 나란한 줄과 조금 기운 줄도 함께 둔다
 */
import type { V3 } from './qtyplan';
import { type Look, type Made, type Plan, arc, circle, ellipse, insert, line, poly, poly3, rng } from './qtyplan';

/** 도면층마다 [곳, 두 번 든 길이, 꼭 같은 것의 수, 그 길이, 겹친 것을 담은 맨 위 객체들] */
export type Parts = Map<string, { n: number; len: number; twins: number; same: number; owners: Set<string> }>;
interface Row {
  /** 눈금 수(원이면 한 바퀴)와 한 칸의 길이 */
  cells: number;
  unit: number;
  ring: boolean;
  at: (k: number) => V3;
  /** 원의 가운데와 반지름과 첫 눈금의 각 */
  round?: { c: V3; r: number; a: number; up: V3 };
  flat: boolean;
  spans: Map<string, { a: number; b: number; solo: boolean; owner: string }[]>;
}
const TAU = 2 * Math.PI;
const add = (p: V3, d: V3, k = 1): V3 => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];

/** crowd = 줄마다 곁에 나란히 그은, 겹치지 않는 선의 수: 방향이 같은 토막이 많으면 다른 길로 찾는다 */
export function partPlan(seed: number, ways: Map<string, number>, crowd = 0): { plan: Plan; parts: Parts } {
  const r = rng(seed);
  const way = (w: string): void => void ways.set(w, (ways.get(w) ?? 0) + 1);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!;
  const of = (a: number, b: number): number => a + (b - a) * r();
  const far = pick([0, 0, 5e6, 215_431_207.25]);
  way(`원점에서 ${far ? far.toExponential(0) : 0}`);
  const O: V3 = [far, far * 1.7, 0];
  const spot = (): V3 => add(O, [of(-300, 300), of(-300, 300), 0]);
  const rows: Row[] = [];
  const straight = (p: V3, d: V3, unit: number): Row => ({ cells: 20, unit, ring: false, at: (k) => add(p, d, k * unit), flat: d[2] === 0, spans: new Map() });
  const round = (c: V3, rad: number, a: number): Row => ({ cells: 24, unit: (TAU / 24) * rad, ring: true, at: (k) => [c[0] + rad * Math.cos(a + (k * TAU) / 24), c[1] + rad * Math.sin(a + (k * TAU) / 24), c[2]], round: { c, r: rad, a, up: [0, 0, 1] }, flat: true, spans: new Map() });
  for (let i = 0; i < 5; i++) {
    const [kind, p, unit] = [pick(['가로', '세로', '45도', '아무 각', '기운 3D', '수직']), spot(), pick([1, 0.37, 13])];
    const t = { 가로: 0, 세로: Math.PI / 2, '45도': Math.PI / 4 }[kind as '가로'] ?? of(0, 6);
    const tall = kind === '기운 3D' ? of(-0.9, 0.9) : 0;
    const d: V3 = kind === '수직' ? [0, 0, 1] : kind === '가로' ? [1, 0, 0] : kind === '세로' ? [0, 1, 0] : [Math.cos(t) * Math.sqrt(1 - tall * tall), Math.sin(t) * Math.sqrt(1 - tall * tall), tall];
    way(kind);
    rows.push(straight(p, d, unit));
    // 바로 곁의 나란한 줄이나, 첫 눈금 앞에서 조금 기운 줄
    const beside = pick(['', '', '나란함', '기움']);
    if (beside === '나란함') rows.push(straight(add(p, kind === '수직' ? [1, 0, 0] : [-d[1], d[0], 0], pick([0.0001, 0.001, 0.05])), d, unit));
    if (beside === '기움' && kind !== '수직' && !tall) {
      const s = 0.001;
      const e: V3 = [d[0] * Math.cos(s) - d[1] * Math.sin(s), d[0] * Math.sin(s) + d[1] * Math.cos(s), 0];
      rows.push(straight(add(p, e, unit), e, unit));
    }
    if (beside) way(`곁의 줄이 ${beside}`);
  }
  for (let i = 0; i < 3; i++) {
    const [c, rad, a] = [spot(), pick([0.8, 5, 140]), of(0, 6)];
    rows.push(round(c, rad, a));
    const beside = pick(['', '', '반지름', '가운데']);
    if (beside) {
      way(`곁의 원이 ${beside}만 다름`);
      rows.push(beside === '반지름' ? round(c, rad + pick([0.0002, 0.01]), a) : round(add(c, [pick([0.0002, 0.01]), 0, 0]), rad, a));
    }
  }

  const items: Made[] = [];
  const blocks: Plan['blocks'] = {};
  const note = (row: Row, layer: string, a: number, b: number, solo: boolean, m: Made): void => {
    const l = row.spans.get(layer) ?? (row.spans.set(layer, []), row.spans.get(layer)!);
    l.push({ a, b, solo, owner: m.e.handle });
  };
  /** 블록에 넣어 돌리고 늘리고 뒤집어 제자리에 놓는다. make는 세상의 점을 블록의 점으로 옮기는 셈을 받는다 */
  const boxed = (layer: string, make: (into: (p: V3) => V3, scale: number, mirror: boolean, l: Look) => Made, deep: boolean): Made => {
    const place = (inner: (into: (p: V3) => V3, scale: number, mirror: boolean, l: Look) => Made, look: Look): Made => {
      const [s, mirror, rot, base, at] = [pick([1, 2, 0.5, 25.4]), r() < 0.4, r() < 0.4 ? 0 : of(0, 6), r() < 0.5 ? ([0, 0, 0] as V3) : ([of(-50, 50), of(-50, 50), 0] as V3), spot()];
      const [c, n] = [Math.cos(rot), Math.sin(rot)];
      const into = (p: V3): V3 => {
        const [x, y] = [p[0] - at[0], p[1] - at[1]];
        return [base[0] + ((mirror ? -1 : 1) * (x * c + y * n)) / s, base[1] + (y * c - x * n) / s, p[2] / s];
      };
      const name = `B${Object.keys(blocks).length}`;
      blocks[name] = { base, items: [] };
      blocks[name]!.items.push(inner(into, s, mirror, {}));
      way(`블록${mirror ? '(거울)' : ''}`);
      return insert(name, { at, rot, scale: [mirror ? -s : s, s, s] }, look);
    };
    if (!deep) return place(make, { layer });
    way('블록 안의 블록');
    return place((into, s, m, l) => {
      const [c, n, k] = [Math.cos(1), Math.sin(1), 3];
      const name = `N${Object.keys(blocks).length}`;
      blocks[name] = { items: [make((p) => ((q): V3 => [(q[0] * c + q[1] * n) / k, (q[1] * c - q[0] * n) / k, q[2] / k])(into(p)), s * k, m, l)] };
      return insert(name, { rot: 1, scale: [k, k, k] }, l);
    }, { layer });
  };
  /** 다른 것과 겹치지 않게 아무 데로나 뻗은 끝 */
  const stray = (p: V3): V3 => [p[0] + of(3, 40), p[1] + of(3, 40), 0];

  for (const row of rows)
    for (let k = 1 + Math.floor(r() * 5); k > 0; k--) {
      const layer = r() < 0.85 ? '배관' : '벽';
      const [a, long] = [Math.floor(r() * row.cells), pick([1, 2, 3, 5, 8, 12, 24])];
      const b = row.ring ? a + long : Math.min(row.cells, a + long);
      const L: Look = { layer };
      const [p, q] = [row.at(a), row.at(b)];
      if (row.round) {
        const { c, r: rad, a: a0 } = row.round;
        const [t0, t1] = [a0 + (a * TAU) / 24, a0 + (b * TAU) / 24];
        const full = long === 24;
        const how = full ? pick(['원', '온 타원', '블록']) : pick(['호', '호', '엎은 호', '타원호', '볼록한 폴리선', '블록', '겹겹 블록']);
        way(`굽음: ${how}`);
        let m: Made;
        if (how === '원') m = circle(c, rad, L);
        else if (how === '온 타원') m = ellipse(c, [0, rad, 0], 1, 0, TAU, L);
        else if (how === '호') m = arc(c, rad, t0, t1, L);
        else if (how === '엎은 호') m = arc([-c[0], c[1], -c[2]], rad, Math.PI - t1, Math.PI - t0, { ...L, up: [0, 0, -1] });
        else if (how === '타원호') m = ellipse(c, [rad, 0, 0], 1, t0, t1, L);
        else if (how === '볼록한 폴리선') {
          const bulge = Math.tan((t1 - t0) / 4);
          const e = stray(q);
          m = r() < 0.5 ? poly([[p[0], p[1], bulge], [q[0], q[1], 0], [e[0], e[1], 0]], false, L) : poly([[e[0], e[1], 0], [q[0], q[1], -bulge], [p[0], p[1], 0]], false, L);
        } else
          m = boxed(layer, (into, s, mirror, l) => {
            const o = into(c);
            const [u, v] = [into(p), into(q)].map((z) => Math.atan2(z[1] - o[1], z[0] - o[0])) as [number, number];
            return full ? circle(o, rad / s, l) : mirror ? arc(o, rad / s, v, u, l) : arc(o, rad / s, u, v, l);
          }, how === '겹겹 블록');
        items.push(m);
        note(row, layer, a, b, how !== '볼록한 폴리선', m);
        continue;
      }
      const how = pick(['선', '선', '거꾸로 그은 선', '블록', '겹겹 블록', '3D 폴리선', ...(row.flat ? ['폴리선', '폴리선', '나눈 폴리선', '되돌아온 폴리선'] : [])]);
      way(`곧음: ${how}`);
      let m: Made;
      const xy = (z: V3): V3 => [z[0], z[1], 0];
      if (how === '선') m = line(p, q, L);
      else if (how === '거꾸로 그은 선') m = line(q, p, L);
      else if (how === '3D 폴리선') m = poly3([p, q, stray(q)], false, L);
      else if (how === '폴리선') m = poly([stray(p), xy(p), xy(q), stray(q)], r() < 0.3, L);
      else if (how === '나눈 폴리선' && b - a > 1) {
        const mid = a + 1 + Math.floor(r() * (b - a - 1));
        m = poly([xy(p), xy(row.at(mid)), xy(q), stray(q)], false, L);
        note(row, layer, a, mid, false, m);
        note(row, layer, mid, b, false, m);
        items.push(m);
        continue;
      } else if (how === '되돌아온 폴리선' && b - a > 1) {
        const mid = a + 1 + Math.floor(r() * (b - a - 1));
        m = poly([stray(p), xy(p), xy(q), xy(row.at(mid))], false, L);
        note(row, layer, a, b, false, m);
        note(row, layer, mid, b, false, m);
        items.push(m);
        continue;
      } else if (how === '블록' || how === '겹겹 블록') m = boxed(layer, (into, _s, _m, l) => line(into(p), into(q), l), how === '겹겹 블록');
      else m = line(p, q, L);
      items.push(m);
      note(row, layer, a, b, !/폴리선/.test(how) || /나눈|되돌아온/.test(how), m);
    }
  for (const [no, row] of rows.entries())
    for (let i = 1; i <= crowd; i++) {
      const [p, q] = [row.at(0), row.at(row.ring ? 11 : row.cells)];
      const d = [q[0] - p[0], q[1] - p[1]];
      const w = Math.hypot(d[0]!, d[1]!);
      const off = (0.31 * i + 0.0137 * no) * (i % 2 ? 1 : -1);
      const by: V3 = w > 1e-6 ? [(-d[1]! / w) * off, (d[0]! / w) * off, 0] : [off, 0.5 * off, 0];
      items.push(row.round ? arc(row.round.c, row.round.r + 0.3 * i, 1, 5, { layer: '배관' }) : line(add(p, by), add(q, by), { layer: '배관' }));
    }
  // 그린 차례를 섞는다
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }

  const rank = new Map(items.map((m, i) => [m.e.handle, i]));
  const parts: Parts = new Map();
  for (const row of rows)
    for (const [layer, all] of row.spans) {
      const out = parts.get(layer) ?? (parts.set(layer, { n: 0, len: 0, twins: 0, same: 0, owners: new Set() }), parts.get(layer)!);
      const kept: typeof all = [];
      for (const s of [...all].sort((x, y) => rank.get(x.owner)! - rank.get(y.owner)!)) {
        const same = (x: typeof s): boolean => x.solo && s.solo && (x.a === s.a && x.b === s.b || (row.ring && x.b - x.a === 24 && s.b - s.a === 24));
        if (kept.some(same)) [out.twins, out.same] = [out.twins + 1, out.same + (s.b - s.a) * row.unit];
        else kept.push(s);
      }
      const on = (list: typeof all): (typeof all)[] => Array.from({ length: row.cells }, (_, c) => list.filter((s) => (c >= s.a && c < s.b) || (row.ring && c + row.cells < s.b)));
      // 한 칸이라도 함께 덮은 것끼리 한 묶음이다. 끝이 맞닿기만 한 두 묶음은 따로 센다
      const groups: (typeof all)[] = [];
      const cells = on(kept);
      for (const s of kept) {
        const mine = groups.filter((g) => cells.some((l) => l.includes(s) && g.some((x) => l.includes(x))));
        for (const g of mine) groups.splice(groups.indexOf(g), 1);
        groups.push([s, ...mine.flat()]);
      }
      for (const g of groups) {
        const mine = on(g);
        const most = Math.max(...mine.map((l) => l.length));
        for (const l of mine) if (l.length > 1) for (const s of l) out.owners.add(s.owner);
        out.len += mine.reduce((t, l) => t + Math.max(0, l.length - 1), 0) * row.unit;
        // 겹마다 이어진 칸의 묶음을 센다
        for (let k = 2; k <= most; k++) out.n += mine.filter((l, c) => l.length >= k && (row.ring || c ? mine.at(c - 1)!.length < k : true)).length || 1;
        if (most > 1) way(`가장 많은 겹 ${Math.min(most, 5)}`);
      }
    }
  return { plan: { layers: { '0': {}, 배관: {}, 벽: {} }, blocks, items }, parts };
}
