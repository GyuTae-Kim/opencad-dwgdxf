/**
 * 찾은 기호를 블록 하나와 그 삽입들로 바꾼다(SYMBOLCOUNT — 808차). 한 번에 되돌려진다. AutoCAD의 BSEARCH도 고른 것과 같은 모양을 찾아 새 블록이나 있는 블록으로 바꾼다
 * (도움말 「BSEARCH (Command)」 「About Converting Repetitive Geometry」: 하나씩 뺄 수 있고, 새 블록의 삽입점은 처음에 고른 것의 가운데다). 여기서도 삽입점은 가운데다. 무엇이 같은 모양인지는 도움말에 없어 아래는 정한 것이다
 *  - 도면의 모습은 그대로여야 한다: 자리를 옮겨 놓은 블록의 선이 원래 선과 꼭 겹치고 도면층 · 색 · 선종류 · 선가중치가 같은 것만 바꾼다. 글은 돌린 각까지 같아야 한다
 *  - 그리는 차례는 기호의 첫 객체가 있던 자리다
 *  - 있는 블록으로 바꾸기(809차): 블록에 같은 모양이 그려져 있으면 그것이 기호에 꼭 겹치게 놓고, 배율과 돌린 각이 다르면 말한다. 모양이 다르면 그렇다고 말하고 두 가운데를 맞춰 블록의 크기 그대로 놓는다.
 *    모습은 블록의 것이 된다. 도움말은 있는 블록을 어디에 맞춰 놓는지 말하지 않는다
 *  - 글을 속성으로(810차): 글만 다른 것(S · WP · 101호)도 한 블록으로 바꾼다. AutoCAD 2026의 BSEARCH도 글이 다른 것을 찾아 속성으로 바꾼다(도움말 「Smart Blocks: Search and Convert」, TEXTTOATTRIBUTE).
 *    그때 있는 블록은 고를 수 없는 것도 같다. 태그의 이름은 정한 것이다(TEXT, 둘부터 TEXT1 · TEXT2). 속성은 도면에 적힌 글의 자리 · 각 · 크기를 그대로 가져, 바로 선 글은 바로 선 채다
 *  - 그대로 두는 것: 이미 블록인 것, 배선이 기호의 선을 겸한 것, 잠긴 도면층의 것, 치수가 이어진 것, 조금이라도 달라질 것. 까닭마다 몇 개인지 말한다
 */
import { type AttribEntity, type BlockDef, type CadDocument, type Entity, type InsertEntity, MODEL_SPACE, type TextEntity, type Vec2, entityDefaults, tableKey } from '../core/model';
import { assocReactors } from '../edit/dim/assoc';
import { drawOrder, sortentsOp } from '../edit/draworder';
import { flattenPiece, pieceSize } from '../edit/geom/curve';
import { edgePieces } from '../edit/geom/edges';
import { type EditOp, cloneEntity } from '../edit/session';
import { type Hit, type Pose, type Symbol, findSymbols, finderOf, ownMarks, placer, strokesOf, symbolOf } from '../edit/symbol/find';
import { type Mark, TAU, boxOf, covers, far, onArc, topsOf, turn } from '../edit/symbol/ink';
import { buildAttribs } from '../edit/util/blockutil';
import type { CommandContext } from './app';
import { type Seen, type SymbolCount, lettered, textOnly } from './symbolcount';

/** 그대로 둔 까닭: 이미 블록 · 배선이 겸함 · 잠김 · 치수가 이어짐 · 여러 줄 문자라 속성이 되지 않음 · 달라짐 */
export type Left = 'block' | 'wire' | 'locked' | 'dim' | 'mtext' | 'other';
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

// --- 있는 블록 -----------------------------------------------------------------------

/** 있는 블록 하나와, 기호를 그 블록의 좌표에 놓는 자세 */
export interface BlockFit {
  name: string;
  /** 블록에 그려진 것이 기호와 같은 모양이다. 글과 채운 자리는 보지 않는다 */
  same: boolean;
  pose: Pose;
  /** 블록의 삽입 기준점 */
  base: Vec2;
  /** 블록을 놓을 배율과 돌릴 각(라디안): 처음에 두른 기호의 자리에서 */
  scale: number;
  turn: number;
  flip: boolean;
  /** 기호와 블록의 가로 · 세로 */
  sizes: [[number, number], [number, number]];
}
/** 블록 정의의 선 · 호 · 글 */
function defMarks(doc: CadDocument, def: BlockDef): Mark[] {
  const base = { on: [], layer: '', look: '' };
  return def.entities.flatMap((e): Mark[] => {
    if (e.type === 'TEXT' || e.type === 'MTEXT') return [{ ...base, k: 't', c: { x: e.insert.x, y: e.insert.y }, h: e.height, text: e.text }];
    if (e.type === 'ATTDEF' || e.type === 'HATCH') return [];
    return edgePieces(e, doc).flatMap((pc): Mark[] => {
      if (pc.k === 'line') return pc.inf0 || pc.inf1 ? [] : [{ ...base, k: 'l', a: pc.a, b: pc.b }];
      if (pc.k === 'arc') return [{ ...base, k: 'a', c: pc.c, r: pc.r, a0: turn(pc.sw < 0 ? pc.a0 + pc.sw : pc.a0), sw: Math.min(TAU, Math.abs(pc.sw)) }];
      const pts = flattenPiece(pc, pieceSize(pc) / 200);
      return pts.slice(1).map((p, i): Mark => ({ ...base, k: 'l', a: pts[i]!, b: p, soft: true }));
    });
  });
}
const sizeOf = (marks: readonly Mark[]): { c: Vec2; w: number; h: number } => {
  const b = marks.filter((m) => m.k !== 't').map(boxOf).reduce((m, x) => ({ x0: Math.min(m.x0, x.x0), y0: Math.min(m.y0, x.y0), x1: Math.max(m.x1, x.x1), y1: Math.max(m.y1, x.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  return { c: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, w: b.x1 - b.x0, h: b.y1 - b.y0 };
};
/** 그 블록을 기호 자리에 놓는 법. 그린 것이 없는 블록이면 null */
export async function fitBlock(doc: CadDocument, sym: Symbol, name: string): Promise<BlockFit | null> {
  const def = doc.blocks.get(tableKey(name));
  const marks = def ? defMarks(doc, def) : [];
  const own = sizeOf(marks);
  if (!def || !(own.w >= 0) || !(own.h >= 0)) return null;
  const mine = sizeOf(sym.marks);
  const base = { x: def.basePoint.x, y: def.basePoint.y };
  const sizes: BlockFit['sizes'] = [[mine.w, mine.h], [own.w, own.h]];
  // 글과 채운 자리는 견주지 않는다: 블록에서는 속성이거나 놓은 자리가 다르다
  const plain = symbolOf(sym.marks.filter((m) => m.k === 'l' || m.k === 'a'));
  const drawn = marks.filter((m) => m.k !== 't');
  const got = plain && symbolOf(drawn) ? (await findSymbols(finderOf(drawn, plain.r), plain, { flip: true, scale: true, layer: false, look: false })).hits : [];
  const same = got.find((h) => h.marks.length === drawn.length);
  // 블록에 다른 것이 더 그려져 있어도 기호가 하나 들었으면 그것에 맞춘다
  const whole = same ?? (got.length === 1 ? got[0]! : null);
  if (plain && whole) {
    // plain의 가운데는 글까지 든 기호의 것과 다를 수 있다: 기호의 가운데가 놓이는 자리로 고쳐 적는다
    const to = placer(plain, whole).p(sym.from);
    const pose: Pose = { to, s: whole.s, a: whole.a, flip: whole.flip };
    const seat = seatOf({ pose, base }, { to: sym.from, s: 1, a: 0, flip: false });
    return { name: def.name, same: !!same, pose, base, scale: seat.scale, turn: seat.rotation, flip: seat.flip, sizes };
  }
  return { name: def.name, same: false, pose: { to: own.c, s: 1, a: 0, flip: false }, base, scale: 1, turn: 0, flip: false, sizes };
}
/** 기호가 hit에 놓였을 때 블록을 넣을 자리: 블록에 그려진 기호가 그 기호에 겹친다 */
function seatOf({ pose, base }: Pick<BlockFit, 'pose' | 'base'>, hit: Pose): { to: Vec2; rotation: number; scale: number; flip: boolean } {
  const [flip, scale] = [hit.flip !== pose.flip, hit.s / pose.s];
  const rotation = turn(flip ? hit.a + pose.a : hit.a - pose.a);
  return { to: placer({ from: pose.to }, { to: hit.to, s: scale, a: rotation, flip }).p(base), rotation, scale, flip };
}

/** 보이는 모습을 정하는 값들 */
const looks = (e: Entity): string => JSON.stringify([tableKey(e.layer), e.color, tableKey(e.linetype), e.ltscale, e.lineweight, e.transparency, (e as { constantWidth?: number }).constantWidth ?? 0, ((x) => x.elevation ?? (x.start ?? x.center ?? x.insert)?.z ?? 0)(e as { elevation?: number; start?: { z: number }; center?: { z: number }; insert?: { z: number } })]);
const lettering = (e: Entity): string => ((t) => JSON.stringify([t.type, t.text, +t.height.toPrecision(9), t.style, t.widthFactor ?? 1, t.oblique ?? 0]))(e as TextEntity);

interface One<T extends Pose = Hit> {
  hit: T;
  /** 기호를 이룬 객체들과 그 조각들 */
  own: Entity[];
  marks: Mark[];
  /** 속성이 될 글: 기호의 글의 차례대로 */
  texts?: TextEntity[];
}

/** into = 있는 블록과 놓는 법. 없으면 기호로 새 블록을 만든다. letters = 새 블록에서 글을 속성으로 하고, 글만 다른 것도 바꾼다 */
export async function toBlocks(set: SymbolCount, seen: Seen, ctx: Pick<CommandContext, 'group'>, into?: BlockFit, letters = false): Promise<Blocked | null> {
  const { st } = set;
  const { doc } = st;
  const { sym } = seen;
  const left: Blocked['left'] = {};
  const leave = (why: Left): null => ((left[why] = (left[why] ?? 0) + 1), null);
  const space = doc.blocks.get(MODEL_SPACE)!;
  /** 객체마다의 조각들 */
  const parts = new Map<string, number[]>();
  set.marks.forEach((m, i) => topsOf(m).forEach((h) => ((l) => (l ? void l.push(i) : void parts.set(h, [i])))(parts.get(h))));

  const ready: One[] = [];
  const taken = new Set<string>();
  for (const hit of letters ? [...seen.hits.filter((h) => !h.why.length), ...lettered(seen)] : seen.hits) {
    if (hit.why.length && !letters) continue;
    const mine = new Set(ownMarks(set.marks, sym, hit));
    const tops = [...new Set([...mine].flatMap((i) => (set.marks[i]!.on.length ? topsOf(set.marks[i]!) : [''])))];
    const ents = tops.map((h) => doc.entityIndex.get(h));
    if (ents.some((e) => !e || e.type === 'INSERT')) {
      leave('block');
      continue;
    }
    // 조각이 모두 이 기호의 것인 객체만: 배선과 한 폴리선이면 남긴다
    const own = (ents as Entity[]).filter((e) => (parts.get(e.handle) ?? []).every((i) => mine.has(i) && topsOf(set.marks[i]!).every((h) => tops.includes(h))) && !taken.has(e.handle));
    const marks = [...new Set(own.flatMap((e) => parts.get(e.handle) ?? []))].map((i) => set.marks[i]!);
    const again = await findSymbols(finderOf(marks, sym.r), sym, seen.kept.opt);
    if (![...again.hits, ...(letters ? again.near.filter(textOnly) : [])].some((h) => far(h.to, hit.to) <= 0.3 * sym.r * hit.s)) {
      leave('wire');
      continue;
    }
    const texts = letters ? hit.marks.flatMap((i) => (set.marks[i]!.k === 't' ? [doc.entityIndex.get(set.marks[i]!.on[0]!)!] : [])) : [];
    if (letters && (texts.length !== sym.texts.length || texts.some((e) => e.type !== 'TEXT'))) {
      leave(texts.some((e) => e.type === 'MTEXT') ? 'mtext' : 'other');
      continue;
    }
    if (own.some((e) => doc.layers.get(tableKey(e.layer))?.locked)) leave('locked');
    else if (own.some((e) => assocReactors(doc, e).length)) leave('dim');
    else {
      for (const e of own) taken.add(e.handle);
      ready.push({ hit, own, marks, ...(letters ? { texts: texts as TextEntity[] } : {}) });
    }
  }
  if (!ready.length) return { name: '', done: 0, left };

  // --- 본 ---------------------------------------------------------------------------
  // 뒤집지 않은 제 크기의 것 가운데, 두른 기호와 글이 같고 돌아간 각이 가장 가까운 것을 본으로
  const odd = ({ hit: x }: One): number => (x.flip ? 8 : 0) + (x.s === 1 ? 0 : 4) + (x.why.length ? 2 : 0) + Math.abs(Math.sin(x.a / 2));
  const first = ready.reduce((m, x) => (odd(x) < odd(m) - 1e-6 ? x : m));
  const nh = (): string => st.session.newHandle();
  const order = new Map(drawOrder(doc, MODEL_SPACE).map((e, i) => [e.handle, i]));
  const byDraw = (l: readonly Entity[]): Entity[] => [...l].sort((a, b) => order.get(a.handle)! - order.get(b.handle)!);
  const places = into
    ? ready.map((x) => ({ x, ...seatOf(into, exact(sym, x)) }))
    : ready.flatMap((x) => (x === first ? [{ x, to: first.hit.to, rotation: 0, scale: 1, flip: false }] : ((p) => (p ? [{ x, ...p }] : (leave('other'), [])))(fits(doc, sym, first, x))));

  // --- 넣기 --------------------------------------------------------------------------
  const name = into?.name ?? blockNameFor(doc, seen.kept.name);
  const key = tableKey(name);
  /** 읽는 차례(위에서 아래로, 왼쪽에서 오른쪽으로)의 글들: 태그의 번호이고, 속성을 묻는 차례다 */
  const read = sym.texts.map((t, i) => ((a, [x, y]) => ({ i, u: x * Math.cos(a) + y * Math.sin(a), v: y * Math.cos(a) - x * Math.sin(a), h: t.h }))(sym.texts[0]!.dir ?? 0, [t.c.x - sym.from.x, t.c.y - sym.from.y])).sort((a, b) => (Math.abs(a.v - b.v) > 0.5 * Math.min(a.h, b.h) ? b.v - a.v : a.u - b.u)).map((t) => t.i);
  const tagOf = (i: number): string => (sym.texts.length > 1 ? `TEXT${read.indexOf(i) + 1}` : 'TEXT');
  /** 그 글의 속성(정의). 자리 · 각 · 크기 · 스타일은 글의 것 그대로다 */
  const asAttrib = (e: TextEntity, type: AttribEntity['type'], i: number, owner: string): AttribEntity => {
    const c = { ...cloneEntity(e), type, tag: tagOf(i), attFlags: 0, handle: nh(), owner, ...(type === 'ATTDEF' ? { prompt: tagOf(i) } : {}) } as AttribEntity;
    for (const k of ['xdict', 'reactors', 'dwgRaw'] as const) delete (c as unknown as Record<string, unknown>)[k];
    return c;
  };
  const made = (): EditOp[] => {
    const recordHandle = nh();
    let k = 0;
    const entities = byDraw(first.own).map((e): Entity => {
      if (first.texts?.includes(e as TextEntity)) return asAttrib(first.texts[read[k]!]!, 'ATTDEF', read[k++]!, recordHandle);
      const c = cloneEntity(e);
      Object.assign(c, { handle: nh(), owner: recordHandle });
      for (const k of ['xdict', 'reactors', 'dwgRaw'] as const) delete (c as unknown as Record<string, unknown>)[k];
      return c;
    });
    const def: BlockDef = { name, handle: nh(), recordHandle, basePoint: { ...first.hit.to, z: 0 }, flags: 0, layer: '0', entities, endHandle: nh() };
    return [{ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } }, { kind: 'blockDef', key, before: null, after: def }];
  };
  const news = into ? [] : made();
  const had = into && doc.blocks.get(key);
  const [at, instead, gone] = [new Map(space.entities.map((e, i) => [e.handle, i])), new Map<string, InsertEntity>(), new Set<string>()];
  for (const { x, to, rotation, scale, flip } of places) {
    const insert: InsertEntity = { ...entityDefaults(), type: 'INSERT', layer: '0', handle: nh(), owner: space.recordHandle, block: name, insert: { ...to, z: 0 }, scale: { x: scale, y: flip ? -scale : scale, z: scale }, rotation, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as InsertEntity;
    // 도면층은 기호의 것이 하나면 그것으로: 도면층을 끄면 함께 사라진다
    const layers = new Set(x.own.map((e) => e.layer));
    if (layers.size === 1) insert.layer = x.own[0]!.layer;
    // 있는 블록은 제 안의 도면층을 따르므로, 섞인 것은 기호에서 가장 긴 것으로
    else if (into) insert.layer = doc.layers.get(tableKey(x.hit.layer))?.name ?? '0';
    if (had) insert.attribs = buildAttribs(had, insert, new Map(), nh);
    // 정의의 차례대로
    else if (x.texts) insert.attribs = read.map((i) => asAttrib(x.texts![i]!, 'ATTRIB', i, insert.handle));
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
    ops: [...news, ...removes, ...puts, ...(sorted ? [sorted] : [])],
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
        // 속성이 될 글은 제자리의 것을 그대로 쓴다
        if (a.texts) return true;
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
        return ys.some((o) => covers(o, at1, d1, small) && look(o) === own && alike(m, o, dir, small) && (plain || (o.k === m.k && Math.abs(lengthOf(o) - lengthOf(m) * (small === tol ? scale : 1 / scale)) <= small)));
      });
    });
  const back = placer({ from: to }, { to: a.hit.to, s: 1 / scale, a: flip ? rotation : -rotation, flip });
  return over(a.marks, b.marks, at.p, at.dir, tol) && over(b.marks, a.marks, back.p, back.dir, tol / scale) ? { to, rotation: turn(rotation), scale, flip } : null;
}
/** 잘게 나눠 그린 동그라미는 토막의 수와 귀의 자리까지 같아야 겹친다 */
function alike(m: Mark, o: Mark, dir: (d: number) => number, small: number): boolean {
  if (m.k !== 'a' || o.k !== 'a') return true;
  if (!m.n || !o.n) return !m.n && !o.n;
  const step = m.sw / m.n;
  const off = (dir(m.a0) - o.a0) / step;
  return Math.abs(step - o.sw / o.n) * m.n * o.r <= small && Math.abs(off - Math.round(off)) * step * o.r <= small;
}
/** 찾을 때의 자세는 허용 거리 안의 것이다. 마주 놓이는 선의 방향과 점으로 꼭 맞춘다 */
function settled(a: One<Pose>, b: One, s: number, flip: boolean, near: number): { to: Vec2; rotation: number } {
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
/** 찾은 자세를 기호를 이룬 제 선에 꼭 맞춘 것. 곁에 비스듬히 놓인 배선으로 찾았으면 1도쯤 틀어져 있다(810차) */
function exact(sym: Symbol, x: One): Pose {
  // 획을 나눈 자리는 기호마다 다르다: 이어서 견준다
  const whole = (l: readonly Mark[]): Mark[] => [...strokesOf(l.flatMap((m) => (m.k === 'l' ? [m] : [])), 0.01 * sym.r * x.hit.s).map((m): Mark => ({ k: 'l', a: m.a, b: m.b, on: [], layer: '', look: '' })), ...l.filter((m) => m.k !== 'l')];
  const { to, rotation } = settled({ hit: { to: sym.from, s: 1, a: 0, flip: false }, own: [], marks: whole(sym.marks) }, { ...x, marks: whole(x.marks) }, x.hit.s, x.hit.flip, 0.1 * sym.r * x.hit.s);
  return { ...x.hit, to, a: rotation };
}
const lengthOf = (m: Mark): number => (m.k === 'l' ? far(m.a, m.b) : m.k === 'a' ? m.r * m.sw : 0);
