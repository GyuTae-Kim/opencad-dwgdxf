/**
 * 도면의 개정 표를 알아보고 줄을 넣을 자리를 찾는다(806차). 화면을 모른다. 정한 것이다
 *  - 네 꼴: 표 객체(table) · 줄마다 하나씩 놓은 속성 블록(rows) · 속성의 이름에 차례가 붙은 표제란(attrib — REV1, DATE1 …) · 선과 글로 그린 칸(drawn — 칸 안에 빈 속성이 있으면 거기에)
 *  - 머리글로 안다: 날짜와 내용이 함께 있고, 번호의 칸이 있거나 「개정」을 말해야 한다. 품명이나 수량이 있으면 일람표다. 머리글이 없는 표는 알아보지 못한다
 *  - 다음 줄: 적힌 줄들에 이어진 빈 줄. 빈 줄이 양쪽에 있으면 번호와 날짜가 커지는 쪽, 줄이 하나면 머리글에서 멀어지는 쪽
 */
import type { CadDocument, Entity, InsertEntity, Vec2 } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { SheetInk, type Rect, type Seat, type Word, Plane } from '../batch/titleplane';
import { placeKey } from '../batch/job';
import { pureLabel } from '../batch/titlewords';
import { skipped } from '../batch/apply';
import { entityBounds } from '../geom/query';
import { isShown } from '../nested';
import { isLayoutBlock } from '../session';
import { isEditableTable } from '../table/entity';
import { cellRect, getText, mergeAt } from '../table/model';
import { readTable } from '../table/read';
import { affApply } from '../geom/math';
import { blank, rankOf } from './number';
import { tableMatrix } from './regions';

export const COLS = ['no', 'date', 'text', 'by'] as const;
export type Col = (typeof COLS)[number];
/** 칸 하나: 고칠 글 자리(at)가 있거나, 빈 칸이라 글을 새로 놓는다 */
export interface Slot {
  value: string;
  at?: string;
  /** 그린 표의 칸과 그 안의 글들 */
  box?: Rect;
  seats?: Seat[];
}
export type Line = Partial<Record<Col, Slot>>;
export interface RevTable {
  /** 놓인 공간의 열쇠와 배치 이름 */
  space: string;
  place: string;
  form: 'attrib' | 'rows' | 'table' | 'drawn';
  cols: Col[];
  /** 머리글에서 가까운 줄부터 */
  lines: Line[];
  /** 놓인 자리. 어느 도면의 것인지 가린다 */
  at: Vec2;
  /** 표에 든 객체들(구름을 두르지 않는다) */
  own: Set<string>;
  /** 표가 덮은 상자 */
  box: { minX: number; minY: number; maxX: number; maxY: number };
  plane?: Plane;
  heads?: Partial<Record<Col, Seat>>;
  /** 표 객체의 핸들과, 머리글의 행, 줄마다의 행 번호, 칸마다의 열. down = 머리글이 위다 */
  table?: { handle: string; head: number; rows: number[]; down: boolean; at: Partial<Record<Col, number>> };
  inserts?: InsertEntity[];
}

const bare = (s: string): string => s.normalize('NFKC').replace(/[\s_.,:;=\-–—·・'’"*<>()[\]【】/#№]/g, '').toUpperCase();
const NO = /^(?:번호|NO|NR|차수|차|기호|MARK|부호|SYM|SYMBOL|판|版次|版|番号|记号|記号|INDEX|REVNO|REV|REVISION|REVISIONNO|REVISIONNUMBER|REVMARK|개정|개정번호|개정차수|변경번호|변경|改訂|改訂番号|修订|修订号|修订版次|ÄND|ÄNDERUNGSINDEX|\u25b3|\u0394|\u2206)$/;
const SURE = /REV|개정|변경|改訂|修订|修改|変更|ÄND/;
const DATE = /^(?:날짜|일자|개정일|개정일자|변경일|변경일자|년월일|DATE|REVDATE|REVISIONDATE|日付|日期|年月日|DATUM)$/;
const TEXT = /^(?:내용|개정내용|개정사항|변경내용|변경사항|적요|사유|개정사유|DESCRIPTION|DESC|DESCRIPTIONS|REVISION|REVISIONS|REMARKS?|ISSUE|ISSUEDFOR|内容|修改内容|変更内容|改訂内容|摘要|说明|說明|BESCHREIBUNG|ÄNDERUNG|ÄNDERUNGEN|BEMERKUNG)$/;
const BY = /^(?:BY|작성|작성자|담당|담당자|성명|이름|설계|DRAWN|DRAWNBY|DRN|DR|DWN|NAME|REVBY|REVISEDBY|担当|作成|製図|制图|签名|姓名|GEZ|GEZEICHNET|BEARBEITER)$/;
/** 일람표의 머리글 */
const OTHER = /^(?:품명|품번|명칭|규격|수량|재질|재료|단위|QTY|QUANTITY|MATERIAL|SPEC|SIZE|ITEM|UNIT|도면번호|도면명|DWGNO|DRAWINGNO|DRAWINGTITLE|SHEETNO|축척|SCALE|면적|AREA|금액|단가|数量|材料|规格|規格|MENGE)$/;
type Head = Col | 'other' | null;
/** 머리글 한 칸의 뜻. 두 말로 적은 것(「번호 / NO」)은 뜻이 같은 낱말들일 때 */
export function headOf(text: string): Head {
  const one = (s: string): Head => ((b) => (!b || b.length > 24 ? null : OTHER.test(b) ? 'other' : DATE.test(b) ? 'date' : NO.test(b) ? 'no' : TEXT.test(b) ? 'text' : BY.test(b) ? 'by' : null))(bare(s));
  const whole = one(text);
  if (whole) return whole;
  const parts = text.split(/[/()（）\n]|\s\|\s/).filter((p) => bare(p));
  const l = parts.length > 1 ? parts.map(one) : ((t, i) => (i > 1 && /\s/.test(t[i - 1]!) && /^[A-Za-z\s.]*$/.test(t.slice(i)) ? [one(t.slice(0, i)), one(t.slice(i))] : [null]))(text.trim(), text.trim().search(/[A-Za-z]/));
  return l[0] && l.every((x) => x === l[0]) ? l[0] : null;
}
/** 「REVISION」은 번호의 이름이기도 내용의 이름이기도 하다: 다른 칸을 보고 정한다 */
function colsOf(texts: readonly string[]): (Col | null)[] | null {
  const own = texts.map(headOf);
  if (own.includes('other')) return null;
  const vague = (i: number): boolean => /^(?:REVISIONS?|개정|변경|改訂|修订)$/.test(bare(texts[i]!));
  if (!own.includes('text')) {
    const i = own.findIndex((r, k) => r === 'no' && vague(k) && own.some((x, m) => x === 'no' && m !== k));
    if (i >= 0) own[i] = 'text';
  }
  const out = own.map((r, i) => (r && r !== 'other' && own.indexOf(r) === i ? r : null));
  const has = (c: Col): boolean => out.includes(c);
  return has('text') && ((has('date') && (has('no') || texts.some((t) => SURE.test(bare(t))))) || (has('no') && texts.some((t, i) => out[i] !== null && SURE.test(bare(t))))) ? out : null;
}

const isTable = (e: Entity): boolean => isEditableTable(e);
export const filled = (l: Line): boolean => !blank(l.date?.value) || !blank(l.text?.value);

/** 줄을 넣을 자리: 줄의 차례. full = 빈 줄이 없다. 끝에 이어 붙일 수 있는 표면 lines.length나 -1 */
export function nextLine(t: Pick<RevTable, 'lines'>): { i: number } | { full: true; dir: 1 | -1 } {
  const on = t.lines.map(filled);
  if (!on.includes(true)) return t.lines.length ? { i: 0 } : { full: true, dir: 1 };
  // 적힌 줄들의 마지막 묶음의 앞뒤
  const [lo, hi] = [on.indexOf(true), on.lastIndexOf(true)];
  const dir = growth(t.lines, lo, hi);
  const [ahead, behind] = [hi + 1 < on.length, lo > 0];
  if (dir > 0 ? ahead : behind) return { i: dir > 0 ? hi + 1 : lo - 1 };
  // 사이에 빈 줄을 두고 적은 표가 아니면, 반대쪽의 빈 줄은 그쪽으로 쌓는 표라는 뜻이다
  if (hi === lo && (ahead || behind)) return { i: ahead ? hi + 1 : lo - 1 };
  return { full: true, dir };
}
/** 줄이 커지는 쪽: 번호로, 없으면 날짜로, 그것도 모르면 빈 줄이 있는 쪽 */
function growth(lines: readonly Line[], lo: number, hi: number): 1 | -1 {
  const own = lines.slice(lo, hi + 1).filter(filled);
  const nos = own.flatMap((l) => ((r) => (r ? [r] : []))(rankOf(l.no?.value ?? '')));
  if (nos.length > 1 && nos.every((r) => r.kind === nos[0]!.kind) && nos[0]!.n !== nos.at(-1)!.n) return nos.at(-1)!.n > nos[0]!.n ? 1 : -1;
  const days = own.map((l) => (l.date?.value ?? '').replace(/\D+/g, ' ').trim()).filter((d) => /^\d{4} /.test(d) || /^\d{8}$/.test(d)).map((d) => d.split(' ').map((x) => x.padStart(2, '0')).join(''));
  if (days.length > 1 && days[0] !== days.at(-1)) return days.at(-1)! > days[0]! ? 1 : -1;
  return hi + 1 < lines.length || lo === 0 ? 1 : -1;
}

/** 도면의 개정 표들. 외부 참조 안의 것은 고칠 수 없어 behind로만 답한다 */
export function findRevTables(doc: CadDocument): { tables: RevTable[]; behind: boolean } {
  const out: RevTable[] = [];
  let hidden = false;
  const uses = new Map<string, number>();
  const spaces = [...doc.blocks.keys()].filter(isLayoutBlock);
  const nameOf = new Map(doc.layouts.map((l) => [tableKey(l.blockName), l.name]));
  for (const space of spaces) {
    const place = space === MODEL_SPACE ? '' : (nameOf.get(space) ?? space);
    const list = doc.blocks.get(space)!.entities;
    const own = [...tablesIn(doc, space, place, list), ...rowBlocks(doc, space, place, list), ...tagged(doc, space, place, list)];
    const ink = new SheetInk(doc, space, uses);
    // 속성의 자리는 이미 찾은 표의 것이다
    const taken = new Set(own.flatMap((t) => [...t.own]));
    own.push(...drawnIn(ink, space, place, taken));
    if (ink.xref) hidden ||= !own.length;
    out.push(...own);
  }
  return { tables: out, behind: hidden && !out.length };
}
const boxOf = (l: readonly (ReturnType<typeof entityBounds>)[]): RevTable['box'] => l.reduce<RevTable['box']>((m, b) => (b ? { minX: Math.min(m.minX, b.minX), minY: Math.min(m.minY, b.minY), maxX: Math.max(m.maxX, b.maxX), maxY: Math.max(m.maxY, b.maxY) } : m), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
const middle = (b: RevTable['box']): Vec2 => ({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });

// --- 표 객체 ------------------------------------------------------------------------

function tablesIn(doc: CadDocument, space: string, place: string, list: readonly Entity[]): RevTable[] {
  return list.flatMap((e): RevTable[] => {
    if (!isEditableTable(e) || !isShown(doc, e)) return [];
    const t = readTable(e, doc);
    if (!t) return [];
    const { rows, cols } = t.data;
    const text = (r: number, c: number): string => getText(t.data, r, c).replace(/\{?\\[A-Za-z][^;\\]*;|[{}]/g, '');
    for (const [r, dir] of [...Array.from({ length: Math.min(3, rows) }, (_, i) => [i, 1] as const), [rows - 1, -1] as const]) {
      // 맨 아래 줄이 머리글이면 위로 쌓는 표다
      if (dir > 0 && r > 0 && r === rows - 1) continue;
      const roles = colsOf(Array.from({ length: cols }, (_, c) => text(r, c)));
      if (!roles) continue;
      const every = dir > 0 ? Array.from({ length: rows - r - 1 }, (_, i) => r + 1 + i) : Array.from({ length: r }, (_, i) => r - 1 - i);
      // 열을 합친 줄은 제목이다
      const stop = every.findIndex((k) => roles.some((c, i) => c && ((m) => !!m && m.cols > 1)(mergeAt(t.data, k, i))));
      const own = stop < 0 ? every : every.slice(0, stop);
      const lines = own.map((k): Line => Object.fromEntries(roles.flatMap((c, i) => (c ? [[c, { value: text(k, i), at: placeKey(e.handle, { cell: { r: k, c: i } }) }]] : []))));
      const m = tableMatrix(e);
      const [a, z] = [cellRect(t.data, 0, 0, t.style.flow), cellRect(t.data, rows - 1, cols - 1, t.style.flow)];
      const pts = [a, z].flatMap((q) => [[q.x0, q.y0], [q.x1, q.y1], [q.x0, q.y1], [q.x1, q.y0]].map(([x, y]) => affApply(m, { x: x!, y: y! })));
      const box = boxOf(pts.map((p) => ({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y })));
      return [{ space, place, form: 'table', cols: roles.filter((c): c is Col => !!c), lines, at: middle(box), own: new Set([e.handle]), box, table: { handle: e.handle, head: r, rows: own, down: dir > 0, at: Object.fromEntries(roles.flatMap((c, i) => (c ? [[c, i]] : []))) } }];
    }
    return [];
  });
}

// --- 줄마다 하나씩 놓은 블록 ------------------------------------------------------------

/** 태그의 뜻. 차례의 수는 뗀 것 */
const tagCol = (stem: string): Col | null => ((h) => (h && h !== 'other' ? h : null))(headOf(stem) ?? headOf(stem.replace(/^(?:REV(?:ISION)?|개정|변경|R)[\s_.\-]*/i, '')));

function rowBlocks(doc: CadDocument, space: string, place: string, list: readonly Entity[]): RevTable[] {
  const by = new Map<string, InsertEntity[]>();
  for (const e of list) {
    if (e.type !== 'INSERT' || isTable(e) || !e.attribs.length || e.attribs.length > 8 || !isShown(doc, e)) continue;
    const roles = e.attribs.map((a) => tagCol(a.tag));
    const uniq = new Set(roles.filter(Boolean));
    // 표제란의 「REV」 「DATE」와 가린다: 내용의 칸이 있고, 그 밖의 칸은 많지 않다
    if (!uniq.has('text') || !(uniq.has('date') || uniq.has('no')) || roles.filter((r) => !r).length > 2 || uniq.size < roles.filter(Boolean).length) continue;
    const def = doc.blocks.get(tableKey(e.block));
    if (!def || skipped(def)) continue;
    const key = `${tableKey(e.block)}\n${Math.round((e.rotation * 180) / Math.PI)}`;
    by.set(key, [...(by.get(key) ?? []), e]);
  }
  return [...by.values()].flatMap((all): RevTable[] => {
    // 한 줄로 선 것끼리
    const turn = all[0]!.rotation;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (e: InsertEntity): Vec2 => ({ x: e.insert.x * c + e.insert.y * s, y: e.insert.y * c - e.insert.x * s });
    const tall = ((b) => (b ? Math.min(b.maxY - b.minY, b.maxX - b.minX) : 1))(entityBounds(all[0]!, doc)) || 1;
    const stacks: InsertEntity[][] = [];
    for (const e of [...all].sort((x, y) => at(y).y - at(x).y)) ((had) => (had ? void had.push(e) : void stacks.push([e])))(stacks.find((l) => Math.abs(at(l[0]!).x - at(e).x) < 0.2 * tall && Math.abs(at(l.at(-1)!).y - at(e).y) < 4 * tall));
    return stacks.map((own): RevTable => {
      const cols = own[0]!.attribs.map((a) => tagCol(a.tag)).filter((r): r is Col => !!r);
      const lines = own.map((e): Line => Object.fromEntries(e.attribs.flatMap((a, i) => ((r) => (r ? [[r, { value: a.mtext?.text ?? a.text, at: placeKey(e.handle, { attrib: i }) }]] : []))(tagCol(a.tag)))));
      const box = boxOf(own.map((e) => entityBounds(e, doc)));
      return { space, place, form: 'rows', cols, lines, at: middle(box), own: new Set(own.map((e) => e.handle)), box, inserts: own };
    });
  });
}

// --- 이름에 차례가 붙은 속성 ------------------------------------------------------------

/** 「REV_NO1」 → REV_NO, 1. 같은 태그가 되풀이되면 n번째 */
function stemOf(tag: string): { stem: string; n: string } | null {
  const n = /\d{1,2}$/.exec(tag)?.[0] ?? (/[\s_.\-][A-H]$/i.test(tag) ? tag.slice(-1) : '');
  if (n) {
    let to = tag.length - n.length;
    while (to && /[\s_.\-]/.test(tag[to - 1]!)) to--;
    if (to) return { stem: tag.slice(0, to), n };
  }
  const h = /^(\d{1,2})[\s_.\-]*(\D.*)$/.exec(tag) ?? /^([A-Za-z가-힣]+)(\d{1,2})[\s_.\-]+(\D+)$/.exec(tag);
  return h ? (h.length === 4 ? { stem: `${h[1]} ${h[3]}`, n: h[2]! } : { stem: h[2]!, n: h[1]! }) : null;
}

function tagged(doc: CadDocument, space: string, place: string, list: readonly Entity[]): RevTable[] {
  return list.flatMap((e): RevTable[] => {
    if (e.type !== 'INSERT' || isTable(e) || e.attribs.length < 4 || !isShown(doc, e)) return [];
    const by = new Map<string, Line>();
    const times = new Map<string, number>();
    const all = new Map<string, number>();
    for (const a of e.attribs) all.set(tableKey(a.tag), (all.get(tableKey(a.tag)) ?? 0) + 1);
    e.attribs.forEach((a, i) => {
      if (a.attFlags & 1) return;
      const t = tableKey(a.tag);
      const n = times.get(t) ?? 0;
      times.set(t, n + 1);
      const s = all.get(t)! > 1 ? { stem: t, n: String(n + 1) } : stemOf(t);
      const col = s && (tagCol(s.stem) ?? (/^(?:R|REV)$/.test(s.stem) ? 'no' : null));
      if (!s || !col) return;
      const line = by.get(s.n) ?? {};
      by.set(s.n, line);
      line[col] ??= { value: a.mtext?.text ?? a.text, at: placeKey(e.handle, { attrib: i }) };
    });
    const order = (n: string): number => (/^\d+$/.test(n) ? Number(n) : n.toUpperCase().charCodeAt(0));
    const lines = [...by].filter(([, l]) => l.text && (l.date || l.no)).sort((x, y) => order(x[0]) - order(y[0])).map(([, l]) => l);
    if (lines.length < 2) return [];
    // 한 도곽 안에서 놓인 자리로도 차례를 안다
    const box = boxOf(lines.flatMap((l) => Object.values(l).map((x) => entityBounds(e.attribs[Number(x.at!.split(':')[1])]!, doc))));
    const own = Number.isFinite(box.minX) ? box : boxOf([entityBounds(e, doc)]);
    return [{ space, place, form: 'attrib', cols: COLS.filter((c) => lines.some((l) => l[c])), lines, at: middle(own), own: new Set([e.handle]), box: own }];
  });
}

// --- 선과 글로 그린 표 ------------------------------------------------------------------

const NEAR = 0.6;
function drawnIn(ink: SheetInk, space: string, place: string, taken: ReadonlySet<string>): RevTable[] {
  const heads = ink.words.filter((w) => !w.dead && !w.attrib && !w.at.includes(',') && headOf(w.text));
  if (heads.filter((w) => headOf(w.text) === 'text').length === 0) return [];
  const out: RevTable[] = [];
  const turns = new Map<number, Word[]>();
  for (const w of heads) if (headOf(w.text) === 'text') ((k) => turns.set(k, [...(turns.get(k) ?? []), w]))(Math.round(w.dir * 1000));
  for (const own of turns.values()) {
    const plane = new Plane(ink.words, ink.segments(), own[0]!.dir);
    for (const w of own) {
      const seat = plane.sets.find((s) => s.w === w)!;
      const t = tableAt(plane, seat);
      if (!t) continue;
      const words = t.lines.flatMap((l) => Object.values(l).flatMap((s) => s.seats ?? []));
      // 이미 다른 꼴로 찾은 표의 것
      if (words.some((s) => taken.has(s.w.top)) || out.some((o) => Math.abs(o.at.x - t.at.x) + Math.abs(o.at.y - t.at.y) < w.h)) continue;
      out.push({ space, place, form: 'drawn', ...t, own: new Set([...words, ...Object.values(t.heads!)].filter((s) => !s.w.home).map((s) => s.w.top)) });
    }
  }
  return out;
}

/** 내용의 머리글에서 옆 칸들을 따라가 머리글 줄을 읽고, 위아래로 줄들을 읽는다 */
function tableAt(plane: Plane, seat: Seat): Pick<RevTable, 'cols' | 'lines' | 'at' | 'box' | 'plane' | 'heads'> | null {
  const { h } = seat.w;
  const first = plane.cellAt(seat.x, seat.y, h);
  if (!first) return null;
  const words = (c: Rect): Seat[] => plane.within(c).filter((s) => !s.w.dead);
  const level = (a: Rect, b: Rect): boolean => Math.abs(a[1] - b[1]) <= NEAR * h && Math.abs(a[3] - b[3]) <= NEAR * h;
  const row: Rect[] = [first];
  for (const dir of [0, 2])
    for (let c: Rect | null = plane.beside(first, dir, h); c && level(c, first) && row.length < 12; c = plane.beside(c, dir, h)) dir ? row.unshift(c) : row.push(c);
  const texts = row.map((c) => words(c).map((s) => s.w.text).join(' '));
  const roles = colsOf(texts);
  if (!roles || roles[row.indexOf(first)] !== 'text') return null;
  const cols = roles.flatMap((c, i) => (c ? [{ c, box: row[i]!, seat: words(row[i]!)[0]! }] : []));
  /** 그 칸들의 다음 줄. 줄이 맞는 칸이 내용과 하나 더는 있어야 한다 */
  const step = (from: readonly (Rect | null)[], dir: 1 | 3): (Rect | null)[] | null => {
    const next = from.map((c) => c && plane.beside(c, dir, h));
    const main = next[cols.findIndex((x) => x.c === 'text')];
    if (!main) return null;
    const ok = next.map((c, i) => (c && Math.abs(c[0] - cols[i]!.box[0]) <= NEAR * h && Math.abs(c[2] - cols[i]!.box[2]) <= NEAR * h && Math.abs(c[1] - main[1]) <= NEAR * h && Math.abs(c[3] - main[3]) <= NEAR * h ? c : null));
    return ok.filter(Boolean).length > 1 && ok[cols.findIndex((x) => x.c === 'text')] ? ok : null;
  };
  const read = (dir: 1 | 3): Line[] => {
    const out: Line[] = [];
    let tall = 0;
    for (let at = step(cols.map((x) => x.box), dir); at && out.length < 200; at = step(at, dir)) {
      const own = at.flatMap((c, i) => (c ? [[cols[i]!.c, { box: c, seats: words(c) }] as const] : []));
      const now = own[0]![1].box;
      // 줄의 높이가 크게 달라지면 다른 표다
      if (tall && ((now[3] - now[1]) / tall > 1.8 || (now[3] - now[1]) / tall < 0.4)) break;
      tall ||= now[3] - now[1];
      if (own.some(([, s]) => s.seats.some((x) => headOf(x.w.text) || pureLabel(x.w.text)))) break;
      out.push(Object.fromEntries(own.map(([c, s]) => [c, { ...s, value: s.seats.map((x) => x.w.text).join(' ').trim(), ...(s.seats.length === 1 ? { at: s.seats[0]!.w.at } : {}) }])));
    }
    return out;
  };
  const [down, up] = [read(3), read(1)];
  const n = (l: Line[]): number => l.filter(filled).length;
  const lines = n(up) > n(down) || (!n(down) && !n(up) && up.length > down.length) ? up : down;
  const all = [...cols.map((x) => x.box), ...lines.flatMap((l) => Object.values(l).map((s) => s.box!))];
  const rect: Rect = [Math.min(...all.map((r) => r[0])), Math.min(...all.map((r) => r[1])), Math.max(...all.map((r) => r[2])), Math.max(...all.map((r) => r[3]))];
  const box = plane.world(rect);
  return { cols: cols.map((x) => x.c), lines, at: middle(box), box, plane, heads: Object.fromEntries(cols.map((x) => [x.c, x.seat])) };
}
