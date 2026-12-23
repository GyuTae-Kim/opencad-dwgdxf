/**
 * OOPS로 되살린 치수와 형상의 연관(770차 — UI 없음).
 *
 * 지우기는 연관을 푼다: 치수를 지우면 연관 기록(DIMASSOC)과 확장 사전이 없어지고, 형상을 지우면 남은 치수에서 그 점이 풀린다. OOPS는 객체만 되살려,
 * 되살린 치수는 없는 사전을 가리킨 채 형상을 따라가지 않았다. Autodesk OOPS는 「가장 최근에 지운 객체를 복원한다」라고만 하므로, 되살리면 지우기
 * 전의 연관도 돌아온다고 정했다(해치는 769차 — assoctidy.ts). 다만 그 사이 형상이나 치수가 바뀌어 정의점이 제 스냅 점에 있지 않으면 그 점은 잇지
 * 않는다 — 이으면 다음 편집에서 치수가 다른 자리로 튄다.
 */
import type { CadDocument, CadObject, DictionaryObject, DimensionEntity, Entity, GenericObject } from '../../core/model';
import { DIMASSOC_KEY, type DimAssocData, type PointRef, assocKeys, assocReactors, dimAssocOf, dimAssocRaw, parseDimAssoc, resolveRef, slack } from '../dim/assoc';
import type { EditOp } from '../session';
import { type TidyEnv, sameShape } from './assoctidy';

/** 지우기 전의 연관 하나 */
interface Link {
  readonly dict: DictionaryObject;
  readonly obj: GenericObject;
  readonly data: DimAssocData;
  readonly dim: DimensionEntity;
  /** 정의점이 제 스냅 점에서 벗어나 있던 점의 번호(다른 프로그램에서 형상만 고친 도면 · 휠로 뷰를 옮긴 배치) → 그때의 객체들 */
  readonly loose: ReadonlyMap<number, readonly Entity[]>;
  /** 이 연관을 반응자로 쥐고 있던 객체(블록 정의 안의 객체와 뷰포트는 쥐지 않을 수 있다) */
  readonly held: ReadonlySet<string>;
}

/** 지운 객체 → 그 객체에 걸려 있던 연관 */
const erased = new WeakMap<Entity, Link[]>();

const handles = (r: PointRef): string[] => [...r.ids, ...(r.ids2 ?? [])];
type Get = (h: string) => Entity | undefined;

/** 정의점이 지금 그 참조의 스냅 점에 있는지 */
function fits(doc: CadDocument, r: PointRef, p: { x: number; y: number }, get: Get): boolean {
  const q = resolveRef({ doc, get, before: get }, r, { x: p.x, y: p.y });
  return !!q && Math.hypot(q.x - p.x, q.y - p.y) <= slack(p);
}

function linkOf(doc: CadDocument, assoc: string): Link | null {
  const obj = doc.objects.get(assoc) as GenericObject | undefined;
  const dim = doc.entityIndex.get(parseDimAssoc(obj?.raw)?.dimension ?? '');
  const a = dim?.type === 'DIMENSION' ? dimAssocOf(doc, dim) : null;
  if (!a || a.obj !== obj) return null;
  const get: Get = (h) => doc.entityIndex.get(h);
  const keys = assocKeys(dim as DimensionEntity);
  const loose = new Map<number, Entity[]>();
  a.data.refs.forEach((r, i) => {
    if (r && keys[i] && !fits(doc, r, (dim as DimensionEntity)[keys[i]], get)) loose.set(i, handles(r).flatMap((h) => get(h) ?? []));
  });
  const held = new Set(a.data.refs.flatMap((r) => (r ? handles(r) : [])).filter((h) => get(h)?.reactors?.includes(assoc)));
  return { dict: a.dict, obj: a.obj, data: a.data, dim: dim as DimensionEntity, loose, held };
}

/** 이 확정이 지우는 객체의 연관을 적어 둔다(문서에 적용하기 전에) */
export function noteErased(doc: CadDocument, ops: readonly EditOp[]): void {
  const made = new Map<string, Link | null>();
  const note = (e: Entity, assoc: string): void => {
    let l = made.get(assoc);
    if (l === undefined) made.set(assoc, (l = linkOf(doc, assoc)));
    if (l) erased.set(e, [...(erased.get(e) ?? []).filter((x) => x.obj.handle !== assoc), l]);
  };
  const views = new Map<string, Entity>();
  for (const op of ops) {
    if (op.kind !== 'remove') continue;
    const e = op.entity;
    if (e.type === 'VIEWPORT') views.set(e.handle, e);
    const own = e.type === 'DIMENSION' ? dimAssocOf(doc, e)?.obj.handle : undefined;
    if (own) note(e, own);
    else if (e.reactors) for (const a of assocReactors(doc, e)) note(e, a);
  }
  if (!views.size) return;
  // 뷰포트에는 반응자가 없을 수 있다
  for (const o of doc.objects.values()) {
    if (o.type !== 'DIMASSOC') continue;
    for (const r of parseDimAssoc((o as GenericObject).raw)?.refs ?? []) {
      const v = r && views.get(r.ids[0]!);
      if (v) note(v, o.handle);
    }
  }
}

/** 되살린 객체의 연관을 다시 잇는 작업을 더한다. 되살린 것이 없으면 받은 목록 그대로. given = 다른 고리가 고치기 전의 작업(되살린 객체를 그 객체로 알아본다) */
export function relinkErased(doc: CadDocument, ops: EditOp[], env: TidyEnv, given: readonly EditOp[] = ops): EditOp[] {
  const links = new Map<string, Link>();
  for (const op of given) if (op.kind === 'add') for (const l of erased.get(op.entity) ?? []) links.set(l.obj.handle, l);
  if (!links.size) return ops;
  const out = [...ops];
  const at = new Map<string, number>();
  const objects = new Map<string, number>();
  ops.forEach((op, i) => {
    if (op.kind === 'add') at.set(op.entity.handle, i);
    else if (op.kind === 'modify') at.set(op.before.handle, i);
    else if (op.kind === 'object') objects.set(op.key, i);
  });
  const get: Get = (h) => {
    const op = out[at.get(h) ?? -1];
    return op?.kind === 'add' ? op.entity : op?.kind === 'modify' ? op.after : doc.entityIndex.get(h);
  };
  const put = (e: Entity): void => {
    const i = at.get(e.handle);
    const op = out[i ?? -1];
    if (op?.kind === 'add') out[i!] = { ...op, entity: e };
    else if (op?.kind === 'modify') out[i!] = { ...op, after: e };
    else {
      const [before, block] = [doc.entityIndex.get(e.handle), env.ownerOf(e.handle)];
      if (!before || !block) return;
      at.set(e.handle, out.length);
      out.push(env.hinted({ kind: 'modify', block, before, after: e }));
    }
  };
  const objectOf = (h: string): CadObject | undefined => {
    const op = out[objects.get(h) ?? -1];
    return op?.kind === 'object' ? (op.after ?? undefined) : doc.objects.get(h);
  };
  const putObject = (h: string, after: CadObject): void => {
    const i = objects.get(h);
    const op = out[i ?? -1];
    if (op?.kind === 'object') out[i!] = { ...op, after };
    else {
      objects.set(h, out.length);
      out.push({ kind: 'object', key: h, before: doc.objects.get(h) ?? null, after });
    }
  };
  const react = (h: string, assoc: string, on: boolean): void => {
    const e = get(h);
    if (!e || !!e.reactors?.includes(assoc) === on) return;
    const next = { ...e, reactors: on ? [...(e.reactors ?? []), assoc] : e.reactors!.filter((x) => x !== assoc) } as Entity;
    if (!next.reactors!.length) delete next.reactors;
    put(next);
  };
  for (const [assoc, l] of links) {
    const dim = get(l.dim.handle);
    const touched = [...new Set(l.data.refs.flatMap((r) => (r ? handles(r) : [])))];
    const cur = dim?.type === 'DIMENSION' ? dimAssocOf({ objects: { get: objectOf } }, dim) : null;
    let refs: (PointRef | null)[] = [];
    // 그 사이 다시 이은 치수(새 기록)는 그대로 둔다
    if (dim?.type === 'DIMENSION' && (!cur || cur.obj.handle === assoc)) {
      const keys = assocKeys(dim);
      refs = l.data.refs.map((r, i) => {
        const have = cur?.data.refs[i];
        if (have || !r || !keys[i] || handles(r).some((h) => !get(h))) return have ?? null;
        const was = l.loose.get(i);
        const p = dim[keys[i]];
        const stay = was ? was.length === handles(r).length && was.every((e) => sameShape(e, get(e.handle)!)) && p.x === l.dim[keys[i]].x && p.y === l.dim[keys[i]].y : fits(doc, r, p, get);
        return stay ? r : null;
      });
    }
    if (dim?.type === 'DIMENSION' && refs.some((r) => r)) {
      const have = dim.xdict ? (objectOf(dim.xdict) as DictionaryObject | undefined) : undefined;
      const dict: DictionaryObject = have ? { ...have, entries: new Map(have.entries).set(DIMASSOC_KEY, assoc) } : { ...l.dict, entries: new Map([[DIMASSOC_KEY, assoc]]) };
      putObject(dict.handle, dict);
      const obj: GenericObject = { ...l.obj, owner: dict.handle, raw: dimAssocRaw({ ...l.data, refs }) };
      delete obj.dwgRaw;
      putObject(assoc, obj);
      if (dim.xdict !== dict.handle) put({ ...dim, xdict: dict.handle });
    } else if (dim?.type === 'DIMENSION' && dim.xdict && !objectOf(dim.xdict)) {
      const { xdict: _, ...rest } = dim;
      put(rest as DimensionEntity);
    }
    const on = new Set(refs.flatMap((r) => (r ? handles(r) : [])));
    for (const h of touched) react(h, assoc, on.has(h) && l.held.has(h));
  }
  return out;
}
