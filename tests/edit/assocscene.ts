/**
 * 768차 시험의 도면(vitest 없이도 쓴다): 연관 해치 넷과 연관 치수 열넷, 그리고 어느 연관이 어디를 가리키는지 세는 자.
 * 경계 = 닫힌 폴리선 · 옛 폴리선 · 선 넷과 원 섬 · 호와 선. 치수 = 정렬 · 회전 · 반지름 · 지름 · 호 길이 · 세 점 각도 · 두 선 각도 · 세로좌표.
 * 치수의 점 = 같은 객체의 두 끝 · 다른 객체 · 두 객체의 교차점 · 곡선(구성선까지) 위 점 · 중심 · 중간점 · 사분점 · 노드 · 삽입점(문자 · 블록).
 */
import { type CadDocument, type CircleEntity, type DimensionEntity, type Entity, type HatchEntity, type Vec3, entityDefaults, tableKey } from '../../src/core/model';
import { createAlignedDimension, createAngular2LineDimension, createAngularDimension, createArcLengthDimension, createDiameterDimension, createLinearDimension, createOrdinateDimension, createRadialDimension } from '../../src/edit/dim';
import { type AssocChanges, OSNAP, type PointRef, assocKeys, circlePointRef, dimAssocOf, intersectionRef, nearRef, resolveRef, setDimAssocChanges, snapRef, tolFor } from '../../src/edit/dim/assoc';
import { type Affine, affApply } from '../../src/edit/geom/math';
import { wcsToOcs } from '../../src/edit/geom/ocs';
import { boundaryFromEntities, createHatch, rebuildAssociative } from '../../src/edit/hatch';
import type { EditOp } from '../../src/edit/session';
import { hatchLoops } from '../../src/render/hatch';
import { NEG_Z, arc, circle, ellipse, line, lw, poly2d, spline, text, xline } from './make';

export interface AssocScene {
  /** 이름 → 핸들 */
  readonly at: Record<string, string>;
  readonly ops: EditOp[];
  /** 해치 → 경계, 치수 → 점마다 재는 객체(이름) */
  readonly hatches: Record<string, string[]>;
  readonly dims: Record<string, string[][]>;
}

/** 장면에서 picked만 함께 복사했을 때 사본에 있어야 할 연관 */
export function expectLinks(s: AssocScene, picked: ReadonlySet<string>): LinkCount {
  const all = (l: string[]) => l.every((x) => picked.has(x));
  const h = Object.entries(s.hatches).filter(([k]) => picked.has(k));
  const linked = h.filter(([, l]) => all(l)).length;
  const points = Object.entries(s.dims).flatMap(([k, l]) => (picked.has(k) ? l.filter(all) : [])).length;
  return { hatches: linked, plain: h.length - linked, points, bad: [] };
}

const MARK = 'MARK768';

/** 장면을 만드는 작업(block에 넣는다). at = 자리(돌리기·옮기기·고른 축척만), flip = 원과 폴리선의 돌출이 (0,0,−1) */
export function assocScene(doc: CadDocument, block: string, owner: string | undefined, alloc: () => string, m: Affine = [1, 0, 0, 1, 0, 0], flip = false): AssocScene {
  const W = (x: number, y: number): Vec3 => ({ ...affApply(m, { x, y }), z: 0 });
  const k = Math.hypot(m[0], m[1]);
  const turn = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
  const ext = flip ? NEG_Z : undefined;
  const O = (p: Vec3): Vec3 => (flip ? wcsToOcs(p, NEG_Z) : p);
  const ents = new Map<string, Entity>();
  const at: Record<string, string> = {};
  const put = <T extends Entity>(name: string, e: T): T => {
    e.handle = at[name] = alloc();
    if (owner) e.owner = owner;
    ents.set(e.handle, e);
    return e;
  };
  const seg = (name: string, x0: number, y0: number, x1: number, y1: number) => {
    const [a, b] = [W(x0, y0), W(x1, y1)];
    return put(name, line(a.x, a.y, b.x, b.y));
  };
  // 경계
  const corners = ([[0, 0], [40, 0], [40, 30], [0, 30]] as const).map(([x, y]) => O(W(x, y)));
  const poly = put('poly', lw(corners.map((p, i) => [p.x, p.y, i === 1 ? (flip ? -0.3 : 0.3) : 0]), true, ext));
  const box = [seg('l0', 60, 0, 100, 0), seg('l1', 100, 0, 100, 30), seg('l2', 100, 30, 60, 30), seg('l3', 60, 30, 60, 0)];
  const cc = O(W(80, 15));
  const hole = put('hole', circle(cc.x, cc.y, 6 * k, ext)) as CircleEntity;
  const ac = W(130, 15);
  const cap = put('cap', arc(ac.x, ac.y, 10 * k, turn, turn + 180));
  const base = seg('base', 120, 15, 140, 15);
  const x0 = seg('x0', 160, 0, 190, 30);
  const x1 = seg('x1', 160, 30, 190, 0);
  const np = W(200, 10);
  const node = put('node', { ...entityDefaults(), type: 'POINT', handle: '', position: np } as Entity);
  const [ec, em] = [W(220, 15), W(232, 15)];
  const oval = put('oval', ellipse(ec.x, ec.y, em.x - ec.x, em.y - ec.y, 0.5));
  const old = put('old', poly2d(([[0, 50], [40, 50], [40, 80], [0, 80]] as const).map(([x, y], i) => [W(x, y).x, W(x, y).y, i === 2 ? -0.2 : 0]), true));
  const [fa, fb, wp] = [W(0, 100), W(10, 100), W(60, 60)];
  const far = put('far', xline(fa.x, fa.y, fb.x - fa.x, fb.y - fa.y));
  const word = put('word', text(wp.x, wp.y, 'A', 3 * k, (turn * Math.PI) / 180));
  const mark = put('mark', { ...entityDefaults(), type: 'INSERT', handle: '', block: MARK, insert: O(W(80, 60)), scale: { x: k, y: k, z: k }, rotation: 0.3, extrusion: ext, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as Entity);
  const wave = put('wave', spline([[240, 0], [250, 20], [260, -10], [270, 10]].map(([x, y]) => W(x!, y!)).map((p) => [p.x, p.y] as [number, number])));
  // 연관 해치
  const hatches: Record<string, string[]> = {};
  const dims: Record<string, string[][]> = {};
  const nameOf = new Map(Object.entries(at).map(([k, h]) => [h, k]));
  const hatch = (name: string, list: Entity[]) => {
    hatches[name] = list.map((e) => nameOf.get(e.handle)!);
    const h = put(name, createHatch(doc, boundaryFromEntities(doc, list), { pattern: 'SOLID' }));
    for (const s of new Set(h.paths.flatMap((p) => p.sources ?? []))) {
      const b = ents.get(s)!;
      b.reactors = [...(b.reactors ?? []), h.handle];
    }
  };
  hatch('h1', [poly]);
  hatch('h2', [...box, hole]);
  hatch('h3', [cap, base]);
  hatch('h4', [old]);
  // 연관 치수
  const out: AssocChanges = { objects: [], entities: new Map() };
  const tol = tolFor(W(300, 300)) * 10;
  const snap = (e: Entity, kind: number, x: number, y: number): PointRef => {
    const p = W(x, y);
    const r = kind === OSNAP.NEAR ? (circlePointRef(e, p) ?? nearRef(e, p, k)) : snapRef(doc, e, kind, p, tol);
    if (!r) throw new Error(`스냅 점이 없다: ${e.type} ${kind}`);
    return r;
  };
  const dim = (name: string, d: DimensionEntity, refs: (PointRef | null)[]) => {
    dims[name] = refs.flatMap((r) => (r ? [[...r.ids, ...(r.ids2 ?? [])].map((x) => nameOf.get(x)!)] : []));
    put(name, d);
    const keys = assocKeys(d);
    refs.forEach((r, i) => {
      const key = keys[i];
      if (r && key) d[key] = { ...r.point };
    });
    if (d.arc) d.arc = { ...d.arc, center: { ...d.defPoint4 }, start: { ...d.defPoint2 }, end: { ...d.defPoint3 } };
    const got = setDimAssocChanges(doc, d, refs, { alloc, current: (h) => ents.get(h) }, out);
    ents.set(d.handle, got.dim);
    for (const [h, e] of out.entities) ents.set(h, e);
  };
  const X = intersectionRef(doc, x0, x1, W(175, 15), tol)!;
  dim('d1', createAlignedDimension(doc, W(60, 0), W(100, 0), W(80, -12)), [snap(box[0]!, OSNAP.END, 60, 0), snap(box[0]!, OSNAP.END, 100, 0)]);
  dim('d2', createLinearDimension(doc, W(100, 30), W(80, 15), W(90, 45), { rotation: (turn * Math.PI) / 180 }), [snap(box[1]!, OSNAP.END, 100, 30), snap(hole, OSNAP.CEN, 80, 15)]);
  dim('d3', createLinearDimension(doc, W(160, 0), W(175, 15), W(165, -10), { rotation: (turn * Math.PI) / 180 }), [snap(x0, OSNAP.END, 160, 0), X]);
  dim('d4', createRadialDimension(doc, W(80, 15), 6 * k, W(84.8, 18.6)), [snap(hole, OSNAP.NEAR, 84.8, 18.6), snap(hole, OSNAP.CEN, 80, 15)]);
  dim('d5', createArcLengthDimension(doc, W(130, 15), 10 * k, (turn * Math.PI) / 180, (turn * Math.PI) / 180 + Math.PI, W(130, 30)), [snap(cap, OSNAP.END, 140, 15), snap(cap, OSNAP.END, 120, 15), snap(cap, OSNAP.CEN, 130, 15)]);
  dim('d6', createAlignedDimension(doc, W(12, 0), W(20, 30), W(-5, 20)), [snap(poly, OSNAP.NEAR, 12, 0), snap(poly, OSNAP.MID, 20, 30)]);
  dim('d7', createAngularDimension(doc, W(175, 15), W(190, 30), W(190, 0), W(187, 15)), [snap(x0, OSNAP.END, 190, 30), snap(x1, OSNAP.END, 190, 0), { ...X, point: { ...X.point } }]);
  dim('d8', createAlignedDimension(doc, W(200, 10), W(232, 15), W(210, 40)), [snap(node, OSNAP.NODE, 200, 10), snap(oval, OSNAP.QUAD, 232, 15)]);
  dim('d9', createAlignedDimension(doc, W(220, 15), W(240, 0), W(230, -20)), [snap(oval, OSNAP.CEN, 220, 15), snap(wave, OSNAP.END, 240, 0)]);
  dim('d10', createDiameterDimension(doc, W(80, 15), 6 * k, W(84.8, 18.6)), [snap(hole, OSNAP.NEAR, 84.8, 18.6), snap(hole, OSNAP.NEAR, 75.2, 11.4)]);
  dim('d11', createOrdinateDimension(doc, W(140, 15), W(145, -20)), [null, snap(base, OSNAP.END, 140, 15)]);
  dim('d12', createAngular2LineDimension(doc, W(160, 0), W(190, 30), W(190, 0), W(160, 30), W(175, 25)), [snap(x0, OSNAP.END, 160, 0), snap(x0, OSNAP.END, 190, 30), snap(x1, OSNAP.END, 190, 0), snap(x1, OSNAP.END, 160, 30)]);
  dim('d13', createAlignedDimension(doc, W(60, 60), W(60, 100), W(50, 80)), [snap(word, OSNAP.INS, 60, 60), snap(far, OSNAP.NEAR, 60, 100)]);
  dim('d14', createAlignedDimension(doc, W(80, 60), W(40, 80), W(60, 90)), [snap(mark, OSNAP.INS, 80, 60), snap(old, OSNAP.END, 40, 80)]);
  const key = tableKey(MARK);
  const rec = alloc();
  const markOps: EditOp[] = doc.blocks.has(key)
    ? []
    : [
        { kind: 'blockRecord', key, before: null, after: { name: MARK, handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true } },
        { kind: 'blockDef', key, before: null, after: { name: MARK, handle: alloc(), recordHandle: rec, endHandle: alloc(), basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [{ ...line(-1, 0, 2, 1), handle: alloc(), owner: rec }] } },
      ];
  return {
    at,
    hatches,
    dims,
    ops: [...markOps, ...[...ents.values()].map((entity): EditOp => ({ kind: 'add', block, entity })), ...out.objects.map((o): EditOp => ({ kind: 'object', key: o.key, before: null, after: o.after }))],
  };
}

export interface LinkCount {
  /** 연관 해치와 연관이 아닌 해치 */
  hatches: number;
  plain: number;
  /** 이어진 치수 점 */
  points: number;
  /** 어긋난 것(하나라도 있으면 틀린 도면) */
  bad: string[];
}

/** ents(한 블록의 객체들)의 연관을 센다. 가리키는 것이 ents 밖이거나, 한쪽만 이어졌거나, 자리가 맞지 않으면 bad */
export function countLinks(doc: CadDocument, ents: readonly Entity[]): LinkCount {
  const by = new Map(ents.map((e) => [e.handle, e]));
  const out: LinkCount = { hatches: 0, plain: 0, points: 0, bad: [] };
  const box = (h: HatchEntity) => {
    const r = [Infinity, Infinity, -Infinity, -Infinity];
    for (const v of hatchLoops(h, 1e-3))
      for (let i = 0; i + 1 < v.length; i += 2) {
        r[0] = Math.min(r[0]!, v[i]!);
        r[1] = Math.min(r[1]!, v[i + 1]!);
        r[2] = Math.max(r[2]!, v[i]!);
        r[3] = Math.max(r[3]!, v[i + 1]!);
      }
    return r;
  };
  for (const e of ents) {
    if (e.type === 'HATCH') {
      const src = [...new Set(e.paths.flatMap((p) => p.sources ?? []))];
      if (!e.associative) {
        out.plain++;
        if (src.length) out.bad.push(`해치 ${e.handle}: 연관이 아닌데 경계 핸들 ${src.length}`);
        continue;
      }
      out.hatches++;
      const list = src.map((h) => by.get(h));
      if (!src.length || list.some((x) => !x)) out.bad.push(`해치 ${e.handle}: 경계가 밖에 있다`);
      else if (list.some((x) => !x!.reactors?.includes(e.handle))) out.bad.push(`해치 ${e.handle}: 경계의 반응자에 없다`);
      else {
        const again = rebuildAssociative(doc, e, list as Entity[]);
        const [a, b] = [box(e), again ? box(again) : []];
        // 곡선은 1e-3까지 펴서 재고, 고르지 않게 늘인 휜 폴리선은 크기의 10만분의 2~3까지 근사한 스플라인이 된다
        const tol = tolFor({ x: a[0]!, y: a[1]! }, { x: a[2]!, y: a[3]! }) * 0.1 + 2e-3 + 5e-5 * Math.hypot(a[2]! - a[0]!, a[3]! - a[1]!);
        if (!again || !a.every((v, i) => Math.abs(v - b[i]!) <= tol)) out.bad.push(`해치 ${e.handle}: 경계(${list.map((x) => x!.type)}) 자리가 다르다 ${a} / ${b}`);
      }
      continue;
    }
    if (e.type !== 'DIMENSION') continue;
    const a = dimAssocOf(doc, e);
    if (!a) continue;
    if (a.data.dimension !== e.handle || a.dict.owner !== e.handle || a.obj.owner !== a.dict.handle) out.bad.push(`치수 ${e.handle}: 기록의 주인이 다르다`);
    const keys = assocKeys(e);
    a.data.refs.forEach((r, i) => {
      if (!r) return;
      out.points++;
      const hs = [...r.ids, ...(r.ids2 ?? [])];
      const list = hs.map((h) => by.get(h));
      if (list.some((x) => !x)) return void out.bad.push(`치수 ${e.handle}의 점 ${i}: 형상이 밖에 있다`);
      if (list.some((x) => !x!.reactors?.includes(a.obj.handle))) return void out.bad.push(`치수 ${e.handle}의 점 ${i}: 형상의 반응자에 없다`);
      const get = (h: string) => by.get(h);
      const at = e[keys[i]!];
      const tol = tolFor(at) * 0.1;
      const q = resolveRef({ doc, get, before: get }, r, at);
      if (!q || Math.hypot(q.x - at.x, q.y - at.y) > tol) out.bad.push(`치수 ${e.handle}의 점 ${i}: 자리가 다르다`);
      if (Math.hypot(r.point.x - at.x, r.point.y - at.y) > tol) out.bad.push(`치수 ${e.handle}의 점 ${i}: 적은 스냅 점이 다르다 ${r.point.x},${r.point.y} / ${at.x},${at.y}`);
    });
  }
  // 아무도 쥐지 않은 반응자
  for (const e of ents)
    for (const h of e.reactors ?? []) {
      const o = by.get(h) ?? doc.objects.get(h);
      const used = o?.type === 'HATCH' ? (o as HatchEntity).paths.some((p) => p.sources?.includes(e.handle)) : o?.type === 'DIMASSOC';
      if (!used) out.bad.push(`${e.type} ${e.handle}: 쓰이지 않는 반응자 ${h}`);
    }
  return out;
}
