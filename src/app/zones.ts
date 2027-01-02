/**
 * 물량을 나눌 구역을 도면에서 읽는다(BILLQTY의 구역 — 832차). 셈은 edit/zone/cut.ts, 나눈 내역서는 edit/bill/zones.ts
 *  - 구역의 둘레는 도면의 닫힌 객체(폴리선 · 원 · 타원 · 스플라인 · 해치)나 찍은 점들이다. 객체를 고치면 구역도 따라 바뀐다
 *  - 이름이 같은 둘레는 한 구역이고, 그 안에 통째로 든 같은 이름의 둘레는 구멍이다
 *  - 이름을 지어 내지 않는다: 둘레와 같은 도면층에 그 안에만 적힌 글이 하나뿐이면 그 글이고, 아니면 사람이 적는다
 * AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 */
import { type CadDocument, type Entity, type HatchEntity, MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import type { ZoneCfg, ZoneDef } from '../edit/bill/mark';
import { hatchPathPieces } from '../edit/geom/bpoly';
import { flattenPiece } from '../edit/geom/curve';
import { edgePieces } from '../edit/geom/edges';
import type { Zone } from '../edit/zone/cut';
import type { App } from './app';
import type { DocState } from './docstate';
import { uiFill } from './i18n-text';
import { nameOrder } from './nameorder';
import { inkOf } from './planink';

/** 굽은 둘레를 펴는 허용(mm)과, 두 끝이 이만큼 안이면 닫힌 것(mm) */
const [FLAT, SHUT] = [0.02, 1];
/** 둘레 하나. why = 쓸 수 없는 까닭(지워짐 · 닫히지 않음) */
export interface Outline {
  def: ZoneDef;
  rings: Vec2[][];
  why: 'gone' | 'open' | null;
}
export interface ZoneRead {
  /** 구역의 이름들. 이름이 없는 둘레는 저마다 하나다 */
  names: { name: string; nameless: boolean; outlines: Outline[] }[];
  zones: Zone[];
  lost: Outline[];
  /** 도면 단위 하나의 mm */
  k: number;
  /** 둘레를 그린 도면층에 있는데 구역으로 고르지 않은 닫힌 둘레의 수 */
  spare: number;
}
export const mmOf = (st: DocState): number => INSUNITS_NAMES[unitSettings(st.doc).insunits]?.mm ?? 1;

/** 닫힌 객체의 고리들(도면 좌표). 닫힐 수 없는 종류면 null, 열려 있으면 빈 목록 */
export function ringsOf(doc: CadDocument, e: Entity, k: number): Vec2[][] | null {
  if (e.type === 'HATCH') {
    const side = (e.extrusion?.z ?? 1) < 0 ? -1 : 1;
    return (e as HatchEntity).paths.flatMap((p) => ((l) => (l.length > 2 ? [l] : []))(hatchPathPieces(p).flatMap((pc) => flattenPiece(pc, FLAT / k).slice(0, -1).map(({ x, y }) => ({ x: side * x, y })))));
  }
  if (!['LWPOLYLINE', 'POLYLINE', 'CIRCLE', 'ELLIPSE', 'SPLINE'].includes(e.type) || (e.type === 'POLYLINE' && 'kind' in e && !['2d', '3d'].includes(String(e.kind)))) return null;
  const pcs = edgePieces(e, doc);
  const pts = pcs.flatMap((pc, i) => flattenPiece(pc, FLAT / k).slice(i ? 1 : 0).map(({ x, y }) => ({ x, y })));
  const [a, b] = [pts[0], pts.at(-1)];
  return pts.length > 3 && a && b && Math.hypot(a.x - b.x, a.y - b.y) * k <= SHUT ? [pts.slice(0, -1)] : [];
}
const inRing = (l: readonly Vec2[], p: Vec2): boolean => {
  let on = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i]!.y > p.y !== l[j]!.y > p.y && p.x < ((l[j]!.x - l[i]!.x) * (p.y - l[i]!.y)) / (l[j]!.y - l[i]!.y) + l[i]!.x) on = !on;
  return on;
};
/** 짝수 번 두르면 밖이다 */
const inRings = (rings: readonly (readonly Vec2[])[], p: Vec2): boolean => rings.reduce((on, l) => on !== inRing(l, p), false);

/** 모형의 닫힌 둘레가 있는 도면층들과 그 수. 많은 것부터 */
export function zoneLayers(st: DocState): { layer: string; handles: string[] }[] {
  const by = new Map<string, string[]>();
  const k = mmOf(st);
  for (const e of st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) if (!e.invisible && ringsOf(st.doc, e, k)?.length) ((l) => (l ? void l.push(e.handle) : void by.set(e.layer, [e.handle])))(by.get(e.layer));
  return [...by].map(([layer, handles]) => ({ layer, handles })).sort((a, b) => nameOrder(a.layer, b.layer));
}
/** 그 객체들을 구역으로: 닫히지 않은 것은 빼고, 이름은 도면에서 하나로 정해질 때만. 이미 있는 것은 그대로 */
export function zonesFrom(app: App, st: DocState, handles: readonly string[], had: readonly ZoneDef[]): { add: ZoneDef[]; open: number } {
  const k = mmOf(st);
  const { doc } = st;
  const list = [...new Set(handles)].filter((h) => !had.some((z) => z.h === h)).map((h) => ({ h, e: doc.entityIndex.get(h), rings: ((e) => (e ? ringsOf(doc, e, k) : null))(doc.entityIndex.get(h)) }));
  const shut = list.filter((x) => x.rings?.length);
  const all = [...shut.map((x) => x.rings!), ...had.flatMap((z) => ((e) => (e ? [ringsOf(doc, e, k) ?? []] : []))(doc.entityIndex.get(z.h)))];
  const picker = shut.length ? app.pickerFor(st, MODEL_SPACE) : null;
  const words = picker ? inkOf(doc, picker, [-1e12, -1e12, 1e12, 1e12], k, () => false, true).labels : [];
  const add = shut.map(({ h, e, rings }): ZoneDef => {
    // 이 둘레 안에 든 더 작은 둘레의 글은 그 둘레의 것이다
    const inner = all.filter((r) => r !== rings && r[0]!.every((p) => inRings(rings!, p)));
    const own = [...new Set(words.flatMap((w) => ((top) => (top && top.layer === e!.layer && inRings(rings!, w.c) && !inner.some((r) => inRings(r, w.c)) ? [(w.lines ?? [w.text]).join(' ').replace(/\s+/g, ' ').trim()] : []))(doc.entityIndex.get(w.top ?? ''))))].filter(Boolean);
    return { name: own.length === 1 ? own[0]!.slice(0, 40) : '', h, pts: [] };
  });
  return { add, open: list.length - shut.length };
}

/** 둘레들을 읽어 구역으로 */
export function readZones(st: DocState, cfg: ZoneCfg): ZoneRead {
  const k = mmOf(st);
  const { doc } = st;
  const outlines = cfg.list.map((def): Outline => {
    if (!def.h) return { def, rings: [def.pts.map(([x, y]) => ({ x, y }))], why: null };
    const e = doc.entityIndex.get(def.h);
    const rings = e ? ringsOf(doc, e, k) : null;
    return { def, rings: rings ?? [], why: !e ? 'gone' : rings?.length ? null : 'open' };
  });
  const names: ZoneRead['names'] = [];
  let blank = 0;
  for (const o of outlines) {
    if (o.why) continue;
    const had = o.def.name ? names.find((n) => !n.nameless && n.name === o.def.name) : undefined;
    if (had) had.outlines.push(o);
    else names.push({ name: o.def.name || uiFill('이름 없는 구역 {0}', String(++blank)), nameless: !o.def.name, outlines: [o] });
  }
  const zones = names.flatMap(({ outlines: own }, of): Zone[] => {
    const rings = own.flatMap((o) => (o.rings.length > 1 ? [] : o.rings));
    /** 몇 겹 안에 들었는지: 홀수면 구멍이다 */
    const deep = (r: Vec2[]): number => rings.filter((o) => o !== r && r.every((p) => inRing(o, p))).length;
    const holes = rings.filter((r) => deep(r) % 2);
    // 구멍은 바로 밖의 둘레의 것이다
    const home = (q: Vec2[]): Vec2[] | undefined => rings.filter((o) => !holes.includes(o) && q.every((p) => inRing(o, p))).sort((a, b) => deep(b) - deep(a))[0];
    return [...rings.filter((r) => !holes.includes(r)).map((r) => ({ of, loops: [r, ...holes.filter((q) => home(q) === r)] })), ...own.flatMap((o) => (o.rings.length > 1 ? [{ of, loops: o.rings }] : []))];
  });
  const layers = new Set(outlines.flatMap((o) => ((e) => (e ? [e.layer] : []))(doc.entityIndex.get(o.def.h))));
  const mine = new Set(cfg.list.map((z) => z.h));
  const spare = (doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => layers.has(e.layer) && !mine.has(e.handle) && !e.invisible && !!ringsOf(doc, e, k)?.length).length;
  return { names, zones, lost: outlines.filter((o) => o.why), k, spare };
}
