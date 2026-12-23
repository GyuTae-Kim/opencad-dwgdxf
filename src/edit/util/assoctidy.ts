/**
 * 제자리에서 고치거나 지운 뒤 남은 해치의 연관 맞추기(769차 — UI 없음).
 *
 * 연관 해치는 경계 핸들을 쥐고(경로의 330), 경계는 해치 핸들을 반응자로 쥔다. 한쪽만 지우거나 분해하거나 다른 공간으로 옮기면 남은 쪽이 없는
 * 객체를 가리켰고, 편집 결과를 거치지 않고 바로 확정하는 편집(특성 판 · 스플라인 편집 · 구속)은 경계를 바꿔도 해치를 다시 만들지 않았다.
 * 명령마다 하지 않고 확정할 때 한 번 맞춘다. 반응자와 경계 핸들만 따라가므로 지운 객체 수만큼만 본다(해치를 모두 훑지 않는다).
 *
 * Autodesk FAQ "Why Don't Some Hatch Objects Update?": 경계를 지우거나 분해하면 연관이 풀리고, 풀린 해치는 그 자리에 남는다. 경계 가운데
 * 하나만 지웠을 때와 해치만 옮겼을 때는 적혀 있지 않아 같은 규칙으로 정했다 — 경계가 하나라도 없으면 영역을 다시 만들 수 없다.
 */
import type { BlockDef, CadDocument, Entity } from '../../core/model';
import { entityBounds } from '../geom/query';
import { rebuildAssociative } from '../hatch/boundary';
import type { EditOp } from '../session';
import { type Paths, isPaths, sourced, unlinked } from './carry';

/** 경계를 따라가는 해치인지(비연관 해치도 만들 때의 경계 핸들을 지닌 파일이 있다) */
const linked = (e: Entity | null | undefined): e is Paths => !!e && isPaths(e) && sourced(e) && (e.type !== 'HATCH' || e.associative);
const sourcesOf = (e: Paths): string[] => [...new Set(e.paths.flatMap((p) => p.sources ?? []))];

/** 모양과 상관없는 공통 칸 */
const COMMON = new Set(['handle', 'owner', 'layer', 'linetype', 'color', 'lineweight', 'ltscale', 'transparency', 'invisible', 'paperSpace', 'xdata', 'xdict', 'reactors', 'plotStyle', 'material', 'hyperlink', 'dwgRaw', 'dxfRaw']);

function same(a: unknown, b: unknown, skip?: ReadonlySet<string>): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a === b;
  if (Array.isArray(a) || ArrayBuffer.isView(a)) {
    const [x, y] = [a as ArrayLike<unknown>, b as ArrayLike<unknown>];
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!same(x[i], y[i])) return false;
    return true;
  }
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  for (const k of Object.keys(x)) if (!skip?.has(k) && !same(x[k], y[k])) return false;
  for (const k of Object.keys(y)) if (!skip?.has(k) && !(k in x) && y[k] !== undefined) return false;
  return true;
}

/** 도면층 · 색 같은 공통 칸을 뺀 모양이 같은지 */
export const sameShape = (a: Entity, b: Entity): boolean => a === b || (a.type === b.type && same(a, b, COMMON));

/**
 * 경계를 두고 해치만(또는 경계 일부만 함께) 옮겼는지. 그대로 두면 다음에 경계를 고칠 때 해치가 경계로 튀어 돌아간다. 경계 핸들이 바뀐 것은
 * 경계를 새로 정한 편집이다
 */
export function strayed(before: Entity, after: Entity, edited: (h: string) => boolean): boolean {
  if (!linked(before) || !linked(after) || same(before.paths, after.paths)) return false;
  const src = sourcesOf(before);
  return src.some((h) => !edited(h)) && same(src, sourcesOf(after));
}

/** 경계 객체들로 다시 만든 해치. 영역이 깨지면 null */
function rebuilt(doc: CadDocument, hatch: Paths, bounds: Entity[]): Paths | null {
  if (hatch.type !== 'HATCH') return null;
  try {
    const made = rebuildAssociative(doc, hatch, bounds);
    return made && { ...made, handle: hatch.handle };
  } catch {
    return null;
  }
}

/**
 * 경계와 함께 늘인 해치: 신축은 해치를 제 규칙으로 늘이면서 연관을 뗐다. 늘인 경계에서 다시 만든 영역이 늘인 해치와 같은 자리면 연관을 지닌 채
 * 남긴다(경계만 늘였을 때와 같은 해치). 다르면 null — 늘인 모습 그대로 연관 없이 둔다
 */
export function restretched(doc: CadDocument, before: Entity, after: Entity, now: (h: string) => Entity | undefined): Paths | null {
  if (!linked(before) || before.type !== 'HATCH' || after.type !== 'HATCH' || sourced(after)) return null;
  const bounds = sourcesOf(before).map(now);
  const made = bounds.every((b) => !!b) ? rebuilt(doc, before, bounds as Entity[]) : null;
  const [a, b] = made ? [entityBounds(after, doc), entityBounds(made, doc)] : [null, null];
  if (!a || !b) return null;
  const tol = 1e-6 * Math.hypot(a.maxX - a.minX, a.maxY - a.minY) + 1e-10 * Math.max(Math.abs(a.minX), Math.abs(a.maxX), Math.abs(a.minY), Math.abs(a.maxY));
  return Math.max(Math.abs(a.minX - b.minX), Math.abs(a.minY - b.minY), Math.abs(a.maxX - b.maxX), Math.abs(a.maxY - b.maxY)) <= tol ? made : null;
}

/** 지운 해치 → 지운 뒤의 경계들, 경계를 잃은 해치 → 잃기 전 해치와 경계들. OOPS로 되살린 객체를 그 뒤로 바뀌지 않은 짝과 다시 잇는다 */
const lost = new WeakSet<Entity>();
const erased = new WeakMap<Entity, Map<string, Entity>>();
const cut = new WeakMap<Entity, { was: Paths; bounds: Map<string, Entity> }>();

export interface TidyEnv {
  ownerOf(h: string): string | null | undefined;
  /** 자리 짐작을 단 바꾸기 작업 */
  hinted(op: Extract<EditOp, { kind: 'modify' }>): EditOp;
}

/** 확정할 작업들에 남은 해치와 경계의 연관을 맞추는 바꾸기를 더한다. 맞출 것이 없으면 받은 목록 그대로 */
export function tidyHatches(doc: CadDocument, ops: EditOp[], env: TidyEnv): EditOp[] {
  const need = new Set<string>();
  const back: Entity[] = [];
  const hatches = (e: Entity): void => {
    for (const r of e.reactors ?? []) if (linked(doc.entityIndex.get(r))) need.add(r);
  };
  const left = (e: Entity): void => {
    if (linked(e)) need.add(e.handle);
    if (e.reactors) hatches(e);
  };
  for (const op of ops) {
    if (op.kind === 'remove') left(op.entity);
    else if (op.kind === 'modify') {
      if (isPaths(op.before)) left(op.before);
      else if (op.before.reactors && !sameShape(op.before, op.after)) hatches(op.before);
    } else if (op.kind === 'add') {
      if (lost.has(op.entity)) back.push(op.entity);
    } else if (op.kind === 'blockDef' && op.before) for (const e of op.before.entities) left(e);
  }
  if (!need.size && !back.length) return ops;

  // 이 편집 뒤의 모습: 볼 객체만 적는다. 블록 안으로 옮긴 객체는 같은 핸들로 빠졌다 들어간다(차례는 명령마다 다르다)
  const watch = new Set<string>(need);
  const watchHatch = (e: Entity | undefined) => {
    if (e && isPaths(e)) for (const h of sourcesOf(cut.get(e)?.was ?? e)) watch.add(h);
  };
  for (const h of need) watchHatch(doc.entityIndex.get(h));
  for (const e of back) {
    watch.add(e.handle);
    watchHatch(e);
    for (const r of e.reactors ?? []) {
      watch.add(r);
      watchHatch(doc.entityIndex.get(r));
    }
  }
  const slots = new Map<string, { at: number; e: Entity }>();
  const inBlock = new Map<string, { at: number; e: Entity }>();
  const gone = new Set<string>();
  ops.forEach((op, at) => {
    if (op.kind === 'add' || op.kind === 'modify') {
      const e = op.kind === 'add' ? op.entity : op.after;
      if (watch.has(e.handle)) slots.set(e.handle, { at, e });
    } else if (op.kind === 'remove') {
      slots.delete(op.entity.handle);
      if (watch.has(op.entity.handle)) gone.add(op.entity.handle);
    } else if (op.kind === 'blockDef') {
      for (const e of op.before?.entities ?? []) if (watch.has(e.handle)) gone.add(e.handle);
      for (const e of op.after?.entities ?? []) if (watch.has(e.handle)) inBlock.set(e.handle, { at, e });
    }
  });
  const slotOf = (h: string) => slots.get(h) ?? inBlock.get(h);
  const now = (h: string): Entity | undefined => slotOf(h)?.e ?? (gone.has(h) ? undefined : doc.entityIndex.get(h));
  const out = [...ops];
  /** 블록 정의 작업의 자리 → 그 안에서 바꿀 객체(정의 하나를 한 번만 다시 만든다) */
  const inside = new Map<number, Map<string, Entity>>();
  const put = (h: string, e: Entity): void => {
    const s = slotOf(h);
    if (!s) {
      const before = doc.entityIndex.get(h);
      const block = env.ownerOf(h);
      if (!before || !block) return;
      slots.set(h, { at: out.length, e });
      out.push(env.hinted({ kind: 'modify', block, before, after: e }));
      return;
    }
    s.e = e;
    const op = out[s.at]!;
    if (op.kind === 'modify') out[s.at] = { ...op, after: e };
    else if (op.kind === 'add') out[s.at] = { ...op, entity: e };
    else {
      const m = inside.get(s.at);
      if (m) m.set(h, e);
      else inside.set(s.at, new Map([[h, e]]));
    }
  };
  const forget = (h: string, bounds: readonly string[]): void => {
    for (const b of bounds) {
      const e = now(b);
      if (!e?.reactors?.includes(h)) continue;
      const { reactors, ...rest } = e;
      const keep = reactors.filter((r) => r !== h);
      put(b, (keep.length ? { ...rest, reactors: keep } : rest) as Entity);
    }
  };
  const react = (h: string, bounds: Iterable<string>): void => {
    for (const b of bounds) {
      const e = now(b);
      if (e && !e.reactors?.includes(h)) put(b, { ...e, reactors: [...(e.reactors ?? []), h] });
    }
  };

  const notes: (() => void)[] = [];
  const boundsOf = (src: readonly string[]) => new Map(src.map((b) => [b, (now(b) ?? doc.entityIndex.get(b))!] as const));
  for (const h of need) {
    const was = doc.entityIndex.get(h);
    if (!linked(was)) continue;
    const old = sourcesOf(was);
    const cur = now(h);
    if (!cur) {
      forget(h, old);
      lost.add(was);
      notes.push(() => erased.set(was, boundsOf(old)));
      continue;
    }
    if (!linked(cur)) {
      forget(h, old);
      continue;
    }
    const src = sourcesOf(cur);
    let next: Paths | null = cur;
    if (src.some((b) => !now(b))) next = null;
    else if (cur === was && was.type === 'HATCH' && src.some((b) => !sameShape(doc.entityIndex.get(b) ?? was, now(b)!))) {
      // 경계의 모양이 바뀌었는데 해치는 그대로다: 영역을 다시 만들고, 깨지면 연관을 뗀다(modify.ts planResults와 같은 규칙)
      next = rebuilt(doc, was, src.map((b) => now(b)!));
      if (next) put(h, next);
    }
    if (next) {
      forget(h, old.filter((b) => !src.includes(b)));
      continue;
    }
    const free = unlinked(cur);
    put(h, free);
    forget(h, [...old, ...src]);
    for (const b of src) if (!now(b)) lost.add(doc.entityIndex.get(b)!);
    notes.push(() => cut.set(free, { was: cur, bounds: boundsOf(src) }));
  }
  for (const f of notes) f();

  // 되살린 객체: 지운 뒤로 짝이 모두 그대로면 다시 잇고, 아니면 한쪽만 남은 표지를 뗀다
  const whole = (bounds: ReadonlyMap<string, Entity>) => [...bounds].every(([b, e]) => now(b) === e);
  const todo: (() => void)[] = [];
  const done = new Set<string>();
  for (const e of back) {
    const bounds = erased.get(e);
    if (bounds) {
      const ok = whole(bounds);
      todo.push(() => (ok ? react(e.handle, bounds.keys()) : put(e.handle, unlinked(e as Paths))));
    }
    for (const h of e.reactors ?? []) {
      const x: Entity | undefined = now(h);
      if (!x || !isPaths(x) || done.has(h)) continue;
      const tied: boolean = linked(x);
      if (tied) continue;
      const c = cut.get(x);
      if (c && whole(c.bounds)) {
        done.add(h);
        todo.push(() => {
          put(h, { ...x, paths: c.was.paths, ...(x.type === 'HATCH' ? { associative: true } : {}) } as Entity);
          react(h, c.bounds.keys());
        });
      } else todo.push(() => forget(h, [e.handle]));
    }
  }
  for (const f of todo) f();

  for (const [at, m] of inside) {
    const op = out[at] as Extract<EditOp, { kind: 'blockDef' }>;
    const def = op.after as BlockDef;
    out[at] = { ...op, after: { ...def, entities: def.entities.map((e) => m.get(e.handle) ?? e) } };
  }
  return out;
}
