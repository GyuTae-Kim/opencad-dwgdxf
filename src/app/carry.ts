/**
 * 새 객체에 원본의 딸린 것(자르기 · 동적 블록 값 · 필드 · 다른 앱 자료)을 옮기는 편집 확정 고리(764차).
 *
 * 복사 · 대칭 · 배열 · 붙여넣기 · 블록 만들기는 모두 새 객체를 확정하므로 명령마다 하지 않고 확정할 때 한 번 한다. 확정 직전(before)에 새 객체의
 * 원본을 핸들로 적어 두고, 다른 고리가 다 돈 뒤(settle)에 원본 사전에서 빠진 항목을 새 사전으로 복제한다 — 주석 축척 고리가 새 사전을 만들거나
 * 객체를 바꿔 놓아도 거기에 이어 붙는다. 확장 사전이 없는 객체만 복사할 때는 객체마다 원본 찾기 한 번이 전부다.
 * 함께 복사한 경계와 해치, 형상과 치수의 연관도 여기서 사본끼리 잇는다(768차 — edit/util/assoccopy.ts).
 */
import type { CadObject, DictionaryObject, Entity, GenericObject } from '../core/model';
import { normalizeHandle } from '../core/model';
import { copySourceOf } from '../edit/geom/query';
import { type EditOp, type Transaction, isLayoutBlock } from '../edit/session';
import { DIMASSOC_KEY, dimAssocOf } from '../edit/dim/assoc';
import { type Twin, linkCopies, needsLinks } from '../edit/util/assoccopy';
import { type CarryNote, CarryReader, type ObjectSource, carryNoteOf, clonePart, dropCarry, hasExtras } from '../edit/util/carry';
import { copyGroupsOps, groupDictionary } from '../edit/util/groups';
import { copyViewportOverrides } from '../core/vpoverrides';
import { fieldListHandles } from '../io/fields';
import { pushAll } from '../core/arrays';
import type { App } from './app';
import type { DocState } from './docstate';
import { addHook } from './hooks';

interface Pair {
  readonly note: CarryNote;
  /** 같은 원본의 몇째 사본인지(배열 복사 — 함께 복사한 객체끼리 짝짓는다) */
  readonly nth: number;
}

/** 확정 하나 동안: 새 객체 핸들 → 원본 */
const found = new WeakMap<DocState, { pairs: Map<string, Pair>; copies: Map<string, string[]>; groups: boolean; views: boolean; links: boolean }>();
/** 한 번 본 새 객체(지웠다 되살린 사본에 다시 붙이지 않게 — 그 사이 자르기를 지웠을 수 있다) */
const seen = new WeakSet<Entity>();

/** 확정이 새로 넣는 객체마다(block = 담길 블록) */
function eachNew(st: DocState, tx: Transaction, fn: (e: Entity, block: string) => void): void {
  const old = st.doc.entityIndex;
  for (const op of tx.ops) {
    if (op.kind === 'add') {
      if (!old.has(op.entity.handle)) fn(op.entity, op.block);
    } else if (op.kind === 'blockDef' && op.after) {
      for (const e of op.after.entities) if (!old.has(e.handle)) fn(e, op.key);
    }
  }
}

function noteOf(e: Entity): CarryNote | undefined {
  const own = carryNoteOf(e);
  if (own) return own;
  const s = copySourceOf(e);
  return s && (carryNoteOf(s) ?? { from: s });
}

function collect(st: DocState, tx: Transaction): Transaction {
  found.delete(st);
  const list: { e: Entity; note: CarryNote }[] = [];
  let extras = false;
  let views = false;
  let added = false;
  let links = false;
  eachNew(st, tx, (e, block) => {
    if (seen.has(e)) return;
    const note = noteOf(e);
    if (!note) return;
    seen.add(e);
    dropCarry(e);
    list.push({ e, note });
    extras ||= hasExtras(note.from);
    views ||= e.type === 'VIEWPORT';
    added ||= isLayoutBlock(block);
    links ||= needsLinks(note.from);
  });
  const groups = added && !!groupDictionary(st.doc)?.entries.size;
  if (!extras && !views && !groups && !links) return tx;
  const pairs = new Map<string, Pair>();
  const copies = new Map<string, string[]>();
  const put = (from: string, to: string): number => {
    const h = normalizeHandle(from);
    const l = copies.get(h);
    if (l) return l.push(to) - 1;
    copies.set(h, [to]);
    return 0;
  };
  for (const { e, note } of list) {
    const from = note.from;
    // 다른 도면의 핸들은 이 도면의 것과 우연히 같을 수 있다: 짝짓지 않는다
    if (note.foreign) {
      pairs.set(normalizeHandle(e.handle), { note, nth: 0 });
      continue;
    }
    pairs.set(normalizeHandle(e.handle), { note, nth: put(from.handle, e.handle) });
    if (e.type === 'INSERT' && from.type === 'INSERT' && e.attribs.length === from.attribs.length) e.attribs.forEach((a, i) => put(from.attribs[i]!.handle, a.handle));
  }
  found.set(st, { pairs, copies, groups, views, links });
  return tx;
}

function carry(st: DocState, tx: Transaction): Transaction {
  const f = found.get(st);
  if (!f) return tx;
  found.delete(st);
  const alloc = () => st.session.newHandle();
  const readers = new Map<ObjectSource, CarryReader>();
  const more: EditOp[] = [];
  /** 다른 고리가 이 확정에서 만든 사전 → 그 작업의 자리(주석 축척 고리가 만든 것에 이어 붙인다). 처음 찾을 때 만든다 */
  let made: Map<string, number> | null = null;
  /** 여기서 만든 사전 → more의 자리 */
  const mine = new Map<string, number>();
  const ops = [...tx.ops];
  /** e의 확장 사전이 이 확정에서 만든 것이면 그 작업이 든 목록과 자리 */
  const slotOf = (xdict: string): [EditOp[], number] | null => {
    const h = normalizeHandle(xdict);
    const i = mine.get(h);
    if (i !== undefined) return [more, i];
    made ??= new Map(ops.flatMap((op, j): [string, number][] => (op.kind === 'object' && op.after ? [[normalizeHandle(op.key), j]] : [])));
    const j = made.get(h);
    return j === undefined ? null : [ops, j];
  };
  const dictAt = ([list, i]: [EditOp[], number]) => (list[i] as { after: DictionaryObject }).after;
  /** 새 객체 e의 확장 사전에 항목을 더한다(없으면 like를 본떠 만든다). entries는 사전의 핸들을 받아 항목을 만든다 */
  const extend = (e: { handle: string; xdict?: string }, slot: [EditOp[], number] | null, like: { hardOwner: boolean; cloning: number }, entries: (xh: string) => [string, string][]): void => {
    const xh = e.xdict ?? alloc();
    const list = entries(xh);
    if (slot) {
      const d = dictAt(slot);
      slot[0][slot[1]] = { ...slot[0][slot[1]], after: { ...d, entries: new Map([...d.entries, ...list]) } } as EditOp;
      return;
    }
    mine.set(normalizeHandle(xh), more.length);
    more.push({ kind: 'object', key: xh, before: null, after: { type: 'DICTIONARY', handle: xh, owner: e.handle, entries: new Map(list), hardOwner: like.hardOwner, cloning: like.cloning } });
    e.xdict = xh;
  };
  const give = (e: { handle: string; xdict?: string }, from: { handle: string; xdict?: string }, note: CarryNote, nth: number): void => {
    if (!from.xdict) return;
    const src = note.objects ?? st.doc.objects;
    let r = readers.get(src);
    if (!r) readers.set(src, (r = new CarryReader(src)));
    let parts = r.parts(from.handle, from.xdict, note.foreign);
    if (!parts.length) return;
    const slot = e.xdict ? slotOf(e.xdict) : null;
    if (e.xdict) {
      if (!slot) return;
      const has = new Set([...dictAt(slot).entries.keys()].map((k) => k.toUpperCase()));
      parts = parts.filter((p) => !has.has(p.key.toUpperCase()));
      if (!parts.length) return;
    }
    const map = (h: string) => f.copies.get(h)?.[nth];
    extend(e, slot, r.dictOf(from.xdict)!, (xh) => parts.map((p): [string, string] => [p.key, clonePart(p, xh, alloc, map, more)]));
  };
  /** 블록마다(다른 도면의 원본은 따로) 새 객체와 원본 — 연관은 한 블록 안에서만 잇는다 */
  const groups = new Map<string, { list: Twin[]; foreign: boolean; objects: ObjectSource }>();
  eachNew(st, tx, (e, block) => {
    const p = f.pairs.get(normalizeHandle(e.handle));
    if (!p) return;
    seen.add(e);
    const { note, nth } = p;
    const from = note.from;
    give(e, from, note, nth);
    if (e.type === 'INSERT' && from.type === 'INSERT' && e.attribs.length === from.attribs.length) e.attribs.forEach((a, i) => give(a, from.attribs[i]!, note, nth));
    if (!f.links) return;
    const key = `${note.foreign ? '*' : ''}${block}`;
    const g = groups.get(key);
    if (g) g.list.push({ e, from });
    else groups.set(key, { list: [{ e, from }], foreign: !!note.foreign, objects: note.objects ?? st.doc.objects });
  });
  /** 사본 뷰포트 너머를 잰 치수의 반응자를 다는 모형 객체(도면에 있던 것) → 새 모습 */
  const bound = new Map<string, Entity>();
  let edits: Map<string, number> | null = null;
  const bind = (h: string, assoc: string): void => {
    edits ??= new Map(ops.flatMap((op, i): [string, number][] => (op.kind === 'modify' ? [[op.before.handle, i]] : [])));
    const op = ops[edits.get(h) ?? -1];
    const e = bound.get(h) ?? (op?.kind === 'modify' ? op.after : st.doc.entityIndex.get(h));
    if (e && !e.reactors?.includes(assoc)) bound.set(h, { ...e, reactors: [...(e.reactors ?? []), assoc] });
  };
  for (const g of groups.values())
    linkCopies(
      st.doc,
      g.list,
      g.foreign,
      (from) => dimAssocOf(g, from)?.data ?? null,
      (dim, make) => {
        const slot = dim.xdict ? slotOf(dim.xdict) : null;
        if (dim.xdict && !slot) return null;
        const h = alloc();
        extend(dim, slot, { hardOwner: true, cloning: 1 }, (xh) => {
          more.push({ kind: 'object', key: h, before: null, after: make(h, xh) });
          return [[DIMASSOC_KEY, h]];
        });
        return h;
      },
      bind,
    );
  for (const [h, after] of bound) {
    const i = edits!.get(h);
    const [before, block] = [st.doc.entityIndex.get(h), st.session.ownerOf(h)];
    if (i !== undefined) ops[i] = { ...ops[i], after } as EditOp;
    else if (before && block) more.push(st.session.hinted({ kind: 'modify', block, before, after }));
  }
  listFields(st, more);
  if (f.groups) pushAll(more, copyGroupsOps(st.doc, f.copies, alloc));
  if (f.views) for (const [key, before, after] of copyViewportOverrides(st.doc, f.copies)) more.push({ kind: 'object', key, before, after });
  if (!more.length) return tx;
  return { ...tx, ops: [...ops, ...more] };
}

/** 새 필드를 도면의 필드 목록(FIELDLIST)에 더한다 */
function listFields(st: DocState, ops: EditOp[]): void {
  const fields = ops.flatMap((op) => (op.kind === 'object' && op.after?.type === 'FIELD' ? [op.after.handle] : []));
  if (!fields.length) return;
  for (const [key, o] of st.doc.objects as Map<string, CadObject>) {
    if (o.type !== 'FIELDLIST') continue;
    const raw = (o as GenericObject).raw;
    if (!raw || !fieldListHandles(raw).length) return;
    const last = raw.findLastIndex((t) => t.code === 330);
    const after = { ...o, raw: [...raw.slice(0, last + 1), ...fields.map((value) => ({ code: 330, value })), ...raw.slice(last + 1)] } as GenericObject;
    delete after.dwgRaw;
    ops.push({ kind: 'object', key, before: o, after });
    return;
  }
}

export function installCarryHook(app: App): void {
  addHook(app.commitHooks, { name: 'carry', before: collect, settle: carry });
}
