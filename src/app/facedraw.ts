/**
 * 면마다 블록 하나로 넣는 줄눈의 그림(타일 나누기 820차에서 옮김 — 천장 나누기 830차와 함께 쓴다). 블록 참조의 확장 자료에 면의 지문이 적혀 있어, 면이 바뀐 것만 다시 긋는다
 *  - 사람이 블록 안을 고친 그림은 묻지 않고 바꾸지 않는다: 자리들을 더한 값이 넣을 때와 다르면 사람이 고친 것이다
 *  - 잠긴 도면층의 것은 둔다. 면이 없어진 그림은 지운다. 명령 취소 한 번이다
 */
import { type BlockDef, type Entity, type InsertEntity, type Layer, type Vec2, type XData, entityDefaults, tableKey } from '../core/model';
import { missingAppOps } from '../edit/editcmds2/appid';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { currentProps } from './draw';
import { sumOf } from './drawnblock';
import { uiText } from './i18n-text';
import { unlockedOnly } from './layers';

/** 넣어 둔 그림 하나 */
export interface Placed<M> {
  e: InsertEntity;
  space: string;
  m: M;
}
/** 지금의 면과 견준 것. 면이 없어졌으면 done이 없고, 사람이 베껴 놓은 것(copy)은 그 자리에 둔다 */
export type Next<M, D> = Placed<M> & { done: D | null; late: boolean; copy: boolean };
export interface FaceDraw<P extends string, M extends { sum: number }, D> {
  label: string;
  mark: string;
  /** 블록 이름의 앞 글자 */
  prefix: string;
  /** 그림의 갈래마다 도면층의 이름과 색 */
  layers: Record<P, readonly [string, number]>;
  force: boolean;
  /** 옛것만 바꾸고 새로 긋지 않는다 */
  fit: boolean;
  all: readonly Next<M, D>[];
  done: readonly D[];
  placeOf: (d: D) => { o: Vec2; turn: number; space: string };
  entities: (d: D, owner: string, layers: Record<P, string>) => Entity[];
  markOf: (d: D, sum: number) => XData;
}
/** 긋거나 바꾼 그림의 수와, 두거나 지운 수 */
export function drawFaces<P extends string, M extends { sum: number }, D>(app: App, st: DocState, ctx: CommandContext, o: FaceDraw<P, M, D>): { n: number; kept: { hand: number; locked: number; gone: number } } {
  const { doc, session } = st;
  const kept = { hand: 0, locked: 0, gone: 0 };
  const free = new Set(unlockedOnly(app, o.all.map((x) => x.e.handle)));
  const ops: EditOp[] = [...missingAppOps(doc, [o.mark], () => session.newHandle())];
  const layers = Object.fromEntries((Object.entries(o.layers) as [P, readonly [string, number]][]).map(([part, [ko, aci]]) => {
    const name = uiText(ko);
    const had = doc.layers.get(tableKey(name));
    if (!had) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
    return [part, had?.name ?? name];
  })) as Record<P, string>;
  const names = new Set<string>();
  const define = (name: string, before: BlockDef | null, d: D): number => {
    const recordHandle = before?.recordHandle ?? session.newHandle();
    const entities = o.entities(d, recordHandle, layers);
    const key = tableKey(name);
    if (!before) ops.push({ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } } as EditOp);
    ops.push({ kind: 'blockDef', key, before, after: before ? { ...before, entities } : { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities, endHandle: session.newHandle() } });
    return sumOf(entities);
  };
  let n = 0;
  const gone: Placed<M>[] = [];
  for (const x of o.all) {
    if (!x.late) continue;
    if (!free.has(x.e.handle)) {
      kept.locked++;
      continue;
    }
    const def = doc.blocks.get(tableKey(x.e.block));
    const by = def ? sumOf(def.entities) : 0;
    if (!def || (!o.force && Math.abs(by - x.m.sum) > 1e-6 * (1 + Math.abs(by)))) {
      kept.hand++;
      continue;
    }
    if (!x.done) {
      gone.push(x);
      continue;
    }
    const sum = define(def.name, def, x.done);
    const place = o.placeOf(x.done);
    const after = { ...x.e, ...(x.copy ? {} : { insert: { ...place.o, z: x.e.insert.z }, rotation: place.turn }), xdata: [...(x.e.xdata ?? []).filter((q) => q.app !== o.mark), o.markOf(x.done, sum)] } as InsertEntity;
    delete (after as { dwgRaw?: unknown }).dwgRaw;
    ops.push({ kind: 'modify', block: x.space, before: x.e, after });
    n++;
  }
  const made: string[] = [];
  if (!o.fit)
    for (const d of o.done) {
      if (o.all.some((x) => x.done === d)) continue;
      const nameOf = (i: number): string => `${o.prefix}_${i}`;
      let i = 1;
      while (doc.blocks.has(tableKey(nameOf(i))) || doc.blockRecords.has(tableKey(nameOf(i))) || names.has(nameOf(i))) i++;
      const block = nameOf(i);
      names.add(block);
      const sum = define(block, null, d);
      const handle = session.newHandle();
      const place = o.placeOf(d);
      ops.push({ kind: 'add', block: place.space, entity: { ...entityDefaults(), ...currentProps(app), type: 'INSERT', handle, owner: doc.blocks.get(place.space)!.recordHandle, block, insert: { ...place.o, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: place.turn, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], xdata: [o.markOf(d, sum)] } as InsertEntity });
      made.push(handle);
    }
  for (const space of new Set(gone.map((x) => x.space))) {
    const list = doc.blocks.get(space)!.entities;
    const out = new Set<Entity>(gone.map((x) => x.e));
    for (let index = list.length - 1; index >= 0; index--) if (out.has(list[index]!)) ops.push({ kind: 'remove', block: space, entity: list[index]!, index });
  }
  kept.gone = gone.length;
  if (n + made.length + gone.length) {
    session.commit({ label: o.label, ops, group: ctx.group });
    if (made.length) app.lastCreated = made;
  }
  return { n: n + made.length, kept };
}
