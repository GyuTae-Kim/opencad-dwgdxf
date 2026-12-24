/**
 * 783차 도면층 물량의 견줌 도면. 답은 앱의 셈을 쓰지 않는다: 만든 객체마다 제 곡선의 식을 함께 두고, 제 변환으로 옮긴 점을 잇는 현의 길이로(곡선은 두 번 나눠
 * 외삽) 잰다. 넓이는 손셈한 값에 놓인 평면이 늘어난 배수를 곱한다. 블록은 하나하나 펼친다
 */
import type { CadColor, CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packBulge, packLw } from '../../src/core/lwpoly';
import { pack3 } from '../../src/core/flat3';
import { createNewDocument } from '../../src/core/newdoc';
import { packPoly } from '../../src/core/polyverts';
import type { Quantities, Sheet } from '../../src/edit/quantity';

export type V3 = [number, number, number];
type Curve = { f: (t: number) => V3; n: number };
/** 객체와 그 답: 곡선의 마디들(담은 좌표)이나, 넓이와 놓인 평면의 두 축 */
export interface Made { e: Entity; curves?: Curve[]; area?: { a: number; x: V3; y: V3; rim: V3[] }; note?: true }
/** 4 × 3 변환: 열 셋과 옮김 */
type M4 = [V3, V3, V3, V3];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: V3): number => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dir = (m: M4, p: V3): V3 => add(add(mul(m[0], p[0]), mul(m[1], p[1])), mul(m[2], p[2]));
const put = (m: M4, p: V3): V3 => add(dir(m, p), m[3]);
const compose = (a: M4, b: M4): M4 => [dir(a, b[0]), dir(a, b[1]), dir(a, b[2]), put(a, b[3])];
const ONE: M4 = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];

/** DXF 참조서의 임의 축 알고리즘 */
export function axes(n: V3): M4 {
  const u = mul(n, 1 / len(n));
  const ax = Math.abs(u[0]) < 1 / 64 && Math.abs(u[1]) < 1 / 64 ? cross([0, 1, 0], u) : cross([0, 0, 1], u);
  const x = mul(ax, 1 / len(ax));
  return [x, cross(u, x), u, [0, 0, 0]];
}

let serial = 0x5000;
export interface Look { layer?: string; color?: CadColor; linetype?: string; up?: V3 }
const base = (type: string, { layer = '0', color, linetype, up }: Look) => ({ ...entityDefaults(), type, handle: (serial++).toString(16).toUpperCase(), layer, ...(color ? { color } : {}), ...(linetype ? { linetype } : {}), ...(up ? { extrusion: { x: up[0], y: up[1], z: up[2] } } : {}) });
const V = (p: V3) => ({ x: p[0], y: p[1], z: p[2] });
const straight = (a: V3, b: V3): Curve => ({ f: (t) => add(mul(a, 1 - t), mul(b, t)), n: 1 });
/** 제 평면(up)의 원호: 가운데와 반지름과 처음 각과 도는 각 */
const round = (up: V3 | undefined, c: V3, r: number, a: number, sweep: number): Curve => {
  const o = axes(up ?? [0, 0, 1]);
  return { f: (t) => put(o, [c[0] + r * Math.cos(a + sweep * t), c[1] + r * Math.sin(a + sweep * t), c[2]]), n: 512 };
};
const TAU = Math.PI * 2;
const turn = (a: number, b: number): number => (((b - a) % TAU) + TAU) % TAU || TAU;

export const line = (a: V3, b: V3, l: Look = {}): Made => ({ e: { ...base('LINE', l), start: V(a), end: V(b) } as unknown as Entity, curves: [straight(a, b)] });
export const circle = (c: V3, r: number, l: Look = {}): Made => ({ e: { ...base('CIRCLE', l), center: V(c), radius: r } as unknown as Entity, curves: [round(l.up, c, r, 0, TAU)] });
export const arc = (c: V3, r: number, a: number, b: number, l: Look = {}): Made => ({ e: { ...base('ARC', l), center: V(c), radius: r, startAngle: a, endAngle: b } as unknown as Entity, curves: [round(l.up, c, r, a, turn(a, b))] });
export const ellipse = (c: V3, major: V3, ratio: number, a = 0, b = TAU, l: Look = {}): Made => {
  const n = l.up ?? [0, 0, 1];
  const minor = mul(cross(mul(n, 1 / len(n)), major), ratio);
  const s = turn(a, b);
  return { e: { ...base('ELLIPSE', l), center: V(c), majorAxis: V(major), ratio, startParam: a, endParam: b } as unknown as Entity, curves: [{ f: (t) => add(c, add(mul(major, Math.cos(a + s * t)), mul(minor, Math.sin(a + s * t)))), n: 1024 }] };
};
/** 불룩한 마디: 볼록도 b는 도는 각의 4분의 1의 탄젠트 */
const bulged = (up: V3 | undefined, [x0, y0, b]: V3, [x1, y1]: V3, z: number): Curve => {
  const o = axes(up ?? [0, 0, 1]);
  if (!b) return straight(put(o, [x0, y0, z]), put(o, [x1, y1, z]));
  const sweep = 4 * Math.atan(b);
  const d = Math.hypot(x1 - x0, y1 - y0);
  const r = d / 2 / Math.sin(sweep / 2);
  const h = r * Math.cos(sweep / 2);
  const [cx, cy] = [(x0 + x1) / 2 - ((y1 - y0) / d) * h, (y0 + y1) / 2 + ((x1 - x0) / d) * h];
  return round(up, [cx, cy, z], Math.abs(r), Math.atan2(y0 - cy, x0 - cx), sweep);
};
/** 정점은 [x, y, 볼록도] */
export const poly = (vs: V3[], closed: boolean, l: Look & { width?: number; z?: number } = {}): Made => {
  const w = l.width ?? 0;
  const e = { ...base('LWPOLYLINE', l), ...packLw(vs.map(([x, y, bulge]) => ({ x, y, bulge, startWidth: w, endWidth: w }))), closed, plinegen: false, constantWidth: w, elevation: l.z ?? 0 };
  return { e: e as unknown as Entity, curves: vs.slice(0, closed ? undefined : -1).map((v, i) => bulged(l.up, v, vs[(i + 1) % vs.length]!, l.z ?? 0)) };
};
export const poly3 = (vs: V3[], closed: boolean, l: Look = {}): Made => {
  const verts = vs.map((p) => ({ location: V(p), bulge: 0, startWidth: 0, endWidth: 0, flags: 32 }));
  const e = { ...base('POLYLINE', l), kind: '3d', flags: 8 | (closed ? 1 : 0), ...packPoly(verts), elevation: 0, defaultStartWidth: 0, defaultEndWidth: 0, mCount: 0, nCount: 0, mDensity: 0, nDensity: 0, smoothType: 0 };
  return { e: e as unknown as Entity, curves: vs.slice(0, closed ? undefined : -1).map((v, i) => straight(v, vs[(i + 1) % vs.length]!)) };
};
/** 3차 베지어 하나인 스플라인 */
export const spline = (c: [V3, V3, V3, V3], l: Look = {}): Made => ({
  e: { ...base('SPLINE', l), flags: 0, degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1], controlVerts: pack3(c.map(V)), fitVerts: new Float64Array(0), knotTolerance: 1e-9, controlTolerance: 1e-9, fitTolerance: 1e-9 } as unknown as Entity,
  curves: [{ f: (t) => c.reduce<V3>((s, p, i) => add(s, mul(p, [1, 3, 3, 1][i]! * t ** i * (1 - t) ** (3 - i))), [0, 0, 0]), n: 1024 }],
});
/** 두 줄인 여러 줄(폭 w): 길이는 지나간 점들을 이은 것 */
export const mline = (vs: V3[], w: number, l: Look = {}): Made => {
  const unit = (a: V3, b: V3): V3 => mul(add(b, mul(a, -1)), 1 / len(add(b, mul(a, -1))));
  const vertices = vs.map((p, i) => {
    const d = i < vs.length - 1 ? unit(p, vs[i + 1]!) : unit(vs[i - 1]!, p);
    const q = i ? unit(vs[i - 1]!, p) : d;
    // 마이터: 두 마디의 왼쪽 방향의 가운데
    const m = unit([0, 0, 0], [-d[1] - q[1], d[0] + q[0], 0]);
    const k = 1 / (m[0] * -d[1] + m[1] * d[0]);
    return { position: V(p), direction: V(d), miter: V(m), elements: [0, w].map((o) => ({ params: [o * k, 0], fillParams: [] })) };
  });
  return { e: { ...base('MLINE', l), styleName: 'STANDARD', scale: w, justification: 0, flags: 1, startPoint: V(vs[0]!), normal: V([0, 0, 1]), vertices, elementCount: 2 } as unknown as Entity, curves: vs.slice(0, -1).map((p, i) => straight(p, vs[i + 1]!)) };
};
/** 해치: 바깥 고리와 구멍(정점은 [x, y, 볼록도]), 넓이는 부르는 쪽이 손셈해 준다 */
export const hatch = (rings: V3[][], a: number, l: Look & { solid?: boolean } = {}): Made => {
  const o = axes(l.up ?? [0, 0, 1]);
  const e = { ...base('HATCH', l), patternName: l.solid ? 'SOLID' : 'ANSI31', solid: !!l.solid, associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, elevation: 0, patternLines: [], pixelSize: 0, seedPoints: [], paths: rings.map((r) => ({ flags: 3, polyline: { closed: true, hasBulge: r.some((v) => v[2]), verts: packBulge(r.map(([x, y, bulge]) => ({ x, y, bulge }))) } })) };
  return { e: e as unknown as Entity, area: { a, x: o[0], y: o[1], rim: rings.flat().map(([x, y]) => put(o, [x, y, 0])) } };
};
export const word = (l: Look = {}): Made => ({ e: { ...base('TEXT', l), text: '글', insert: V([0, 0, 0]), height: 1, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as unknown as Entity, note: true });
export interface Put { at?: V3; scale?: V3; rot?: number; rows?: number; cols?: number; gap?: [number, number] }
export const insert = (block: string, p: Put = {}, l: Look = {}): Made => ({
  e: { ...base('INSERT', l), block, insert: V(p.at ?? [0, 0, 0]), scale: V(p.scale ?? [1, 1, 1]), rotation: p.rot ?? 0, rowCount: p.rows ?? 1, columnCount: p.cols ?? 1, columnSpacing: p.gap?.[0] ?? 0, rowSpacing: p.gap?.[1] ?? 0, attribs: [] } as unknown as Entity,
});

export interface Plan {
  layers: Record<string, { color?: CadColor; linetype?: string; off?: boolean; frozen?: boolean }>;
  blocks: Record<string, { base?: V3; items: Made[] }>;
  items: Made[];
}

export function docOf(p: Plan): CadDocument {
  const d = createNewDocument('metric');
  for (const [name, l] of Object.entries(p.layers)) d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: `L${name}`, color: l.color ?? { aci: 7 }, linetype: l.linetype ?? 'Continuous', off: !!l.off, frozen: !!l.frozen });
  const all = (l: Made[]) => l.map((m) => (d.entityIndex.set(m.e.handle, m.e), m.e));
  for (const [name, b] of Object.entries(p.blocks)) d.blocks.set(tableKey(name), { name, handle: `B${name}`, recordHandle: `R${name}`, basePoint: V(b.base ?? [0, 0, 0]), flags: name.startsWith('*') ? 1 : 0, entities: all(b.items) });
  for (const e of all(p.items)) d.blocks.get(MODEL_SPACE)!.entities.push(e);
  return d;
}

const key = (c: CadColor): string => (c.rgb !== undefined ? `rgb:${c.rgb.toString(16).padStart(6, '0').toUpperCase()}` : `aci:${c.aci}`);
/** 화면 없이 도면의 도면층 표로 보는 법 */
export const sheetOf = (doc: CadDocument): Sheet => ({
  doc,
  state: (k) => ((l) => l && { on: !l.off, frozen: l.frozen })(doc.layers.get(k)),
  color: (k) => key(doc.layers.get(k)?.color ?? { aci: 7 }),
  linetype: (k) => doc.layers.get(k)?.linetype ?? 'CONTINUOUS',
  named: (k) => k,
  block: 'aci:7',
});

/** 표의 한 줄: 도면층 · 색 · 선종류 → [선, 길이, 해치, 넓이, 블록 안의 선, 그 길이] */
export type Rows = Map<string, [number, number, number, number, number, number]>;
export interface Answer { rows: Rows; blocks: Map<string, number>; off: Map<string, number>; skipped: number; twins: Map<string, [number, number, number, number, number]>; seen: number }

/** 곡선을 나누는 수의 배수(견줌이 답의 어림을 의심할 때 올린다) */
export const fine = { k: 1 };
const chord = ({ f, n: n0 }: Curve, m: M4): number => {
  const n = n0 === 1 ? 1 : n0 * fine.k;
  const of = (k: number): number => {
    let s = 0;
    let p = put(m, f(0));
    for (let i = 1; i <= k; i++) {
      const q = put(m, f(i / k));
      s += len(add(q, mul(p, -1)));
      p = q;
    }
    return s;
  };
  return n === 1 ? of(1) : (4 * of(2 * n) - of(n)) / 3;
};

/** 손셈: 하나하나 펼친다 */
export function answer(p: Plan): Answer {
  const out: Answer = { rows: new Map(), blocks: new Map(), off: new Map(), skipped: 0, twins: new Map(), seen: 0 };
  const bump = (m: Map<string, number>, k: string, n = 1) => void m.set(k, (m.get(k) ?? 0) + n);
  const spots = new Set<string>();
  const again = (kind: string, layer: string, pts: string[]): boolean => {
    const k = `${kind}|${layer}|${pts.sort().join(';')}`;
    return spots.has(k) || (spots.add(k), false);
  };
  const say = (q: V3): string => q.map((v) => (Math.round(v * 1e4) / 1e4 + 0).toFixed(4)).join(',');
  const twin = (layer: string) => out.twins.get(layer) ?? (out.twins.set(layer, [0, 0, 0, 0, 0]), out.twins.get(layer)!);
  type Ctx = { layer: string; color: CadColor; ltype: string; inside: boolean };
  const lay = (k: string) => p.layers[Object.keys(p.layers).find((n) => tableKey(n) === k) ?? ''];
  const walk = (items: Made[], m: M4, up: Ctx | null): void => {
    for (const it of items) {
      const own = tableKey(it.e.layer);
      const layer = up && own === '0' ? up.layer : own;
      const l = lay(layer);
      const dark = !!l?.off || !!l?.frozen;
      const c = it.e.color;
      const color = c.aci === 256 ? (l?.color ?? { aci: 7 }) : c.aci === 0 && c.rgb === undefined ? (up?.color ?? { aci: 7 }) : c;
      const t = tableKey(it.e.linetype);
      const ltype = t === 'BYLAYER' ? tableKey(l?.linetype ?? 'Continuous') : t === 'BYBLOCK' ? (up?.ltype ?? 'CONTINUOUS') : t;
      if (it.e.type === 'INSERT') {
        const e = it.e as InsertEntity;
        if (dark) bump(out.off, layer);
        if (l?.frozen) continue;
        const def = p.blocks[e.block]!;
        const named = !e.block.startsWith('*');
        const o = axes(e.extrusion ? [e.extrusion.x, e.extrusion.y, e.extrusion.z] : [0, 0, 1]);
        const [cs, sn] = [Math.cos(e.rotation), Math.sin(e.rotation)];
        const b = def.base ?? [0, 0, 0];
        const all: boolean[] = [];
        for (let r = 0; r < e.rowCount; r++)
          for (let q = 0; q < e.columnCount; q++) {
            const [dx, dy] = [q * e.columnSpacing, r * e.rowSpacing];
            const place: M4 = [[cs * e.scale.x, sn * e.scale.x, 0], [-sn * e.scale.y, cs * e.scale.y, 0], [0, 0, e.scale.z], [e.insert.x + cs * dx - sn * dy, e.insert.y + sn * dx + cs * dy, e.insert.z]];
            const at = compose(compose(m, compose(o, place)), [[1, 0, 0], [0, 1, 0], [0, 0, 1], mul(b, -1)]);
            if (!dark && named) {
              bump(out.blocks, `${layer}|${e.block}`);
              all.push(again('B', layer, [e.block, say(put(at, [0, 0, 0])), `x${say(put(at, [1, 0, 0]))}`, `y${say(put(at, [0, 1, 0]))}`]));
              if (all.at(-1)) twin(layer)[4]++;
            }
            walk(def.items, at, { layer, color, ltype, inside: named || !!up?.inside });
          }
        continue;
      }
      if (dark) {
        bump(out.off, layer);
        continue;
      }
      if (it.note) {
        out.skipped++;
        continue;
      }
      out.seen++;
      const id = `${layer}|${key(color)}|${ltype}`;
      const row = out.rows.get(id) ?? (out.rows.set(id, [0, 0, 0, 0, 0, 0]), out.rows.get(id)!);
      if (it.curves) {
        const v = it.curves.reduce((s, q) => s + chord(q, m), 0);
        row[0]++;
        row[1] += v;
        if (up?.inside) {
          row[4]++;
          row[5] += v;
        }
        const closed = it.e.type === 'CIRCLE' || (it.e.type === 'ELLIPSE' && it.curves[0]!.n > 1 && len(add(it.curves[0]!.f(0), mul(it.curves[0]!.f(1), -1))) < 1e-9);
        // 온 원은 시작점이 달라도 같다: 가운데와 네 구석
        const pts = closed
          ? ((f) => {
              const q = Array.from({ length: 720 }, (_, i) => put(m, f(i / 720)));
              const box = [0, 1, 2].map((i) => [q.reduce((a, b) => Math.min(a, b[i]!), Infinity), q.reduce((a, b) => Math.max(a, b[i]!), -Infinity)]);
              return ['o', ...box.map(([a, b], i) => `${i}:${a!.toFixed(2)}:${b!.toFixed(2)}`)];
            })(it.curves[0]!.f)
          : it.curves.map(({ f, n }) => [...[f(0), f(1)].map((q) => say(put(m, q))).sort(), n === 1 ? '' : say(put(m, f(0.5)))].join('~'));
        if (again('C', layer, [...pts, it.e.type === 'MLINE' ? 'M' : ''])) {
          twin(layer)[0]++;
          twin(layer)[1] += v;
        }
      } else if (it.area) {
        const v = it.area.a * len(cross(dir(m, it.area.x), dir(m, it.area.y)));
        row[2]++;
        row[3] += v;
        if (again('H', layer, it.area.rim.map((q) => say(put(m, q))))) {
          twin(layer)[2]++;
          twin(layer)[3] += v;
        }
      }
    }
  };
  walk(p.items, ONE, null);
  return out;
}

/** 앱의 답을 같은 꼴로 */
export function told(q: Quantities): Omit<Answer, 'seen'> {
  const out: Omit<Answer, 'seen'> = { rows: new Map(), blocks: new Map(), off: q.off, skipped: [...q.skipped.values()].reduce((a, b) => a + b, 0), twins: new Map() };
  for (const l of q.layers) {
    for (const g of l.groups) out.rows.set(`${l.key}|${g.color}|${g.ltype}`, [g.n, g.len, g.hn, g.area, g.inN, g.inLen]);
    for (const b of l.blocks) out.blocks.set(`${l.key}|${b.name}`, b.n);
    const t = l.twins;
    if (t.n || t.hn || t.bn) out.twins.set(l.key, [t.n, t.len, t.hn, t.area, t.bn]);
  }
  return out;
}

/** 다른 것들을 글로. 비었으면 모두 같다 */
export function differ(a: Omit<Answer, 'seen'>, b: Omit<Answer, 'seen'>, tol = 1e-9): string[] {
  const out: string[] = [];
  const maps = [['rows', a.rows, b.rows], ['twins', a.twins, b.twins]] as const;
  for (const [name, p, q] of maps)
    for (const k of new Set([...p.keys(), ...q.keys()])) {
      const [u, v] = [p.get(k) ?? [], q.get(k) ?? []] as number[][];
      if (u!.length !== v!.length || u!.some((x, i) => Math.abs(x - v![i]!) > tol * Math.max(1, Math.abs(x)))) out.push(`${name} ${k}: ${u!.join(' ')} ≠ ${v!.join(' ')}`);
    }
  for (const name of ['blocks', 'off'] as const) for (const k of new Set([...a[name].keys(), ...b[name].keys()])) if (a[name].get(k) !== b[name].get(k)) out.push(`${name} ${k}: ${a[name].get(k)} ≠ ${b[name].get(k)}`);
  if (a.skipped !== b.skipped) out.push(`skipped: ${a.skipped} ≠ ${b.skipped}`);
  return out;
}

// ---------------------------------------------------------------------------
// 무작위
// ---------------------------------------------------------------------------

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 겹친 것을 섞은 무작위 도면. ways는 나온 꼴을 센다. far = 측량 좌표처럼 먼 자리 */
export function randomPlan(seed: number, ways: Map<string, number>): Plan {
  const r = rng(seed);
  const way = (w: string) => void ways.set(w, (ways.get(w) ?? 0) + 1);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!;
  const far = r() < 0.25 ? 5e6 : 0;
  const num = (k = 100): number => Math.round((r() - 0.5) * 2 * k * 1000) / 1000;
  const pt = (flat = false): V3 => [num(), num(), flat || r() < 0.6 ? 0 : num(20)];
  const layers: Plan['layers'] = { '0': {}, 배관: { color: { aci: 1 } }, 벽: { color: { aci: 3 }, linetype: 'HIDDEN' }, 'M-DUCT': { color: { aci: 7, rgb: 0x12ab34 } }, 꺼짐: { off: true }, 동결: { frozen: true } };
  const look = (): Look => ({
    layer: pick(['0', '0', '배관', '배관', '벽', 'M-DUCT', '꺼짐', '동결']),
    ...(r() < 0.4 ? { color: pick<CadColor>([{ aci: 0 }, { aci: 0 }, { aci: 5 }, { aci: 1 }, { aci: 7, rgb: 0xff8800 }]) } : {}),
    ...(r() < 0.3 ? { linetype: pick(['ByBlock', 'CENTER', 'HIDDEN']) } : {}),
  });
  const up = (): { up?: V3 } => {
    const v = r();
    return v < 0.6 ? {} : v < 0.85 ? (way('돌출 −Z'), { up: [0, 0, -1] }) : (way('기운 평면'), { up: [num(1), num(1), 1.2] });
  };
  const shape = (): Made => {
    const l = look();
    const kind = pick(['선', '원', '호', '타원', '타원호', '폴리선', '닫힌 폴리선', '폭 있는 폴리선', '3D 폴리선', '스플라인', '여러 줄', '해치', '구멍 해치', '원 해치', '문자'] as const);
    way(kind);
    const [a, b] = [r() * 6, r() * 6];
    switch (kind) {
      case '선': return line(pt(), pt(), l);
      case '원': return circle(pt(), 1 + r() * 50, { ...l, ...up() });
      case '호': return arc(pt(), 1 + r() * 50, a, b, { ...l, ...up() });
      case '타원': return ellipse(pt(), [num(40) || 1, num(40), 0], 0.1 + r() * 0.9, 0, TAU, l);
      case '타원호': return ellipse(pt(), [num(40) || 1, num(40), 0], 0.1 + r() * 0.9, a, b, { ...l, ...(r() < 0.3 ? { up: [0, 0, -1] as V3 } : {}) });
      case '폴리선': case '닫힌 폴리선': case '폭 있는 폴리선': return poly(Array.from({ length: 3 + Math.floor(r() * 4) }, (): V3 => [num(), num(), r() < 0.4 ? Math.round(num(1.5) * 100) / 100 : 0]), kind === '닫힌 폴리선', { ...l, ...up(), ...(kind === '폭 있는 폴리선' ? { width: 3 } : {}), z: r() < 0.3 ? num(9) : 0 });
      case '3D 폴리선': return poly3(Array.from({ length: 4 }, () => pt()), r() < 0.5, l);
      case '스플라인': return spline([pt(), pt(), pt(), pt()], l);
      case '여러 줄': return mline([[0, 0, 0], [40 + r() * 20, 0, 0], [70, 30 + r() * 9, 0]], 1 + r(), l);
      case '해치': { const [x, y, w, h] = [num(), num(), 1 + r() * 30, 1 + r() * 30]; return hatch([[[x, y, 0], [x + w, y, 0], [x + w, y + h, 0], [x, y + h, 0]]], w * h, { ...l, ...up(), solid: r() < 0.5 }); }
      case '구멍 해치': return hatch([[[0, 0, 0], [30, 0, 0], [30, 20, 0], [0, 20, 0]], [[5, 5, 0], [15, 5, 0], [15, 12, 0], [5, 12, 0]]], 600 - 70, { ...l, ...up() });
      case '원 해치': { const q = 2 + r() * 9; return hatch([[[-q, 0, 1], [q, 0, 1]]], Math.PI * q * q, { ...l, ...up() }); }
      default: return word(l);
    }
  };
  const names = ['A', 'B', '*U1', 'C', 'D'];
  const place = (n: number): Made => {
    const s = pick([1, 1, 1, 2, 0.5, 25.4, -1]);
    const uneven = r() < 0.3;
    if (uneven) way('가로세로 배율이 다름');
    if (s < 0) way('거울');
    const grid = r() < 0.2;
    if (grid) way('다중 삽입');
    const name = pick(names.slice(0, n));
    if (n < names.length) way('블록 안의 블록');
    if (name.startsWith('*')) way('배열');
    return insert(name, { at: add(pt(), [n === names.length ? far : 0, 0, 0]), scale: uneven ? [s, Math.abs(s) * (0.3 + r()), 1] : [s, Math.abs(s), Math.abs(s)], rot: r() < 0.5 ? 0 : r() * 6, ...(grid ? { rows: 2, cols: 3, gap: [r() < 0.2 ? 0 : 200, 150] as [number, number] } : {}) }, { ...look(), ...(r() < 0.2 ? { up: [0, 0, -1] as V3 } : {}) });
  };
  const blocks: Plan['blocks'] = {};
  names.forEach((name, i) => {
    const items = Array.from({ length: 1 + Math.floor(r() * 3) }, shape);
    if (i) items.push(place(i));
    blocks[name] = { base: r() < 0.5 ? [0, 0, 0] : pt(), items };
  });
  const items = [...Array.from({ length: 8 }, shape), ...Array.from({ length: 4 }, () => place(names.length))];
  if (far) way('먼 좌표');
  // 같은 자리에 한 번 더: 그대로 · 거꾸로 · 살짝 비켜서
  for (let i = 0; i < 4; i++) {
    const it = pick(items);
    const how = pick(['그대로', '거꾸로', '비켜서', '다른 도면층에']);
    const e = structuredClone(it.e);
    e.handle = (serial++).toString(16).toUpperCase();
    if (how === '거꾸로' && it.e.type === 'LINE') {
      way('거꾸로 겹친 선');
      const { start, end } = it.e as unknown as { start: { x: number; y: number; z: number }; end: { x: number; y: number; z: number } };
      const [a, b] = [start, end].map((q): V3 => [q.x, q.y, q.z]) as [V3, V3];
      items.push(line(b, a, { layer: e.layer, color: e.color, linetype: e.linetype }));
    } else if (how === '비켜서' && it.e.type === 'LINE') {
      way('살짝 비킨 선');
      const { start: s, end: t } = it.e as unknown as { start: { x: number; y: number; z: number }; end: { x: number; y: number; z: number } };
      items.push(line([s.x + 0.01, s.y, s.z], [t.x + 0.01, t.y, t.z], { layer: e.layer }));
    } else {
      way(`겹친 ${it.e.type}`);
      if (how === '다른 도면층에') e.layer = pick(['배관', '벽']);
      items.push({ ...it, e });
    }
  }
  return { layers, blocks, items };
}
