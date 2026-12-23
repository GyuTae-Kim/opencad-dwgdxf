/**
 * 771차 시험의 도면(vitest 없이도 쓴다): 모형 공간의 형상과 그 형상에서 잡을 자리(표적), 배치의 뷰포트들.
 * 표적의 자리와 치수의 값은 앱의 셈을 쓰지 않고 객체의 좌표에서 따로 구한다: 블록 안의 점은 삽입점 + R(회전) · 축척 · (점 − 기준점)을 겹마다,
 * 종이의 자리는 뷰포트의 중심 + 축척 × R(비틀기) × (모형의 점 − 뷰포트 가운데에 오는 모형 점).
 */
import { type ArcEntity, type CadDocument, type CircleEntity, type DimensionEntity, type Entity, type InsertEntity, type LineEntity, type LwPolylineEntity, MODEL_SPACE, type ViewportEntity, entityDefaults } from '../../src/core/model';
import type { DocState } from '../../src/app/docstate';
import { type PointRef, assocKeys, dimAssocOf } from '../../src/edit/dim/assoc';
import type { EditOp } from '../../src/edit/session';
import { arc, circle, line, lw } from '../edit/make';
import { type XY, toPaper, viewport } from '../edit/viewscene';

export type { XY } from '../edit/viewscene';
type Get = (h: string) => Entity | undefined;
const gap = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y);
const turn = (a: number, p: XY): XY => ({ x: Math.cos(a) * p.x - Math.sin(a) * p.y, y: Math.sin(a) * p.x + Math.cos(a) * p.y });
const z0 = (p: XY) => ({ x: p.x, y: p.y, z: 0 });

/** 모형에서 잡을 자리 하나. ids = 바깥 블록 참조부터 객체까지, link = 이을 수 있는 것인지 */
export interface Target {
  snap: string;
  ids: string[];
  ids2?: string[];
  link: boolean;
  at: (g: Get) => XY | null;
  /** 그 자리가 아니라 여기를 누른다(호의 중심은 호 위에 커서를 둔다) */
  by?: (g: Get) => XY;
  /** 곡선 위의 점은 자리가 아니라 그 곡선 위에 있는지 본다: 모형의 점에서 곡선까지의 거리 */
  off?: (g: Get, p: XY) => number;
}

export interface LinkScene {
  key: string;
  at: Record<string, string>;
  spots: Record<string, Target>;
  origin: XY;
}

/** 두 선분의 교점(만나지 않으면 null) */
const cross = (a: XY, b: XY, c: XY, d: XY): XY | null => {
  const [u, v, w] = [{ x: b.x - a.x, y: b.y - a.y }, { x: d.x - c.x, y: d.y - c.y }, { x: c.x - a.x, y: c.y - a.y }];
  const t = (w.x * v.y - w.y * v.x) / (u.x * v.y - u.y * v.x);
  const s = (w.x * u.y - w.y * u.x) / (u.x * v.y - u.y * v.x);
  return t < 0 || t > 1 || s < 0 || s > 1 ? null : { x: a.x + u.x * t, y: a.y + u.y * t };
};
const on = (c: { center: XY; radius: number }, a: number): XY => ({ x: c.center.x + c.radius * Math.cos(a), y: c.center.y + c.radius * Math.sin(a) });

/** 형상을 확정한다. origin = 형상의 원점(측량 좌표) */
export function linkScene(st: DocState, key: string, views: Record<string, Partial<ViewportEntity>>, origin: XY = { x: 0, y: 0 }): LinkScene {
  const { doc, session: s } = st;
  const W = (x: number, y: number): XY => ({ x: x + origin.x, y: y + origin.y });
  const at: Record<string, string> = {};
  const ops: EditOp[] = [];
  const ms = doc.blocks.get(MODEL_SPACE)!.recordHandle;
  const own = <T extends Entity>(name: string, e: T, owner: string): T => {
    e.handle = at[name] = s.newHandle();
    e.owner = owner;
    return e;
  };
  const put = <T extends Entity>(name: string, e: Entity): T => {
    ops.push({ kind: 'add', block: MODEL_SPACE, entity: own(name, e, ms) });
    return e as T;
  };
  const block = (name: string, base: XY, ents: [string, Entity][]) => {
    const rec = s.newHandle();
    ops.push(
      { kind: 'blockRecord', key: name, before: null, after: { name, handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true } },
      { kind: 'blockDef', key: name, before: null, after: { name, handle: s.newHandle(), recordHandle: rec, basePoint: z0(base), flags: 0, entities: ents.map(([n, e]) => own(n, e, rec)), endHandle: s.newHandle() } },
    );
  };
  const insert = (name: string, p: XY, sx: number, sy: number, rotation: number, more: object = {}): Entity =>
    ({ ...entityDefaults(), type: 'INSERT', handle: '', block: name, insert: z0(p), scale: { x: sx, y: sy, z: 1 }, rotation, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more }) as unknown as InsertEntity;
  const point = (p: XY): Entity => ({ ...entityDefaults(), type: 'POINT', handle: '', position: z0(p), angle: 0 }) as unknown as Entity;
  // 안쪽 블록(기준점이 원점이 아님)과 그것을 뒤집어 담은 바깥 블록
  block('PIN771', { x: 10, y: 20 }, [['n', line(10, 20, 210, 120)], ['k', circle(110, 220, 60)]]);
  block('UNIT771', { x: -50, y: 30 }, [['l', line(0, 0, 900, 200)], ['m', line(200, -150, 500, 400)], ['q', arc(600, 500, 180, 10, 120)], ['j', insert('PIN771', { x: 300, y: 450 }, -1, 1, 0.4)]]);
  const o = (x: number, y: number) => [W(x, y).x, W(x, y).y] as const;
  put('a', line(...o(0, 0), ...o(3000, 0)));
  put('b', line(...o(-200, -300), ...o(1800, 1700)));
  put('p', lw(([[4000, 0], [6000, 0, 0.5], [6000, 1000], [4000, 1000]] as const).map(([x, y, b]) => [W(x, y).x, W(x, y).y, b ?? 0] as [number, number, number]), true));
  put('c', circle(...o(1800, 1200), 300));
  put('r', arc(...o(-1500, 300), 700, 20, 130));
  put('t', point(W(2500, 700)));
  put('i', insert('UNIT771', W(2200, -1500), 1.5, 1.5, 0.3));
  put('u', insert('UNIT771', W(-2500, -1300), 1.4, 0.7, -0.5));
  put('g', insert('UNIT771', W(4200, -1700), 1, 1, 0, { columnCount: 2, rowCount: 1, columnSpacing: 800, rowSpacing: 0 }));
  for (const [name, more] of Object.entries(views)) {
    const v = viewport(st, key, more);
    at[name] = v.handle;
    ops.push({ kind: 'add', block: key, entity: v });
  }
  s.commit({ label: 'TEST', ops });

  const L = (g: Get, n: string) => g(at[n]!) as LineEntity | undefined;
  /** 블록 안의 점을 겹마다 세계로 */
  const out = (g: Get, path: readonly string[], p: XY | null): XY | null =>
    [...path].reverse().reduce<XY | null>((q, n) => {
      const e = g(at[n]!) as InsertEntity | undefined;
      const base = e && doc.blocks.get(e.block.toUpperCase())?.basePoint;
      if (!q || !e || !base) return null;
      const r = turn(e.rotation, { x: (q.x - base.x) * e.scale.x, y: (q.y - base.y) * e.scale.y });
      return { x: e.insert.x + r.x, y: e.insert.y + r.y };
    }, p);
  const spot = (snap: string, path: string[], name: string, f: (e: never, g: Get) => XY | null, name2?: string, link = true): Target => ({
    snap,
    ids: [...path, name].map((n) => at[n]!),
    ...(name2 ? { ids2: [...path, name2].map((n) => at[n]!) } : {}),
    link,
    at: (g) => {
      const e = g(at[name]!);
      return e && (!name2 || g(at[name2]!)) ? out(g, path, f(e as never, g)) : null;
    },
  });
  /** 선 위의 점: 두 끝을 세계로 옮긴 직선까지의 거리 */
  const beside = (path: string[], name: string) => (g: Get, p: XY) => {
    const [a, b] = [out(g, path, L(g, name)!.start)!, out(g, path, L(g, name)!.end)!];
    return Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / gap(a, b);
  };
  const vert = (i: number) => (e: LwPolylineEntity) => ({ x: e.verts[2 * i]!, y: e.verts[2 * i + 1]! });
  const middle = (e: LineEntity) => ({ x: (e.start.x + e.end.x) / 2, y: (e.start.y + e.end.y) / 2 });
  /** 선의 시작에서 잰 거리의 점(근처점의 뜻) */
  const along = (d: number) => (e: LineEntity) => ({ x: e.start.x + ((e.end.x - e.start.x) * d) / gap(e.start, e.end), y: e.start.y + ((e.end.y - e.start.y) * d) / gap(e.start, e.end) });
  const spots: Record<string, Target> = {
    끝점: spot('end', [], 'a', (e: LineEntity) => e.start),
    '다른 끝점': spot('end', [], 'a', (e: LineEntity) => e.end),
    '폴리선 꼭짓점': spot('end', [], 'p', vert(3)),
    중간점: spot('mid', [], 'b', middle),
    중심: spot('cen', [], 'c', (e: CircleEntity) => e.center),
    '호의 중심': { ...spot('cen', [], 'r', (e: ArcEntity) => e.center), by: (g) => on(g(at.r!) as ArcEntity, 1.2) },
    // 돌린 원의 사분점은 돌아간 자리에 가까운 사분점이 된다(768차)
    사분점: { ...spot('qua', [], 'c', (e: CircleEntity) => on(e, Math.PI / 2)), off: (g, p) => Math.min(...[0, 1, 2, 3].map((q) => gap(on(g(at.c!) as CircleEntity, (q * Math.PI) / 2), p))) },
    교차점: spot('int', [], 'b', (e: LineEntity, g) => cross(e.start, e.end, L(g, 'a')!.start, L(g, 'a')!.end), 'a'),
    노드: spot('nod', [], 't', (e: { position: XY }) => e.position),
    근처점: { ...spot('nea', [], 'a', along(2100)), off: beside([], 'a') },
    '원 위': { ...spot('nea', [], 'c', (e: CircleEntity) => on(e, 2.6)), off: (g, p) => Math.abs(gap((g(at.c!) as CircleEntity).center, p) - (g(at.c!) as CircleEntity).radius) },
    삽입점: spot('ins', [], 'i', (e: InsertEntity) => e.insert),
    '블록 끝점': spot('end', ['i'], 'l', (e: LineEntity) => e.end),
    '블록 시작점': spot('end', ['i'], 'l', (e: LineEntity) => e.start),
    '블록 중간점': spot('mid', ['i'], 'm', middle),
    '블록 중심': spot('cen', ['i'], 'q', (e: ArcEntity) => e.center),
    '블록 교차점': spot('int', ['i'], 'l', (e: LineEntity, g) => cross(e.start, e.end, L(g, 'm')!.start, L(g, 'm')!.end), 'm'),
    '블록 근처점': { ...spot('nea', ['i'], 'l', along(700)), off: beside(['i'], 'l') },
    '겹블록 끝점': spot('end', ['i', 'j'], 'n', (e: LineEntity) => e.end),
    '겹블록 중심': spot('cen', ['i', 'j'], 'k', (e: CircleEntity) => e.center),
    '늘인 블록 끝점': spot('end', ['u'], 'm', (e: LineEntity) => e.end),
    '늘인 겹블록 끝점': spot('end', ['u', 'j'], 'n', (e: LineEntity) => e.end),
    '다중 삽입 첫 칸': spot('end', ['g'], 'l', (e: LineEntity) => e.end),
    '다중 삽입 둘째 칸': spot('end', ['g'], 'l', (e: LineEntity) => ({ x: e.end.x + 800, y: e.end.y }), undefined, false),
  };
  return { key, at, spots, origin };
}

/** 이을 것 하나: 치수의 점 참조 번호마다의 표적(잇지 않는 점은 null)과, 모형에서 잰 값 */
export interface Want {
  view: string | null;
  spots: (Target | null)[];
  value?: (p: XY[], g: Get) => number;
  /** 치수의 값 가운데 재지정 144를 정한 사용자 배율 */
  size?: number;
}

const same = (a: readonly string[] | undefined, b: readonly string[] | undefined) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

/** 치수 d가 want대로 이어져 있고 이어진 점이 그 자리에, 값이 모형의 길이인지. 어긋난 것을 적는다. again = 다시 연 도면(핸들은 같다) */
export function verify(doc: CadDocument, s: LinkScene, d: DimensionEntity, w: Want, tag: string, tol = 1e-6): string[] {
  const bad: string[] = [];
  const get: Get = (h) => doc.entityIndex.get(h);
  const v = w.view === null ? null : (get(s.at[w.view]!) as ViewportEntity | undefined);
  if (v === undefined) return [`${tag}: 뷰포트가 없다`];
  const a = dimAssocOf(doc, d);
  const refs: readonly (PointRef | null)[] = a?.data.refs ?? [];
  if (!a && w.spots.some((x) => x)) return [`${tag}: 이어지지 않았다`];
  if (a && !w.spots.some((x) => x)) return [`${tag}: 이어졌다`];
  if (a && a.data.transSpace !== !!v) bad.push(`${tag}: 공간 표지 ${a.data.transSpace}`);
  const keys = assocKeys(d);
  const put = (p: XY): XY => (v ? toPaper(v, p) : p);
  const k = v ? v.height / v.viewHeight : 1;
  /** 치수의 정의점을 모형으로 */
  const back = (p: XY): XY => {
    if (!v) return p;
    const at = turn(-v.twistAngle, v.viewCenter);
    const m = turn(-v.twistAngle, { x: (p.x - v.center.x) / k, y: (p.y - v.center.y) / k });
    return { x: v.viewTarget.x + at.x + m.x, y: v.viewTarget.y + at.y + m.y };
  };
  const pts = w.spots.map((x, i) => (x?.off && keys[i] && x.at(get) ? back(d[keys[i]!]) : (x?.at(get) ?? null)));
  w.spots.forEach((x, i) => {
    const r = refs[i] ?? null;
    if (!x !== !r) return bad.push(`${tag} 점 ${i}: ${r ? '이어졌다' : '이어지지 않았다'}`);
    if (!x || !r) return;
    const head = v ? [v.handle] : [];
    const want: [string[], string[] | undefined] = [[...head, ...x.ids], x.ids2 && [...head, ...x.ids2]];
    const ok = (same(r.ids, want[0]) && same(r.ids2, want[1])) || (!!want[1] && same(r.ids, want[1]) && same(r.ids2, want[0]));
    if (!ok) bad.push(`${tag} 점 ${i}: 경로 ${r.ids}|${r.ids2 ?? ''} (${want[0]}|${want[1] ?? ''})`);
    const p = pts[i];
    if (p && keys[i]) {
      const e = x.off ? x.off(get, p) * k : gap(put(p), d[keys[i]!]);
      if (!(e < tol)) bad.push(`${tag} 점 ${i}: ${e.toExponential(2)} 떨어짐`);
    }
    for (const h of v ? [v.handle, x.ids[0]!] : [x.ids[0]!]) if (!get(h)?.reactors?.includes(a!.obj.handle)) bad.push(`${tag} 점 ${i}: ${get(h)?.type}에 반응자가 없다`);
    for (const h of x.ids.slice(1)) if (get(h)?.reactors?.includes(a!.obj.handle)) bad.push(`${tag} 점 ${i}: 블록 안의 객체에 반응자`);
  });
  if (w.value && pts.every((p) => p)) {
    const want = w.value(pts as XY[], get) * (w.size ?? 1);
    const angle = d.subtype !== 'ARC_DIMENSION' && [2, 5].includes(d.dimType & 7);
    const got = angle ? (d.measurement * 180) / Math.PI : d.measurement;
    if (!(Math.abs(got - want) < tol * Math.max(1, want))) bad.push(`${tag} 값 ${got} (${want})`);
  }
  return bad;
}
