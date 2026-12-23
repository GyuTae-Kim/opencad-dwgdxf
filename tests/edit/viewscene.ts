/**
 * 770차 시험의 도면(vitest 없이도 쓴다): 모형 공간의 형상 일곱과, 배치의 뷰포트마다 그 너머를 잰 연관 치수 열.
 * 명령으로 잇지 않고(그 길은 tests/dim/newlink771.test.ts) 파일에 있던 기록을 AutoCAD 꼴(331 = 뷰포트, 모형 객체 …)로 적는다. 견주는 값은 앱의 셈을 쓰지 않고 따로 구한다:
 * 모형의 점 M은 종이의 중심 + 축척 × R(비틀기) × (M − 뷰포트 가운데에 오는 모형 점)에 있고, 측정값은 모형에서 잰 길이다.
 */
import { type ArcEntity, type CircleEntity, type DimensionEntity, type Entity, type InsertEntity, type LineEntity, type LwPolylineEntity, MODEL_SPACE, type Vec3, type ViewportEntity, entityDefaults, tableKey } from '../../src/core/model';
import type { DocState } from '../../src/app/docstate';
import { dimensionBlockOps } from '../../src/app/dimcmds';
import { createAlignedDimension, createAngular2LineDimension, createAngularDimension, createArcLengthDimension, createDiameterDimension, createLinearDimension, createOrdinateDimension, createRadialDimension } from '../../src/edit/dim';
import { type AssocChanges, OSNAP, type PointRef, assocKeys, dimAssocOf, setDimAssocChanges } from '../../src/edit/dim/assoc';
import { applyOverrides } from '../../src/edit/annot/override';
import type { EditOp } from '../../src/edit/session';
import { arc, circle, line, lw } from './make';

export interface XY {
  x: number;
  y: number;
}
const add = (a: XY, b: XY): XY => ({ x: a.x + b.x, y: a.y + b.y });
const rot = (a: number, p: XY): XY => ({ x: Math.cos(a) * p.x - Math.sin(a) * p.y, y: Math.sin(a) * p.x + Math.cos(a) * p.y });
const gap = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y);
const V = (p: XY): Vec3 => ({ x: p.x, y: p.y, z: 0 });

/** 모형의 점 → 종이 */
export function toPaper(v: ViewportEntity, m: XY): XY {
  const k = v.height / v.viewHeight;
  const at = add(v.viewTarget, rot(-v.twistAngle, v.viewCenter));
  return add(v.center, rot(v.twistAngle, { x: k * (m.x - at.x), y: k * (m.y - at.y) }));
}

type Get = (h: string) => Entity | undefined;
/** 치수가 재는 것: 점 참조 번호 → 모형의 점, 값 → 모형의 길이(각도는 도) */
interface Kind {
  points: (g: Get, refs: readonly (PointRef | null)[]) => (XY | null)[];
  value: (p: (XY | null)[], g: Get) => number;
  /** 이어지지 않은 정의점(세로좌표의 원점)의 번호 */
  free?: number[];
  /** 호의 두 끝: 뒤집은 호는 시작과 끝이 바뀐다 */
  ends?: boolean;
}

export interface ViewScene {
  readonly key: string;
  /** 모형 객체와 치수(`<뷰포트>.<종류>`)의 이름 → 핸들 */
  readonly at: Record<string, string>;
  readonly kinds: Record<string, Kind>;
  readonly origin: XY;
}

export const KINDS = ['linear', 'aligned', 'angle2', 'angle3', 'radius', 'diameter', 'ordinate', 'arc', 'nested', 'cross'] as const;

export const viewport = (st: DocState, key: string, more: Partial<ViewportEntity>): ViewportEntity =>
  ({ ...entityDefaults(), type: 'VIEWPORT', handle: st.session.newHandle(), owner: st.doc.blocks.get(key)!.recordHandle, paperSpace: true, center: { x: 100, y: 100, z: 0 }, width: 180, height: 120, status: 2, id: 2, viewCenter: { x: 0, y: 0 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 10, y: 10 }, gridSpacing: { x: 10, y: 10 }, viewHeight: 6000, viewTarget: { x: 0, y: 0, z: 0 }, viewDirection: { x: 0, y: 0, z: 1 }, lensLength: 50, frontClip: 0, backClip: 0, snapAngle: 0, circleSides: 1000, flags: 0, renderMode: 0, ucsPerViewport: false, twistAngle: 0, frozenLayers: [], ...more }) as unknown as ViewportEntity;

/** 장면을 확정한다. views = 이름 → 뷰포트. at = 모형 형상의 원점(측량 좌표). held = 뷰포트에도 반응자를 단다 */
export function viewScene(st: DocState, key: string, views: Record<string, ViewportEntity>, origin: XY = { x: 0, y: 0 }, held = false): ViewScene {
  const { doc, session: s } = st;
  const at: Record<string, string> = {};
  const W = (x: number, y: number): XY => ({ x: x + origin.x, y: y + origin.y });
  const ents = new Map<string, Entity>();
  const ms = doc.blocks.get(MODEL_SPACE)!.recordHandle;
  const put = <T extends Entity>(name: string, e: T): T => {
    e.handle = at[name] = s.newHandle();
    e.owner = ms;
    ents.set(e.handle, e);
    return e;
  };
  const seg = (name: string, a: XY, b: XY) => put(name, line(a.x, a.y, b.x, b.y) as LineEntity);
  const rec = s.newHandle();
  const inner = line(0, 0, 900, 200);
  Object.assign(inner, { handle: s.newHandle(), owner: rec });
  at.inner = inner.handle;
  s.commit({
    label: 'TEST',
    ops: [
      { kind: 'blockRecord', key: 'UNIT770', before: null, after: { name: 'UNIT770', handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true } },
      { kind: 'blockDef', key: 'UNIT770', before: null, after: { name: 'UNIT770', handle: s.newHandle(), recordHandle: rec, basePoint: V({ x: 0, y: 0 }), flags: 0, entities: [inner], endHandle: s.newHandle() } },
    ],
  });
  const a = seg('a', W(0, 0), W(3000, 0));
  const b = seg('b', W(-200, -300), W(1800, 1700));
  const p = put('p', lw([[4000, 0, 0], [6000, 0, 0], [6000, 1000, 0], [4000, 1000, 0]].map(([x, y, z]) => [W(x!, y!).x, W(x!, y!).y, z!] as [number, number, number]), true));
  const cc = W(1800, 1200);
  const c = put('c', circle(cc.x, cc.y, 300)) as CircleEntity;
  const rc = W(-1500, 300);
  const r = put('r', arc(rc.x, rc.y, 700, 20, 130)) as ArcEntity;
  const i = put('i', { ...entityDefaults(), type: 'INSERT', handle: '', block: 'UNIT770', insert: V(W(2200, -900)), scale: { x: 1.5, y: 1.5, z: 1.5 }, rotation: 0.3, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as unknown as InsertEntity);
  const ops: EditOp[] = [];
  const out: AssocChanges = { objects: [], entities: new Map() };
  const kinds: Record<string, Kind> = {};
  const L = (g: Get, h: string) => g(h) as LineEntity | undefined;
  const deg = (u: XY, v: XY) => (Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y)) * 180) / Math.PI;
  const minus = (u: XY, v: XY): XY => ({ x: u.x - v.x, y: u.y - v.y });
  /** 원 위에서 그 각도(기록의 매개변수)의 점 */
  const chord = (e: Entity | undefined, ang = 0): XY | null => (e?.type === 'CIRCLE' ? add(e.center, { x: e.radius * Math.cos(ang), y: e.radius * Math.sin(ang) }) : null);
  const nestedPoint = (end: 'start' | 'end') => (g: Get) => {
    const [n, l] = [g(i.handle) as InsertEntity | undefined, L(g, inner.handle)];
    return n && l ? add(n.insert, rot(n.rotation, { x: l[end].x * n.scale.x, y: l[end].y * n.scale.y })) : null;
  };
  const crossing = (g: Get) => {
    const [u, v] = [L(g, a.handle), L(g, b.handle)];
    if (!u || !v) return null;
    const [d, e, w] = [minus(u.end, u.start), minus(v.end, v.start), minus(v.start, u.start)];
    const t = (w.x * e.y - w.y * e.x) / (d.x * e.y - d.y * e.x);
    return add(u.start, { x: d.x * t, y: d.y * t });
  };
  for (const [vn, v] of Object.entries(views)) {
    v.owner = doc.blocks.get(key)!.recordHandle;
    at[vn] = v.handle;
    ents.set(v.handle, v);
    const k = v.height / v.viewHeight;
    const T = (m: XY): Vec3 => V(toPaper(v, m));
    const off = (m: XY, x: number, y: number): Vec3 => V(add(toPaper(v, m), rot(v.twistAngle, { x, y })));
    const ref = (osnap: number, e: Entity | readonly string[], m: XY, more: Partial<PointRef> = {}): PointRef => ({ osnap, ids: [v.handle, ...(Array.isArray(e) ? (e as string[]) : [(e as Entity).handle])], subent: 0, gsMarker: 0, param: 0, point: T(m), lastPointRef: false, ...more });
    const dim = (name: (typeof KINDS)[number], d: DimensionEntity, refs: (PointRef | null)[], kind: Kind) => {
      d.handle = at[`${vn}.${name}`] = s.newHandle();
      d.owner = v.owner;
      d.paperSpace = true;
      kinds[`${vn}.${name}`] = kind;
      const e = name.startsWith('angle') ? d : applyOverrides(d, { 144: -1 / k });
      const got = setDimAssocChanges(doc, e, refs, { alloc: () => s.newHandle(), current: (h) => ents.get(h) }, out, { transSpace: true, rotatedType: 0 });
      out.entities.delete(e.handle);
      const x = structuredClone(got.dim);
      ops.push(...dimensionBlockOps(st, x, false, names), { kind: 'add', block: key, entity: x });
      ents.set(x.handle, x);
      // setDimAssocChanges는 경로의 첫 객체(뷰포트)에만 반응자를 단다: AutoCAD처럼 모형 객체에 단다
      const h = dimAssocOf({ objects: { get: (o: string) => out.objects.find((q) => q.key === o)?.after ?? undefined } }, x)!.obj.handle;
      for (const g of new Set(refs.flatMap((q) => (q ? [q.ids[1]!, ...(q.ids2 ? [q.ids2[1]!] : [])] : [])))) {
        const q = ents.get(g)!;
        q.reactors = [...(q.reactors ?? []), h];
      }
    };
    const names = new Set<string>(ops.flatMap((op) => (op.kind === 'blockDef' ? [tableKey(op.key)] : [])));
    const [a0, a1] = [a.start as XY, a.end as XY];
    dim('linear', createLinearDimension(doc, T(a0), T(a1), off(a1, 0, -12), { rotation: v.twistAngle }), [ref(OSNAP.END, a, a0), ref(OSNAP.END, a, a1)], {
      points: (g) => (L(g, a.handle) ? [L(g, a.handle)!.start, L(g, a.handle)!.end] : [null, null]),
      value: ([x, y]) => Math.abs(y!.x - x!.x),
    });
    const corner = W(6000, 1000);
    dim('aligned', createAlignedDimension(doc, T(a0), T(corner), off(corner, -3, 9)), [ref(OSNAP.END, a, a0), ref(OSNAP.END, p, corner)], {
      points: (g) => {
        const q = g(p.handle) as LwPolylineEntity | undefined;
        return [L(g, a.handle)?.start ?? null, q ? { x: q.verts[6]!, y: q.verts[7]! } : null];
      },
      value: ([x, y]) => gap(x!, y!),
    });
    dim('angle2', createAngular2LineDimension(doc, T(b.start), T(b.end), T(a0), T(a1), off(W(700, 500), 0, 0)), [ref(OSNAP.END, b, b.start), ref(OSNAP.END, b, b.end), ref(OSNAP.END, a, a0), ref(OSNAP.END, a, a1)], {
      points: (g) => [L(g, b.handle), L(g, a.handle)].flatMap((q) => (q ? [q.start, q.end] : [null, null])),
      value: ([x, y, z, w]) => deg(minus(y!, x!), minus(w!, z!)),
    });
    const on = (e: ArcEntity, x: number): XY => add(e.center, { x: e.radius * Math.cos(x), y: e.radius * Math.sin(x) });
    const [r0, r1] = [on(r, r.startAngle), on(r, r.endAngle)];
    const arcPoints = (g: Get): (XY | null)[] => {
      const e = g(r.handle) as ArcEntity | undefined;
      return e ? [on(e, e.startAngle), on(e, e.endAngle), e.center] : [null, null, null];
    };
    const span = (e: ArcEntity) => ((e.endAngle - e.startAngle) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    const top = off(on(r, 1.3), 0, 8);
    dim('angle3', createAngularDimension(doc, T(r.center), T(r0), T(r1), top), [ref(OSNAP.END, r, r0), ref(OSNAP.END, r, r1), ref(OSNAP.CEN, r, r.center)], { ends: true, points: arcPoints, value: ([x, y, z]) => deg(minus(x!, z!), minus(y!, z!)) });
    dim('arc', createArcLengthDimension(doc, T(r.center), r.radius * k, r.startAngle + v.twistAngle, r.endAngle + v.twistAngle, off(on(r, 1.3), 0, 14)), [ref(OSNAP.END, r, r0), ref(OSNAP.END, r, r1), ref(OSNAP.CEN, r, r.center)], {
      ends: true,
      points: arcPoints,
      value: (_, g) => (g(r.handle) as ArcEntity).radius * span(g(r.handle) as ArcEntity),
    });
    const q = chord(c, 0.7)!;
    const o = chord(c, 0.7 + Math.PI)!;
    dim('radius', createRadialDimension(doc, T(c.center), 300 * k, T(q)), [ref(OSNAP.NEAR, c, q, { param: 0.7 }), ref(OSNAP.CEN, c, c.center)], { points: (g, l) => [chord(g(c.handle), l[0]?.param), (g(c.handle) as CircleEntity | undefined)?.center ?? null], value: ([x, y]) => gap(x!, y!) });
    dim('diameter', createDiameterDimension(doc, T(c.center), 300 * k, T(q)), [ref(OSNAP.NEAR, c, q, { param: 0.7 }), ref(OSNAP.NEAR, c, o, { param: 0.7 + Math.PI })], { points: (g, l) => [chord(g(c.handle), l[0]?.param), chord(g(c.handle), l[1]?.param)], value: ([x, y]) => gap(x!, y!) });
    const foot = W(4000, 0);
    dim('ordinate', createOrdinateDimension(doc, T(foot), off(foot, 0, -20), { xAxis: true, datum: T(origin), ucsAngle: v.twistAngle }), [null, ref(OSNAP.END, p, foot)], {
      points: (g) => {
        const e = g(p.handle) as LwPolylineEntity | undefined;
        return [origin, e ? { x: e.verts[0]!, y: e.verts[1]! } : null];
      },
      value: ([x, y]) => Math.abs(y!.x - x!.x),
      free: [0],
    });
    const [n0, n1] = (['start', 'end'] as const).map((x) => nestedPoint(x)((h) => (h === inner.handle ? inner : ents.get(h)))!) as [XY, XY];
    dim('nested', createAlignedDimension(doc, T(n0), T(n1), off(n1, 0, -6)), [ref(OSNAP.END, [i.handle, inner.handle], n0), ref(OSNAP.END, [i.handle, inner.handle], n1)], { points: (g) => [nestedPoint('start')(g), nestedPoint('end')(g)], value: ([x, y]) => gap(x!, y!) });
    const x = crossing((h) => ents.get(h))!;
    const half = { x: (b.start.x + b.end.x) / 2, y: (b.start.y + b.end.y) / 2 };
    dim('cross', createAlignedDimension(doc, T(half), T(x), off(half, -6, 2)), [ref(OSNAP.MID, b, half), ref(OSNAP.INT, a, x, { ids2: [v.handle, b.handle] })], {
      points: (g) => {
        const e = L(g, b.handle);
        return [e ? { x: (e.start.x + e.end.x) / 2, y: (e.start.y + e.end.y) / 2 } : null, crossing(g)];
      },
      value: ([m, n]) => gap(m!, n!),
    });
    if (!held) for (const h of out.entities.keys()) if (h === v.handle) out.entities.delete(h);
  }
  for (const [h, e] of out.entities) if (h !== '' && ents.get(h)?.type === 'VIEWPORT') ents.get(h)!.reactors = e.reactors;
  const first: EditOp[] = [...ents.values()].filter((e) => e.type !== 'DIMENSION').map((entity) => ({ kind: 'add', block: entity.type === 'VIEWPORT' ? key : MODEL_SPACE, entity }));
  s.commit({ label: 'TEST', ops: [...first, ...ops, ...out.objects.map((o2) => ({ kind: 'object' as const, key: o2.key, before: null, after: o2.after }))] });
  return { key, at, kinds, origin };
}

export interface Seen {
  /** 이어진 점 수 */
  points: number;
  /** 어긋난 것(치수의 점 · 값). 비어 있으면 맞다 */
  bad: string[];
}

/** 치수마다 이어진 점이 모형 객체의 그 자리에 있고 값이 모형의 길이인지. vp = 이름을 바꾼 뷰포트(사본) */
export function check(st: DocState, s: ViewScene, of: Record<string, string> = s.at, only: readonly string[] = Object.keys(s.kinds)): Seen {
  const get: Get = (h) => st.doc.entityIndex.get(h);
  const seen: Seen = { points: 0, bad: [] };
  for (const name of only) {
    const d = get(of[name]!);
    const v = get(of[name.split('.')[0]!]!);
    if (d?.type !== 'DIMENSION') continue;
    const a = dimAssocOf(st.doc, d);
    const kind = s.kinds[name]!;
    if (!a || v?.type !== 'VIEWPORT') continue;
    const m = kind.points(get, a.data.refs);
    const keys = assocKeys(d);
    const off = (l: (XY | null)[]) => l.reduce((t, p, i) => t + (p && a.data.refs[i] ? gap(toPaper(v, p), d[keys[i]!]) : 0), 0);
    if (kind.ends && off([m[1]!, m[0]!, m[2]!]) < off(m)) [m[0], m[1]] = [m[1]!, m[0]!];
    let whole = true;
    m.forEach((p, i) => {
      const r = a.data.refs[i];
      if (!r && !kind.free?.includes(i)) whole = false;
      if (!r || !p || !keys[i]) return;
      seen.points++;
      const e = gap(toPaper(v, p), d[keys[i]]);
      if (!(e < 1e-6)) seen.bad.push(`${name} 점 ${i}: ${e.toFixed(3)}`);
      if (r.ids[0] !== v.handle) seen.bad.push(`${name} 점 ${i}: 다른 뷰포트`);
    });
    if (!whole || m.some((p) => !p)) continue;
    const want = kind.value(m, get);
    const t = d.dimType & 7;
    const got = d.subtype !== 'ARC_DIMENSION' && (t === 2 || t === 5) ? (d.measurement * 180) / Math.PI : d.measurement;
    if (!(Math.abs(got - want) < 1e-6 * Math.max(1, want))) seen.bad.push(`${name} 값: ${got.toFixed(3)} (${want.toFixed(3)})`);
  }
  return seen;
}
