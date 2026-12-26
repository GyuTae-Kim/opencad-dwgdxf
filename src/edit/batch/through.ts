/**
 * 외부 참조에 든 틀을 함께 보고 표제란을 읽는다(800차): 틀의 선과 칸의 이름은 참조에 있고 번호와 이름만 도면에 적은 것은, 그 도면만 보면 칸의 이름이 없어 표제란으로 보이지 않는다. 워커에서
 * 돌고 화면을 모른다. 참조를 푸는 셈은 모형에 든 도면(sheetwork.ts — 797차)과 같다.
 *  - 도면만 읽어 번호를 알았으면 그것이 이긴다. 참조는 번호를 모르는 공간에서만 본다. 배치에 그린 도면이면 모형의 참조(배경)는 보지 않는다
 *  - 번호와 이름이 모두 참조에 있는 표제란은 그 참조 도면의 것이다: 배경으로 깐 도면의 번호를 이 도면의 번호라고 하지 않는다
 *  - 참조에 적힌 값(공사명)은 보이되 이 도면에서 고칠 수 없다
 */
import type { CadDocument } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { isShown } from '../nested';
import { isLayoutBlock } from '../session';
import { type TitleMap, readDrawn } from './drawntitle';
import { findSheets } from './modelsheets';
import { type NeedRef, type PackRefs, packDrawing } from './pack';
import { NUMBERS, bareTag, numbered } from './titletags';
import { type TitleRow, readTitles } from './titles';

/** 참조를 모두 풀어 놓은 사본. 이 도면에 바로 있던 객체의 핸들은 그대로다 */
export function boundView(doc: CadDocument, refs: PackRefs): CadDocument {
  const view = structuredClone(doc);
  packDrawing(view, refs, { bind: true, purge: false, paths: [] });
  return view;
}

/** 도면이 부르는 외부 참조들 */
export function refsOf(doc: CadDocument): NeedRef[] {
  const placed = new Set<string>();
  for (const b of doc.blocks.values()) for (const e of b.entities) if (e.type === 'INSERT') placed.add(tableKey(e.block));
  return [...doc.blocks].filter(([, b]) => b.flags & 4).map(([key, b]) => ({ key, name: b.name, path: b.xrefPath || `${b.name}.dwg`, overlay: !!(b.flags & 8), placed: placed.has(key) }));
}

/** 한 공간에 보이게 놓인 외부 참조마다 몇 번 놓였는지 */
function shownRefs(doc: CadDocument, space: string): Map<string, number> {
  const out = new Map<string, number>();
  const go = (key: string, busy: readonly string[]): void => {
    for (const e of doc.blocks.get(key)?.entities ?? []) {
      if (e.type !== 'INSERT' || !isShown(doc, e, busy.length > 0)) continue;
      const to = tableKey(e.block);
      const def = doc.blocks.get(to);
      if (def && def.flags & 4) out.set(to, (out.get(to) ?? 0) + 1);
      else if (def && !busy.includes(to)) go(to, [...busy, to]);
    }
  };
  go(space, []);
  return out;
}

/** 외부 참조들과, 표제란을 알려면 풀어 보아야 하는 것의 열쇠. rows = 이 도면만 보고 읽은 줄 */
export function behind(doc: CadDocument, rows: readonly TitleRow[]): { links?: NeedRef[]; veiled?: string[] } {
  const links = refsOf(doc);
  if (!links.length) return {};
  const veiled = new Set<string>();
  const known = (place: string): boolean => rows.some((r) => r.place === place && !r.inBlock && numbered(r));
  let paper = false;
  for (const l of doc.layouts) {
    const key = tableKey(l.blockName);
    const list = doc.blocks.get(key)?.entities ?? [];
    if (key === MODEL_SPACE || !isLayoutBlock(key) || !list.some((e) => e.type !== 'VIEWPORT')) continue;
    paper = true;
    if (!known(l.name)) for (const k of shownRefs(doc, key).keys()) veiled.add(k);
  }
  const placed = shownRefs(doc, MODEL_SPACE);
  // 모형에 도면이 여럿이면 틀이 참조에 있어 저마다의 테두리를 모를 수 있다
  const many = rows.filter((r) => !r.place && !r.inBlock && !r.drawn && r.sheet === undefined && numbered(r)).length > 1;
  if (many || severalIn(placed) || (!paper && !known(''))) for (const k of placed.keys()) veiled.add(k);
  return { links, ...(veiled.size ? { veiled: [...veiled] } : {}) };
}
/** 같은 참조를 되풀이해 놓았는지: 도면마다 놓은 틀이다 */
const severalIn = (placed: ReadonlyMap<string, number>): boolean => [...placed.values()].some((n) => n > 1);
/** 모형에 도면이 여럿인지 보려면 풀어 보아야 하는 참조들(여러 도면 비교) */
export function framesBehind(doc: CadDocument): { links?: NeedRef[]; veiled?: string[] } {
  const placed = shownRefs(doc, MODEL_SPACE);
  const several = placed.size && (severalIn(placed) || readTitles(doc).rows.filter((r) => !r.place && !r.inBlock && numbered(r)).length > 1);
  return several ? { links: refsOf(doc), veiled: [...placed.keys()] } : {};
}

/** rows에, 참조를 풀어 놓은 사본에서 더 알게 된 것을 보탠다 */
export function titlesThrough(doc: CadDocument, view: CadDocument, rows: readonly TitleRow[], maps: readonly TitleMap[] = []): TitleRow[] {
  const out = rows.map((r) => ({ ...r }));
  const many = out.filter((r) => !r.place && !r.inBlock && !r.drawn && r.cells.some((c) => NUMBERS.some((x) => x.test(bareTag(c.tag)))));
  if (many.length > 1) findSheets(view, maps, out.filter((r) => !r.drawn)).sheets.forEach((s, i) => ((r) => r && (r.sheet = i))(many.find((r) => r.handle === s.title)));
  const sure = out.filter((r) => r.drawn && numbered(r));
  const own = out.filter((r) => !r.drawn || sure.includes(r));
  const here = (at: string): boolean => at.replace(/^!/, '').split('#')[0]!.split(/[/&=]/).every((k) => doc.entityIndex.has(k.split(/[:*]/)[0]!));
  for (const r of readDrawn(view, maps).rows) {
    if (sure.some((o) => o.place === r.place && meet(o.drawn!.box, r.drawn!.box))) continue;
    if (!r.cells.some((c) => (c.role === 'number' || c.role === 'name') && c.value.trim() && here(c.at))) continue;
    own.push({ ...r, cells: r.cells.map((c) => (c.hold === 'blank' || here(c.at) ? c : { ...c, hold: 'xref' as const })) });
  }
  // 참조를 풀어 보아도 새로 안 것이 없으면, 번호 없이 읽은 것도 그대로 둔다
  for (const r of out) if (r.drawn && !own.includes(r) && !own.some((o) => o.drawn && o.place === r.place && meet(o.drawn.box, r.drawn!.box))) own.push(r);
  return own;
}
const meet = (a: { minX: number; minY: number; maxX: number; maxY: number }, b: typeof a): boolean => a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
