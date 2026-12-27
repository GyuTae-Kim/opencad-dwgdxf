/**
 * 고쳐서 쓴 도면을 다시 읽어, 고친 것 말고는 처음 도면과 같은지 확인한다(TITLESET — 792차). 워커에서 돈다.
 *  - 고친 자리마다 다시 읽은 글이 넣은 글과 같은지 본다
 *  - 모형과 배치를 여러 도면 비교(edit/compare/diff.ts)와 같은 셈으로 견준다. 해치 · 특성 · 끄거나 동결한 도면층까지 모두 본다. 고친 객체에서는 글만 달라도 된다
 *  - 점검에서 고친 도면(799차)은 처음 도면에 한 것만 적어 넣은 도면(edit/check/planned.ts)과 견준다. 그러면 고치지 않은 것뿐 아니라 고친 것도 꼭 그대로여야 한다
 *  - 견줌이 보지 않는 것(블록 · 배치 · 도면층 · 스타일의 이름, 블록마다 객체의 종류와 수)은 따로 센다. 그리지 않는 값(도면 변수 · 페이지 설정)은 견주지 않는다
 */
import type { BlockDef, CadDocument, Entity } from '../../core/model';
import { tableKey } from '../../core/model';
import { type TextSlot, slotText, textSlots } from '../annot/textslots';
import type { Change } from '../compare/changes';
import { compareSpaces } from '../compare/diff';
import { type ChangeKind, type Detail, REST, family } from '../compare/relate';
import { type RowFacts, factsOf, groupChanges } from '../compare/rows';
import { type FixJob, noJob } from '../check/looks';
import { planned, recordGaps } from '../check/planned';
import { type EditOp, applyOps } from '../session';
import { isEditableTable } from '../table/entity';
import { constantOf } from './apply';
import { type DrawingChange, placeKey } from './job';
import { plannedWords, wordShape } from './wordput';
import type { WordDid } from './words';

export interface CheckResult {
  /** 고친 것 말고 바뀐 곳들 */
  extra: { space: string; row: RowFacts }[];
  /** 견줌이 보지 않는 것 가운데 달라진 것의 수 */
  other: number;
  /** 넣은 글이 다시 읽은 도면에 그대로 있지 않은 것들 */
  missed: DrawingChange[];
}

const KINDS = new Set(['text', 'attrib', 'dim', 'table', 'mleader'] as const);
/** 다시 짓는 그림 블록 */
const drawn = (name: string): boolean => /^\*[DTEX]\d*$/i.test(name);
/** 글을 고친 객체에서 달라져도 되는 갈래 */
const WORDS: ReadonlySet<ChangeKind> = new Set(['text', 'dim', 'attr', 'block']);
/** 글을 고치면 다시 짓는 치수와 표에서는 글에 따라 달라지는 값(문자의 가운데 · 행 높이)도 다르다. 이름 붙은 값(축척 · 스타일 · 도면층 …)은 그대로여야 한다 */
const rebuilt = (e: Entity, d: Detail): boolean =>
  // R2000까지의 표는 그림 블록(*T)의 참조로 적혀 있다
  (e.type === 'DIMENSION' || e.type === 'ACAD_TABLE' || (e.type === 'INSERT' && drawn(e.block))) && ((d.kind === 'prop' && d.label === REST) || d.kind === 'shape');

/** 모든 도면층이 보이는 도면 */
const allShown = (doc: CadDocument): CadDocument => ({ ...doc, layers: new Map([...doc.layers].map(([k, l]) => [k, l.off || l.frozen ? { ...l, off: false, frozen: false } : l])) });

/** 블록 안의 객체를 종류마다 센 것 */
function census(b: BlockDef): string {
  const n = new Map<string, number>();
  // R2000까지의 표는 그림 블록의 참조로, R12의 폴리선은 옛 종류로 적혀 있다: 표 하나, 폴리선 하나인 것은 같다
  for (const e of b.entities) ((k) => n.set(k, (n.get(k) ?? 0) + 1))(isEditableTable(e) ? 'ACAD_TABLE' : family(e));
  return [...n].sort(([x], [y]) => (x < y ? -1 : 1)).join();
}

function outline(doc: CadDocument): Set<string> {
  const out = new Set<string>();
  for (const [k, b] of doc.blocks) if (!drawn(b.name)) out.add(`b ${k} ${census(b)}`);
  for (const [n, table] of [['l', doc.layers], ['t', doc.textStyles], ['d', doc.dimStyles], ['n', doc.linetypes]] as const) for (const k of table.keys()) out.add(`${n} ${k}`);
  for (const l of doc.layouts) out.add(`p ${l.name} ${l.tabOrder}`);
  return out;
}

/** 객체의 핸들로 그 객체를 찾는다. 핸들이 없던 도면(R12 DXF)은 다시 읽으면 번호가 달라질 수 있어 놓인 차례로 찾는다 */
function finder(before: CadDocument, after: CadDocument): (handle: string) => Entity | undefined {
  if (!before.handlesMade && !after.handlesMade) return (h) => after.entityIndex.get(h);
  const at = new Map<string, [string, number]>();
  for (const [k, b] of before.blocks) b.entities.forEach((e, i) => at.set(e.handle, [k, i]));
  return (h) => {
    const spot = at.get(h);
    return spot && after.blocks.get(spot[0])?.entities[spot[1]];
  };
}

/** 객체에 든 글을 자리마다 */
function slotsOf(e: Entity, doc: CadDocument): TextSlot[] {
  const fixed = constantOf(e);
  return fixed ? [{ kind: 'attrib', mode: fixed.mtext ? 'mtext' : 'text', src: fixed.mtext ? fixed.mtext.text : fixed.text }] : textSlots(e, doc, KINDS);
}
const wordsAt = (e: Entity | undefined, doc: CadDocument, handle: string): Map<string, string> => new Map(e ? slotsOf(e, doc).map((s) => [placeKey(handle, s), slotText(s.src, s.mode)]) : []);

/** 한 것: 점검에서 고친 것과 잠긴 도면층의 것도 고쳤는지(799차), 옮긴 글을 넣은 것(800차), 또는 한 고침 그대로(806차 — 개정 표시) */
export type Done = { did: FixJob; locked: boolean } | { words: WordDid } | { ops: readonly EditOp[] };

/** fixed를 주면 처음 도면에 그것만 적어 넣은 도면과 견준다 */
export async function checkEdited(first: CadDocument, after: CadDocument, changes: readonly DrawingChange[], fixed?: Done): Promise<CheckResult> {
  const words = fixed && 'words' in fixed ? fixed.words : null;
  // 한 고침을 다시 읽은 처음 도면에 그대로 하면 이래야 한다는 도면이 된다: 파일로 쓰고 읽으며 잃은 것이 드러난다
  if (fixed && 'ops' in fixed) applyOps(first, fixed.ops);
  const before = !fixed || 'ops' in fixed ? first : 'words' in fixed ? plannedWords(first, fixed.words) : planned(first, fixed.did, fixed.locked);
  const find = finder(before, after);
  const done = changes.filter((c) => !c.why);
  const missed: DrawingChange[] = [];
  /** 고친 객체의 핸들과, 다시 읽은 도면에서의 핸들 */
  const [touched, now] = [new Set<string>(), new Set<string>()];
  const by = new Map<string, DrawingChange[]>();
  for (const c of done) {
    const h = c.at.split(':')[0]!;
    const had = by.get(h);
    if (had) had.push(c);
    else by.set(h, [c]);
  }
  let other = fixed ? recordGaps(before, after, 'did' in fixed ? fixed.did : noJob()) : 0;
  // 넣은 글은 서식까지 같아야 한다
  const read = new Map<string, Map<string, TextSlot>>();
  for (const { at, src } of words?.texts ?? []) {
    const h = at.split(':')[0]!;
    const e = find(h);
    if (!read.has(h)) read.set(h, new Map(e ? slotsOf(e, after).map((s) => [placeKey(h, s), s]) : []));
    const got = read.get(h)!.get(at);
    if (!got || wordShape(got.src, got.mode) !== wordShape(src, got.mode)) other++;
  }
  for (const [h, list] of by) {
    touched.add(h);
    const e = find(h);
    if (e) now.add(e.handle);
    const got = wordsAt(e, after, h);
    const own = new Map(list.map((c) => [c.at, c]));
    // 글을 모두 지운 셀은 다시 읽으면 글의 자리가 없다: R2000까지의 표는 그림만 남아 빈 셀이 적히지 않는다(814차)
    const blank = (c: DrawingChange): boolean => c.after === '' && !!c.cell && !!e && isEditableTable(e) && !got.has(c.at);
    for (const c of list) if (got.get(c.at) !== c.after && !blank(c)) missed.push(c);
    // 같은 객체의 고치지 않은 글(다른 속성 · 다른 셀)
    for (const [at, t] of wordsAt(before.entityIndex.get(h), before, h)) if (!own.has(at) && got.get(at) !== t) other++;
  }
  // 배율을 맞춘 배치의 치수(803차): 배율은 recordGaps가 보고, 여기서는 다시 지은 그림을 봐준다
  if (fixed && 'did' in fixed) for (const { at } of fixed.did.lfac) touched.add(at);
  // 정의 안의 글을 고친 블록과, 그것을 담은 블록들
  const blocks = new Set<string>();
  for (const [k, b] of before.blocks) if (b.entities.some((e) => touched.has(e.handle))) blocks.add(k);
  for (let more = blocks.size > 0; more; ) {
    more = false;
    for (const [k, b] of before.blocks)
      if (!blocks.has(k) && b.entities.some((e) => e.type === 'INSERT' && blocks.has(tableKey(e.block)))) {
        blocks.add(k);
        more = true;
      }
  }
  const expected = (c: Change): boolean => {
    const { before: b, after: a, kinds, details } = c;
    if (!b || !a) {
      // 번호를 믿을 수 없는 도면에서 글이 통째로 바뀌면 짝을 찾지 못한다. 고친 객체의 앞뒤이면 넣은 글은 위에서 보았다
      const e = (b ?? a)!;
      const mate = b ? find(b.handle) : undefined;
      return b ? touched.has(e.handle) && (mate?.type === e.type || (isEditableTable(e) && isEditableTable(mate))) : now.has(e.handle);
    }
    if (touched.has(b.handle) && details.every((d) => WORDS.has(d.kind) || rebuilt(b, d))) return true;
    return b.type === 'INSERT' && blocks.has(tableKey(b.block)) && kinds.every((k) => k === 'block');
  };
  const [b, a] = [allShown(before), allShown(after)];
  const { spaces, added, removed } = await compareSpaces(b, a, { tolerance: 6, text: true, hatch: true, props: 127 });
  const extra: CheckResult['extra'] = [];
  for (const s of spaces) {
    if (s.whole) other++;
    for (const of of groupChanges(s.list.filter((c) => !expected(c)))) extra.push({ space: s.name, row: factsOf(of, b, a) });
  }
  const [x, y] = [outline(before), outline(after)];
  for (const k of x) if (!y.has(k)) other++;
  for (const k of y) if (!x.has(k)) other++;
  return { extra, other: other + added.length + removed.length, missed };
}
