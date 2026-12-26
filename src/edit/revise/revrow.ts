/**
 * 개정 표에 줄 하나를 넣는다(806차). 자리는 revtable.ts가 찾고, 글을 고치는 것은 여러 도면을 고치는 셈(batch/apply.ts)과 같다. 정한 것이다
 *  - 빈 칸에는 이웃한 줄의 같은 칸에 적은 글을 베껴 그 줄로 옮긴 뒤 글만 바꾼다: 높이 · 스타일 · 맞춤 · 도면층이 이어진다. 첫 줄이면 머리글의 것으로 가운데에
 *  - 같은 번호의 줄이 이미 있으면 그 줄을 고친다. 두 번 돌려도 줄이 둘이 되지 않는다
 *  - 빈 줄이 없으면 표 객체는 줄을 더하고, 줄마다 놓은 블록은 하나 더 놓고, 그린 표는 그 너머가 비었을 때 칸을 그린다. 아니면 넣지 않고 말한다(고르면 가장 오래된 줄을 밀어낸다)
 */
import type { CadDocument, Entity, InsertEntity, LineEntity, MTextEntity, TextEntity } from '../../core/model';
import { entityDefaults, tableKey } from '../../core/model';
import type { CellEdit, DrawingChange } from '../batch/job';
import { placeKey } from '../batch/job';
import type { Rect, Seat } from '../batch/titleplane';
import { affApply } from '../geom/math';
import { entityBounds } from '../geom/query';
import { type EditOp, type EditSession, cloneEntity } from '../session';
import { isEditableTable } from '../table/entity';
import { numberContext } from '../field/evaluate';
import { rowMeasurer } from '../table/measure';
import { LOCK_CONTENT, cellLock, cellRect, fitRowHeights, getText, insertRows, setTexts } from '../table/model';
import { updateTableOps } from '../table/ops';
import { readTable } from '../table/read';
import { recalcTable } from '../table/recalc';
import type { TextEngine } from '../../text/layout';
import type { ReviseJob, RowFacts1 } from './job';
import { blank, dateLike, likeNo, nextNo, sameNo } from './number';
import { tableMatrix } from './regions';
import { COLS, type Col, type Line, type RevTable, filled, nextLine } from './revtable';

const LABEL = 'REVISIONSET';
export interface Written {
  facts: RowFacts1;
  /** 글 자리마다 넣을 값 */
  cells: CellEdit[];
  /** 바로 넣은 표 객체의 셀들 */
  done?: DrawingChange[];
}

/** 표에 적힌 마지막 번호. 없으면 빈 글 */
export function lastNo(t: RevTable): string {
  const at = nextLine(t);
  const on = t.lines.filter(filled);
  if (!on.length) return '';
  const near = 'i' in at ? [at.i - 1, at.i + 1].map((i) => t.lines[i]).find((l) => l && filled(l)) : at.dir > 0 ? on.at(-1) : on[0];
  return (near ?? on.at(-1)!).no?.value ?? '';
}

/** 줄을 넣는다. title = 표제란의 지금 개정 번호(표가 비었을 때 다음 번호를 안다) */
export function writeRow(doc: CadDocument, session: EditSession, t: RevTable, job: ReviseJob, title: string, text: TextEngine): Written {
  const w = placeRow(doc, session, t, job, title);
  if (!t.table || !w.cells.length) return w;
  // 표 객체의 빈 셀은 글 자리가 아니라 바로 넣는다
  const e = doc.entityIndex.get(t.table.handle);
  const rt = isEditableTable(e) ? readTable(e, doc) : null;
  if (!rt || !isEditableTable(e)) return { ...w, cells: [] };
  const list = w.cells.map(({ at, value }) => ((m) => ({ r: m[0]!, c: m[1]!, text: value }))(at.split(':')[1]!.split(',').map(Number)));
  if (!job.locked && list.some(({ r, c }) => cellLock(rt.data, r, c) & LOCK_CONTENT)) return { facts: { ...w.facts, why: 'locked' }, cells: [] };
  const data = fitRowHeights(recalcTable(setTexts(rt.data, list), numberContext(doc)), rt.style, rowMeasurer(text, doc));
  session.commit({ label: LABEL, ops: updateTableOps(doc, () => session.newHandle(), e, t.space, data, rt.style, rt.styleEntry?.handle).ops });
  const done = list.map(({ r, c, text: after }, i): DrawingChange => ({ kind: 'table', place: t.place, inBlock: false, cell: { r, c }, at: w.cells[i]!.at, before: getText(rt.data, r, c), after, n: 1 }));
  return { ...w, cells: [], done };
}
function placeRow(doc: CadDocument, session: EditSession, t: RevTable, job: ReviseJob, title: string): Written {
  const us = Number(doc.header.get('$MEASUREMENT') ?? 1) === 0;
  const last = lastNo(t) || title;
  const no = job.no.trim() ? likeNo(job.no, last) : (nextNo(last) ?? (blank(last) ? '1' : last));
  const date = dateLike(job.date, t.lines.flatMap((l) => (blank(l.date?.value) ? [] : [l.date!.value])), us);
  const values: Record<Col, string> = { no, date, text: job.text.trim(), by: job.by.trim() };
  const facts: RowFacts1 = { place: t.place, form: t.form, no, date, lost: COLS.filter((c) => values[c] && !t.cols.includes(c)) };
  const lockedLayer = (e: Entity | undefined): boolean => !job.locked && !!e && !!doc.layers.get(tableKey(e.layer))?.locked;
  if ([...t.own].some((h) => lockedLayer(doc.entityIndex.get(h)))) return { facts: { ...facts, why: 'locked' }, cells: [] };
  // 같은 번호의 줄: 넣은 번호가 있을 때만. 저절로 매긴 번호는 늘 다음 것이다
  const had = job.no.trim() ? t.lines.findIndex((l) => filled(l) && !!l.no && sameNo(l.no.value, no)) : -1;
  if (had >= 0) {
    Object.assign(facts, { no: t.lines[had]!.no!.value, how: 'same' });
    return { facts, cells: fill(doc, session, t, had, { ...values, no: '' }, facts) };
  }
  const to = nextLine(t);
  let i: number;
  if ('i' in to) i = to.i;
  else {
    const grown = grow(doc, session, t, to.dir);
    if (grown !== null) [i, facts.how] = [grown, 'grow'];
    else if (job.roll && t.lines.length > 1) {
      facts.how = 'roll';
      if (!values.text.trim() && t.lines[0]!.text) facts.bare = true;
      return { facts, cells: roll(doc, session, t, to.dir, values, facts) };
    } else return { facts: { ...facts, why: 'full' }, cells: [] };
  }
  if (!values.text.trim() && t.lines[i]!.text) facts.bare = true;
  // 번호를 미리 적어 둔 줄이면 그 번호다
  const own = t.lines[i]!.no?.value ?? '';
  if (!blank(own) && !job.no.trim()) [facts.no, values.no] = [own.trim(), ''];
  return { facts, cells: fill(doc, session, t, i, values, facts) };
}

/** i번째 줄의 칸에 값을 넣는다. 빈 값의 칸은 그대로 둔다. 새로 놓은 글은 바로 넣고, 고칠 글의 자리를 답한다 */
function fill(doc: CadDocument, session: EditSession, t: RevTable, i: number, values: Record<Col, string>, facts: RowFacts1): CellEdit[] {
  const line = t.lines[i]!;
  const out: CellEdit[] = [];
  const ops: EditOp[] = [];
  for (const c of COLS) {
    const [slot, value] = [line[c], values[c]];
    if (!slot || !value || slot.value.trim() === value) continue;
    if (slot.at) out.push({ at: slot.at, value });
    else if (slot.box) {
      // 그린 칸에 글이 여럿이면 첫 글에 다 적고 나머지를 비운다
      if (slot.seats?.length) for (const [k, s] of slot.seats.entries()) out.push({ at: s.w.at, value: k ? '' : value });
      else {
        const e = textFor(doc, session, t, i, c, slot.box, value);
        ops.push({ kind: 'add', block: t.space, entity: e });
        out.push({ at: placeKey(e.handle, {}), value });
      }
    }
    if (slot.box) facts.long ||= tooLong(doc, ops.at(-1), slot, value, c === 'text') || undefined;
  }
  if (ops.length) session.commit({ label: LABEL, ops });
  if (!facts.long) delete facts.long;
  return out;
}

const drawnWidth = (doc: CadDocument, e: TextEntity, text: string): number => ((b) => (b ? b.maxX - b.minX : 0))(entityBounds({ ...e, text, rotation: 0, halign: 0, valign: 0, insert: { x: 0, y: 0, z: 0 }, alignPoint: undefined, extrusion: undefined } as unknown as Entity, doc));
/** 글이 칸보다 긴지. 새로 놓은 한 줄 문자는 폭을 0.6까지 줄여 들인다 */
function tooLong(doc: CadDocument, op: EditOp | undefined, slot: { box?: Rect; seats?: Seat[] }, value: string, main: boolean): boolean {
  const [w, h] = [slot.box![2] - slot.box![0], slot.box![3] - slot.box![1]];
  const e = slot.seats?.[0]?.w.of ?? (op?.kind === 'add' ? op.entity : undefined);
  if (!e || !main) return false;
  if (e.type === 'MTEXT') return e.width > 0 ? false : [...value].length * 0.8 * e.height > w && h < 2.5 * e.height;
  if (e.type !== 'TEXT') return false;
  const wide = drawnWidth(doc, e, value);
  const room = w - 0.6 * e.height;
  if (wide <= room) return false;
  if (op?.kind === 'add' && op.entity === e) {
    const k = Math.max(0.6, room / wide);
    e.widthFactor = (e.widthFactor || 1) * k;
    return wide * k > room * 1.001;
  }
  return true;
}

/** 빈 칸에 놓을 글: 가까운 줄의 같은 칸의 것을 옮긴 것, 없으면 머리글의 것 */
function textFor(doc: CadDocument, session: EditSession, t: RevTable, i: number, c: Col, box: Rect, value: string): TextEntity | MTextEntity {
  const plane = t.plane!;
  const near = t.lines.map((l, k) => ({ l, d: Math.abs(k - i) })).filter(({ l, d }) => d && l[c]?.seats?.length === 1 && l[c]!.seats![0]!.w.of && !l[c]!.seats![0]!.w.attrib).sort((x, y) => x.d - y.d)[0]?.l[c];
  const seat = near?.seats?.[0] ?? t.heads![c]!;
  const { of, m, h, dir, top } = seat.w;
  const from = near?.box ?? box;
  const e = cloneEntity(of ?? ({ ...entityDefaults(), type: 'TEXT', insert: { x: 0, y: 0, z: 0 }, height: h, text: '', rotation: dir, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as unknown as TextEntity));
  const owner = doc.blocks.get(t.space)?.recordHandle;
  const host = doc.entityIndex.get(top);
  Object.assign(e, { handle: session.newHandle(), layer: seat.w.home && tableKey(e.layer) === '0' && host ? host.layer : e.layer, ...(owner ? { owner } : {}), xdata: undefined, reactors: undefined, xdict: undefined, raw: undefined });
  if (/^\*PAPER_SPACE/i.test(t.space)) (e as { paperSpace?: boolean }).paperSpace = true;
  const world = (p: { x: number; y: number; z?: number }): { x: number; y: number; z: number } => ({ ...(m ? affApply(m, p) : p), z: p.z ?? 0 });
  const place = (x: number, y: number): { x: number; y: number; z: number } => ({ ...plane.from(x, y), z: 0 });
  e.height = h;
  if (near) {
    // 칸의 왼쪽 아래에서 잰 자리가 같게
    const move = (p: { x: number; y: number; z?: number }): { x: number; y: number; z: number } => ((q) => place(q.x - from[0] + box[0], q.y - from[1] + box[1]))(plane.to(world(p).x, world(p).y));
    e.insert = move(e.insert);
    if (e.type === 'TEXT') {
      if (e.alignPoint) e.alignPoint = move(e.alignPoint);
      e.rotation = dir;
    } else if (seat.w.home) [e.rotation, (e as { direction?: unknown }).direction] = [dir, undefined];
    return e;
  }
  const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const left = c === 'text';
  if (e.type === 'TEXT') {
    const p = place(left ? box[0] + 0.5 * h : x, y);
    Object.assign(e, { rotation: dir, halign: left ? 0 : 1, valign: 2, insert: p, alignPoint: p, widthFactor: e.widthFactor || 1 });
  } else Object.assign(e, { insert: place(left ? box[0] + 0.5 * h : x, y), attachment: left ? 4 : 5, width: box[2] - box[0] - h, rotation: dir, direction: undefined, text: value });
  return e;
}

/** 줄을 하나 늘린다. 늘린 줄의 차례, 늘릴 수 없으면 null */
function grow(doc: CadDocument, session: EditSession, t: RevTable, dir: 1 | -1): number | null {
  const put = (line: Line): number => (dir > 0 ? t.lines.push(line) - 1 : (t.lines.unshift(line), 0));
  if (t.table) {
    const e = doc.entityIndex.get(t.table.handle);
    const rt = isEditableTable(e) ? readTable(e, doc) : null;
    if (!rt || !isEditableTable(e)) return null;
    const { rows } = t.table;
    // 머리글에서 멀어지는 쪽의 끝이나, 머리글 바로 곁
    const { head, down } = t.table;
    const at = dir < 0 || !rows.length ? (down ? head + 1 : head) : down ? rows.at(-1)! + 1 : rows.at(-1)!;
    const tall = rt.data.baseRowHeights[rows.at(dir > 0 ? -1 : 0) ?? 0] ?? 1;
    const next = insertRows(rt.data, at, 1, { kind: 'data', height: tall });
    // 머리글이 아래인 표는 머리글의 자리가 그대로이게 위로 늘린다
    const up = !down === !rt.style.flow ? tall : 0;
    const m = tableMatrix(e);
    const all = [cellRect(next, 0, 0, rt.style.flow), cellRect(next, next.rows - 1, next.cols - 1, rt.style.flow)];
    const [y0, y1] = [Math.min(...all.map((q) => q.y0)), Math.max(...all.map((q) => q.y1))];
    const strip = up ? [y1 - tall + up, y1 + up] : [y0, y0 + tall];
    const wide = Math.max(...all.map((q) => q.x1));
    const pts = [[0, strip[0]!], [wide, strip[0]!], [wide, strip[1]!], [0, strip[1]!]].map(([x, y]) => affApply(m, { x: x!, y: y! }));
    if (!roomAt(doc, t.space, { minX: Math.min(...pts.map((p) => p.x)), minY: Math.min(...pts.map((p) => p.y)), maxX: Math.max(...pts.map((p) => p.x)), maxY: Math.max(...pts.map((p) => p.y)) }, 0.1 * tall, t.table.handle)) return null;
    const { ops, table } = updateTableOps(doc, () => session.newHandle(), e, t.space, next, rt.style, rt.styleEntry?.handle);
    if (up) table.insert = { ...table.insert, ...affApply(m, { x: 0, y: up }) };
    session.commit({ label: LABEL, ops });
    const cols = t.table.at;
    return put(Object.fromEntries(COLS.flatMap((c) => (cols[c] === undefined ? [] : [[c, { value: '', at: placeKey(t.table!.handle, { cell: { r: at, c: cols[c]! } }) }]]))));
  }
  if (t.inserts) {
    const l = t.inserts;
    const [last, prev] = dir > 0 ? [l.at(-1)!, l.at(-2)] : [l[0]!, l[1]];
    const b = entityBounds(last, doc);
    if (!b) return null;
    const [c, s] = [Math.cos(last.rotation), Math.sin(last.rotation)];
    const tall = Math.min(b.maxY - b.minY, b.maxX - b.minX);
    const d = prev ? { x: last.insert.x - prev.insert.x, y: last.insert.y - prev.insert.y } : { x: s * tall * dir, y: -c * tall * dir };
    if (!roomAt(doc, t.space, { minX: b.minX + d.x, minY: b.minY + d.y, maxX: b.maxX + d.x, maxY: b.maxY + d.y }, 0.1 * tall)) return null;
    const move = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x + d.x, y: p.y + d.y });
    const e = cloneEntity(last) as InsertEntity;
    e.handle = session.newHandle();
    e.insert = move(e.insert);
    e.attribs = e.attribs.map((a) => ({ ...a, handle: session.newHandle(), owner: e.handle, insert: move(a.insert), ...(a.alignPoint ? { alignPoint: move(a.alignPoint) } : {}), ...(a.mtext ? { mtext: { ...a.mtext, insert: move(a.mtext.insert) } } : {}) }));
    delete (e as { raw?: unknown }).raw;
    session.commit({ label: LABEL, ops: [{ kind: 'add', block: t.space, entity: e }] });
    const like = t.lines.at(dir > 0 ? -1 : 0)!;
    // 앞 줄의 글이 남지 않게: 칸의 값은 앞 줄의 것으로 보고 모두 새로 적는다
    return put(Object.fromEntries(COLS.flatMap((k) => (like[k]?.at ? [[k, { value: '', at: placeKey(e.handle, { attrib: Number(like[k]!.at!.split(':')[1]) }) }]] : []))));
  }
  if (t.plane && t.lines.length) {
    const like = t.lines.at(dir > 0 ? -1 : 0)!;
    const boxes = COLS.flatMap((c) => (like[c]?.box ? [[c, like[c]!.box!] as const] : []));
    const [, first] = boxes[0]!;
    const tall = first[3] - first[1];
    const other = t.lines.at(dir > 0 ? -2 : 1);
    const sign = other && other !== like ? Math.sign(first[1] - Object.values(other)[0]!.box![1]) : Math.sign(first[1] - t.plane.to(t.heads!.text!.w.x, t.heads!.text!.w.y).y);
    if (!sign) return null;
    const next = boxes.map(([c, b]) => [c, [b[0], b[1] + sign * tall, b[2], b[3] + sign * tall] as Rect] as const);
    const all: Rect = [Math.min(...next.map(([, b]) => b[0])), next[0]![1][1], Math.max(...next.map(([, b]) => b[2])), next[0]![1][3]];
    // 표의 너머가 비었을 때만: 다른 칸이나 글이 있으면 그리지 않는다
    const w = t.plane.world([all[0], all[1] + 0.02 * tall, all[2], all[3] - 0.02 * tall]);
    if (!roomAt(doc, t.space, w, 0.05 * tall)) return null;
    const base = doc.entityIndex.get([...t.own][0] ?? '');
    const line = (x0: number, y0: number, x1: number, y1: number): EditOp => ({ kind: 'add', block: t.space, entity: { ...entityDefaults(), type: 'LINE', layer: edgeLayer(doc, t) ?? base?.layer ?? '0', handle: session.newHandle(), start: { ...t.plane!.from(x0, y0), z: 0 }, end: { ...t.plane!.from(x1, y1), z: 0 }, ...((o) => (o ? { owner: o } : {}))(doc.blocks.get(t.space)?.recordHandle), ...(/^\*PAPER_SPACE/i.test(t.space) ? { paperSpace: true } : {}) } as LineEntity });
    const far = sign > 0 ? all[3] : all[1];
    session.commit({ label: LABEL, ops: [line(all[0], far, all[2], far), ...[...new Set(next.flatMap(([, b]) => [b[0], b[2]]).map((x) => Math.round(x * 1e6) / 1e6))].map((x) => line(x, all[1], x, all[3]))] });
    return put(Object.fromEntries(next.map(([c, b]) => [c, { value: '', box: b, seats: [] }])));
  }
  return null;
}
/** 표의 칸을 그은 선의 도면층: 표 안에 드는 맨 위의 선 */
function edgeLayer(doc: CadDocument, t: RevTable): string | undefined {
  const { box } = t;
  const pad = 0.02 * Math.max(box.maxX - box.minX, box.maxY - box.minY);
  return doc.blocks.get(t.space)?.entities.find((e) => (e.type === 'LINE' || e.type === 'LWPOLYLINE') && ((b) => !!b && b.minX >= box.minX - pad && b.maxX <= box.maxX + pad && b.minY >= box.minY - pad && b.maxY <= box.maxY + pad)(entityBounds(e, doc)))?.layer;
}
/** 그 네모가 비었는지. 네모를 두른 큰 것(테두리)은 속에 닿지 않으면 괜찮다 */
function roomAt(doc: CadDocument, space: string, b: { minX: number; minY: number; maxX: number; maxY: number }, slack: number, but = ''): boolean {
  return !(doc.blocks.get(space)?.entities ?? []).some((e) => {
    if ((e.type === 'VIEWPORT' && e.id === 1) || e.handle === but) return false;
    if (e.type === 'LINE') return cuts(e.start, e.end, b, slack);
    const o = entityBounds(e, doc);
    if (!o || o.minX >= b.maxX - slack || o.maxX <= b.minX + slack || o.minY >= b.maxY - slack || o.maxY <= b.minY + slack) return false;
    // 도곽처럼 이 자리를 통째로 두른 것은 속이 빈 틀일 수 있다: 폴리선은 변으로, 블록은 안의 것으로 본다
    if (e.type === 'LWPOLYLINE') return Array.from({ length: e.verts.length / 3 }, (_, i) => i).some((i) => (i + 1 < e.verts.length / 3 || e.closed) && cuts({ x: e.verts[3 * i]!, y: e.verts[3 * i + 1]! }, { x: e.verts[(3 * i + 3) % e.verts.length]!, y: e.verts[((3 * i + 3) % e.verts.length) + 1]! }, b, slack));
    return true;
  });
}
function cuts(p: { x: number; y: number }, q: { x: number; y: number }, b: { minX: number; minY: number; maxX: number; maxY: number }, slack: number): boolean {
  let [lo, hi] = [0, 1];
  for (const [s, d, a, z] of [[p.x, q.x - p.x, b.minX + slack, b.maxX - slack], [p.y, q.y - p.y, b.minY + slack, b.maxY - slack]] as const) {
    if (!d) {
      if (s <= a || s >= z) return false;
      continue;
    }
    const [m, n] = [(a - s) / d, (z - s) / d];
    [lo, hi] = [Math.max(lo, Math.min(m, n)), Math.min(hi, Math.max(m, n))];
  }
  return hi > lo;
}

/** 가장 오래된 줄을 밀어내고 끝에 넣는다: 글만 한 줄씩 옮긴다 */
function roll(doc: CadDocument, session: EditSession, t: RevTable, dir: 1 | -1, values: Record<Col, string>, facts: RowFacts1): CellEdit[] {
  const n = t.lines.length;
  const out: CellEdit[] = [];
  const clean = (l: Line, c: Col): string => l[c]?.value ?? '';
  for (let k = 0; k < n; k++) {
    const i = dir > 0 ? k : n - 1 - k;
    const from = t.lines[i + dir];
    const last = k === n - 1;
    for (const c of COLS) {
      const slot = t.lines[i]![c];
      if (!slot) continue;
      const v = last ? values[c] : from ? clean(from, c) : '';
      if (v === slot.value) continue;
      if (slot.at) out.push({ at: slot.at, value: v });
      else if (slot.seats?.length) for (const [j, s] of slot.seats.entries()) out.push({ at: s.w.at, value: j ? '' : v });
      else if (slot.box && v) {
        const e = textFor(doc, session, t, i, c, slot.box, v);
        session.commit({ label: LABEL, ops: [{ kind: 'add', block: t.space, entity: e }] });
        out.push({ at: placeKey(e.handle, {}), value: v });
      }
    }
  }
  delete facts.long;
  return out;
}
