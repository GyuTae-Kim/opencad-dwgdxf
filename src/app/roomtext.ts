/**
 * 닫힌 자리 안에 보이는 글자(777차 — 방마다의 면적표가 방의 이름을 찾는다): 맨 위의 문자와 여러 줄 문자, 블록 참조의 속성, 블록 · 겹친 블록 · 이은 외부 참조
 * 안의 문자다. 도면층 · 숨김 · 자르기로 보이지 않는 것은 화면처럼 뺀다. 깊이와 다중 삽입의 칸은 객체 스냅(snap-app.ts collectPieces)과 같다
 */
import { codePointsOf } from '../core/arrays';
import { type ExpandBudget, spendExpand } from '../core/limits';
import { type AttribEntity, type CadDocument, type Entity, type InsertEntity, tableKey } from '../core/model';
import { boxCorners, hasTextBox, textBox } from '../edit/express/textbox';
import type { Box } from '../edit/geom/math';
import { emptyBox, growBox } from '../edit/geom/math';
import { xclipShows } from '../edit/xclip';
import { type Mat, apply, applyDir, identity, withOcs } from '../geom/matrix';
import { decodePercent } from '../text/mtext';
import { plainText } from './inquiry';
import { type Cells, type Shows, type Step, bothShow, eachNear, latticeOf, showsAt } from './minsert';
import { type LayersNow, type Picker, seenLayer } from './pick';
import { attShown } from './snap';
import { seenOn } from './snap-app';
import { type Box3, type Look, type Sort, blockMatrix, boxed, grow, kidsNear, none } from './snap-block';
import type { Pt } from './view';

/** 도면에 놓인 글자 하나 */
export interface PlacedText {
  /** 서식을 걷은 줄들 */
  lines: string[];
  /** 글자 상자의 가운데와 네 구석 */
  c: Pt;
  corners: Pt[];
  /** 놓인 글자 높이 */
  h: number;
  /** 속성이면 그 태그 */
  tag: string;
  /** 맨 위 객체의 핸들 */
  top: string;
}

interface Found extends PlacedText {
  box: Box;
  shows?: Shows;
}
interface Bag {
  items: Found[];
  cells: Cells<Found>[];
}

/** 글자로 그리는 객체(여러 줄 속성은 그 안의 여러 줄 문자) */
const textOf = (e: Entity): Entity | null => (e as AttribEntity).mtext ?? (hasTextBox(e) ? e : null);
/** 속성이면 보이는 것인지. 블록 안의 속성 정의는 상수만 그린다 */
const shownText = (doc: CadDocument, e: Entity): boolean => (e.type !== 'ATTRIB' && e.type !== 'ATTDEF') || attShown(doc, e as AttribEntity);

const growText = (b: Box3, doc: CadDocument, e: Entity): void => {
  const t = textOf(e);
  const k = t && textBox(t, doc);
  if (k) for (const q of boxCorners(k)) grow(b, q.x, q.y, k.z);
};

/** 블록 안의 글자를 자리로 찾는 나무 */
const TEXTS: Sort = {
  box(e, doc) {
    const b = none();
    growText(b, doc, e);
    return boxed(b);
  },
  own(b, doc, e) {
    for (const a of e.attribs) growText(b, doc, a);
  },
  known: new WeakMap(),
};

interface Within {
  top: string;
  look: Look;
  layer: string;
  layers: LayersNow;
  budget: ExpandBudget;
  shows?: Shows;
}

function take(doc: CadDocument, e: Entity, m: Mat, w: Within, out: Bag): void {
  const t = shownText(doc, e) ? textOf(e) : null;
  const k = t && textBox(t, doc);
  if (!t || !k) return;
  const raw = (t as { text: string }).text;
  const lines = (t.type === 'MTEXT' ? plainText(raw) : codePointsOf(decodePercent(raw).filter((c) => c >= 0))).split('\n');
  const box = emptyBox();
  const corners = boxCorners(k).map((q) => apply(m, q.x, q.y, k.z));
  for (const q of corners) growBox(box, q.x, q.y);
  const up = applyDir(m, k.v.x, k.v.y, 0);
  out.items.push({ lines, c: apply(m, k.c.x, k.c.y, k.z), corners, h: k.height * Math.hypot(up.x, up.y), tag: (e as { tag?: string }).tag ?? '', top: w.top, box, ...(w.shows ? { shows: w.shows } : {}) });
}

function collect(doc: CadDocument, e: Entity, m: Mat | null, depth: number, w: Within, out: Bag): void {
  if (e.type !== 'INSERT') return take(doc, e, m ?? identity(), w, out);
  const om = withOcs(m ?? identity(), e.extrusion);
  const grid = latticeOf(e, om);
  const into: Bag = grid ? { items: [], cells: [] } : out;
  const { shows: outer, ...rest } = w;
  for (const a of e.attribs) if (seenLayer(a, w.layer, w.layers) !== null) take(doc, a, m ?? identity(), grid ? rest : w, into);
  const blk = depth < 3 ? doc.blocks.get(tableKey(e.block)) : undefined;
  if (blk) {
    const bm = blockMatrix(e, om, blk);
    const { ids, look } = kidsNear(doc, blk, bm, grid, w.look, w.budget.left, TEXTS);
    if (ids.length && spendExpand(w.budget, ids.length)) {
      const own = xclipShows(doc, e, m ?? undefined);
      const shows = grid ? (own ?? undefined) : bothShow(outer, own);
      for (const i of ids) {
        const c = blk.entities[i]!;
        const layer = seenLayer(c, w.layer, w.layers);
        if (layer !== null) collect(doc, c, bm, depth + 1, { ...rest, look, layer, ...(shows ? { shows } : {}) }, into);
      }
    }
  }
  if (grid) out.cells.push({ grid, items: into.items, inner: into.cells, ...(outer ? { shows: outer } : {}) });
}

/** 한 자리에서 모으는 블록 안 객체의 수(measurepick.ts와 같다) */
const TEXTS_MAX = 20_000;

/** 네모에 닿는 보이는 글자들 */
export function textsIn(doc: CadDocument, picker: Picker, r: Box): PlacedText[] {
  const p = { x: (r.minX + r.maxX) / 2, y: (r.minY + r.maxY) / 2 };
  const reach = Math.max(r.maxX - r.minX, r.maxY - r.minY) / 2;
  const rect = [r.minX, r.minY, r.maxX, r.maxY] as const;
  const look: Look = { at: [p], reach };
  const out: PlacedText[] = [];
  for (const top of picker.touching([rect])) {
    const e = picker.entity(top);
    if (!e || (e.type !== 'INSERT' && !hasTextBox(e))) continue;
    const bag: Bag = { items: [], cells: [] };
    const budget: ExpandBudget = { left: TEXTS_MAX, cut: false };
    // 맨 위의 속성 정의는 값이 아니라 태그를 그린다
    if (e.type !== 'ATTDEF') collect(doc, e, null, 0, { top, look, layer: tableKey(e.layer), layers: picker.layers, budget }, bag);
    if (e.type === 'INSERT') for (const x of picker.xrefs?.parts(top, rect) ?? []) collect(x.doc, x.e, x.m, 1, { top, look, layer: tableKey(x.e.layer), layers: x.layers, budget, shows: x.shows }, bag);
    const add = (f: Found, by: Step | null, shows: Shows | undefined): void => {
      const at = (q: Pt): Pt => (by ? { x: q.x + by.x, y: q.y + by.y } : { x: q.x, y: q.y });
      const c = at(f.c);
      if (c.x < r.minX || c.x > r.maxX || c.y < r.minY || c.y > r.maxY || !seenOn(shows ? { shows } : {}, c)) return;
      out.push({ lines: f.lines, c, corners: f.corners.map(at), h: f.h, tag: f.tag, top: f.top });
    };
    for (const f of bag.items) add(f, null, f.shows);
    eachNear(bag.cells, p, reach, (f) => ({ box: f.box }), (f, by, outer) => add(f, by, showsAt(f.shows, by, outer)));
  }
  return out;
}

/** 맨 위 객체가 놓인 자리: 옮겨졌는지 볼 때 쓴다 */
export function spotOf(doc: CadDocument, e: Entity): Pt | null {
  if (e.type !== 'INSERT') return textBox(e, doc)?.c ?? null;
  const { x, y, z } = (e as InsertEntity).insert;
  const p = apply(withOcs(identity(), e.extrusion), x, y, z);
  return { x: p.x, y: p.y };
}
