/**
 * 복사본에 딸린 것 옮기기(764차 — UI 없음).
 *
 * 블록 참조의 자르기(XCLIP), 동적 블록의 지금 값, 문자의 AutoCAD 필드, 다른 앱의 XRECORD는 객체의 확장 사전에 있다. 새 객체를 만드는 길은
 * 모두 그 사전을 떼므로(원본과 한 사전을 함께 쥐지 않게) 복사한 블록이 통째로 보였다. Autodesk 도움말 "About Clipping External References and
 * Blocks": 자른 참조도 자르지 않은 것처럼 옮기고 복사하고 돌릴 수 있고 경계가 함께 간다.
 *
 * 여기서는 원본 사전 아래 객체를 새 핸들로 깊이 복제한다. 복제한 것끼리의 핸들과, 함께 복사한 객체를 가리키는 핸들만 새것으로 바꾼다.
 * 언제 부르는지는 app/carry.ts(편집 확정 고리).
 */
import type { CadObject, DictionaryObject, Entity, FieldValue, GenericObject, HatchEntity, RawTag, SpatialFilterObject, XData, XRecordObject } from '../../core/model';
import { normalizeHandle } from '../../core/model';
import type { EditOp } from '../session';

/** 핸들 → 객체(문서의 objects나 복사한 때 담아 둔 것) */
export interface ObjectSource {
  get(handle: string): CadObject | undefined;
}

/** 복사본의 원본 */
export interface CarryNote {
  readonly from: Entity;
  /** 원본의 딸린 객체가 있는 곳(없으면 지금 도면) */
  readonly objects?: ObjectSource;
  /** 다른 도면의 원본: 자르기만 옮긴다(나머지는 그 도면의 핸들을 가리킨다) */
  readonly foreign?: boolean;
}

const notes = new WeakMap<Entity, CarryNote>();

/** 새 객체 copy의 원본을 적는다. 원본이 그 자신 사본이면(붙여넣기 목록 등) 그 원본을 잇는다 */
export function noteCarry(copy: Entity, from: Entity, objects?: ObjectSource, foreign?: boolean): void {
  notes.set(copy, notes.get(from) ?? { from, objects, foreign });
}

export const carryNoteOf = (e: Entity): CarryNote | undefined => notes.get(e);

/** 도면에 들어간 객체는 제 것을 가진다: 적은 원본을 지운다. 남겨 두면 그 객체를 다시 복사하거나 그 블록을 분해할 때 앞 원본의 지금 자르기를 받았다 */
export const dropCarry = (e: Entity): void => void notes.delete(e);

/** 확장 사전이 있는지(블록 참조는 속성도) */
export const hasExtras = (e: Entity): boolean => !!e.xdict || (e.type === 'INSERT' && e.attribs.some((a) => !!a.xdict));

export type Paths = Entity & Pick<HatchEntity, 'paths'>;
export const isPaths = (e: Entity): e is Paths => e.type === 'HATCH' || e.type === 'MPOLYGON';
/** 경계 객체를 가리키는 해치인지 */
export const sourced = (e: Paths): boolean => e.paths.some((p) => !!p.sources?.length);

/** 경로의 경계 핸들을 뗀 해치 */
export const unlinked = (e: Paths): Paths => {
  const out = { ...e, paths: e.paths.map(({ sources: _, ...p }) => p) } as Paths;
  if (out.type === 'HATCH') out.associative = false;
  return out;
};

/** 다른 객체와 연관될 수 있는 객체인지: 경계 핸들이 있는 해치, 반응자가 있는 객체(치수의 기록은 확장 사전에 있다). 잇기는 assoccopy.ts */
export const hasLinks = (e: Entity): boolean => !!e.reactors?.length || (isPaths(e) && sourced(e));

/** 깊이 복제할 수 있는 객체. 하나라도 다른 종류가 섞인 항목(치수 연관, 연관 망 등 자기 규칙이 있는 것)은 옮기지 않는다 */
const CARRIED = new Set(['DICTIONARY', 'ACDBDICTIONARYWDFLT', 'XRECORD', 'SPATIAL_FILTER', 'FIELD', 'ACDB_BLOCKREPRESENTATION_DATA']);

const isDict = (o: CadObject | undefined): o is DictionaryObject => o?.type === 'DICTIONARY' || o?.type === 'ACDBDICTIONARYWDFLT';

/** 확장 사전 항목 하나: 이름과 복제할 객체들(첫째가 항목이 가리키는 객체) */
export interface CarryPart {
  readonly key: string;
  readonly items: readonly CadObject[];
}

/** 원본의 확장 사전에서 옮길 항목들. 사본이 여럿이어도 사전을 한 번만 훑게 cache를 함께 쓴다 */
export class CarryReader {
  private readonly cache = new Map<CadObject, { filter: CarryPart | null; rest: CarryPart[] | null }>();
  constructor(private readonly objects: ObjectSource) {}

  dictOf(xdict: string | undefined): DictionaryObject | null {
    const o = xdict ? this.objects.get(normalizeHandle(xdict)) : undefined;
    return isDict(o) ? o : null;
  }

  /** handle = 원본 객체의 핸들. 남의 사전을 함께 가리키는 객체와 다른 도면에서 온 객체는 자르기만 */
  parts(handle: string, xdict: string | undefined, foreign = false): CarryPart[] {
    const xd = this.dictOf(xdict);
    if (!xd) return [];
    let c = this.cache.get(xd);
    if (!c) this.cache.set(xd, (c = { filter: this.filterPart(xd), rest: null }));
    const all = c.filter ? [c.filter] : [];
    if (foreign || (xd.owner && normalizeHandle(xd.owner) !== normalizeHandle(handle))) return all;
    c.rest ??= this.restParts(xd);
    for (const p of c.rest) all.push(p);
    return all;
  }

  private entry(d: DictionaryObject, key: string): CadObject | undefined {
    for (const [k, h] of d.entries) if (k.toUpperCase() === key) return this.objects.get(normalizeHandle(h));
    return undefined;
  }

  private filterPart(xd: DictionaryObject): CarryPart | null {
    const fd = this.entry(xd, 'ACAD_FILTER');
    const sf = isDict(fd) ? this.entry(fd, 'SPATIAL') : undefined;
    if (!isDict(fd) || sf?.type !== 'SPATIAL_FILTER') return null;
    return { key: 'ACAD_FILTER', items: [{ ...fd, entries: new Map([['SPATIAL', sf.handle]]) }, { ...sf, owner: fd.handle } as CadObject] };
  }

  private restParts(xd: DictionaryObject): CarryPart[] {
    const out: CarryPart[] = [];
    for (const [key, h] of xd.entries) {
      const k = key.toUpperCase();
      // 자르기는 위에서, 주석 축척 표현은 크기까지 새로 셈하는 제 길(app/annoscale-core.ts)이 옮긴다
      if (k === 'ACAD_FILTER' || k === 'ACDBCONTEXTDATAMANAGER') continue;
      const items = this.subtree(normalizeHandle(h), normalizeHandle(xd.handle));
      if (items) out.push({ key, items });
    }
    return out;
  }

  /** root와 그 아래(제 주인이 쥔 것만). 모르는 종류가 섞이거나 주인이 다르면 null */
  private subtree(root: string, owner: string): CadObject[] | null {
    const out: CadObject[] = [];
    const seen = new Set<string>();
    const todo: { h: string; owner: string }[] = [{ h: root, owner }];
    for (let i = 0; i < todo.length; i++) {
      const t = todo[i]!;
      if (seen.has(t.h)) continue;
      const o = this.objects.get(t.h);
      if (!o || (o.owner && normalizeHandle(o.owner) !== t.owner)) {
        // 함께 쓰는 객체는 복제하지 않는다. 항목 자체가 그러면 두 객체가 한 객체를 쥐게 되므로 옮기지 않는다
        if (i === 0) return null;
        continue;
      }
      if (!CARRIED.has(o.type)) return null;
      seen.add(t.h);
      out.push(o);
      for (const c of ownedBy(o)) todo.push({ h: normalizeHandle(c), owner: t.h });
    }
    return out;
  }
}

function ownedBy(o: CadObject): string[] {
  if (isDict(o)) return [...o.entries.values()];
  const tags = o.type === 'XRECORD' ? (o as XRecordObject).data : ((o as GenericObject).raw ?? []);
  const out = tags.filter((t) => t.code === 360).map((t) => String(t.value));
  for (const c of (o as GenericObject).field?.children ?? []) out.push(c);
  return out;
}

/**
 * 지우는 객체들의 확장 사전과 그 아래(제 주인이 쥔 것만)를 함께 지우는 작업. 참조 편집의 작업 객체처럼 명령을 거치지 않고 지울 때 주인 없는
 * 사전 · 치수 연관이 남지 않게 한다. kept = 다른 객체가 물려받은 사전의 핸들
 */
export function dropExtrasOps(objects: ObjectSource, gone: readonly Entity[], kept: ReadonlySet<string> = new Set()): EditOp[] {
  const ops = new Map<string, EditOp>();
  for (const e of gone)
    for (const x of e.type === 'INSERT' ? [e, ...e.attribs] : [e]) {
      const todo = x.xdict ? [{ h: normalizeHandle(x.xdict), owner: normalizeHandle(x.handle) }] : [];
      for (const t of todo) {
        const o = objects.get(t.h);
        if (!o || ops.has(t.h) || kept.has(t.h) || normalizeHandle(o.owner ?? '') !== t.owner) continue;
        ops.set(t.h, { kind: 'object', key: t.h, before: o, after: null });
        for (const c of ownedBy(o)) todo.push({ h: normalizeHandle(c), owner: t.h });
      }
    }
  return [...ops.values()];
}

/** 핸들을 담는 그룹 코드(XRECORD·원본 태그의 330~369·390~399·480·481, XDATA의 1005) */
const isHandleCode = (c: number): boolean => (c >= 320 && c <= 369) || (c >= 390 && c <= 399) || c === 480 || c === 481 || c === 1005;

type HandleMap = (h: string) => string | undefined;

const mapTags = (tags: readonly RawTag[], map: HandleMap): RawTag[] =>
  tags.map((t) => {
    const h = isHandleCode(t.code) && typeof t.value === 'string' ? map(normalizeHandle(t.value)) : undefined;
    return h ? { ...t, value: h } : t;
  });

const mapValue = (v: FieldValue, map: HandleMap): FieldValue => {
  const h = v.type === 64 && typeof v.value === 'string' ? map(normalizeHandle(v.value)) : undefined;
  return h ? { ...v, value: h } : v;
};

function cloneObject(o: CadObject, map: HandleMap): CadObject {
  const same = (h: string) => map(normalizeHandle(h)) ?? h;
  if (isDict(o)) return { ...o, entries: new Map([...o.entries].map(([k, h]) => [k, same(h)])) };
  if (o.type === 'XRECORD') return { ...o, data: mapTags((o as XRecordObject).data, map) } as XRecordObject;
  if (o.type === 'SPATIAL_FILTER') return structuredClone(o as SpatialFilterObject);
  const g = { ...o } as GenericObject;
  if (g.raw) g.raw = mapTags(g.raw, map);
  if (g.field) {
    const f = g.field;
    g.field = { ...f, children: f.children.map(same), objects: f.objects.map(same) };
    if (f.value) g.field.value = mapValue(f.value, map);
    if (f.data) g.field.data = f.data.map((d) => ({ ...d, value: mapValue(d.value, map) }));
  }
  return g;
}

/**
 * 항목 하나의 새 사본을 ops에 넣고 첫 객체의 새 핸들을 돌려준다. owner = 새 확장 사전의 핸들,
 * copies = 원본 객체 핸들 → 함께 복사한 사본의 핸들
 */
export function clonePart(part: CarryPart, owner: string, alloc: () => string, copies: HandleMap, ops: EditOp[]): string {
  const to = new Map<string, string>();
  for (const o of part.items) to.set(normalizeHandle(o.handle), alloc());
  const map: HandleMap = (h) => to.get(h) ?? copies(h);
  part.items.forEach((o, i) => {
    const after = cloneObject(o, map);
    after.handle = to.get(normalizeHandle(o.handle))!;
    after.owner = i ? to.get(normalizeHandle(o.owner ?? '')) ?? owner : owner;
    // 반응자는 주인과 함께 복제한 것만(다른 객체의 반응자를 물려받지 않는다)
    if (o.reactors) after.reactors = [...new Set([after.owner, ...o.reactors.map((h) => map(normalizeHandle(h))).filter((h): h is string => !!h)])];
    if (o.xdata) after.xdata = o.xdata.map((x): XData => ({ ...x, items: mapTags(x.items as RawTag[], map) as XData['items'] }));
    delete after.xdict;
    delete after.dwgRaw;
    ops.push({ kind: 'object', key: after.handle, before: null, after });
  });
  return to.get(normalizeHandle(part.items[0]!.handle))!;
}

/** 클립보드에 함께 담을 객체들: 복사한 뒤 원본의 자르기를 바꾸거나 원본을 지워도 복사한 때 것을 붙인다 */
export function carryObjects(objects: ObjectSource, list: readonly Entity[]): Map<string, CadObject> {
  const out = new Map<string, CadObject>();
  const reader = new CarryReader({
    get: (h) => {
      const o = objects.get(h);
      if (o) out.set(h, o);
      return o;
    },
  });
  for (const e of list) {
    reader.parts(e.handle, e.xdict);
    if (e.type === 'INSERT') for (const a of e.attribs) reader.parts(a.handle, a.xdict);
  }
  return out;
}
