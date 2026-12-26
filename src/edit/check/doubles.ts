/**
 * 똑같이 겹쳐 그린 객체의 묶음과, 그 가운데 무엇을 지워도 되는지(여러 도면 점검 — 793차 · 799차). 종류 · 도면층 · 색 · 선종류 · 선가중치와 모양이 같은 것이 한 묶음이다.
 * AutoCAD의 OVERKILL이 처음 설정으로 지우는 것과 같은 뜻이고, 무엇을 남기는지는 정한 것이다:
 *  - 다른 것이 가리키는 것(그룹 · 연관 해치 · 연관 치수 · 필드 · 지시선)을 남기고, 없으면 딸린 자료가 있는 것을, 그것도 없으면 맨 위에 그린 것을 남긴다
 *  - 남기는 것보다 위에 그린 것은, 둘 사이에 채운 것이 있으면 지우지 않는다. 지우면 가려져 그림이 달라진다
 *  - 일의 양: 묶는 데 객체를 한 번, 가리키는 것을 찾는 데 객체와 비도형 객체를 한 번 훑는다. 채운 것은 상자 나무에 담아, 남기는 것이 맨 위가 아닌 묶음마다 그 자리에 놓인 것만 본다
 */
import type { CadDocument, CadObject, DictionaryObject, Entity, GenericObject, GroupObject, InsertEntity } from '../../core/model';
import { normalizeHandle, tableKey } from '../../core/model';
import { identity } from '../../geom/matrix';
import { drawOrder } from '../draworder';
import { blockDisplayName } from '../extract';
import { entityBounds, insertionPoint } from '../geom/query';
import { placeOf } from '../nested';
import { type Box, type Lump, visit } from '../lumps';
import { boxTree } from '../pdfsnap';
import { Twins } from '../twins';
import type { Hold } from './looks';

/** 겹친 묶음들. 묶음 안은 놓인 차례다 */
export function twinGroups(doc: CadDocument, list: readonly Entity[]): Entity[][] {
  const seen = new Twins();
  const m = identity();
  const id = seen.keep(m);
  const groups = new Map<Entity, Entity[]>();
  const join = (first: Entity, e: Entity): void => {
    const g = groups.get(first);
    if (g) g.push(e);
    else groups.set(first, [first, e]);
  };
  /**
   * 모양의 길이 없는 것(글 · 치수 · 채운 네모 …)은 모든 값이 같은지 본다. 먼저 자리로 나누고, 한 자리에 둘이 넘을 때만 값을 글로 적어 찾는다
   * (799차 — 전에는 앞의 것마다 다시 적어 견주어, 놓인 점이 없는 채운 네모 5천 개에 1분이 걸렸다)
   */
  const rest = new Map<string, Entity | Map<string, Entity>>();
  for (const e of list) {
    if (e.type === 'VIEWPORT') continue;
    const look = `${e.type}|${tableKey(e.layer)}|${e.color.aci}:${e.color.rgb ?? ''}|${tableKey(e.linetype)}|${e.lineweight}`;
    const more = e.type === 'INSERT' ? `|${tableKey(blockDisplayName(doc, e))}|${e.rowCount}:${e.columnCount}:${e.rowSpacing}:${e.columnSpacing}|${e.attribs.map((a) => `${a.tag}=${a.text}`).join('\n')}` : e.type === 'HATCH' ? `|${e.solid ? 'SOLID' : `${e.patternName}:${e.patternScale}:${e.patternAngle}`}` : '';
    const def = e.type === 'INSERT' ? doc.blocks.get(tableKey(e.block)) : undefined;
    const at = def ? placeOf(e as InsertEntity, def, m) : m;
    const had = seen.had(look + more, e, at, def ? seen.keep(at) : id, 0);
    if (had) join(seen.kept(seen.match).e, e);
    if (had !== null) continue;
    const p = insertionPoint(e);
    const key = `${look}|${p ? `${p.x},${p.y}` : ''}`;
    let like = rest.get(key);
    if (!like) {
      rest.set(key, e);
      continue;
    }
    if (!(like instanceof Map)) rest.set(key, (like = new Map([[bare(like), like]])));
    const mine = bare(e);
    const first = like.get(mine);
    if (first) join(first, e);
    else like.set(mine, e);
  }
  return [...groups.values()];
}

/** 저마다 다른 이름표를 뺀 모든 값 */
const OWN = new Set(['handle', 'owner', 'xdict', 'reactors', 'xdata', 'dwgRaw', 'dxfRaw', 'graphics', 'block']);
const bare = (e: Entity): string => JSON.stringify(e, (k, v: unknown) => (OWN.has(k) ? undefined : ArrayBuffer.isView(v) ? Array.from(v as Uint8Array) : v));

/** 다른 것이 핸들로 가리키는 객체들(among 가운데서). 그리는 차례의 표와, 그 객체에 딸린 것(제 확장 사전 안의 연관 기록)이 가리키는 것은 세지 않는다 */
export function pointedAt(doc: CadDocument, among: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  /** 지금 보는 비도형 객체 */
  let from: CadObject | null = null;
  const mine = (k: string): boolean => {
    let [h, i] = [from?.owner, 0];
    for (; h && i < 50; i++) {
      const o = normalizeHandle(h);
      if (o === k) return true;
      h = doc.objects.get(o)?.owner;
    }
    return false;
  };
  const see = (h: unknown): void => {
    if (typeof h !== 'string') return;
    const k = normalizeHandle(h);
    if (among.has(k) && !out.has(k) && !mine(k)) out.add(k);
  };
  const tags = (raw: readonly { code: number; value: unknown }[] | undefined): void => {
    for (const t of raw ?? []) if ((t.code >= 320 && t.code < 370) || (t.code >= 390 && t.code < 400) || t.code === 480 || t.code === 1005) see(t.value);
  };
  for (const o of doc.objects.values()) {
    if (o.type === 'SORTENTSTABLE') continue;
    from = o;
    if (o.type === 'GROUP') (o as GroupObject).entities.forEach((h) => see(h));
    const g = o as GenericObject;
    if (Array.isArray(g.raw)) tags(g.raw);
    if (g.field) JSON.stringify(g.field, (_, v: unknown) => (see(v), v));
  }
  from = null;
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      if (e.type === 'LEADER') see(e.annotation);
      else if (e.type === 'VIEWPORT') see(e.clipBoundary);
      else if (e.type === 'HATCH' && e.associative) for (const p of e.paths) p.sources?.forEach((h) => see(h));
      for (const x of e.xdata ?? []) {
        tags(x.items as { code: number; value: unknown }[]);
        // 이 앱의 필드는 가리키는 객체를 글로 적는다(field/code.ts)
        for (const it of x.items) if (typeof it.value === 'string' && it.value.includes('_ObjId')) for (const m of it.value.matchAll(/_ObjId\s+([0-9A-Fa-f]+)/g)) see(m[1]);
      }
      if (among.has(e.handle) && e.reactors?.some((h) => ((k) => doc.objects.has(k) || doc.entityIndex.has(k))(normalizeHandle(h)))) out.add(e.handle);
    }
  return out;
}

/** 딸린 자료: 확장 사전의 이름들 · 확장 데이터 · 하이퍼링크. 없으면 빈 글 */
function own(doc: CadDocument, e: Entity): string {
  const d = e.xdict ? (doc.objects.get(normalizeHandle(e.xdict)) as DictionaryObject | undefined) : undefined;
  const keys = [...(d?.entries?.keys() ?? [])].sort();
  return keys.length || e.xdata?.length || e.hyperlink ? JSON.stringify([keys, e.xdata ?? [], e.hyperlink ?? null]) : '';
}

/** 뒤의 것을 가리는 것들 */
const COVERS = new Set<Entity['type']>(['WIPEOUT', 'IMAGE', 'SOLID', 'TRACE', 'INSERT', 'ACAD_TABLE', 'MULTILEADER', 'PDFUNDERLAY', 'DWFUNDERLAY', 'DGNUNDERLAY', 'VIEWPORT', 'MPOLYGON', '3DFACE', 'DIMENSION']);
const covers = (e: Entity): boolean => COVERS.has(e.type) || (e.type === 'HATCH' && (e.solid || !!e.gradient?.enabled)) || (e.type === 'MTEXT' && !!e.backgroundFlags) || (e.type === 'LWPOLYLINE' && (e.constantWidth > 0 || !!e.widths));

export interface DropPlan {
  /** 지워도 되는 것 */
  drop: Entity[];
  /** 그대로 둘 것과 까닭 */
  hold: { e: Entity; why: Hold }[];
}

/** 묶음마다 하나씩 남기고 무엇을 지울지. space = 그 공간의 열쇠 */
export function dropPlan(doc: CadDocument, space: string, groups: readonly (readonly Entity[])[]): DropPlan {
  const out: DropPlan = { drop: [], hold: [] };
  if (!groups.length) return out;
  const order = drawOrder(doc, space);
  const at = new Map(order.map((e, i) => [e, i]));
  const pointed = pointedAt(doc, new Set(groups.flat().map((e) => e.handle)));
  const box = (e: Entity): Box | null => {
    try {
      return entityBounds(e, doc);
    } catch {
      return null;
    }
  };
  /** 채운 것들의 자리(그리는 차례)와 상자 나무. 처음 물을 때 짓는다 */
  let filled: { all: number[]; lump: Lump } | null = null;
  const firstCover = (b: Box | null, from: number, top: number, own: ReadonlySet<Entity>): number => {
    if (!filled) {
      const all = order.flatMap((e, i) => (covers(e) ? [i] : []));
      // 잴 수 없는 것은 어디에나 있는 것으로 본다
      const tree = boxTree(all.length, (z) => box(order[all[z]!]!) ?? { minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity });
      filled = { all, lump: { tree, ids: all, most: new Float64Array(tree.levels.at(-1) ?? 0) } };
    }
    let first = top;
    const { minX, minY, maxX, maxY } = b ?? { minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity };
    visit([filled.lump], minX, minY, maxX, maxY, 0, (k) => {
      if (k > from && k < first && !own.has(order[k]!)) first = k;
      return first === from + 1;
    });
    return first;
  };
  for (const g of groups) {
    const list = [...g].sort((a, b) => at.get(b)! - at.get(a)!).map((e) => ({ e, own: own(doc, e), held: pointed.has(e.handle) }));
    const keep = list.find((x) => x.held) ?? list.find((x) => x.own) ?? list[0]!;
    const from = at.get(keep.e)!;
    /** 남길 것 위에 처음 놓인 채운 것의 자리 */
    let cover: number | null = null;
    const first = (): number => (cover ??= firstCover(box(keep.e), from, at.get(list[0]!.e)!, new Set(g)));
    for (const x of list) {
      if (x === keep) continue;
      if (x.held || (x.own && x.own !== keep.own)) out.hold.push({ e: x.e, why: 'linked' });
      else if (at.get(x.e)! > from && first() < at.get(x.e)!) out.hold.push({ e: x.e, why: 'covered' });
      else out.drop.push(x.e);
    }
  }
  return out;
}
