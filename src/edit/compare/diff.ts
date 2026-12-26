/**
 * 도면 한 짝을 통째로 견주기(여러 도면 비교 — 791차). 화면과 앱을 모르고 워커에서 돈다. 모형은 COMPARE와 바뀐 것 목록(changes.ts)의 셈 그대로라, 하나씩 열어
 * 견준 목록과 줄이 같다. AutoCAD의 도면 비교는 모형만 보고 여럿을 한꺼번에 견주지 않아 아래는 모두 정한 것이다.
 *  - 배치의 종이에 그린 것도 이름이 같은 배치끼리 같은 셈으로 견준다: 표제란의 날짜나 개정 표만 바뀐 도면을 「바뀜 없음」이라고 하지 않게. 뷰포트는 자리 · 크기 ·
 *    축척 · 보는 자리 · 동결한 도면층을 본다
 *  - 거의 모두가 한 번에 같은 만큼 옮겨지거나 돌았으면 「통째로 옮겨짐」이라고 하고, 바뀐 것은 옮긴 뒤의 도면에 견주어 말한다
 *  - 비교 설정이 견주지 않는 것(해치 · 특성)만 다르면 그렇다고 말한다
 */
import type { CadDocument, Entity, Layout } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import type { NeedRef } from '../batch/pack';
import { type UnitSettings, unitSettings } from '../../core/units';
import { type Change, listChanges } from './changes';
import { type CompareResult, compareDrawings, hiddenLayers } from './match';
import { type Motion, frameOf, isShift, movedBy } from './relate';
import { numberKey } from './pairs';
import { type RowFacts, factsOf, groupChanges } from './rows';
import type { CompareOptions } from './signature';
import { matched, orderChanges } from './order';
import { spaceAsModel, viewChanges } from './viewdiff';

/** 통째로 옮겨진 만큼 */
export interface Whole {
  motion: Motion;
  /** 함께 옮겨진 것과 제자리에 남은 것의 수 */
  n: number;
  stay: number;
}

/** 공간(모형이나 배치) 하나의 견준 결과 */
export interface SpaceDiff {
  /** 배치 이름. 모형이면 빈 글 */
  name: string;
  rows: RowFacts[];
  whole: Whole | null;
  /** 차이 없는 객체의 수 */
  common: number;
  /** 모형에 든 도면 한 장(797차). 테두리 밖의 것이면 빈 글들이다 */
  sheet?: SheetName;
}

export interface SheetName {
  number: string;
  name: string;
}
/** 모형에 도면이 여럿인 두 도면을 테두리마다 견준 것 */
export interface SheetTally {
  /** 짝지은 도면의 수 */
  pairs: number;
  /** 새 도면과 지워진 도면 */
  added: SheetName[];
  removed: SheetName[];
}
/** 한 도면의 모형에 든 도면들과 저마다에 드는 객체들. 테두리는 edit/batch/modelsheets.ts가 찾는다 */
export interface SheetSide {
  list: (SheetName & { /** 놓인 자리(네 귀) */ corners: readonly { x: number; y: number }[]; keep: ReadonlySet<string> })[];
  /** 어느 테두리에도 들지 않은 것 */
  rest: ReadonlySet<string>;
}
export interface SheetSides {
  before: SheetSide;
  after: SheetSide;
}

/** 도면 한 짝의 견준 결과 */
export interface DrawingDiff {
  /** 두 파일의 바이트가 같다. 읽지 않았다 */
  same: boolean;
  /** 모형과, 두 도면에 다 있는 배치들 */
  spaces: SpaceDiff[];
  /** 새 배치와 지워진 배치의 이름 */
  added: string[];
  removed: string[];
  /** 견주지 않은 해치나 특성만 다른 데가 있다 */
  unseen: boolean;
  /** 끄거나 동결한 도면층이라 견주지 않은 객체의 수 */
  hidden: number;
  /** 뒤 도면의 단위 */
  units: UnitSettings | null;
  /** 모형을 테두리마다 견주었으면 */
  sheets?: SheetTally;
  /** 테두리가 외부 참조에 있을 수 있다: 두 도면의 참조들과, 풀어 보아야 하는 것의 열쇠(edit/batch/through.ts — 800차) */
  behind?: Record<'before' | 'after', { links?: NeedRef[]; veiled?: string[] }>;
}

/** 셈한 그대로의 결과. 줄마다 담은 객체를 들고 있어 그림을 짓는 데 쓴다(diffsheet.ts) */
export interface SpaceChanges {
  name: string;
  /** 두 도면에서의 블록 열쇠 */
  key: { before: string; after: string };
  /** 바뀐 것들. 줄로 묶기 전이고, 배치면 뷰포트의 바뀜이 끝에 든다 */
  list: Change[];
  whole: Whole | null;
  result: CompareResult;
  /** 모형에 든 도면 한 장이면 그 이름과, 거기에 드는 것만 든 두 도면 */
  sheet?: SheetName;
  docs?: { before: CadDocument; after: CadDocument };
}

const papers = (doc: CadDocument): Layout[] => doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE && doc.blocks.has(tableKey(l.blockName))).sort((a, b) => a.tabOrder - b.tabOrder);

/** 한 공간을 견준다 */
export async function compareSpace(before: CadDocument, after: CadDocument, options: CompareOptions, name: string, key: SpaceChanges['key']): Promise<SpaceChanges> {
  const [b, a] = [spaceAsModel(before, key.before), spaceAsModel(after, key.after)];
  const result = compareDrawings(a, b, options);
  const list = await listChanges({
    before: b,
    after: a,
    onlyBefore: result.onlyCompare,
    onlyAfter: result.onlyCurrent,
    renamed: result.renamed.map(([x, y]) => [y, x] as const),
    options: { ...options, hiddenLayer: hiddenLayers(a, b) ?? (() => false) },
  });
  const main = mainBunch(list, result);
  const done = main.length ? await settled(list, main, b, a, options, result) : null;
  // 제자리에 남은 것이 열에 하나를 넘지 않고, 그만큼 옮겨진 것이 절반을 넘어야 통째로 옮겨진 것이다
  const total = result.common + result.onlyCurrent.length;
  if (!done || done.whole.stay * 10 > total || done.whole.n * 2 < total) return { name, key, list, whole: null, result };
  return { name, key, ...done, result };
}

/** 가장 많은 것이 함께 옮겨진 묶음. 제자리에 남은 것이 많거나 묶음이 작으면 빈 목록 */
function mainBunch(list: readonly Change[], { common, renamed, onlyCurrent }: CompareResult): Change[] {
  const by = new Map<number, Change[]>();
  for (const c of list) {
    if (c.bunch < 0) continue;
    const had = by.get(c.bunch);
    if (had) had.push(c);
    else by.set(c.bunch, [c]);
  }
  let most: Change[] = [];
  for (const l of by.values()) if (l.length > most.length) most = l;
  // 번호가 다른 것끼리 같다고 한 것은, 옮겨 온 것이 똑같은 다른 것의 자리에 놓인 것일 수 있어 제자리에 남은 것으로 세지 않는다
  const total = common + onlyCurrent.length;
  return most.length < 2 || (common - renamed.length) * 10 > total || most.length * 10 < total ? [] : most;
}

/** 함께 옮겨진 것들의 대표점으로 옮김을 꼭 맞춘다. 하나의 각으로 정하면 좌표가 큰 도면(측량 좌표)의 끝에서 벌어진다 */
function fitted(main: readonly Change[], before: CadDocument, after: CadDocument): Motion {
  const { motion: t } = main[0]! as { motion: Motion };
  const step = Math.ceil(main.length / 2000);
  const pts = main.flatMap((c, i) => (i % step ? [] : [[frameOf(c.before!, before).at, frameOf(c.after!, after).at] as const]));
  const [b0, a0] = pts[0]!;
  const n = pts.length;
  // 첫 점에서 잰 만큼으로 셈해 큰 좌표의 끝자리를 잃지 않는다
  const mean = (k: 0 | 1, o: { x: number; y: number }): { x: number; y: number } => pts.reduce((m, p) => ({ x: m.x + (p[k].x - o.x) / n, y: m.y + (p[k].y - o.y) / n }), { x: 0, y: 0 });
  const [mb, ma] = [mean(0, b0), mean(1, a0)];
  const flip = t.mirror ? -1 : 1;
  let [dot, cross] = [0, 0];
  for (const [b, a] of pts) {
    const [bx, by, ax, ay] = [b.x - b0.x - mb.x, flip * (b.y - b0.y - mb.y), a.x - a0.x - ma.x, a.y - a0.y - ma.y];
    dot += bx * ax + by * ay;
    cross += bx * ay - by * ax;
  }
  const turned = isShift(t) ? 0 : dot || cross ? Math.atan2(cross, dot) : t.mirror ? 2 * t.angle : t.angle;
  const [c, s] = [t.scale * Math.cos(turned), t.scale * Math.sin(turned)];
  const from = { x: b0.x + mb.x, y: b0.y + mb.y };
  const to = { x: a0.x + ma.x, y: a0.y + ma.y };
  if (isShift(t)) {
    const [dx, dy] = [a0.x - b0.x + (ma.x - mb.x), a0.y - b0.y + (ma.y - mb.y)];
    return { ...t, m: [1, 0, 0, 1, dx, dy], dx, dy };
  }
  return { ...t, m: [c, s, -s * flip, c * flip, to.x - (c * from.x - s * flip * from.y), to.y - (s * from.x + c * flip * from.y)], angle: t.mirror ? turned / 2 : turned };
}

/** 공간에 그 객체들만 있는 도면 */
const onlyWith = (doc: CadDocument, entities: Entity[]): CadDocument => ({ ...doc, blocks: new Map(doc.blocks).set(MODEL_SPACE, { ...doc.blocks.get(MODEL_SPACE)!, entities }) });

/**
 * 통째로 옮겨진 도면의 바뀐 것을, 앞 도면을 그만큼 옮겨 놓고 본 것으로. 옮겨지기만 한 것은 빠지고, 묶음에 들지 않은 것은 앞 도면을 옮긴 자리에서 다시 견주고 짝짓는다:
 * 옮겨지면서 모양까지 바뀐 것은 제자리에 견주어야 같은 것인 줄 안다. 옮긴 만큼이 똑같은 것들의 사이 거리여서 옮겨 온 것이 다른 것의 자리에 놓인 것도 여기서 제 짝을 찾는다.
 * 줄의 앞 객체는 옮긴 사본이다
 */
async function settled(list: readonly Change[], main: readonly Change[], before: CadDocument, after: CadDocument, options: CompareOptions, result: CompareResult): Promise<{ list: Change[]; whole: Whole }> {
  const { bunch } = main[0]!;
  const t = fitted(main, before, after);
  const laid = (e: Entity): Entity => movedBy(e, t, before) ?? e;
  const out: Change[] = [];
  /** 앞 도면의 객체를 옮긴 것. 묶음의 것은 뒤 도면의 짝으로 바꿔 둔다 */
  const now = new Map<string, Entity>();
  const renamed: [string, string][] = [];
  const [restB, restA]: [Entity[], Entity[]] = [[], []];
  for (const c of list) {
    if (c.bunch !== bunch) {
      if (c.after) restA.push(c.after);
      if (c.before) {
        const e = laid(c.before);
        restB.push(e);
        now.set(e.handle, e);
      }
      continue;
    }
    now.set(c.before!.handle, { ...c.after!, handle: c.before!.handle });
    if (c.before!.handle !== c.after!.handle) renamed.push([c.before!.handle, c.after!.handle]);
    const details = c.details.filter((d) => d.label || (d.kind !== 'move' && d.kind !== 'turn'));
    if (details.length) out.push({ ...c, before: laid(c.before!), details, kinds: c.kinds.filter((k) => details.some((d) => d.kind === k)), motion: null, bunch: -1 });
  }
  for (const [a, b] of result.renamed) {
    const e = laid(before.entityIndex.get(b)!);
    restA.push(after.entityIndex.get(a)!);
    restB.push(e);
    now.set(b, e);
  }
  const hiddenLayer = hiddenLayers(after, before) ?? (() => false);
  const r = compareDrawings(onlyWith(after, restA), onlyWith(before, restB), { ...options, hiddenLayer });
  // 옮겨 놓아도 제 짝을 찾지 못한 둘은 처음에 본 대로 제자리에 남은 것이다
  const [aloneA, aloneB] = [new Set(r.onlyCurrent), new Set(r.onlyCompare)];
  let stay = result.common - result.renamed.length;
  for (const [a, b] of result.renamed) {
    if (!aloneA.has(a) || !aloneB.has(b)) continue;
    aloneA.delete(a);
    aloneB.delete(b);
    now.set(b, { ...after.entityIndex.get(a)!, handle: b });
    renamed.push([b, a]);
    stay++;
  }
  const whole = { motion: t, n: main.length + r.common, stay };
  if (!aloneA.size && !aloneB.size) return { list: out, whole };
  const entityIndex = new Map(before.entityIndex);
  for (const [k, e] of now) entityIndex.set(k, e);
  const moved = { ...onlyWith(before, before.blocks.get(MODEL_SPACE)!.entities.map((e) => now.get(e.handle) ?? e)), entityIndex };
  const again = await listChanges({ before: moved, after, onlyBefore: [...aloneB], onlyAfter: [...aloneA], renamed: [...renamed, ...r.renamed.map(([x, y]) => [y, x] as [string, string])], options: { ...options, hiddenLayer } });
  return { list: [...out, ...again], whole };
}

/** 모형에 든 도면의 짝: 번호가 같은 것, 없으면 이름이 같은 것, 그것도 없으면 같은 자리의 것. 번호나 이름이 겹치면 자리가 가장 가까운 것끼리 */
export function pairSheets(before: SheetSide['list'], after: SheetSide['list']): [number, number][] {
  const out: [number, number][] = [];
  const [olds, news] = [new Set(before.keys()), new Set(after.keys())];
  const far = (b: number, a: number): number => ((p, q) => Math.hypot(p.x - q.x, p.y - q.y))(before[b]!.corners[0]!, after[a]!.corners[0]!);
  const size = (s: SheetSide['list'][number]): number => ((p, q) => Math.hypot(p.x - q.x, p.y - q.y))(s.corners[0]!, s.corners[2]!);
  const rules = [(b: number, a: number) => !!before[b]!.number && numberKey(before[b]!.number) === numberKey(after[a]!.number), (b: number, a: number) => !(before[b]!.number && after[a]!.number) && !!before[b]!.name && numberKey(before[b]!.name) === numberKey(after[a]!.name), (b: number, a: number) => !(before[b]!.number && after[a]!.number) && far(b, a) < 0.01 * size(after[a]!)];
  for (const same of rules) {
    const list = [...news].flatMap((a) => [...olds].flatMap((b) => (same(b, a) ? [{ a, b, d: far(b, a) }] : []))).sort((x, y) => x.d - y.d);
    for (const { a, b } of list)
      if (news.has(a) && olds.has(b)) {
        out.push([b, a]);
        news.delete(a);
        olds.delete(b);
      }
  }
  return out.sort((x, y) => x[1] - y[1]);
}

/** 모형을 테두리마다 견준다. 끝에 테두리 밖의 것 */
async function compareSheets(before: CadDocument, after: CadDocument, options: CompareOptions, s: SheetSides): Promise<{ spaces: SpaceChanges[]; tally: SheetTally }> {
  const part = (doc: CadDocument, keep: ReadonlySet<string>): CadDocument => onlyWith(doc, doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => keep.has(e.handle)));
  const one = async (sheet: SheetName, b: ReadonlySet<string>, a: ReadonlySet<string>): Promise<SpaceChanges> => {
    const docs = { before: part(before, b), after: part(after, a) };
    return { ...(await compareSpace(docs.before, docs.after, options, '', { before: MODEL_SPACE, after: MODEL_SPACE })), sheet, docs };
  };
  const nameOf = ({ number, name }: SheetName): SheetName => ({ number, name });
  const pairs = pairSheets(s.before.list, s.after.list);
  const spaces: SpaceChanges[] = [];
  for (const [b, a] of pairs) spaces.push(await one(nameOf(s.after.list[a]!), s.before.list[b]!.keep, s.after.list[a]!.keep));
  spaces.push(await one({ number: '', name: '' }, s.before.rest, s.after.rest));
  const lone = (list: SheetSide['list'], i: 0 | 1): SheetName[] => list.flatMap((x, k) => (pairs.some((p) => p[i] === k) ? [] : [nameOf(x)]));
  return { spaces, tally: { pairs: pairs.length, added: lone(s.after.list, 1), removed: lone(s.before.list, 0) } };
}

/** 도면 전체의 도면이 옮겨진 만큼: 테두리마다 견주었으면 모두가 같은 만큼 옮겨졌을 때만 */
function wholeOf(spaces: readonly SpaceChanges[]): Whole | null {
  const [first, ...more] = spaces.filter((s) => s.result.common + s.list.length > 0 || s.whole);
  const same = (a: Whole, b: Whole | null): boolean => !!b && a.motion.m.every((v, i) => Math.abs(v - b.motion.m[i]!) <= 1e-6 * (1 + Math.abs(v)));
  return first?.whole && more.every((s) => same(first.whole!, s.whole)) ? first.whole : null;
}

/** 모형과, 이름이 같은 배치들을 견준다. sheets를 주면 모형은 테두리마다 견준다(797차). order면 그리는 차례만 바뀐 것도 말한다(808차): 쓴 파일을 확인하는 셈은 보지 않는다 */
export async function compareSpaces(before: CadDocument, after: CadDocument, options: CompareOptions, sheets?: SheetSides | null, order = false): Promise<{ spaces: SpaceChanges[]; added: string[]; removed: string[]; sheets?: SheetTally }> {
  const old = new Map(papers(before).map((l) => [tableKey(l.name), l]));
  const now = papers(after);
  const split = sheets ? await compareSheets(before, after, options, sheets) : null;
  const spaces = split?.spaces ?? [await compareSpace(before, after, options, '', { before: MODEL_SPACE, after: MODEL_SPACE })];
  const whole = wholeOf(spaces);
  const added: string[] = [];
  for (const l of now) {
    const was = old.get(tableKey(l.name));
    if (!was) {
      added.push(l.name);
      continue;
    }
    old.delete(tableKey(l.name));
    const s = await compareSpace(before, after, options, l.name, { before: tableKey(was.blockName), after: tableKey(l.blockName) });
    s.list.push(...viewChanges(before, was, after, l, 10 ** -options.tolerance, whole));
    spaces.push(s);
  }
  if (order)
    for (const s of spaces)
      if (!s.whole) s.list.push(...orderChanges(s.docs?.before ?? spaceAsModel(before, s.key.before), s.docs?.after ?? spaceAsModel(after, s.key.after), matched(s.result), hiddenLayers(after, before)));
  return { spaces, added, removed: [...old.values()].map((l) => l.name), ...(split ? { sheets: split.tally } : {}) };
}

/** 모형에서 놓인 자리만 달라진 도면은 바뀐 것이 아니다 */
const told = (s: SpaceChanges): Whole | null => (s.sheet && s.whole && isShift(s.whole.motion) ? null : s.whole);

export async function diffDrawings(before: CadDocument, after: CadDocument, options: CompareOptions, sides?: SheetSides | null): Promise<DrawingDiff> {
  const { spaces, added, removed, sheets } = await compareSpaces(before, after, options, sides, true);
  const full = options.text && options.hatch && options.props === 127;
  const all = { ...options, text: true, hatch: true, props: 127 };
  const unseen =
    !full &&
    spaces.some(({ key, whole, result, docs }) => {
      // 통째로 옮겨진 공간은 모두 달라 가를 수 없다
      if (whole) return false;
      const r = compareDrawings(docs?.after ?? spaceAsModel(after, key.after), docs?.before ?? spaceAsModel(before, key.before), all);
      return r.onlyCurrent.length !== result.onlyCurrent.length || r.onlyCompare.length !== result.onlyCompare.length;
    });
  return {
    same: false,
    // 테두리 밖에 아무것도 없으면 적지 않는다
    spaces: spaces.filter((s) => !s.sheet || s.sheet.number || s.sheet.name || s.list.length || s.result.common).map((s) => ({ name: s.name, rows: groupChanges(s.list).map((of) => factsOf(of, before, after)), whole: told(s), common: s.result.common, ...(s.sheet ? { sheet: s.sheet } : {}) })),
    added,
    removed,
    unseen,
    hidden: spaces.reduce((n, s) => n + s.result.hidden, 0),
    units: unitSettings(after),
    ...(sheets ? { sheets } : {}),
  };
}
