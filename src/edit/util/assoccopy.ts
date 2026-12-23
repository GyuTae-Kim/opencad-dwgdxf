/**
 * 함께 복사한 객체의 연관 잇기(768차 — UI 없음).
 *
 * 연관 해치의 경계(경로의 330 ↔ 경계의 반응자)와 연관 치수의 점(DIMASSOC ↔ 형상의 반응자)은 핸들로 이어진다. 복사 · 대칭 · 배열 · 붙여넣기 ·
 * 블록 만들기는 새 핸들을 주면서 사본 해치가 가리키는 핸들은 그대로 두었다: 사본의 경계를 고쳐도 사본 해치가 따라오지 않았고, 한 도면에서 원본과
 * 사본이 한 경계를 나누어 가졌다. 치수는 연관이 말없이 사라졌다.
 *
 * Autodesk "About Modifying Dimension Geometry": 치수와 그 형상을 한 명령으로 옮기거나 복사하거나 배열하면 치수마다 제 형상에 연관된 채로
 * 남는다. 해치에는 같은 말이 없어 같은 규칙으로 정했다. 해치는 경계가 하나라도 빠지면 영역을 다시 만들 수 없으므로 연관을 떼고, 치수는
 * 점마다 제 형상이 함께 복사된 것만 잇는다. 어느 쪽도 원본을 가리키지 않는다. 배치에서 뷰포트 너머를 잰 치수는 뷰포트와 함께 복사(배치 복사도)하면
 * 사본 뷰포트에 잇는다 — 두 뷰포트가 같은 모형 객체를 보여 준다(770차).
 */
import type { CadDocument, CadObject, DimensionEntity, Entity, GenericObject } from '../../core/model';
import { normalizeHandle } from '../../core/model';
import { type AssocChanges, type DimAssocData, OSNAP, type PointRef, assocKeys, circlePointRef, dimAssocOf, dimAssocRaw, followable, nearRef, nestedRef, orderArcEnds, parseDimAssoc, resolveRef, setDimAssocChanges, slack, snapRef } from '../dim/assoc';
import { type Paths, isPaths, sourced, unlinked } from './carry';

/** 새 객체와 그 원본 */
export interface Twin {
  readonly e: Entity;
  readonly from: Entity;
}

/** 사본이 새로 이어야 하는 객체인지(해치 · 치수) — 이것이 하나도 없는 확정은 아무 일도 하지 않는다 */
export const needsLinks = (from: Entity): boolean => (from.type === 'DIMENSION' ? !!from.xdict : isPaths(from) && sourced(from));

/** 원본 핸들 → 같은 묶음으로 복사한 사본 */
type TwinOf = (h: string) => Twin | undefined;

/** 객체의 반응자에 핸들을 더한다(이미 있으면 그대로) */
export const react = (e: Entity, h: string): void => {
  if (!e.reactors?.includes(h)) e.reactors = [...(e.reactors ?? []), h];
};

function linkHatch(e: Paths, from: Paths, twin: TwinOf): void {
  const same = e.paths.length === from.paths.length;
  const next = same ? from.paths.map((p) => p.sources?.map(twin)) : [];
  const whole = same && next.every((l) => !l || l.every((x) => !!x));
  e.paths = e.paths.map((p, i) => {
    const { sources: _, ...rest } = p;
    const l = whole ? next[i] : undefined;
    return l?.length ? { ...rest, sources: l.map((x) => x!.e.handle) } : rest;
  });
  if (!whole) {
    if (e.type === 'HATCH') e.associative = false;
    return;
  }
  // 반응자는 원본의 경계가 원본 해치에 이어 둔 만큼만
  const h = normalizeHandle(from.handle);
  for (const l of next) for (const b of l ?? []) if (b!.from.reactors?.some((r) => normalizeHandle(r) === h)) react(b!.e, e.handle);
}

const gap = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** 사본 치수의 점 참조들(twin = 원본 핸들 → 사본). 형상이 함께 복사되지 않은 점과 이 앱이 따라가지 못하는 점(외부 참조 안)은 잇지 않는다. 블록 참조 안의 점은 바깥 참조의 사본에, 배치에서 잰 모형 객체는 뷰포트의 사본에 잇는다 */
export function copiedRefs(dim: DimensionEntity, data: DimAssocData, twin: (h: string) => Entity | undefined): (PointRef | null)[] {
  const keys = assocKeys(dim);
  return data.refs.map((r, i) => {
    const key = keys[i];
    if (!r || !key) return null;
    const a = twin(r.ids[0]!);
    if (a?.type === 'VIEWPORT' && r.ids.length > 1) {
      const ids2 = r.ids2 && (r.ids2[0] === r.ids[0] ? [a.handle, ...r.ids2.slice(1)] : r.ids2);
      return { ...r, ids: [a.handle, ...r.ids.slice(1)], ...(ids2 ? { ids2 } : {}), point: { x: dim[key].x, y: dim[key].y, z: dim[key].z } };
    }
    if (data.transSpace || !(followable(r) || nestedRef(r))) return null;
    const b = r.ids2?.length ? twin(r.ids2[0]!) : undefined;
    if (!a || (r.ids2?.length && !b)) return null;
    const p = { x: dim[key].x, y: dim[key].y };
    const out: PointRef = { ...r, ids: [a.handle, ...r.ids.slice(1)], point: { ...p, z: dim[key].z } };
    if (b) out.ids2 = [b.handle, ...r.ids2!.slice(1)];
    // 곡선 위 점의 매개변수(선 = 시작에서의 거리, 원 = 각도)는 돌리거나 늘이거나 뒤집은 사본에서 다르다
    if (r.osnap === OSNAP.NEAR && r.ids.length === 1) out.param = (circlePointRef(a, p) ?? nearRef(a, p, Infinity))?.param ?? r.param;
    return out;
  });
}

/** 뷰포트 너머를 잰 참조가 보는 모형 공간의 객체(블록 참조 안이면 바깥 참조) */
const seen = (r: PointRef): string[] => [r.ids[1]!, ...(r.ids2 ? [r.ids2[r.ids2[0] === r.ids[0] ? 1 : 0]!] : [])];

/** 참조를 풀면 정의점의 자리인지 */
function fits(doc: CadDocument, r: PointRef | null, p: { x: number; y: number }, get: (h: string) => Entity | undefined): boolean {
  const q = r && resolveRef({ doc, get, before: get }, r, { x: p.x, y: p.y });
  return !!q && gap(q, p) <= slack(p);
}

/** 형상과 함께 자리가 바뀐 치수의 점 참조들. 이 앱이 따라가지 못하는 점은 적힌 대로 둔다 */
export const movedRefs = (dim: DimensionEntity, data: DimAssocData, now: (h: string) => Entity | undefined): (PointRef | null)[] =>
  copiedRefs(dim, data, now).map((r, i) => r ?? (data.refs[i] && !followable(data.refs[i]) ? data.refs[i] : null));

/**
 * 한 블록에 함께 들어가는 사본들(원본이 한 도면의 것)의 연관을 사본끼리 다시 잇는다. 새 객체를 제자리에서 고친다.
 * foreign = 원본이 다른 도면의 것: 사본에 남은 핸들은 그 도면의 것이라 이 도면의 새 핸들과 우연히 같을 수 있다.
 * doc = 새 객체가 들어갈 도면, dataOf = 원본 치수의 연관 기록, attach = 새 치수에 DIMASSOC 객체를 달고 그 핸들을 돌려준다(달 수 없으면 null),
 * bind = 도면에 있던 객체(사본 뷰포트 너머의 모형 객체)에 그 기록의 반응자를 단다(없으면 그런 점은 잇지 않는다).
 */
export function linkCopies(doc: CadDocument, list: readonly Twin[], foreign: boolean, dataOf: (from: DimensionEntity) => DimAssocData | null, attach: (dim: DimensionEntity, make: (handle: string, owner: string) => CadObject) => string | null, bind?: (h: string, assoc: string) => void): void {
  const copies = new Map<string, Twin[]>();
  const own = new Map<string, Twin>();
  const nth = list.map((t) => {
    own.set(t.e.handle, t);
    const h = normalizeHandle(t.from.handle);
    const l = copies.get(h);
    if (l) return l.push(t) - 1;
    copies.set(h, [t]);
    return 0;
  });
  list.forEach(({ e, from }, i) => {
    const n = copies.get(normalizeHandle(from.handle))!.length;
    // 배열처럼 한 번에 여러 벌이면 몇째 사본인지로 짝짓는다. 수가 다르면(한 객체가 여러 조각이 됨) 짝을 알 수 없다
    const twin: TwinOf = (h) => {
      const l = copies.get(normalizeHandle(h));
      return l?.length === n ? l[nth[i]!] : undefined;
    };
    if (isPaths(e)) {
      // 만드는 쪽이 이미 뗀 것(동적 블록 배열의 사본 · 외부 참조의 참조 편집)은 그대로 둔다
      if (!isPaths(from) || !sourced(from) || !sourced(e)) return;
      // 이미 새 핸들로 이어 둔 것(참조 편집 · 동적 블록의 표현)은 경계의 반응자만 맞춘다
      const made = foreign ? [undefined] : e.paths.flatMap((p) => p.sources ?? []).map((h) => own.get(h));
      if (made.every((b) => !!b)) {
        const h = normalizeHandle(from.handle);
        for (const b of made) if (b!.from.reactors?.some((r) => normalizeHandle(r) === h)) react(b!.e, e.handle);
        return;
      }
      linkHatch(e, from, twin);
    } else if (e.type === 'DIMENSION' && from.type === 'DIMENSION' && from.xdict) {
      const was = dataOf(from);
      if (!was) return;
      const data = orderArcEnds(e, was);
      const refs = copiedRefs(e, data, (h) => twin(h)?.e).map((r, j) => {
        // 다른 도면의 블록과 이름을 바꾼 블록의 사본은 안쪽 객체의 핸들을 알 수 없다
        const t = r && r.ids.length > 1 ? twin(data.refs[j]!.ids[0]!) : undefined;
        if (t?.e.type === 'VIEWPORT') return !foreign && bind && seen(r!).every((h) => doc.entityIndex.has(h)) ? r : null;
        return t && (foreign || t.e.type !== 'INSERT' || t.from.type !== 'INSERT' || t.e.block !== t.from.block) ? null : r;
      });
      refs.forEach((r, j) => {
        // 고르지 않게 늘이면 폴리선의 꼭짓점이 늘고 사분점이 옮겨 가며, 뒤집은 글자는 바로 서느라 삽입점이 옮겨 간다. 그 자리의 스냅 점을 다시
        // 찾고, 없으면 풀어 둔다(이으면 다음 편집에서 치수가 튄다). 원본부터 어긋나 있던 점(형상만 고친 도면)은 원본처럼 잇는다
        const key = assocKeys(e)[j];
        const over = !!r && own.get(r.ids[0]!)?.e.type === 'VIEWPORT';
        const now = (h: string) => own.get(h)?.e ?? (over ? doc.entityIndex.get(h) : undefined);
        if (!r || !key || fits(doc, r, e[key], now) || !fits(doc, was.refs[j] ?? null, from[key], (h) => copies.get(normalizeHandle(h))?.[0]?.from ?? (over ? doc.entityIndex.get(h) : undefined))) return;
        refs[j] = r.ids2 || r.ids.length > 1 ? null : snapRef(doc, now(r.ids[0]!)!, r.osnap, e[key], slack(e[key]));
      });
      if (!refs.some((r) => r)) return;
      const over = refs.filter((r): r is PointRef => !!r && own.get(r.ids[0]!)?.e.type === 'VIEWPORT');
      const make = (handle: string, owner: string): GenericObject => ({ type: 'DIMASSOC', handle, owner, reactors: [owner], raw: dimAssocRaw({ dimension: e.handle, transSpace: over.length > 0, rotatedType: data.rotatedType, refs }) });
      const h = attach(e, make);
      if (!h) return;
      data.refs.forEach((r, j) => {
        if (r && refs[j]) for (const x of [r.ids[0]!, ...(r.ids2?.slice(0, 1) ?? [])]) if (twin(x)) react(twin(x)!.e, h);
      });
      for (const r of over) for (const x of seen(r)) bind!(x, h);
    }
  });
}

/**
 * 핸들을 지닌 채 블록 안으로 옮기는 객체들(블록으로 변환 · 삭제)과 남는 객체들 사이의 연관을 끊는다: 두고 온 경계를 가리키는 해치는 연관을 떼고,
 * 치수는 형상이 다른 쪽에 있는 점만 푼다(남는 해치 · 치수도). 두지 않으면 모형의 객체를 고칠 때 블록 안의 해치와 치수가 바뀐다.
 * moved = 옮긴 모습, shifted = 자리도 옮겼다(기준점을 원점으로 — 치수 기록의 스냅 점을 새 자리로 적는다). 바뀐 객체(핸들 → 새 모습)와 사전을 돌려준다.
 */
export function splitLinks(doc: CadDocument, moved: readonly Entity[], alloc: () => string, shifted = false): AssocChanges {
  const out: AssocChanges = { objects: [], entities: new Map() };
  const hatches = new Set<string>();
  const assocs = new Set<string>();
  for (const e of moved) {
    if (isPaths(e) && sourced(e)) hatches.add(e.handle);
    for (const r of e.reactors ?? []) {
      const o = doc.entityIndex.get(r);
      if (o && isPaths(o)) hatches.add(r);
      else if (doc.objects.get(r)?.type === 'DIMASSOC') assocs.add(r);
    }
    const a = e.type === 'DIMENSION' ? dimAssocOf(doc, e) : null;
    if (a) assocs.add(a.obj.handle);
  }
  if (!hatches.size && !assocs.size) return out;
  const inside = new Map(moved.map((e) => [normalizeHandle(e.handle), e]));
  const side = (h: string) => inside.has(normalizeHandle(h));
  const current = (h: string) => inside.get(normalizeHandle(h)) ?? doc.entityIndex.get(normalizeHandle(h));
  const now = (h: string) => out.entities.get(h) ?? current(h);
  for (const h of hatches) {
    const e = now(h);
    if (!e || !isPaths(e)) continue;
    const src = new Set(e.paths.flatMap((p) => p.sources ?? []));
    if ([...src].every((x) => side(x) === side(h))) continue;
    out.entities.set(h, unlinked(e));
    for (const x of src) {
      const b = now(x);
      if (!b?.reactors?.includes(h)) continue;
      const { reactors, ...rest } = b;
      const left = reactors.filter((r) => r !== h);
      out.entities.set(b.handle, (left.length ? { ...rest, reactors: left } : rest) as Entity);
    }
  }
  for (const h of assocs) {
    const data = parseDimAssoc((doc.objects.get(h) as GenericObject).raw);
    const dim = data && now(data.dimension);
    if (dim?.type !== 'DIMENSION') continue;
    const s = side(dim.handle);
    // 배치에서 잰 모형 객체를 블록 안으로 옮긴 것도 끊는다(뷰포트가 남아 있어도 그 객체는 이제 블록의 좌표에 있다)
    const outer = (r: PointRef): string[] => [r.ids[0]!, ...(r.ids2?.slice(0, 1) ?? []), ...(r.ids.length > 1 && doc.entityIndex.get(r.ids[0]!)?.type === 'VIEWPORT' ? seen(r) : [])];
    let refs = data!.refs.map((r) => (r && outer(r).every((x) => side(x) === s) ? r : null));
    if (shifted && s) refs = movedRefs(dim, { ...data!, refs }, current);
    else if (refs.every((r, i) => r === data!.refs[i])) continue;
    setDimAssocChanges(doc, dim, refs, { alloc, current }, out, data!);
  }
  return out;
}
