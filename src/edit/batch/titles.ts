/**
 * 도면 하나에서 속성이 든 블록 참조를 줄로 읽는다(여러 도면 표제란 고치기 TITLESET — 792차). 워커에서 돌고 화면을 모른다. 고친 값을 넣는 것은 apply.ts다.
 *
 * AutoCAD의 ATTOUT · ATTIN(Express Tools)은 열린 도면 하나의 블록 속성을 표로 내고 들인다. 줄 하나가 블록 참조이고 칸이 태그인 것, 같은 태그가 여럿이면 뒤의 것에 번호를
 * 붙이는 것(REV(1))은 그것과 같다. 도면 여럿을 한 표로 보는 것과 아래는 정한 것이다.
 *  - 배치마다 탭의 차례로, 그 안에서는 놓인 차례로. 블록 정의 안에 든 참조(도곽 안의 표제란)는 화면에 나오는 것만, 정의마다 한 줄
 *  - 외부 참조 안의 속성은 읽지 않는다. 그 파일을 넣어야 고칠 수 있다
 *  - 상수 속성 · 필드가 정하는 속성은 보이되 칸에서 고칠 수 없다
 *  - 속성이 아니라 선과 글로 그린 표제란은 drawntitle.ts가 짐작해 뒤에 붙인다(796차)
 */
import type { AttribEntity, CadDocument, InsertEntity, ReadWarning } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { sameFormatAs } from '../../io/sameformat';
import { slotLines, textSlots } from '../annot/textslots';
import { blockDisplayName } from '../extract';
import { isLayoutBlock } from '../session';
import { constantOf, skipped } from './apply';
import { findSheets } from './modelsheets';
import { NUMBERS, bareTag } from './titletags';
import { type DrawnPlace, type DrawnSheet, type TitleMap, readDrawn } from './drawntitle';
import { DRAWN, placeKey } from './job';
import type { NeedRef } from './pack';
import type { TitleRole } from './titlewords';

export interface TitleCell {
  /** 글 자리(job.ts placeKey) */
  at: string;
  /** 열의 이름: 태그(대문자). 같은 태그의 둘째부터는 TAG(1) */
  tag: string;
  /** 보이는 값. 여러 줄 속성의 줄바꿈은 \n */
  value: string;
  /** 여러 줄 속성 */
  many?: true;
  /** 도면에 보이지 않는 속성 */
  hidden?: true;
  /** 칸에서 고칠 수 없는 까닭: 필드가 정하는 값, 블록 정의의 상수, 여러 곳에 놓인 블록 안의 글, 글이 없는 칸, 외부 참조에 적힌 글 */
  hold?: 'field' | 'constant' | 'shared' | 'blank' | 'xref';
  /** 글로 적은 표제란의 칸이 무엇인지 */
  role?: TitleRole;
}

/** 속성이 든 블록 참조 하나 */
export interface TitleRow {
  /** 놓인 배치나 블록의 이름. 모형은 빈 글 */
  place: string;
  inBlock: boolean;
  /** 블록 이름(동적 블록은 원래 이름) */
  block: string;
  handle: string;
  /** 잠긴 도면층에 놓였다 */
  locked: boolean;
  cells: TitleCell[];
  /** 모형에 도면이 여럿이면 몇째 테두리의 표제란인지(modelsheets.ts — 797차). 같은 블록이 테두리마다 하나씩이면 이름표가 아니다 */
  sheet?: number;
  /** 속성이 아니라 선과 글로 그린 표제란에서 짐작한 것(drawntitle.ts — 796차). 블록 이름은 DRAWN이다 */
  drawn?: DrawnPlace;
}

/** 도면 하나에서 읽은 것 */
export interface TitleSheet {
  rows: TitleRow[];
  /** 부착된 외부 참조의 이름 */
  xrefs: string[];
  /** 외부 참조들과, 표제란을 알려면 풀어 보아야 하는 것의 열쇠(through.ts — 800차) */
  links?: NeedRef[];
  veiled?: string[];
  /** 글로 적은 표제란의 칸을 찍을 수 있는 도면들(look일 때) */
  sheets?: DrawnSheet[];
}

/** 읽다가 잃은 것이 있다는 경고: 이런 도면을 다시 쓰면 잃은 것이 파일에서도 없어진다. CRC가 다르거나 모르는 종류(그대로 되쓴다)는 아니다 */
const LOST = new Set(['dwg.object_skipped', 'dwg.entity_limit', 'entity.limit', 'entity.bad_coord', 'entity.bad_size', 'entity.bad_int']);
export const lostReading = (doc: CadDocument): ReadWarning[] => doc.warnings.filter((w) => LOST.has(w.code));
/** 읽은 것과 같은 형식 · 같은 판으로 쓸 수 있는지. DWG R2007과 R14까지는 쓸 수 없다(io/sameformat.ts) */
export const samePlace = (doc: CadDocument): boolean => sameFormatAs(doc)?.version === doc.version;

/** 화면에 나오는 블록들: 배치에서 이어진 것. 외부 참조 안은 보지 않는다 */
function shownBlocks(doc: CadDocument): Set<string> {
  const seen = new Set<string>();
  const next = [...doc.blocks.keys()].filter(isLayoutBlock);
  for (let key = next.pop(); key !== undefined; key = next.pop()) {
    const b = doc.blocks.get(key);
    if (!b || seen.has(key)) continue;
    seen.add(key);
    for (const e of b.entities) if (e.type === 'INSERT' && !skipped(doc.blocks.get(tableKey(e.block)) ?? b)) next.push(tableKey(e.block));
  }
  return seen;
}

/** 블록마다의 상수 속성 */
function constants(doc: CadDocument, e: InsertEntity, memo: Map<string, AttribEntity[]>): AttribEntity[] {
  const key = tableKey(e.block);
  let had = memo.get(key);
  if (!had) memo.set(key, (had = (doc.blocks.get(key)?.entities ?? []).flatMap((x) => constantOf(x) ?? [])));
  return had;
}

/** 일의 양: 모든 객체를 두 번 보고, 글로 적은 표제란을 찾느라 블록 안까지 한 번 더 본다. maps = 사람이 칸을 찍어 둔 자리표 */
export function readTitles(doc: CadDocument, maps: readonly TitleMap[] = [], look = false): TitleSheet {
  const shown = shownBlocks(doc);
  const memo = new Map<string, AttribEntity[]>();
  const kinds = new Set(['attrib'] as const);
  const tabs = new Map(doc.layouts.map((l) => [tableKey(l.blockName), l]));
  const order = (key: string): number => (key === MODEL_SPACE ? -1 : isLayoutBlock(key) ? (tabs.get(key)?.tabOrder ?? 1e6) : 1e7);
  const rows: TitleRow[] = [];
  for (const key of [...shown].sort((a, b) => order(a) - order(b))) {
    const b = doc.blocks.get(key)!;
    const inBlock = !isLayoutBlock(key);
    if (inBlock && skipped(b)) continue;
    const place = inBlock ? b.name : key === MODEL_SPACE ? '' : (tabs.get(key)?.name ?? b.name);
    for (const e of b.entities) {
      if (e.type !== 'INSERT') continue;
      const times = new Map<string, number>();
      const name = (tag: string): string => {
        const t = tableKey(tag);
        const n = times.get(t) ?? 0;
        times.set(t, n + 1);
        return n ? `${t}(${n})` : t;
      };
      const cells = textSlots(e, doc, kinds).map(
        (s): TitleCell => ({ at: placeKey(e.handle, s), tag: name(s.tag ?? ''), value: slotLines(s.src, s.mode), ...(s.mode === 'mtext' ? { many: true } : {}), ...(s.hidden ? { hidden: true } : {}), ...(s.field ? { hold: 'field' as const } : {}) }),
      );
      // 상수만 있는 블록은 표제란으로 고칠 것이 없다
      if (!cells.length) continue;
      for (const a of constants(doc, e, memo)) cells.push({ at: placeKey(a.handle, {}), tag: name(a.tag), value: a.mtext ? slotLines(a.mtext.text, 'mtext') : slotLines(a.text, 'text'), hold: 'constant' });
      rows.push({ place, inBlock, block: blockDisplayName(doc, e), handle: e.handle, locked: !!doc.layers.get(tableKey(e.layer))?.locked, cells });
    }
  }
  // 번호의 속성이 든 블록이 모형에 여럿이면 테두리마다 하나인지 본다
  const many = rows.filter((r) => !r.place && !r.inBlock && r.cells.some((c) => NUMBERS.some((x) => x.test(bareTag(c.tag)))));
  if (many.length > 1) findSheets(doc, maps, rows).sheets.forEach((s, i) => ((r) => r && (r.sheet = i))(many.find((r) => r.handle === s.title)));
  const drawn = readDrawn(doc, maps, look);
  for (const r of drawn.rows) rows.push(r);
  return { ...(look ? { sheets: drawn.sheets } : {}), rows, xrefs: [...doc.blocks.values()].filter((b) => b.flags & 4).map((b) => b.name) };
}

/** 표제란으로 볼 만한 블록들(이름의 대문자). sheets = 도면마다의 줄. 짐작이고 사람이 고친다 */
export function guessTitles(all: readonly (readonly TitleRow[])[]): Set<string> {
  const drawn = all.some((rows) => rows.some((r) => r.drawn));
  const sheets = drawn ? all.map((rows) => rows.filter((r) => !r.drawn)) : all;
  interface Seen {
    /** 이 블록이 있는 도면 */
    in: Set<number>;
    /** 한 자리에 하나만 놓인 줄의 수와 모든 줄의 수 */
    lone: number;
    all: number;
    tags: Set<string>;
  }
  const by = new Map<string, Seen>();
  sheets.forEach((rows, i) => {
    const count = new Map<string, number>();
    const at = (r: TitleRow): string => `${tableKey(r.block)}\u0000${r.place}\u0000${r.inBlock}\u0000${r.sheet ?? ''}`;
    for (const r of rows) count.set(at(r), (count.get(at(r)) ?? 0) + 1);
    for (const r of rows) {
      const k = tableKey(r.block);
      let s = by.get(k);
      if (!s) by.set(k, (s = { in: new Set(), lone: 0, all: 0, tags: new Set() }));
      s.in.add(i);
      s.all++;
      if (count.get(at(r)) === 1) s.lone++;
      for (const c of r.cells) s.tags.add(c.tag);
    }
  });
  // 문이나 방의 이름표는 한 도면에 여럿이고 속성이 적다. 표제란은 한 자리에 하나이고 속성이 많다
  const score = (s: Seen, left: ReadonlySet<number>): number => [...s.in].filter((i) => left.has(i)).length * Math.min(s.tags.size, 8) * (s.lone / s.all + 0.05);
  const out = new Set<string>();
  const tags = new Set<string>();
  const left = new Set(sheets.flatMap((rows, i) => (rows.length ? [i] : [])));
  while (left.size) {
    let best: [string, Seen] | null = null;
    // 첫째와 태그가 절반 넘게 같은 것만 더한다: 크기마다 이름이 다른 표제란(A1 · A3)
    for (const [k, s] of by)
      if (!out.has(k) && score(s, left) > 0 && (!out.size || [...s.tags].filter((t) => tags.has(t)).length * 2 > s.tags.size) && (!best || score(s, left) > score(best[1], left))) best = [k, s];
    if (!best) break;
    out.add(best[0]);
    for (const t of best[1].tags) tags.add(t);
    for (const i of best[1].in) left.delete(i);
  }
  // 글로 적은 표제란은 칸의 이름으로 찾은 것이라 늘 넣는다. 그때 속성이 하나뿐인 블록(문의 이름표)은 표제란이 없어 고른 것이다
  if (drawn) {
    for (const k of out) if (by.get(k)!.tags.size < 2) out.delete(k);
    out.add(DRAWN);
  }
  return out;
}
