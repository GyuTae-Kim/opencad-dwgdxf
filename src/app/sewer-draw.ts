/**
 * 관로를 도면에 그리고 맞추는 일(SEWER — 812차). 넣을 것을 모두 지어 도면의 것과 견주고, 다른 것만 한 번에 바꾼다: 그래서 명령 취소 한 번에 선과 평면의 글과 종단도와 표가 함께 되돌아간다. 바꿀 것이 없으면 도면과 맞는 것이다
 *  - 맨홀은 동그라미, 번호와 화살표와 「Ø300 L=25.0 S=5‰」은 저마다 하나의 객체, 종단도는 줄기마다 블록 하나다
 *  - 사람이 옮긴 글은 옮긴 만큼 비켜 두고, 고친 글과 지운 글은 두고 몇 개인지 말한다. 종단도의 블록 안을 고친 것도 그렇다
 *  - 관로를 통째로 옮기거나 돌렸으면 글도 함께 간 것이다: 동그라미들이 움직인 만큼을 뺀다
 */
import { lwVertices, packLw } from '../core/lwpoly';
import { type BlockDef, type CircleEntity, type Entity, type InsertEntity, type Layer, type LineEntity, type LwPolylineEntity, MODEL_SPACE, type MTextEntity, type TextEntity, type Vec2, type XData, entityDefaults, tableKey } from '../core/model';
import { far, toSeg } from '../edit/runs/plane';
import { type Chart, type Ink, chartOf } from '../edit/sewer/chart';
import { FIRST_OPTS, FIRST_PIPE, type HoleMark, type NoteMark, SEWER_APP, holeMark, isSewerMark, kindOf, netIdOf, noteMark, plainMark } from '../edit/sewer/mark';
import type { Leg } from '../edit/sewer/levels';
import { JOIN, pointAt } from '../edit/sewer/net';
import { plain, slopeText, spanText } from '../edit/sewer/words';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import type { LateThing } from './drawnlate';
import { sheetWord } from './drawntext';
import { figEntities, figSum, permilOf, sameFig, sameInk, textStyleOf, withApp } from './figblock';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { newUid } from './roomkeep';
import { type Own, type Sewer, type Values, sewerOf } from './sewer';
import { placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { knownTerrain, terrainOf } from './terrain';
import { currentUcs } from './ucs';

type Word = (ko: string) => string;
const LAYERS = { hole: ['관로-맨홀', 4], text: ['관로-글', 2], chart: ['관로-종단도', 7] } as const;
type LayerKey = keyof typeof LAYERS;
const INKS: Record<Ink, number> = { land: 3, pipe: 5, thin: 8, hole: 0, line: 8 };

export interface Kept {
  /** 사람이 고친 글과 종단도, 지운 글, 잠긴 도면층의 것, 그릴 줄기가 없어진 종단도 */
  hand: number;
  gone: number;
  locked: number;
  lost: number;
}
export interface Planned {
  ops: EditOp[];
  kept: Kept;
  /** 바뀌는 종단도와 표의 수 */
  sheets: number;
}
export interface Extra {
  force?: boolean;
  /** 표시만 옮겨진 맨홀을 제자리로 */
  back?: boolean;
  /** 함께 바꿀 선들 */
  ops?: EditOp[];
}

const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-7 + 1e-10 * (Math.abs(a) + Math.abs(b));
const sameMark = (a: XData | undefined, b: XData): boolean => !!a && a.items.length === b.items.length && a.items.every((x, i) => ((y) => x.code === y.code && (typeof x.value === 'number' && typeof y.value === 'number' ? close(x.value, y.value) : x.value === y.value))(b.items[i]!));
const markOn = (e: Entity): XData | undefined => e.xdata?.find((x) => x.app === SEWER_APP);
const withMark = <T extends Entity>(e: T, mark: XData | null): T => {
  const after = { ...e, xdata: [...(e.xdata ?? []).filter((x) => x.app !== SEWER_APP), ...(mark ? [mark] : [])] };
  delete (after as { dwgRaw?: unknown }).dwgRaw;
  return after;
};
/** 거꾸로 서지 않게: 가로축에서 잰 각을 -90° ~ 90°로 */
const upright = (a: number, axis: number): number => {
  const d = Math.atan2(Math.sin(a - axis), Math.cos(a - axis));
  return axis + (d > Math.PI / 2 + 1e-6 ? d - Math.PI : d <= -Math.PI / 2 + 1e-6 ? d + Math.PI : d);
};
export class SewerDraw {
  constructor(private readonly s: Sewer) {}

  /** 도면에 적는 말. 도면 글꼴로 그릴 수 없으면 모두 영어로 */
  words = (): Promise<Word> => sheetWord(this.s.app, (w) => WORDS.forEach(w));
  /** 글자 높이(m): 정한 것, 아니면 가로의 축척으로 뽑았을 때 2.5 mm */
  tall = (o: Own): number => o.opts.tall || 0.0025 * o.opts.hs;

  // --- 줄기의 종단도 ----------------------------------------------------------------------

  /** 줄기 하나의 그림 */
  chart(o: Own, line: readonly number[], word: Word): Chart {
    const { nodes, flow, levels, opts } = o;
    const legs = line.slice(0, -1).map((n) => levels.legs.get(n)!);
    return chartOf({
      title: `${word('관로 종단도')} ${nodes[line[0]!]!.v.name} ~ ${nodes[line.at(-1)!]!.v.name}`,
      notes: [`${word('가로')} 1:${plain(opts.hs, 2)}  ${word('세로')} 1:${plain(opts.vs, 2)}`],
      nodes: line.map((n, i) => ({ name: nodes[n]!.v.name, ground: nodes[n]!.z, others: flow!.into.get(n)!.flatMap((x) => (i && x.a === line[i - 1] ? [] : [levels.legs.get(x.a)!])) })),
      legs,
      h: this.tall(o),
      hs: opts.hs,
      vs: opts.vs,
      base: opts.hasBase ? opts.base : null,
      size: opts.size,
      places: opts.places,
      says: (l) => `\u00d8${plain(l.pipe.d, 1)}${l.slope === null ? '' : ` S=${slopeText(l.slope, opts.unit)}`}`,
      word,
    });
  }
  /** 그림을 블록 안의 객체로 */
  private entities(c: Chart, owner: string): Entity[] {
    const { k, st } = this.s;
    return figEntities(st.doc, c.items, k, INKS, owner, () => st.session.newHandle());
  }

  // --- 평면의 글 --------------------------------------------------------------------------

  /** 맨홀의 번호 · 구간의 글 · 화살표가 놓일 자리(m). 글은 지금 UCS의 가로에 맞춰 선다 */
  private seats(o: Own): { kind: NoteMark['kind']; id: string; i: number; text: string; at: Vec2; turn: number; tip?: Vec2 }[] {
    const h = this.tall(o);
    const { angle } = currentUcs(this.s.st);
    const out: ReturnType<SewerDraw['seats']> = [];
    const at = o.nodes.map((): number[] => []);
    for (const x of o.net.spans) {
      const dir = (p: Vec2, q: Vec2): number => Math.atan2(q.y - p.y, q.x - p.x);
      at[x.a]!.push(dir(x.pts[0]!, x.pts[1]!));
      at[x.b]!.push(dir(x.pts.at(-1)!, x.pts.at(-2)!));
    }
    o.nodes.forEach((n, i) => {
      // 관이 없는 가장 넓은 쪽에
      const turns = at[i]!.sort((a, b) => a - b);
      const gaps = turns.map((t, j) => ({ t, w: (turns[j + 1] ?? turns[0]! + 2 * Math.PI) - t }));
      const wide = gaps.reduce((m, g) => (g.w > m.w + 1e-6 ? g : m), gaps[0] ?? { t: 0, w: Math.PI / 2 });
      const dir = wide.t + wide.w / 2;
      const long = 0.85 * h * n.v.name.length;
      const off = o.opts.size / 2 + 0.5 * h + Math.abs(Math.cos(dir - angle)) * (long / 2) + Math.abs(Math.sin(dir - angle)) * (h / 2);
      out.push({ kind: 'name', id: n.v.id, i, text: n.v.name, at: { x: n.p.x + Math.cos(dir) * off, y: n.p.y + Math.sin(dir) * off }, turn: angle });
      const leg = o.levels.legs.get(i);
      if (!leg) return;
      const { span } = leg;
      const [p, q] = [pointAt(span, span.long / 2 - 0.005 * span.long), pointAt(span, span.long / 2 + 0.005 * span.long)];
      const m = pointAt(span, span.long / 2);
      const flow = Math.atan2(q.y - p.y, q.x - p.x);
      const turn = upright(flow, angle);
      const side = (d: number): Vec2 => ({ x: m.x - Math.sin(turn) * d, y: m.y + Math.cos(turn) * d });
      out.push({ kind: 'pipe', id: n.v.id, i, text: spanText(leg.pipe.d, span.long, leg.slope ?? leg.pipe.slope ?? o.opts.slope, o.opts.unit), at: side(1.1 * h), turn });
      const l = Math.min(5 * h, 0.6 * span.long);
      const c = side(-1.1 * h);
      out.push({ kind: 'flow', id: n.v.id, i, text: '', at: { x: c.x - (Math.cos(flow) * l) / 2, y: c.y - (Math.sin(flow) * l) / 2 }, turn: flow, tip: { x: c.x + (Math.cos(flow) * l) / 2, y: c.y + (Math.sin(flow) * l) / 2 } });
    });
    return out;
  }
  /** 동그라미들이 함께 움직였으면 그 움직임: 글이 제자리에 있는지는 그만큼을 빼고 본다 */
  private carried(o: Own): (p: Vec2) => { p: Vec2; turn: number } {
    const own = o.nodes.flatMap((n) => (n.e && n.m ? [{ a: n.m.at, b: { x: n.e.center.x, y: n.e.center.y } }] : []));
    const still = (p: Vec2): { p: Vec2; turn: number } => ({ p, turn: 0 });
    const tol = 0.001 / this.s.k;
    if (own.length < 2 || own.filter((x) => far(x.a, x.b) <= tol).length * 2 >= own.length) return still;
    for (const one of own.slice(0, 4)) {
      const two = own.reduce((m, x) => (far(x.a, one.a) > far(m.a, one.a) ? x : m));
      const turn = Math.atan2(two.b.y - one.b.y, two.b.x - one.b.x) - Math.atan2(two.a.y - one.a.y, two.a.x - one.a.x);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const to = (p: Vec2): Vec2 => ({ x: one.b.x + (p.x - one.a.x) * c - (p.y - one.a.y) * s, y: one.b.y + (p.x - one.a.x) * s + (p.y - one.a.y) * c });
      if (own.filter((x) => far(to(x.a), x.b) <= 2 * tol).length * 2 > own.length) return (p) => ({ p: to(p), turn });
    }
    return still;
  }

  // --- 견주어 바꿀 것 ----------------------------------------------------------------------

  private markOf(o: Own, i: number, net: string): HoleMark {
    const n = o.nodes[i]!;
    const next = o.flow?.out.get(i);
    return { ...n.v, net, at: this.s.away(n.p), to: next ? o.nodes[next.b]!.v.id : '', ground: n.z, read: n.v.ground === null && n.z !== null, opts: o.opts };
  }
  /** 도면의 것과 견주어 바꿀 일들. 비면 맞는 것이다 */
  plan(o: Own, word: Word, net = o.id, { force = false, back = false, ops: first = [] }: Extra = {}): Planned {
    const { s } = this;
    const { app, st, k } = s;
    const { doc, session } = st;
    const kept: Kept = { hand: 0, gone: 0, locked: 0, lost: 0 };
    const [edits, adds, gone]: [EditOp[], EditOp[], Entity[]] = [[], [], []];
    const model = doc.blocks.get(MODEL_SPACE)!;
    let sheets = 0;
    const layers = new Map<LayerKey, string>();
    const layer = (key: LayerKey): string => {
      let name = layers.get(key);
      if (name !== undefined) return name;
      const own = uiText(LAYERS[key][0]);
      const had = doc.layers.get(tableKey(own));
      layers.set(key, (name = had?.name ?? own));
      if (!had) edits.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci: LAYERS[key][1] }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      return name;
    };
    const locked = (e: Entity): boolean => !!doc.layers.get(tableKey(e.layer))?.locked;
    const change = (before: Entity, after: Entity): void => void (locked(before) ? kept.locked++ : edits.push({ kind: 'modify', block: MODEL_SPACE, before, after }));
    const add = (key: LayerKey, e: object, mark: XData): void => void adds.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), handle: session.newHandle(), layer: layer(key), ...(model.recordHandle ? { owner: model.recordHandle } : {}), ...e, xdata: [mark] } as Entity });
    const drop = (e: Entity): void => void (locked(e) ? kept.locked++ : gone.push(e));

    // 맨홀
    const stray = new Set(back ? [] : o.strayed.map((x) => x.i));
    o.nodes.forEach((n, i) => {
      const mark = holeMark(this.markOf(o, i, net));
      const [at, radius] = [s.away(n.p), o.opts.size / 2 / k];
      const { e } = n;
      if (!e) return add('hole', { type: 'CIRCLE', center: { ...at, z: 0 }, radius }, mark);
      const put = stray.has(i) ? { x: e.center.x, y: e.center.y } : at;
      if (close(e.center.x, put.x) && close(e.center.y, put.y) && close(e.radius, radius) && sameMark(markOn(e), mark)) return;
      change(e, withMark({ ...e, center: { ...put, z: e.center.z }, radius } as CircleEntity, mark));
    });
    for (const e of o.lost) drop(e);

    // 번호 · 글 · 화살표
    const notes = s.notes(o);
    const carried = this.carried(o);
    const h = this.tall(o) / k;
    const permil = permilOf(doc);
    const style = textStyleOf(doc);
    const left = new Set(notes.filter((x) => x.n.kind !== 'chart'));
    const byId = new Map<string, (typeof notes)[number][]>();
    for (const x of left) ((k) => ((l) => (l ? void l.push(x) : void byId.set(k, [x])))(byId.get(k)))(`${x.n.kind} ${x.n.id}`);
    for (const x of this.seats(o)) {
      const had = byId.get(`${x.kind} ${x.id}`) ?? [];
      const node = o.nodes[x.i]!;
      const auto = s.away(x.at);
      const text = permil(x.text);
      const mark = (to: string): XData => noteMark({ net, kind: x.kind, id: x.id, text: to, at: auto, turn: x.turn });
      const arrow = (d: Vec2, turn: number): object => {
        const [a, b] = [auto, s.away(x.tip!)];
        const l = far(a, b);
        const head = Math.min(1.6 * h, 0.5 * l);
        const [c, z] = [Math.cos(turn), Math.sin(turn)];
        const on = (q: Vec2): Vec2 => ({ x: a.x + d.x + (q.x - a.x) * c - (q.y - a.y) * z, y: a.y + d.y + (q.x - a.x) * z + (q.y - a.y) * c });
        const neck = { x: b.x - ((b.x - a.x) * head) / l, y: b.y - ((b.y - a.y) * head) / l };
        return packLw([a, neck, b].map((q, i) => ({ ...on(q), bulge: 0, startWidth: i === 1 ? 0.6 * head : 0, endWidth: 0 })));
      };
      if (!had.length) {
        // 전에 그렸던 것인데 없으면 사람이 지운 것이다
        if (node.m && node.e && !force && (x.kind === 'name' || node.m.to)) {
          kept.gone++;
          continue;
        }
        if (x.kind === 'name') add('text', { type: 'TEXT', text, insert: { ...auto, z: 0 }, alignPoint: { ...auto, z: 0 }, halign: 1, valign: 2, height: h, rotation: x.turn, widthFactor: 1, oblique: 0, style, generation: 0 }, mark(text));
        else if (x.kind === 'pipe') add('text', { type: 'MTEXT', insert: { ...auto, z: 0 }, height: h, width: 0, attachment: 5, drawingDirection: 1, text, style, rotation: x.turn, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 }, mark(text));
        else add('text', { type: 'LWPOLYLINE', ...arrow({ x: 0, y: 0 }, 0), closed: false, plinegen: false, constantWidth: 0, elevation: 0 }, mark(''));
        continue;
      }
      for (const y of had) {
        left.delete(y);
        const { e, n } = y;
        const was = carried(n.at);
        const now = e.type === 'TEXT' ? (e.alignPoint ?? e.insert) : e.type === 'MTEXT' ? e.insert : e.type === 'LWPOLYLINE' ? { x: e.verts[0]!, y: e.verts[1]! } : null;
        if (!now) continue;
        const turnNow = e.type === 'TEXT' || e.type === 'MTEXT' ? e.rotation : ((v) => Math.atan2(v[4]! - v[1]!, v[3]! - v[0]!))((e as LwPolylineEntity).verts);
        // 사람이 비켜 놓은 만큼은 남긴다
        const by = { x: now.x - was.p.x, y: now.y - was.p.y };
        const d = !force && Math.hypot(by.x, by.y) > 0.001 / k ? by : { x: 0, y: 0 };
        const spun = Math.atan2(Math.sin(turnNow - n.turn - was.turn), Math.cos(turnNow - n.turn - was.turn));
        // 돌려 놓인 글이 거꾸로 서지 않게 뒤집은 것은 사람이 돌린 것이 아니다
        const turn = !force && Math.abs(Math.sin(spun)) > 1e-5 ? spun : 0;
        const to = { x: auto.x + d.x, y: auto.y + d.y, z: 0 };
        if (e.type === 'TEXT' || e.type === 'MTEXT') {
          const hand = !force && e.text !== n.text;
          if (hand) kept.hand++;
          const next = hand ? e.text : text;
          const own = mark(hand ? n.text : text);
          const angle = x.turn + turn;
          if (close(now.x, to.x) && close(now.y, to.y) && Math.abs(Math.sin(turnNow - angle)) < 1e-9 && Math.cos(turnNow - angle) > 0 && close(e.height, h) && e.text === next && sameMark(markOn(e), own)) continue;
          change(e, withMark({ ...e, text: next, height: h, rotation: angle, insert: { ...to, z: e.insert.z }, ...(e.type === 'TEXT' ? { alignPoint: { ...to, z: e.insert.z }, halign: 1, valign: 2 } : {}) } as TextEntity | MTextEntity, own));
        } else if (e.type === 'LWPOLYLINE') {
          const next = arrow(d, turn) as Pick<LwPolylineEntity, 'verts' | 'widths'>;
          if (e.verts.length === next.verts.length && next.verts.every((v, i) => close(v, e.verts[i]!)) && (next.widths ?? []).every((v: number, i: number) => close(v, e.widths?.[i] ?? 0)) && sameMark(markOn(e), mark(''))) continue;
          change(e, withMark({ ...e, ...next } as LwPolylineEntity, mark('')));
        }
      }
    }
    // 없어진 맨홀과 구간의 것
    for (const { e } of left) drop(e);

    // 종단도: 블록 하나를 여러 번 넣었으면 한 번만 고친다
    const made = new Map<string, string | null>();
    for (const { e, n } of notes) {
      if (n.kind !== 'chart' || e.type !== 'INSERT') continue;
      const line = o.flow?.lines.find((l) => o.nodes[l[0]!]!.v.id === n.id);
      if (!line) {
        kept.lost++;
        continue;
      }
      if (locked(e)) {
        kept.locked++;
        continue;
      }
      const key = tableKey(e.block);
      let sum = made.get(key);
      if (sum === undefined) {
        const def = doc.blocks.get(key);
        if (!def || (!force && !sameFig(figSum(def.entities), n.text))) made.set(key, (sum = null));
        else {
          const list = this.entities(this.chart(o, line, word), def.recordHandle);
          sum = figSum(list);
          if (sameFig(sum, n.text) && sameFig(sum, figSum(def.entities)) && sameInk(list, def.entities)) sum = n.text;
          else (edits.push({ kind: 'blockDef', key, before: def, after: { ...def, entities: list } }), sheets++);
          made.set(key, sum);
        }
      }
      if (sum === null) {
        kept.hand++;
        continue;
      }
      const mark = noteMark({ ...n, net, text: sum });
      if (!sameMark(markOn(e), mark)) change(e, withMark(e, mark));
    }

    // 표
    for (const { e, space, kind } of this.tables(o)) {
      const rows = this.rowsOf(o, kind, word);
      const t = placedTable(doc, e.handle);
      const remark = netIdOf(e) !== net;
      if (!tableDiffers(doc, t, () => rows)) {
        if (remark) edits.push({ kind: 'modify', block: space, before: e, after: withMark(e, plainMark(net, kind)) });
        continue;
      }
      const own = t ? refitOps(app, st, t, rows) : [];
      if (!own.length) kept.locked++;
      else (edits.push(...own.map((x): EditOp => (remark && x.kind === 'modify' && x.after.handle === e.handle ? { ...x, after: withMark(x.after, plainMark(net, kind)) } : x))), sheets++);
    }
    // 베낀 관로는 제 이름표를 갖는다
    if (net !== o.id) for (const e of o.ways) if (netIdOf(e) !== net && !first.some((x) => x.kind === 'modify' && x.before.handle === e.handle)) change(e, withMark(e, plainMark(net, 'way')));

    const at = new Map(gone.length ? model.entities.map((e, i) => [e.handle, i]) : []);
    const removes = gone.map((e): EditOp => ({ kind: 'remove', block: MODEL_SPACE, entity: e, index: at.get(e.handle)! })).sort((a, b) => (b as { index: number }).index - (a as { index: number }).index);
    const ops = [...first, ...edits, ...removes, ...adds];
    return { ops: withApp(doc, session, SEWER_APP, ops), kept, sheets };
  }
  private rowsOf = (o: Own, kind: 'holes' | 'pipes', word: Word): string[][] => (kind === 'holes' ? this.s.holeRows(o, word) : this.s.pipeRows(o, word));
  /** 이 관로의 표들. 베낀 관로는 제 표가 없다 */
  tables(o: Own): { e: Entity; space: string; kind: 'holes' | 'pipes' }[] {
    if (o.copy) return [];
    return [...this.s.st.doc.blocks].flatMap(([space, b]) => (/^\*(MODEL|PAPER)_SPACE/i.test(space) ? b.entities.flatMap((e) => ((kind) => ((kind === 'holes' || kind === 'pipes') && netIdOf(e) === o.id ? [{ e, space, kind }] : []))(e.xdata ? kindOf(e) : null)) : []));
  }

  // --- 도면에 -----------------------------------------------------------------------------

  /** 바꿀 것을 한 번에 도면에. 우리가 넣은 것은 땅을 바꾸지 않으니 지반을 다시 읽지 않게 한다 */
  private commit(net: string, p: Planned, ctx: Pick<CommandContext, 'group'>): Planned {
    const { app, st } = this.s;
    if (!p.ops.length) return p;
    const land = knownTerrain(st) ? terrainOf(app, st) : null;
    st.session.commit({ label: 'SEWER', ops: p.ops, group: ctx.group });
    land?.settle();
    this.s.id = net;
    this.s.load();
    return p;
  }
  /** 고친 값으로 모두 다시. null이면 그만두었거나 고칠 수 없다 */
  async apply(o: Own, ctx: CommandContext, more: Extra = {}): Promise<Planned | null> {
    const { app, st } = this.s;
    const word = await this.words();
    // 그만두었으면 칸에서 고친 값은 버리고 도면의 것으로 되돌린다
    if (app.active !== st || ctx.signal?.aborted) return (this.s.load(), null);
    // 말을 정하는 사이 도면이 바뀌었으면 앞에서 읽은 객체는 옛것이다
    if (this.s.late) return (this.s.load(), null);
    this.s.finish(o);
    const net = o.copy ? newUid() : o.id;
    return this.commit(net, this.plan(o, word, net, more), ctx);
  }
  /** 값을 그대로 두고 선이나 나가는 끝만 바꾼 관로 */
  private again(o: Own, ways: Entity[], outlet: number, move?: { i: number; to: Vec2 }): Own | null {
    const { s } = this;
    const holes = o.nodes.map((n, i) => ({ e: n.e, m: { ...this.markOf(o, i, o.id), ground: n.v.ground, read: false, to: i === outlet ? '' : '-' }, c: move?.i === i ? move.to : s.away(n.p) }));
    const next = s.assemble(o.id, ways, holes)[0];
    if (!next) return null;
    // 도면에 있던 것을 기억한다: 새로 넣을 것과 사람이 지운 것을 가른다
    for (const n of next.nodes) ((was) => was && Object.assign(n, { m: was.m, fresh: was.fresh }))(o.nodes.find((x) => x.v.id === n.v.id));
    next.copy = o.copy;
    // 합쳐져 없어진 맨홀의 동그라미는 지운다
    next.lost = [...o.lost, ...o.nodes.flatMap((n) => (n.e && !next.nodes.some((x) => x.e === n.e) ? [n.e] : []))];
    return next;
  }

  /** 고른 선들을 새 관로로. at = 물이 나가는 끝(도면 좌표) */
  async create(handles: readonly string[], at: Vec2, ctx: CommandContext): Promise<{ own: Own | null; why?: 'locked' | 'lines' | 'loop' }> {
    const { s } = this;
    const { app, st } = s;
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted) return { own: null };
    const ways = this.lines(handles);
    if (!ways.length) return { own: null, why: 'lines' };
    if (unlockedOnly(app, ways.map((e) => e.handle)).length < ways.length) return { own: null, why: 'locked' };
    const net = newUid();
    const nodes = ways.flatMap((e) => ((w) => (w ? w.stops.map((i) => w.pts[i]!) : []))(s.wayOf(e)));
    const p = s.home(at);
    const end = nodes.reduce((m, q) => (far(q, p) < far(m, p) ? q : m), nodes[0]!);
    const from = s.own[0]?.opts;
    const o = s.assemble(net, ways, [{ e: null, m: { net, id: '', name: '', at: s.away(end), to: '', read: false, opts: { ...FIRST_OPTS, ...from }, ...FIRST_PIPE, ground: null, drop: null }, c: s.away(end) }])[0];
    if (!o) return { own: null, why: 'lines' };
    if (!o.flow) return { own: o, why: 'loop' };
    const tags = ways.map((e): EditOp => ({ kind: 'modify', block: MODEL_SPACE, before: e, after: withMark(e, plainMark(net, 'way')) }));
    this.commit(net, this.plan(o, word, net, { ops: tags }), ctx);
    return { own: s.mine };
  }
  /** 관로로 쓸 수 있는 선들 */
  lines(handles: readonly string[]): Entity[] {
    const { s } = this;
    const model = new Set(s.st.doc.blocks.get(MODEL_SPACE)!.entities);
    return handles.flatMap((h) => ((e) => (e && !isSewerMark(e) && model.has(e) && ['LINE', 'LWPOLYLINE', 'POLYLINE', 'ARC', 'ELLIPSE', 'SPLINE'].includes(e.type) && s.wayOf(e) ? [e] : []))(s.st.doc.entityIndex.get(h)));
  }
  /** 이 관로에 선을 더한다 */
  async extend(o: Own, handles: readonly string[], ctx: CommandContext): Promise<{ done: Planned | null; why?: 'locked' | 'lines' | 'loop' }> {
    const ways = this.lines(handles);
    if (!ways.length) return { done: null, why: 'lines' };
    if (unlockedOnly(this.s.app, ways.map((e) => e.handle)).length < ways.length) return { done: null, why: 'locked' };
    const next = o.flow && this.again(o, [...o.ways, ...ways], o.flow.outlet);
    if (!next?.flow) return { done: null, why: 'loop' };
    return { done: await this.apply(next, ctx, { ops: ways.map((e): EditOp => ({ kind: 'modify', block: MODEL_SPACE, before: e, after: withMark(e, plainMark(o.id, 'way')) })) }) };
  }
  /** 물이 나가는 끝을 바꾼다: 흐르는 쪽이 뒤집힌 구간의 값은 그 구간을 따라간다 */
  async outlet(o: Own, i: number, ctx: CommandContext): Promise<Planned | null> {
    if (o.flow) {
      const was = new Map(o.nodes.map((n) => [n, { ...n.v }]));
      const line = [i];
      for (let x = o.flow.out.get(i); x; x = o.flow.out.get(x.b)) line.push(x.b);
      const { ...bare } = FIRST_PIPE;
      line.forEach((n, j) => ((v) => Object.assign(o.nodes[n]!.v, v ? { d: v.d, t: v.t, slope: v.slope, up: v.down, down: v.up } : bare))(j ? was.get(o.nodes[line[j - 1]!]!) : null));
    }
    const next = this.again(o, o.ways, i);
    return next && this.apply(next, ctx);
  }
  /**
   * 맨홀을 옮긴다: 거기에 닿은 선의 끝과 꼭짓점이 함께 간다. 옮기면 기우는 토막의 가운데에 닿아 있던 갈래의 맨홀에는 먼저 꼭짓점을 넣는다: 넣지 않으면 갈래가 떨어진다
   * 굽은 선의 끝처럼 옮길 수 없으면 'bent'
   */
  async move(o: Own, i: number, to: Vec2, ctx: CommandContext): Promise<Planned | 'bent' | 'locked' | null> {
    const { s } = this;
    const { st, app } = s;
    if (!o.flow) return null;
    const { p } = o.nodes[i]!;
    const ops: EditOp[] = [];
    const ways: Entity[] = [];
    const tol = 1.5 * JOIN;
    const touched: string[] = [];
    for (const e of o.ways) {
      const chain = e.type === 'LINE' ? [e.start, e.end].map((q) => ({ x: q.x, y: q.y, bulge: 0, startWidth: 0, endWidth: 0 })) : e.type === 'LWPOLYLINE' && !(e.extrusion && e.extrusion.z < 0.999) ? lwVertices(e) : null;
      const flat = s.wayOf(e)!.pts;
      const near = (q: Vec2, l: readonly Vec2[]): boolean => l.some((c, j) => j > 0 && toSeg(q, l[j - 1]!, c).d <= tol);
      if (!chain) {
        if (near(p, flat)) return 'bent';
        ways.push(e);
        continue;
      }
      const at = chain.map((v) => s.home(v));
      const shut = e.type === 'LWPOLYLINE' && e.closed;
      const next: typeof chain = [];
      let changed = false;
      for (const [j, v] of chain.entries()) {
        next.push(v);
        const q = at[j + 1] ?? (shut ? at[0] : undefined);
        if (!q) continue;
        const own = at[j]!;
        const ends = far(own, p) <= tol || far(q, p) <= tol;
        if (v.bulge) {
          // 굽은 토막은 가운데를 나누지 못한다
          const bow = flattened(v, chain[j + 1] ?? chain[0]!).map((c) => s.home(c));
          if (o.nodes.some((n) => (ends || n.p === p) && far(n.p, own) > tol && far(n.p, q) > tol && near(n.p, bow))) return 'bent';
          continue;
        }
        if (!ends && toSeg(p, own, q).d > tol) continue;
        const inside = o.nodes.flatMap((n) => ((g) => (g.d <= tol && far(n.p, own) > tol && far(n.p, q) > tol ? [{ n, t: g.t }] : []))(toSeg(n.p, own, q))).sort((x, y) => x.t - y.t);
        for (const { n } of inside) (next.push({ ...v, ...s.away(n.p), bulge: 0 }), (changed = true));
      }
      const moved = next.map((v) => (far(s.home(v), p) <= tol ? ((changed = true), { ...v, x: to.x, y: to.y }) : v));
      if (!changed) {
        ways.push(e);
        continue;
      }
      touched.push(e.handle);
      const clean = (x: Entity): Entity => withMark(x, markOn(e) ?? plainMark(o.id, 'way'));
      const after = e.type === 'LINE' ? moved.slice(1).map((v, j): Entity => ({ ...e, start: { x: moved[j]!.x, y: moved[j]!.y, z: e.start.z }, end: { x: v.x, y: v.y, z: e.end.z }, ...(j ? { handle: st.session.newHandle() } : {}) }) as LineEntity) : [{ ...e, ...packLw(moved) } as LwPolylineEntity];
      ways.push(...after);
      ops.push({ kind: 'modify', block: MODEL_SPACE, before: e, after: clean(after[0]!) }, ...after.slice(1).map((x): EditOp => ({ kind: 'add', block: MODEL_SPACE, entity: clean(x) })));
    }
    if (unlockedOnly(app, touched).length < touched.length) return 'locked';
    const next = this.again(o, ways, o.flow.outlet, { i, to });
    if (!next?.flow) return null;
    return this.apply(next, ctx, { ops, back: true });
  }
  /**
   * 구간을 gap(m)보다 길지 않게 나누는 자리(813차): 위에서 잰 거리. even이면 고르게, 아니면 위에서부터 gap마다
   * 가로지르는 데에 맨홀을 놓으면 두 관이 이어진다: 고르게면 하나 더 나누고, 간격마다면 위로 조금 비킨다
   */
  stations(leg: Leg, gap: number, even: boolean): number[] {
    const { long } = leg.span;
    const met = this.s.crossed.flatMap((x) => (x.over === leg || x.under === leg ? [x.at] : []));
    const clear = (d: number): boolean => met.every((q) => far(pointAt(leg.span, d), q) > 4 * JOIN);
    const least = Math.ceil(long / gap - 1e-6);
    if (!(gap > 0) || least < 2) return [];
    for (let n = least; even && n < least + 9; n++) {
      const at = Array.from({ length: n - 1 }, (_, i) => (long * (i + 1)) / n);
      if (at.every(clear)) return at;
    }
    const out: number[] = [];
    for (let d = gap; d < long - 4 * JOIN; d = out.at(-1)! + gap) {
      while (!clear(d)) d -= JOIN;
      out.push(d);
    }
    return out;
  }
  /**
   * 긴 구간에 간격마다 맨홀을 넣는다: 도면의 선에 꼭짓점을 더하고(선은 나누고) 새 맨홀은 그 구간의 관을 이어받는다
   * 아래 바닥을 사람이 정한 구간은 기울기가 그대로이게 사이의 단차를 0으로 두고, 정한 바닥은 맨 아래 토막으로 옮긴다
   */
  async divide(o: Own, legs: readonly Leg[], gap: number, how: { even: boolean; rename: boolean }, ctx: CommandContext): Promise<{ done: Planned | null; n: number; fixed: number } | 'locked'> {
    const { s } = this;
    const { st, app } = s;
    if (!o.flow) return { done: null, n: 0, fixed: 0 };
    const cuts = new Map<string, Vec2[]>();
    const pinned: { from: string; end: string; down: number }[] = [];
    let [n, fixed] = [0, 0];
    for (const leg of legs) {
      const at = this.stations(leg, gap, how.even);
      if (!at.length) continue;
      const e = o.ways.find((x) => x.handle === leg.span.way);
      if (e?.type !== 'LINE' && !(e?.type === 'LWPOLYLINE' && !(e.extrusion && e.extrusion.z < 0.999))) {
        fixed++;
        continue;
      }
      n += at.length;
      cuts.set(e.handle, [...(cuts.get(e.handle) ?? []), ...at.map((d) => pointAt(leg.span, d))]);
      const { v } = o.nodes[leg.span.a]!;
      if (v.down === null) continue;
      pinned.push({ from: v.id, end: o.nodes[leg.span.b]!.v.id, down: v.down });
      v.down = null;
    }
    if (!n) return { done: null, n, fixed };
    if (unlockedOnly(app, [...cuts.keys()]).length < cuts.size) return (s.load(), 'locked');
    const ops: EditOp[] = [];
    const ways = o.ways.flatMap((e): Entity[] => {
      const pts = cuts.get(e.handle);
      if (!pts) return [e];
      const mark = (x: Entity): Entity => withMark(x, markOn(e) ?? plainMark(o.id, 'way'));
      let after: Entity[];
      if (e.type === 'LINE') {
        const [a, b] = [e.start, e.end];
        const l = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        const ts = pts.map((p) => ((q) => ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / l)(s.away(p))).sort((x, y) => x - y);
        const on = [0, ...ts, 1].map((t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }));
        after = on.slice(1).map((q, j) => mark({ ...e, start: j ? on[j]! : a, end: j === ts.length ? b : q, ...(j ? { handle: st.session.newHandle() } : {}) } as LineEntity));
      } else after = [mark({ ...e, ...packLw(withPoints(lwVertices(e as LwPolylineEntity), (e as LwPolylineEntity).closed, pts.map(s.away))) } as LwPolylineEntity)];
      ops.push({ kind: 'modify', block: MODEL_SPACE, before: e, after: after[0]! }, ...after.slice(1).map((x): EditOp => ({ kind: 'add', block: MODEL_SPACE, entity: x })));
      return after;
    });
    const next = this.again(o, ways, o.flow.outlet);
    if (!next?.flow) return { done: null, n: 0, fixed };
    const { flow, nodes } = next;
    // 나뉜 구간의 토막들: 맨 아래에서 거슬러 앞의 맨홀까지
    const upTo = (first: number): number[] => {
      const run = [first];
      while (nodes[run.at(-1)!]!.fresh) run.push(flow.into.get(run.at(-1)!)![0]!.a);
      return run;
    };
    const runs = pinned.map(({ from, end, down }) => {
      const to = nodes.findIndex((x) => x.v.id === end);
      // 두 갈래가 한 맨홀로 들어올 수 있다
      const run = flow.into.get(to)!.map((x) => upTo(x.a)).find((r) => nodes[r.at(-1)!]!.v.id === from)!;
      for (const i of run) if (nodes[i]!.fresh) nodes[i]!.v.drop = 0;
      nodes[run[0]!]!.v.down = down;
      return { run, down };
    });
    // 위에 맨홀이 늘어 처음 바닥이 낮아졌을 수 있다: 다시 셈한 처음에서 정한 바닥까지 곧게
    if (runs.length) s.finish(next);
    for (const { run, down } of runs) {
      const { up } = next.levels.legs.get(run.at(-1)!)!;
      const slope = up === null ? null : (up - down) / run.reduce((l, i) => l + flow.out.get(i)!.long, 0);
      if (slope !== null) for (const i of run) nodes[i]!.v.slope = slope;
    }
    if (how.rename) {
      const names = new Map(next.nodes.map((x) => [x, /^(.*?)\d+$/.exec(x.v.name)?.[1]]));
      const head = names.get(next.nodes[next.flow.lines[0]![0]!]!) ?? 'MH-';
      const kept = new Set(next.nodes.flatMap((x) => (names.get(x) === head ? [] : [x.v.name])));
      let k = 1;
      for (const j of s.holes(next)) {
        const x = next.nodes[j]!;
        if (names.get(x) !== head) continue;
        while (kept.has(`${head}${k}`)) k++;
        x.v.name = `${head}${k++}`;
      }
    }
    return { done: await this.apply(next, ctx, { ops, back: true }), n, fixed };
  }
  /** 넣은 것을 모두 지우고 선은 남긴다 */
  release(o: Own, ctx: CommandContext): boolean {
    const { st, app } = this.s;
    const model = st.doc.blocks.get(MODEL_SPACE)!;
    const drawn = [...o.nodes.flatMap((n) => n.e ?? []), ...o.lost, ...this.s.notes(o).map((x) => x.e)];
    const tables = this.tables(o);
    const all = [...drawn, ...o.ways, ...tables.map((t) => t.e)];
    if (unlockedOnly(app, all.map((e) => e.handle)).length < all.length) return false;
    const list = [...drawn.map((e) => ({ e, space: MODEL_SPACE as string })), ...tables].map(({ e, space }) => ({ e, space, index: (space === MODEL_SPACE ? model : st.doc.blocks.get(space)!).entities.indexOf(e) })).sort((a, b) => b.index - a.index);
    st.session.commit({ label: 'SEWER', ops: [...o.ways.map((e): EditOp => ({ kind: 'modify', block: MODEL_SPACE, before: e, after: withMark(e, null) })), ...list.map(({ e, space, index }): EditOp => ({ kind: 'remove', block: space, entity: e, index }))], group: ctx.group });
    this.s.id = null;
    this.s.load();
    return true;
  }

  /** 줄기의 종단도를 넣는다. at = 왼쪽 위 구석(도면 좌표). 여럿이면 아래로 */
  async insertCharts(o: Own, lines: readonly (readonly number[])[], at: Vec2, ctx: CommandContext): Promise<number> {
    const { s } = this;
    const { app, st, k } = s;
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted || s.late || !o.flow || !lines.length) return 0;
    const { doc, session } = st;
    const net = o.copy ? newUid() : o.id;
    const { angle } = currentUcs(st);
    const ops: EditOp[] = [];
    let y = 0;
    let n = 1;
    const free = (x: string): boolean => !doc.blocks.has(tableKey(x)) && !doc.blockRecords.has(tableKey(x));
    for (const line of lines) {
      const c = this.chart(o, line, word);
      while (!free(`SEWER_${n}_PROFILE`)) n++;
      const name = `SEWER_${n++}_PROFILE`;
      const recordHandle = session.newHandle();
      const list = this.entities(c, recordHandle);
      const p = { x: at.x + (y * Math.sin(angle)) / k, y: at.y - (y * Math.cos(angle)) / k };
      ops.push({ kind: 'blockRecord', key: tableKey(name), before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } } as EditOp, { kind: 'blockDef', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities: list, endHandle: session.newHandle() } as BlockDef });
      ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), type: 'INSERT', handle: session.newHandle(), layer: this.layerFor(ops, 'chart'), owner: doc.blocks.get(MODEL_SPACE)!.recordHandle, block: name, insert: { ...p, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: angle, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], xdata: [noteMark({ net, kind: 'chart', id: o.nodes[line[0]!]!.v.id, text: figSum(list), at: p, turn: angle })] } as InsertEntity });
      y += c.tall + 6 * this.tall(o);
    }
    // 다른 그림도 지금 것으로 맞춘다
    this.commit(net, this.plan(o, word, net, { ops }), ctx);
    return lines.length;
  }
  private layerFor(ops: EditOp[], key: LayerKey): string {
    const { doc, session } = this.s.st;
    const own = uiText(LAYERS[key][0]);
    const had = doc.layers.get(tableKey(own));
    if (!had && !ops.some((x) => x.kind === 'layer' && x.key === tableKey(own))) ops.unshift({ kind: 'layer', key: tableKey(own), before: null, after: { name: own, handle: session.newHandle(), flags: 0, color: { aci: LAYERS[key][1] }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
    return had?.name ?? own;
  }
  async insertTable(kind: 'holes' | 'pipes', ctx: CommandContext): Promise<boolean> {
    const { s } = this;
    const { app, st } = s;
    const word = await this.words();
    const o = s.mine;
    if (!o || o.copy) return false;
    const handle = await placeTable(app, st, ctx, 'SEWER', this.tall(o) / s.k, async () => (app.active === st && !ctx.signal?.aborted ? this.rowsOf(o, kind, word) : null), { xdata: [plainMark(o.id, kind)] });
    if (handle) s.load();
    return !!handle;
  }
  /** 도면의 것이 셈과 다른지: 선을 고쳤거나 지반이 바뀌었다 */
  async stale(o: Own): Promise<boolean> {
    return this.plan(o, await this.words()).ops.length > 0;
  }
}
/** 인쇄하기 전의 물음(804차 — drawnlate.ts) */
export async function lateSewer(app: App, st: DocState): Promise<LateThing[]> {
  const s = sewerOf(app, st);
  const draw = new SewerDraw(s);
  const out: LateThing[] = [];
  for (const o of s.own) {
    if (!o.flow || !(await draw.stale(o))) continue;
    out.push({ text: uiFill('도면과 다른 관로 {0}', s.titleOf(o)), fix: async (ctx) => ((x) => x && draw.apply(x, ctx))(s.own.find((x) => x.id === o.id)) });
  }
  return out;
}
/** 볼록 값이 있는 변을 편 점들: 1도마다 */
function flattened(a: Vec2 & { bulge: number }, b: Vec2): Vec2[] {
  const t = (1 - a.bulge * a.bulge) / (4 * a.bulge);
  const c = { x: (a.x + b.x) / 2 - (b.y - a.y) * t, y: (a.y + b.y) / 2 + (b.x - a.x) * t };
  const sweep = 4 * Math.atan(a.bulge);
  const n = Math.max(2, Math.ceil((Math.abs(sweep) * 180) / Math.PI));
  return Array.from({ length: n + 1 }, (_, i) => ((w) => ({ x: c.x + (a.x - c.x) * Math.cos(w) - (a.y - c.y) * Math.sin(w), y: c.y + (a.x - c.x) * Math.sin(w) + (a.y - c.y) * Math.cos(w) }))((sweep * i) / n));
}
type Knot = Vec2 & { bulge: number; startWidth: number; endWidth: number };
/** 폴리선에 꼭짓점을 더한다: 모양은 그대로다. 굽은 변은 같은 원의 두 호로 */
export function withPoints(chain: readonly Knot[], closed: boolean, pts: readonly Vec2[]): Knot[] {
  const sides = chain.flatMap((a, i) => ((b) => (b ? [{ a, b, cuts: [] as number[] }] : []))(chain[i + 1] ?? (closed ? chain[0] : undefined)));
  const circle = ({ a, b }: (typeof sides)[number]): Vec2 => ((t) => ({ x: (a.x + b.x) / 2 - (b.y - a.y) * t, y: (a.y + b.y) / 2 + (b.x - a.x) * t }))((1 - a.bulge * a.bulge) / (4 * a.bulge));
  for (const p of pts) {
    const best = sides.reduce<{ d: number; t: number; x: (typeof sides)[number] | null }>((m, x) => {
      let at = toSeg(p, x.a, x.b);
      if (x.a.bulge) {
        const c = circle(x);
        const sweep = 4 * Math.atan(x.a.bulge);
        const turn = Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(x.a.y - c.y, x.a.x - c.x);
        const t = (sweep > 0 ? ((turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : -((((-turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)))) / sweep;
        at = t <= 1 ? { d: Math.abs(far(p, c) - far(x.a, c)), t } : { d: Math.min(far(p, x.a), far(p, x.b)), t: 0 };
      }
      return at.d < m.d ? { ...at, x } : m;
    }, { d: Infinity, t: 0, x: null });
    if (best.t > 1e-9 && best.t < 1 - 1e-9) best.x!.cuts.push(best.t);
  }
  const out = sides.flatMap((x) => {
    const { a, b } = x;
    const ts = [0, ...x.cuts.sort((m, n) => m - n), 1];
    const c = a.bulge ? circle(x) : null;
    const sweep = 4 * Math.atan(a.bulge);
    const wide = (t: number): number => a.startWidth + (a.endWidth - a.startWidth) * t;
    return ts.slice(0, -1).map((t, i): Knot => ({
      ...a,
      ...(!i ? {} : c ? { x: c.x + (a.x - c.x) * Math.cos(sweep * t) - (a.y - c.y) * Math.sin(sweep * t), y: c.y + (a.x - c.x) * Math.sin(sweep * t) + (a.y - c.y) * Math.cos(sweep * t) } : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }),
      bulge: a.bulge ? Math.tan((sweep * (ts[i + 1]! - t)) / 4) : 0,
      startWidth: wide(t),
      endWidth: wide(ts[i + 1]!),
    }));
  });
  return closed ? out : [...out, chain.at(-1)!];
}
/** 칸에서 고친 값을 여러 구간에: 이 구간만 · 아래로 모두 · 모든 구간 */
export function spread(o: Own, i: number, scope: 'one' | 'down' | 'all', to: Partial<Values>): void {
  const list = [i];
  if (scope === 'all') for (const n of o.levels.legs.keys()) n !== i && list.push(n);
  if (scope === 'down') for (let x = o.flow?.out.get(i); x && o.levels.legs.has(x.b); x = o.flow?.out.get(x.b)) list.push(x.b);
  for (const n of list) Object.assign(o.nodes[n]!.v, to);
}
const WORDS = ['관로 종단도', '가로', '세로', '높이를 모름', '구간 거리(m)', '누가거리(m)', '지반고(m)', '관저고(m)', '토피(m)', '관경과 기울기', '맨홀의 표', '구간의 표', '맨홀', '들어오는 관저고(m)', '나가는 관저고(m)', '떨어지는 높이(m)', '깊이(m)', '관로 구간', '관경(mm)', '길이(m)', '관의 기울기', '위 관저고(m)', '아래 관저고(m)', '위 토피(m)', '아래 토피(m)', '가장 얕은 토피(m)', '평균 깊이(m)', '파는 흙(m\u00b3)', '합계'];
