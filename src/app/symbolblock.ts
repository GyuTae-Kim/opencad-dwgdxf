/**
 * 찾은 기호를 블록 하나와 그 삽입들로 바꾼다(SYMBOLCOUNT — 808차). 한 번에 되돌려진다. AutoCAD의 BSEARCH도 고른 것과 같은 모양을 찾아 새 블록이나 있는 블록으로 바꾼다
 * (도움말 「BSEARCH (Command)」 「About Converting Repetitive Geometry」: 하나씩 뺄 수 있고, 새 블록의 삽입점은 처음에 고른 것의 가운데다). 여기서도 삽입점은 가운데다. 무엇이 같은 모양인지는 도움말에 없어 아래는 정한 것이다
 *  - 도면의 모습은 그대로여야 한다: 자리를 옮겨 놓은 블록의 선이 원래 선과 꼭 겹치고 도면층 · 색 · 선종류 · 선가중치가 같은 것만 바꾼다. 글은 돌린 각까지 같아야 한다
 *  - 그리는 차례는 기호의 첫 객체가 있던 자리다
 *  - 그대로 두는 것: 이미 블록인 것, 배선이 기호의 선을 겸한 것, 잠긴 도면층의 것, 치수가 이어진 것, 조금이라도 달라질 것. 까닭마다 몇 개인지 말한다
 */
import { type BlockDef, type CadDocument, type Entity, type InsertEntity, MODEL_SPACE, type TextEntity, type Vec2, entityDefaults, tableKey } from '../core/model';
import { assocReactors } from '../edit/dim/assoc';
import { drawOrder, sortentsOp } from '../edit/draworder';
import { type EditOp, cloneEntity } from '../edit/session';
import { type Hit, type Symbol, findSymbols, finderOf, ownMarks, placer } from '../edit/symbol/find';
import { type Mark, covers, far, onArc, turn } from '../edit/symbol/ink';
import type { CommandContext } from './app';
import type { Seen, SymbolCount } from './symbolcount';

/** 그대로 둔 까닭: 이미 블록 · 배선이 겸함 · 잠김 · 치수가 이어짐 · 달라짐 */
export type Left = 'block' | 'wire' | 'locked' | 'dim' | 'other';
export interface Blocked {
  name: string;
  done: number;
  left: Partial<Record<Left, number>>;
}

/** 블록 이름으로 쓸 수 있게. 이미 있으면 뒤에 번호를 붙인다 */
export function blockNameFor(doc: CadDocument, name: string): string {
  const base = name.replace(/[<>/\\":;?*|,=`\u0000-\u001f]/g, '_').trim().replace(/^\*+/, '') || 'SYMBOL';
  let [out, n] = [base, 2];
  while (doc.blocks.has(tableKey(out)) || doc.blockRecords.has(tableKey(out))) out = `${base}_${n++}`;
  return out;
}

/** 보이는 모습을 정하는 값들 */
const looks = (e: Entity): string => JSON.stringify([tableKey(e.layer), e.color, tableKey(e.linetype), e.ltscale, e.lineweight, e.transparency, (e as { constantWidth?: number }).constantWidth ?? 0, ((x) => x.elevation ?? (x.start ?? x.center ?? x.insert)?.z ?? 0)(e as { elevation?: number; start?: { z: number }; center?: { z: number }; insert?: { z: number } })]);
const lettering = (e: Entity): string => ((t) => JSON.stringify([t.type, t.text, +t.height.toPrecision(9), t.style, t.widthFactor ?? 1, t.oblique ?? 0]))(e as TextEntity);

interface One {
  hit: Hit;
  /** 기호를 이룬 객체들과 그 조각들 */
  own: Entity[];
  marks: Mark[];
}

export async function toBlocks(set: SymbolCount, seen: Seen, ctx: Pick<CommandContext, 'group'>): Promise<Blocked | null> {
  const { st } = set;
  const { doc } = st;
  const { sym } = seen;
  const left: Blocked['left'] = {};
  const leave = (why: Left): null => ((left[why] = (left[why] ?? 0) + 1), null);
  const space = doc.blocks.get(MODEL_SPACE)!;
  /** 객체마다의 조각들 */
  const parts = new Map<string, number[]>();
  set.marks.forEach((m, i) => m.on[0] && ((l) => (l ? void l.push(i) : void parts.set(m.on[0]!, [i])))(parts.get(m.on[0])));

  const ready: One[] = [];
  const taken = new Set<string>();
  for (const hit of seen.hits) {
    if (hit.why.length) continue;
    const mine = new Set(ownMarks(set.marks, sym, hit));
    const tops = [...new Set([...mine].map((i) => set.marks[i]!.on[0] ?? ''))];
    const ents = tops.map((h) => doc.entityIndex.get(h));
    if (ents.some((e) => !e || e.type === 'INSERT')) {
      leave('block');
      continue;
    }
    // 조각이 모두 이 기호의 것인 객체만: 배선과 한 폴리선이면 남긴다
    const own = (ents as Entity[]).filter((e) => (parts.get(e.handle) ?? []).every((i) => mine.has(i)) && !taken.has(e.handle));
    const marks = own.flatMap((e) => parts.get(e.handle)!.map((i) => set.marks[i]!));
    const again = await findSymbols(finderOf(marks, sym.r), sym, seen.kept.opt);
    if (!again.hits.some((h) => far(h.to, hit.to) <= 0.3 * sym.r * hit.s)) {
      leave('wire');
      continue;
    }
    if (own.some((e) => doc.layers.get(tableKey(e.layer))?.locked)) leave('locked');
    else if (own.some((e) => assocReactors(doc, e).length)) leave('dim');
    else {
      for (const e of own) taken.add(e.handle);
      ready.push({ hit, own, marks });
    }
  }
  if (!ready.length) return { name: '', done: 0, left };

  // --- 본 ---------------------------------------------------------------------------
  // 뒤집지 않은 제 크기의 것을 본으로
  const first = ready.find((x) => !x.hit.flip && x.hit.s === 1) ?? ready[0]!;
  const places = ready.flatMap((x) => (x === first ? [{ x, to: first.hit.to, rotation: 0, scale: 1, flip: false }] : ((p) => (p ? [{ x, ...p }] : (leave('other'), [])))(fits(doc, sym, first, x))));

  // --- 넣기 --------------------------------------------------------------------------
  const nh = (): string => st.session.newHandle();
  const name = blockNameFor(doc, seen.kept.name);
  const key = tableKey(name);
  const recordHandle = nh();
  const order = new Map(drawOrder(doc, MODEL_SPACE).map((e, i) => [e.handle, i]));
  const byDraw = (l: readonly Entity[]): Entity[] => [...l].sort((a, b) => order.get(a.handle)! - order.get(b.handle)!);
  const entities = byDraw(first.own).map((e): Entity => {
    const c = cloneEntity(e);
    Object.assign(c, { handle: nh(), owner: recordHandle });
    for (const k of ['xdict', 'reactors', 'dwgRaw'] as const) delete (c as unknown as Record<string, unknown>)[k];
    return c;
  });
  const def: BlockDef = { name, handle: nh(), recordHandle, basePoint: { ...first.hit.to, z: 0 }, flags: 0, layer: '0', entities, endHandle: nh() };
  const [at, instead, gone] = [new Map(space.entities.map((e, i) => [e.handle, i])), new Map<string, InsertEntity>(), new Set<string>()];
  for (const { x, to, rotation, scale, flip } of places) {
    const insert: InsertEntity = { ...entityDefaults(), type: 'INSERT', layer: '0', handle: nh(), owner: space.recordHandle, block: name, insert: { ...to, z: 0 }, scale: { x: scale, y: flip ? -scale : scale, z: scale }, rotation, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as InsertEntity;
    // 도면층은 기호의 것이 하나면 그것으로: 도면층을 끄면 함께 사라진다
    const layers = new Set(x.own.map((e) => e.layer));
    if (layers.size === 1) insert.layer = x.own[0]!.layer;
    for (const e of x.own) gone.add(e.handle);
    instead.set(byDraw(x.own)[0]!.handle, insert);
  }
  const drawn = drawOrder(doc, MODEL_SPACE).flatMap((e): Entity[] => (instead.has(e.handle) ? [instead.get(e.handle)!] : gone.has(e.handle) ? [] : [e]));
  const sorted = sortentsOp(doc, MODEL_SPACE, drawn);
  const removes = [...gone].map((h): Extract<EditOp, { kind: 'remove' }> => ({ kind: 'remove', block: MODEL_SPACE, entity: doc.entityIndex.get(h)!, index: at.get(h)! })).sort((a, b) => b.index - a.index);
  // 뺀 뒤의 목록에서 첫 객체가 있던 자리에. 앞의 것부터 넣으면 뒤의 자리가 그만큼 밀린다
  const adds = [...instead].map(([h, entity]) => ({ entity, index: at.get(h)! })).sort((a, b) => a.index - b.index);
  const cut = [...removes].reverse().map((r) => r.index);
  let [k, n] = [0, 0];
  const puts = adds.map(({ entity, index }): EditOp => {
    while (k < cut.length && cut[k]! < index) k++;
    return { kind: 'add', block: MODEL_SPACE, entity, index: index - k + n++ };
  });
  st.session.commit({
    label: 'SYMBOLCOUNT',
    ops: [{ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } }, { kind: 'blockDef', key, before: null, after: def }, ...removes, ...puts, ...(sorted ? [sorted] : [])],
    group: ctx.group,
  });
  return { name, done: places.length, left };
}

/** 본을 옮겨 놓으면 꼭 겹치는지. 겹치면 돌릴 각과 배율 */
function fits(doc: CadDocument, sym: Symbol, a: One, b: One): { to: Vec2; rotation: number; scale: number; flip: boolean } | null {
  const flip = a.hit.flip !== b.hit.flip;
  const scale = b.hit.s / a.hit.s;
  const r = sym.r * b.hit.s;
  const tol = 1e-4 * r + 1e-11 * Math.max(Math.abs(b.hit.to.x), Math.abs(b.hit.to.y));
  const { to, rotation } = settled(a, b, scale, flip, 0.1 * r);
  const at = placer({ from: a.hit.to }, { to, s: scale, a: rotation, flip });
  const look = (m: Mark): string => looks(doc.entityIndex.get(m.on[0]!)!);
  /** x의 조각들이 옮긴 뒤 y의 조각으로 다 덮이고 모습도 같은지 */
  const over = (xs: readonly Mark[], ys: readonly Mark[], p: (q: Vec2) => Vec2, dir: (d: number) => number, small: number): boolean =>
    xs.every((m) => {
      if (m.k === 't') {
        const [e, q] = [doc.entityIndex.get(m.on[0]!)!, p(m.c)];
        return !flip && scale === 1 && ys.some((o) => o.k === 't' && far(o.c, q) <= small && ((f) => lettering(f) === lettering(e) && looks(f) === looks(e) && Math.abs(Math.sin((dir((e as TextEntity).rotation || 0) - ((f as TextEntity).rotation || 0)) / 2)) < 1e-5)(doc.entityIndex.get(o.on[0]!)!));
      }
      if (m.k === 'f') return ys.some((o) => o.k === 'f' && o.pat === m.pat && far(o.c, p(m.c)) <= small && look(o) === look(m)) && (m.pat === 'SOLID' || (!flip && scale === 1 && Math.abs(Math.sin(rotation / 2)) < 1e-6));
      const own = look(m);
      const plain = m.look.split('\n')[1] === 'CONTINUOUS' || !m.look;
      return Array.from({ length: 9 }, (_, i) => i / 8).every((t) => {
        const [q, d] = m.k === 'l' ? [{ x: m.a.x + (m.b.x - m.a.x) * t, y: m.a.y + (m.b.y - m.a.y) * t }, Math.atan2(m.b.y - m.a.y, m.b.x - m.a.x)] : [onArc(m.c, m.r, m.a0 + m.sw * t), m.a0 + m.sw * t + Math.PI / 2];
        const [at1, d1] = [p(q), dir(d)];
        // 끊긴 선은 나눈 자리가 달라지면 무늬도 달라진다
        return ys.some((o) => covers(o, at1, d1, small) && look(o) === own && (plain || (o.k === m.k && Math.abs(lengthOf(o) - lengthOf(m) * (small === tol ? scale : 1 / scale)) <= small)));
      });
    });
  const back = placer({ from: to }, { to: a.hit.to, s: 1 / scale, a: flip ? rotation : -rotation, flip });
  return over(a.marks, b.marks, at.p, at.dir, tol) && over(b.marks, a.marks, back.p, back.dir, tol / scale) ? { to, rotation: turn(rotation), scale, flip } : null;
}
/** 찾을 때의 자세는 허용 거리 안의 것이다. 마주 놓이는 선의 방향과 점으로 꼭 맞춘다 */
function settled(a: One, b: One, s: number, flip: boolean, near: number): { to: Vec2; rotation: number } {
  let rotation = flip ? b.hit.a + a.hit.a : b.hit.a - a.hit.a;
  let at = placer({ from: a.hit.to }, { to: b.hit.to, s, a: rotation, flip });
  const nearest = (p: Vec2, l: readonly Vec2[]): Vec2 | null => l.reduce<Vec2 | null>((m, q) => (far(p, q) <= near && (!m || far(p, q) < far(p, m)) ? q : m), null);
  const ends = (l: readonly Mark[]): Vec2[] => l.flatMap((m) => (m.k === 'l' ? [m.a, m.b] : []));
  const long = a.marks.filter((m): m is Extract<Mark, { k: 'l' }> => m.k === 'l').sort((x, y) => lengthOf(y) - lengthOf(x))[0];
  if (long) {
    const [p, q] = [long.a, long.b].map((x) => nearest(at.p(x), ends(b.marks)));
    const d = Math.atan2(long.b.y - long.a.y, long.b.x - long.a.x);
    if (p && q && far(p, q) > near) rotation = flip ? Math.atan2(q.y - p.y, q.x - p.x) + d : Math.atan2(q.y - p.y, q.x - p.x) - d;
    at = placer({ from: a.hit.to }, { to: b.hit.to, s, a: rotation, flip });
  }
  const middles = (l: readonly Mark[]): Vec2[] => l.flatMap((m) => (m.k === 'a' || m.k === 'f' ? [m.c] : []));
  for (const list of [middles, ends])
    for (const p of list(a.marks)) {
      const q = nearest(at.p(p), list(b.marks));
      if (q) return { to: { x: b.hit.to.x + q.x - at.p(p).x, y: b.hit.to.y + q.y - at.p(p).y }, rotation };
    }
  return { to: b.hit.to, rotation };
}
const lengthOf = (m: Mark): number => (m.k === 'l' ? far(m.a, m.b) : m.k === 'a' ? m.r * m.sw : 0);
