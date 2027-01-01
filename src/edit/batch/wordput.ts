/**
 * 도면 하나에서 옮길 글을 뽑고, 옮긴 글을 넣는다(두 말 도면 WORDSET — 800차). 워커에서 돌고 화면을 모른다. 표시는 marks.ts, 글자는 letters.ts다.
 *
 * AutoCAD의 기계 툴셋에 있는 Language Converter는 사전 파일의 구절과 견주어 원문을 바꿀 뿐이다(도움말을 읽음). 아래는 모두 정한 것이다:
 *  - 글 자리는 찾아 바꾸기(apply.ts)와 같다: 문자 · 속성 값 · 치수에 적은 글 · 다중 지시선 · 표의 칸, 블록 정의 안의 글까지. 속성의 태그와 묻는 말, 외부 참조 안은 보지 않는다.
 *    놓이지 않은 블록 안의 글은 뽑지 않고 몇 개인지만 센다
 *  - 아래에 덧붙이기: 여러 줄 문자 · 지시선 · 칸 · 치수에는 다음 줄로, 한 줄 문자에는 같은 서식의 새 문자를 줄 간격(글자 높이의 5/3)만큼 아래에. 한 줄 속성에는 줄을 더할 수 없어 옆에 넣는다
 *  - 넘침: 글을 두른 칸, 두른 칸이 없으면 이웃 글과 새로 걸치는 곧은 선, 표는 열의 폭(와 행의 높이), 두 점에 맞춘 글은 눌린 만큼. 전에도 넘던 것은 더 넘을 때만 말한다
 *  - 넘치면 옮긴 글의 폭만 고른 한도까지 줄인다. 그래도 넘치면 줄이지 않고 넣고, 넘친다고 말한다. 치수의 글은 줄이지 않고, 이웃의 글이나 이웃 치수의 글과 새로 겹치면 말한다(807차)
 *  - 일의 양: 고칠 글이 있는 블록마다 그 안의 객체를 한 번 펼치고, 글이 선 방향마다 선을 한 번 돌리고, 넣는 글마다 둘레의 선과 가까운 글만 본다. 표는 칸마다 저의 행만 본다
 */
import type { CadDocument, DimensionEntity, Entity, InsertEntity, MTextEntity, MLeaderEntity, TextEntity, TextStyle, Vec3 } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { dimDisplayText } from '../../app/inquiry';
import type { TextEngine, TextLayout } from '../../text/layout';
import { LINE_STEP } from '../../text/linestep';
import { fmtAt, parseRich } from '../../text/mtextedit';
import { type FindKind, type TextSlot, textSlots, writeSlot } from '../annot/textslots';
import { generateDimensionGeometry } from '../dim/generate';
import { type TextBox, measureText } from '../dim/textbox';
import { withDimVarsCache } from '../dim/vars';
import { type Affine, affApply, affIdentity } from '../geom/math';
import { mtextDir } from '../geom/xtext';
import { type EditOp, EditSession, cloneEntity, isLayoutBlock } from '../session';
import { isShown } from '../nested';
import { isEditableTable } from '../table/entity';
import { rowMeasurer } from '../table/measure';
import { cellTextHeight, cellTextStyle, colOffset, fitRowHeights, mergeAt, setTexts, tableHeight } from '../table/model';
import { readTable } from '../table/read';
import { constantOf, editDrawing, skipped } from './apply';
import { type CellEdit, type DrawingChange, placeKey } from './job';
import { lackingLetters } from './letters';
import { type BuildOptions, type InsertHow, brokenMarks, buildWords, markUp, tidy, unmarked, wordKey, wovenText } from './marks';
import { type Rect, type Word, Plane, SheetInk } from './titleplane';
import type { WordDid, WordJob, WordLine, WordOver, WordPlace, WordSheet } from './words';

const KINDS: ReadonlySet<FindKind> = new Set(['text', 'attrib', 'dim', 'table', 'mleader']);

/** 블록 정의마다 화면에 놓인 수. 외부 참조와 그 안은 뺀다 */
function placings(doc: CadDocument): Map<string, number> {
  const out = new Map<string, number>();
  const memo = new Map<string, Map<string, number>>();
  /** 정의 하나를 놓으면 함께 놓이는 것들 */
  const inside = (key: string, busy: readonly string[]): Map<string, number> => {
    const had = memo.get(key);
    if (had) return had;
    const n = new Map<string, number>();
    for (const e of doc.blocks.get(key)?.entities ?? []) {
      if (e.type !== 'INSERT') continue;
      const to = tableKey(e.block);
      const def = doc.blocks.get(to);
      if (!def || skipped(def) || busy.includes(to)) continue;
      const k = Math.max(1, e.columnCount || 1) * Math.max(1, e.rowCount || 1);
      n.set(to, (n.get(to) ?? 0) + k);
      for (const [b, m] of inside(to, [...busy, to])) n.set(b, (n.get(b) ?? 0) + m * k);
    }
    memo.set(key, n);
    return n;
  };
  for (const key of doc.blocks.keys()) if (isLayoutBlock(key)) for (const [b, m] of inside(key, [key])) out.set(b, (out.get(b) ?? 0) + m);
  return out;
}

interface Target {
  key: string;
  e: Entity;
  index: number;
  s: TextSlot;
  at: string;
  place: WordPlace;
}

/** 글 자리들: 모형, 배치를 탭의 차례로, 블록 정의. 그 안에서는 놓인 차례다 */
function targets(doc: CadDocument): { list: Target[]; idle: number } {
  const uses = placings(doc);
  const names = new Map(doc.layouts.map((l) => [tableKey(l.blockName), l.name]));
  const list: Target[] = [];
  let idle = 0;
  const tabs = new Map(doc.layouts.map((l) => [tableKey(l.blockName), l.tabOrder]));
  const order = (key: string): number => (key === MODEL_SPACE ? -1 : isLayoutBlock(key) ? (tabs.get(key) ?? 1e6) : 1e7);
  for (const [key, b] of [...doc.blocks].sort(([x], [y]) => order(x) - order(y))) {
    const inBlock = !isLayoutBlock(key);
    if (inBlock && skipped(b)) continue;
    const n = uses.get(key) ?? 0;
    const place = inBlock ? b.name : key === MODEL_SPACE ? '' : (names.get(key) ?? b.name);
    b.entities.forEach((e, index) => {
      const fixed = inBlock ? constantOf(e) : null;
      const slots: TextSlot[] = fixed ? [{ kind: 'attrib', mode: fixed.mtext ? 'mtext' : 'text', src: fixed.mtext ? fixed.mtext.text : fixed.text, tag: fixed.tag }] : textSlots(e, doc, KINDS);
      for (const s of slots) {
        const m = markUp(s.src, s.mode);
        if (!unmarked(m.text).trim() || s.hidden) continue;
        if (inBlock && !n) {
          idle++;
          continue;
        }
        const at = placeKey(e.handle, s);
        const hold = s.field ? ('field' as const) : s.shut ? ('cell' as const) : undefined;
        const locked = !!doc.layers.get(tableKey(e.layer))?.locked;
        list.push({ key, e, index, s, at, place: { at, kind: s.kind, place, inBlock, layer: e.layer, ...m, ...(s.tag === undefined ? {} : { tag: s.tag }), ...(inBlock ? { uses: n } : {}), ...(locked ? { locked: true as const } : {}), ...(hold ? { hold } : {}) } });
      }
    });
  }
  return { list, idle };
}

export function readWords(doc: CadDocument): WordSheet {
  const { list, idle } = targets(doc);
  return { places: list.map((t) => t.place), xrefs: [...doc.blocks.values()].filter((b) => b.flags & 4).map((b) => b.name), idle };
}

// --- 자리 재기 ------------------------------------------------------------------------

type One = Pick<TextEntity, 'text' | 'height' | 'rotation' | 'widthFactor' | 'oblique' | 'generation' | 'halign' | 'valign' | 'insert' | 'alignPoint' | 'style'>;
const finite = (l: TextLayout): boolean => [l.minX, l.minY, l.maxX, l.maxY].every(Number.isFinite);

/** 문자 객체 하나의 네 귀를 그 블록의 자리로 */
class Ruler {
  constructor(
    private readonly doc: CadDocument,
    readonly text: TextEngine,
    /** 새로 만들 스타일 */
    readonly styles: ReadonlyMap<string, TextStyle>,
  ) {}
  style = (name: string): TextStyle | undefined => this.styles.get(tableKey(name)) ?? this.doc.textStyles.get(tableKey(name));

  line(e: One, m: Affine): [number, number][] | null {
    const l = this.text.layoutText({ ...e, style: this.style(e.style) });
    if (!finite(l)) return null;
    // 돌린 글의 상자는 돌린 뒤의 것이라, 돌리지 않고 재어 그 자리로 돌린다
    const [ax, ay] = [e.insert.x, e.insert.y];
    const flat = this.text.layoutText({ ...e, rotation: 0, insert: { x: 0, y: 0 }, ...(e.alignPoint ? { alignPoint: turned(e.alignPoint.x - ax, e.alignPoint.y - ay, -e.rotation) } : {}), style: this.style(e.style) });
    return corners(flat).map(([x, y]) => {
      const p = turned(x, y, e.rotation);
      const q = affApply(m, { x: p.x + ax, y: p.y + ay });
      return [q.x, q.y];
    });
  }
  rich(e: Pick<MTextEntity, 'text' | 'height' | 'width' | 'attachment' | 'lineSpacingStyle' | 'lineSpacingFactor'>, style: TextStyle | undefined, at: Vec3, dir: { x: number; y: number }, m: Affine): [number, number][] | null {
    const l = this.text.layoutMText({ text: e.text, height: e.height, width: e.width, attachment: e.attachment, lineSpacingStyle: e.lineSpacingStyle, lineSpacingFactor: e.lineSpacingFactor, style });
    if (!finite(l)) return null;
    const a = Math.atan2(dir.y, dir.x);
    return corners(l).map(([x, y]) => {
      const p = turned(x, y, a);
      const q = affApply(m, { x: p.x + at.x, y: p.y + at.y });
      return [q.x, q.y];
    });
  }
  of(e: TextEntity | MTextEntity, m: Affine): [number, number][] | null {
    return e.type === 'MTEXT' ? this.rich(e, this.style(e.style), e.insert, mtextDir(e), m) : this.line(e, m);
  }
  leader(e: MLeaderEntity, m: Affine): [number, number][] | null {
    const t = e.context.text!;
    const style = [t.styleHandle, e.textStyleHandle].flatMap((h) => (h ? ([...this.doc.textStyles.values()].find((s) => s.handle === h) ?? []) : []))[0];
    return this.rich({ text: t.text, height: e.context.textHeight, width: t.width, attachment: t.attachment >= 1 && t.attachment <= 3 ? t.attachment : 1, lineSpacingStyle: t.lineSpacingStyle, lineSpacingFactor: t.lineSpacingFactor }, style, t.location, t.direction, m);
  }
}
/** 치수의 글이 놓이는 네 귀(807차). 기운 평면의 치수면 null */
function dimSpot(doc: CadDocument, d: DimensionEntity): [number, number][] | null {
  if (d.extrusion && !(d.extrusion.z > 0.999)) return null;
  let box: TextBox | null = null;
  const g = generateDimensionGeometry(doc, d, { measureText: (t, h, s) => (box = measureText(t, h, s)) });
  const text = g.entities.find((e) => e.type === 'MTEXT');
  const { w, h } = (box as TextBox | null) ?? { w: 0, h: 0 };
  if (!(w > 0) || text?.type !== 'MTEXT') return null;
  const dir = mtextDir(text);
  return corners({ minX: -w / 2, minY: -h / 2, maxX: w / 2, maxY: h / 2 }).map(([x, y]) => ((p) => [p.x + g.textMid.x, p.y + g.textMid.y] as [number, number])(turned(x, y, Math.atan2(dir.y, dir.x))));
}
const turned = (x: number, y: number, a: number): { x: number; y: number } => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });
const corners = (l: Pick<TextLayout, 'minX' | 'minY' | 'maxX' | 'maxY'>): [number, number][] => [[l.minX, l.minY], [l.maxX, l.minY], [l.maxX, l.maxY], [l.minX, l.maxY]];
const boxIn = (plane: Plane, pts: readonly [number, number][]): Rect => {
  const r: Rect = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    const p = plane.to(x, y);
    [r[0], r[1], r[2], r[3]] = [Math.min(r[0], p.x), Math.min(r[1], p.y), Math.max(r[2], p.x), Math.max(r[3], p.y)];
  }
  return r;
};
/** 칸 밖으로 나간 만큼. 네 쪽 가운데 가장 많은 것 */
const beyond = (cell: Rect, b: Rect): number => Math.max(0, cell[0] - b[0], b[2] - cell[2], cell[1] - b[1], b[3] - cell[3]);
/** 두 네모가 겹친 깊이 */
const deep = (a: Rect, b: Rect): number => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) < 0 ? 0 : Math.max(0, Math.min(Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])));
/** 어긋나도 되는 만큼: 글자 높이의 몇 배 */
const SLACK = 0.1;

interface Seat {
  at: string;
  text: string;
  pts: [number, number][];
}
/** 글이 든 블록 하나: 선과 글들 */
class Site {
  private readonly ink: SheetInk;
  private readonly planes = new Map<number, Plane>();
  readonly seats: Seat[] = [];
  private readonly words = new Map<string, Word>();
  /** dims = 치수의 글도 이웃으로 본다: 치수의 글을 옮길 때만. 나란한 치수의 글끼리 걸리기 쉽다 */
  constructor(doc: CadDocument, key: string, ruler: Ruler, dims: boolean) {
    this.ink = new SheetInk(doc, key, new Map());
    for (const w of this.ink.words) {
      if (!this.words.has(w.at)) this.words.set(w.at, w);
      const pts = w.of ? ruler.of(w.of, w.m!) : null;
      if (pts) this.seats.push({ at: w.at, text: w.text, pts });
    }
    for (const e of doc.blocks.get(key)?.entities ?? []) {
      const pts = e.type === 'MULTILEADER' && e.contentType === 2 && e.context.text ? ruler.leader(e, affIdentity()) : null;
      if (pts && e.type === 'MULTILEADER') this.seats.push({ at: e.handle, text: e.context.text!.text, pts });
      const own = dims && e.type === 'DIMENSION' && isShown(doc, e, !isLayoutBlock(key)) ? dimSpot(doc, e) : null;
      if (own && e.type === 'DIMENSION') this.seats.push({ at: e.handle, text: dimDisplayText(doc, e).text, pts: own });
    }
  }
  /** 글의 방향으로 돌린 자리. 90도마다 같은 평면이다 */
  plane(dir: number): Plane {
    const q = Math.PI / 2;
    let t = dir - Math.floor(dir / q) * q;
    if (q - t < 1e-6) t = 0;
    const key = Math.round(t * 1e6);
    let p = this.planes.get(key);
    if (!p) this.planes.set(key, (p = new Plane([], this.ink.segments(), t)));
    return p;
  }
  word = (at: string): Word | undefined => this.words.get(at);

  private readonly nets = new Map<Plane, Net>();
  /** 그 평면에서 본 글들의 상자. more = 넣은 뒤의 상자들(자리 → 상자) */
  net(plane: Plane, more: (at: string) => Rect | undefined): Net {
    let n = this.nets.get(plane);
    if (!n) {
      const all = this.seats.map((s): { s: Seat; box: Rect; all: Rect } => {
        const [box, b] = [boxIn(plane, s.pts), more(s.at)];
        return { s, box, all: b ? [Math.min(b[0], box[0]), Math.min(b[1], box[1]), Math.max(b[2], box[2]), Math.max(b[3], box[3])] : box };
      });
      n = new Net(4 * (all.reduce((k, { all: b }) => k + Math.max(b[2] - b[0], b[3] - b[1]), 0) / (all.length || 1)) || 1);
      for (const x of all) n.put(x, x.all);
      this.nets.set(plane, n);
    }
    return n;
  }
}
/** 상자들을 바둑판에 담아 가까운 것만 꺼낸다 */
class Net {
  constructor(private readonly step: number) {}
  private readonly cells = new Map<string, { s: Seat; box: Rect }[]>();
  /** 여러 칸에 걸친 것도 한 번만. 아주 긴 것은 따로 둔다 */
  private readonly wide: { s: Seat; box: Rect }[] = [];
  private each(b: Rect, see: (key: string) => void): boolean {
    const [i0, i1, j0, j1] = [b[0], b[2], b[1], b[3]].map((v) => Math.floor(v / this.step)) as [number, number, number, number];
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 256) return false;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) see(`${i} ${j}`);
    return true;
  }
  put(x: { s: Seat; box: Rect }, b: Rect): void {
    const ok = this.each(b, (k) => {
      const l = this.cells.get(k);
      if (l) l.push(x);
      else this.cells.set(k, [x]);
    });
    if (!ok) this.wide.push(x);
  }
  near(b: Rect): Iterable<{ s: Seat; box: Rect }> {
    const out = new Set(this.wide);
    if (!this.each(b, (k) => this.cells.get(k)?.forEach((x) => out.add(x)))) for (const l of this.cells.values()) for (const x of l) out.add(x);
    return out;
  }
}

// --- 넣기 ----------------------------------------------------------------------------

/** 넣을 글 하나의 생각 */
interface Plan {
  t: Target;
  to: string;
  line: WordLine;
  how: InsertHow;
  /** 그 폭으로 지은 글. 한 줄 문자의 아래면 새 문자의 글 */
  src: (k: number) => string;
  /** 새 스타일(한 줄 문자의 글꼴을 바꿀 때) */
  style?: TextStyle;
  k: number;
}

const LEAST = 0.02;

/** 옮긴 글을 넣는다. 문서를 바로 고친다. group = 열린 도면에서 한 번에 되돌릴 묶음(801차) */
export function putWords(doc: CadDocument, session: EditSession, job: WordJob, engine: TextEngine, group?: number): { changes: DrawingChange[]; lines: WordLine[]; did: WordDid } {
  const want = new Map(job.pairs.map(([a, b]) => [wordKey(a), tidy(b)]));
  const spots = new Map(job.spots?.map(([at, to]) => [at, tidy(to)]));
  const step = { label: 'WORDSET', ...(group === undefined ? {} : { group }) };
  const did: WordDid = { texts: [], looks: [], adds: [], styles: [] };
  const lines: WordLine[] = [];
  const plans: Plan[] = [];
  const styles = new Map<string, TextStyle>();
  const ruler = new Ruler(doc, engine, styles);
  const tables = new Map<Entity, ReturnType<typeof readTable>>();
  const twin = twins(doc);

  for (const t of targets(doc).list) {
    const to = spots.get(t.at) ?? want.get(wordKey(t.place.text));
    if (!to || wordKey(to) === wordKey(t.place.text)) continue;
    const { s, e } = t;
    const single = s.mode === 'text';
    // 한 줄 속성에는 줄을 더할 수 없고, 정의에 새 문자를 더하면 값과 따로 논다
    const how: InsertHow = job.how === 'below' && single && s.kind === 'attrib' ? 'beside' : job.how;
    const line: WordLine = { at: t.at, kind: s.kind, place: t.place.place, inBlock: t.place.inBlock, ...(t.place.tag === undefined ? {} : { tag: t.place.tag }), before: t.place.text, after: to, how };
    lines.push(line);
    if (t.place.hold || (t.place.locked && !job.locked) || brokenMarks(t.place.text, to).length) {
      line.why = t.place.hold ?? (t.place.locked && !job.locked ? 'locked' : 'marks');
      continue;
    }
    const base = ruler.style(styleOf(doc, t, tables));
    const inline = single ? undefined : fmtAt(parseRich(s.src, { mode: 'mtext' }), 1).font;
    const letters = lackingLetters(unmarked(to), base, engine, inline);
    if (letters) line.letters = letters;
    if (letters && !job.font) {
      line.why = 'font';
      continue;
    }
    const font = letters && job.font !== '*' ? job.font : undefined;
    const opt = (k: number): BuildOptions => ({ how, gap: job.gap, squeeze: k, ...(font ? { font } : {}) });
    const alone = how === 'below' && single;
    let style: TextStyle | undefined;
    if (font && single && base) {
      const name = freeStyle(doc, styles, base, font);
      style = styles.get(tableKey(name)) ?? { ...base, name, handle: session.newHandle(), font: '', bigFont: '', fontFamily: font, flags: 0 };
      styles.set(tableKey(name), style);
    }
    plans.push({ t, to, line, how, src: alone ? (k) => wovenText(s.src, s.mode, to, opt(k)) : (k) => buildWords(s.src, s.mode, to, opt(k)), ...(style ? { style } : {}), k: 1 });
    if (alone && e.type === 'TEXT' && twin(t, wovenText(s.src, s.mode, to, opt(1)))) {
      line.why = 'twice';
      plans.pop();
    }
  }

  withDimVarsCache(() => measure(doc, plans, ruler, job.limit));

  // 서식까지 든 글로 넣는다: 치수의 그림과 표의 행은 찾아 바꾸기와 같은 함수가 다시 짓는다
  const cells: CellEdit[] = [];
  const extra: EditOp[] = [];
  for (const p of plans) if (!isAlone(p)) cells.push({ at: p.t.at, value: '', raw: p.src(p.k) });
  const used = new Set(plans.flatMap((p) => (p.style ? [tableKey(p.style.name)] : [])));
  for (const [key, st] of styles) if (used.has(key)) (extra.push({ kind: 'textStyle', key, before: null, after: st }), did.styles.push(st));
  if (extra.length) session.commit({ ...step, ops: extra.splice(0) });
  const changes = editDrawing(doc, { attribs: [], finds: [], kinds: [], blocks: true, locked: true, cells, only: [] }, engine, false, { session, ...step });
  for (const c of cells) did.texts.push({ at: c.at, src: c.raw! });

  const looks = new Map<string, { key: string; index: number; list: Plan[] }>();
  for (const p of plans) {
    const { t } = p;
    if (isAlone(p)) {
      const entity = below(doc, session, p);
      extra.push({ kind: 'add', block: t.key, entity });
      did.adds.push({ block: t.key, entity });
    } else if (t.s.mode === 'text' && (p.k !== 1 || p.style)) {
      const had = looks.get(t.e.handle);
      if (had) had.list.push(p);
      else looks.set(t.e.handle, { key: t.key, index: t.index, list: [p] });
    }
  }
  for (const [handle, { key, index, list }] of looks) {
    const before = doc.entityIndex.get(handle)!;
    const after = cloneEntity(before);
    for (const p of list) {
      const one = (after.type === 'INSERT' ? after.attribs[p.t.s.attrib!] : after) as TextEntity;
      const look = { ...(p.k !== 1 ? { widthFactor: squeezed(one.widthFactor, p.k) } : {}), ...(p.style ? { style: p.style.name } : {}) };
      Object.assign(one, look);
      did.looks.push({ at: p.t.at, ...look });
    }
    extra.push({ kind: 'modify', block: key, before, after, index });
  }
  if (extra.length) session.commit({ ...step, ops: extra });
  return { changes, lines, did };
}
const squeezed = (was: number, k: number): number => +((was > 0 ? was : 1) * k).toFixed(4);
const isAlone = (p: Plan): boolean => p.how === 'below' && p.t.s.mode === 'text';

/** 글의 스타일 이름. tables = 읽어 둔 표들 */
function styleOf(doc: CadDocument, { e, s }: Target, tables: Map<Entity, ReturnType<typeof readTable>>): string {
  if (s.cell) {
    if (!tables.has(e)) tables.set(e, isEditableTable(e) ? readTable(e, doc) : null);
    const t = tables.get(e);
    return t ? cellTextStyle(t.data, t.style, s.cell.r, s.cell.c) : 'Standard';
  }
  if (e.type === 'INSERT') return e.attribs[s.attrib!]?.style ?? 'Standard';
  if (e.type === 'MULTILEADER') return [...doc.textStyles.values()].find((x) => x.handle === (e.context.text?.styleHandle ?? e.textStyleHandle))?.name ?? 'Standard';
  if (e.type === 'DIMENSION') {
    const vars = doc.dimStyles.get(tableKey(e.dimStyle))?.vars;
    const own = vars?.DIMTXSTY;
    return typeof own === 'string' ? ([...doc.textStyles.values()].find((x) => x.name === own || x.handle === own)?.name ?? 'Standard') : 'Standard';
  }
  return (e as TextEntity).style ?? 'Standard';
}
/** 그 글꼴로 적는 스타일의 이름. 같은 것이 이미 있으면 그것 */
function freeStyle(doc: CadDocument, own: ReadonlyMap<string, TextStyle>, base: TextStyle, font: string): string {
  const name = `${base.name} ${font}`;
  for (let i = 1; ; i++) {
    const n = i > 1 ? `${name} ${i}` : name;
    if (own.has(tableKey(n)) || !doc.textStyles.has(tableKey(n))) return n;
  }
}

/** 한 줄 문자의 다음 줄 자리로 옮긴 것 */
function shifted(e: TextEntity): Pick<TextEntity, 'insert' | 'alignPoint'> {
  const d = turned(0, -LINE_STEP * e.height * (e.generation & 4 ? -1 : 1), e.rotation);
  const move = (p: Vec3): Vec3 => ({ x: p.x + d.x, y: p.y + d.y, z: p.z });
  return { insert: move(e.insert), ...(e.alignPoint ? { alignPoint: move(e.alignPoint) } : {}) };
}
/** 그 자리에 같은 글이 이미 있는지: 두 번 넣지 않는다. 한 줄 문자를 블록과 글마다 모아 둔다 */
function twins(doc: CadDocument): (t: Target, text: string) => boolean {
  const by = new Map<string, Map<string, TextEntity[]>>();
  return ({ key, e }, text) => {
    let own = by.get(key);
    if (!own) {
      by.set(key, (own = new Map()));
      for (const x of doc.blocks.get(key)?.entities ?? []) {
        if (x.type !== 'TEXT') continue;
        const l = own.get(x.text);
        if (l) l.push(x);
        else own.set(x.text, [x]);
      }
    }
    const p = shifted(e as TextEntity).insert;
    return !!own.get(text)?.some((x) => x !== e && Math.hypot(x.insert.x - p.x, x.insert.y - p.y) < 0.2 * x.height);
  };
}
function below(doc: CadDocument, session: EditSession, p: Plan): Entity {
  const now = doc.entityIndex.get(p.t.e.handle) as TextEntity;
  const e = cloneEntity(now);
  // 원문에 딸린 자료(필드 · 연결 · 주석 축척)는 새 문자의 것이 아니다
  for (const k of ['xdata', 'xdict', 'reactors', 'dwgRaw', 'dxfRaw', 'hyperlink'] as const) delete e[k];
  return Object.assign(e, shifted(now), { handle: session.newHandle(), text: p.src(1), widthFactor: p.k === 1 ? now.widthFactor : squeezed(now.widthFactor, p.k), ...(p.style ? { style: p.style.name } : {}) });
}

/** 넘치는지 재어, 한도까지 줄이거나 넘친다고 적는다 */
function measure(doc: CadDocument, plans: readonly Plan[], ruler: Ruler, limit: number): void {
  const sites = new Map<string, Site>();
  const siteOf = (key: string): Site => {
    let s = sites.get(key);
    if (!s) sites.set(key, (s = new Site(doc, key, ruler, plans.some((p) => p.t.key === key && p.t.s.kind === 'dim'))));
    return s;
  };
  /** 그 폭으로 넣었을 때의 글의 네 귀 */
  const shape = (p: Plan, k: number): [number, number][] | null => {
    const { e, s } = p.t;
    const i = affIdentity();
    if (e.type === 'DIMENSION') return dimSpot(doc, { ...e, text: p.src(k) });
    if (e.type === 'MTEXT') return ruler.of({ ...e, text: p.src(k) }, i);
    if (e.type === 'MULTILEADER') return ruler.leader({ ...e, context: { ...e.context, text: { ...e.context.text!, text: p.src(k) } } }, i);
    const one = (e.type === 'INSERT' ? e.attribs[s.attrib!] : e) as TextEntity | undefined;
    const many = (one as { mtext?: MTextEntity } | undefined)?.mtext;
    if (many) return ruler.of({ ...many, text: p.src(k) }, i);
    if (!one || (one.type !== 'TEXT' && one.type !== 'ATTRIB' && one.type !== 'ATTDEF')) return null;
    return ruler.line({ ...one, ...(isAlone(p) ? shifted(one) : {}), text: p.src(k), widthFactor: squeezed(one.widthFactor, k), ...(p.style ? { style: p.style.name } : {}) }, i);
  };
  /** 넘치지 않는 가장 큰 폭. 한도에서도 넘치면 null */
  const widest = (ok: (k: number) => boolean): number | null => {
    if (limit >= 1 || !ok(limit)) return null;
    let [lo, hi] = [limit, 1];
    while (hi - lo > LEAST) {
      const mid = (lo + hi) / 2;
      if (ok(mid)) lo = mid;
      else hi = mid;
    }
    return Math.floor(lo * 100) / 100 >= limit ? Math.floor(lo * 100) / 100 : lo;
  };

  // 표는 한 표의 칸들을 함께 본다: 행의 높이가 서로 걸린다
  const tables = new Map<Entity, Plan[]>();
  for (const p of plans) if (p.t.s.cell) tables.set(p.t.e, [...(tables.get(p.t.e) ?? []), p]);
  for (const [e, list] of tables) tableRoom(doc, e, list, ruler.text, widest);

  const now = new Map<Plan, Rect>();
  const room = new Map<Plan, { plane: Plane; was: Rect; cell: Rect | null; h: number }>();
  for (const p of plans) {
    const { t, line } = p;
    if (t.s.cell) continue;
    const dim = t.s.kind === 'dim';
    const site = siteOf(t.key);
    const [w, own] = [site.word(t.at), site.seats.find((s) => s.at === t.at)];
    const [was, next] = [own?.pts, shape(p, 1)];
    if (!was || !next || (!w && !dim && t.s.kind !== 'mleader')) {
      line.blind = true;
      continue;
    }
    const plane = site.plane(Math.atan2(was[1]![1] - was[0]![1], was[1]![0] - was[0]![0]));
    const seat = w && plane.to(w.x, w.y);
    // 다중 지시선은 글자 높이를 안다: 상자의 높이로 보면 여러 줄일 때 옆 글을 그만큼 더 덮어도 말하지 않았다(827차)
    const h = w?.h ?? (t.e.type === 'MULTILEADER' ? t.e.context.textHeight : Math.hypot(was[3]![0] - was[0]![0], was[3]![1] - was[0]![1]));
    const cell = seat ? plane.cellAt(seat.x, seat.y, h) : null;
    room.set(p, { plane, was: boxIn(plane, was), cell, h });
    now.set(p, boxIn(plane, next));
    const fit = dim ? null : fitted(p, ruler);
    if (fit && fit.room / fit.need < limit - 1e-9) line.over = { by: 'fit', ...fit };
  }
  /** 칸을 넘는지. 넘으면 그 폭이나 높이 */
  const outside = (p: Plan, b: Rect): WordOver | null => {
    const { cell, was, h } = room.get(p)!;
    if (!cell || beyond(cell, b) <= Math.max(isAlone(p) ? 0 : beyond(cell, was), 0) + SLACK * h) return null;
    const flat = Math.max(cell[0] - b[0], b[2] - cell[2]) >= Math.max(cell[1] - b[1], b[3] - cell[3]);
    // 글이 시작하는 데부터 잰다: 칸의 앞쪽 여백은 쓸 수 없다
    return flat ? { by: 'cell', need: b[2] - b[0], room: b[2] - b[0] - Math.max(cell[0] - b[0], 0) - Math.max(b[2] - cell[2], 0) } : { by: 'cell', tall: true, need: b[3] - b[1], room: b[3] - b[1] - Math.max(cell[1] - b[1], 0) - Math.max(b[3] - cell[3], 0) };
  };
  const byAt = new Map(plans.map((p) => [`${p.t.key} ${p.t.at}`, p]));
  /** 넣은 뒤의 이웃의 상자. 폭과 평면이 같으면 다시 재지 않는다 */
  const laid = new Map<Plan, { k: number; plane: Plane; box: Rect }>();
  const nowBox = (o: Plan, plane: Plane, pts: [number, number][]): Rect => {
    const had = laid.get(o);
    if (had && had.k === o.k && had.plane === plane) return had.box;
    const box = boxIn(plane, shape(o, o.k) ?? pts);
    laid.set(o, { k: o.k, plane, box });
    return box;
  };
  /** 새로 겹친 이웃 글 */
  const hits = (p: Plan, b: Rect): WordOver | null => {
    const { plane, was, h } = room.get(p)!;
    const net = siteOf(p.t.key).net(plane, (at) => ((o) => (o && !isAlone(o) && now.has(o) ? nowBox(o, plane, []) : undefined))(byAt.get(`${p.t.key} ${at}`)));
    for (const { s, box: first } of net.near(b)) {
      if (s.at === p.t.at && !isAlone(p)) continue;
      const o = byAt.get(`${p.t.key} ${s.at}`);
      const other = o && o !== p && !isAlone(o) && now.has(o) ? nowBox(o, plane, s.pts) : first;
      const depth = deep(b, other);
      if (depth <= 1.5 * SLACK * h || (!isAlone(p) && deep(was, first) >= depth - 0.5 * SLACK * h)) continue;
      return { by: 'text', need: b[2] - b[0], room: Math.max(0, b[2] - b[0] - depth), other: markUp(s.text, 'mtext').text.slice(0, 60) };
    }
    return null;
  };
  /** 두른 칸이 없는 글이 전에는 걸치지 않던 선에 걸치는지 */
  const struck = (p: Plan, b: Rect): WordOver | null => {
    const { plane, was, h } = room.get(p)!;
    const at = plane.crossed(b, 1.5 * SLACK * h);
    return at === null || (!isAlone(p) && plane.crossed(was, 1.5 * SLACK * h) !== null) ? null : { by: 'line', need: b[2] - b[0], room: at };
  };
  for (const p of plans) {
    if (!room.has(p) || p.line.over) continue;
    const { plane, cell } = room.get(p)!;
    const bad = (k: number): WordOver | null => ((pts) => (pts ? ((b) => outside(p, b) ?? (cell ? null : (hits(p, b) ?? (p.t.s.kind === 'dim' ? null : struck(p, b)))))(boxIn(plane, pts)) : null))(shape(p, k));
    const over = bad(1);
    if (!over) continue;
    // 치수의 글은 폭을 줄이지 않는다: 자리는 치수 스타일이 정한다
    const k = p.t.s.kind === 'dim' ? null : widest((x) => !bad(x));
    if (k === null) p.line.over = over;
    else [p.k, p.line.squeeze] = [k, k];
  }
}

/** 두 점에 맞춘 글(맞춤 · 정렬): 글이 길어진 만큼 눌린다. need = 눌리지 않았을 때의 폭 */
function fitted(p: Plan, ruler: Ruler): { need: number; room: number } | null {
  const { e, s } = p.t;
  const one = (e.type === 'INSERT' ? e.attribs[s.attrib!] : e) as TextEntity;
  if (!one || s.mode !== 'text' || (one.halign !== 3 && one.halign !== 5)) return null;
  const free = (text: string): number => ((l) => l.maxX - l.minX)(ruler.text.layoutText({ ...one, text, halign: 0, valign: 0, rotation: 0, widthFactor: 1, insert: { x: 0, y: 0 }, style: ruler.style(p.style?.name ?? one.style) }));
  const [was, now] = [free(one.text), free(p.src(1))];
  return now > was ? { need: now, room: was } : null;
}

/** 표의 칸: 줄바꿈으로 나눌 수 없는 낱말이 열보다 넓은지와, 행이 얼마나 늘어나는지 */
function tableRoom(doc: CadDocument, e: Entity, list: readonly Plan[], engine: TextEngine, widest: (ok: (k: number) => boolean) => number | null): void {
  const t = isEditableTable(e) ? readTable(e, doc) : null;
  if (!t) return;
  const { data, style } = t;
  const measureRow = rowMeasurer(engine, doc);
  /** 지금까지 넣은 것으로 맞춘 행의 높이. 낮아지는 것은 끝에 한꺼번에 본다 */
  const rows = [...fitRowHeights(data, style, measureRow).rowHeights];
  const texts = new Map<Plan, string>();
  for (const p of list) {
    const { r, c } = p.t.s.cell!;
    const m = mergeAt(data, r, c);
    const room = colOffset(data, c + (m?.cols ?? 1)) - colOffset(data, c) - 2 * style.hMargin;
    const [height, st] = [cellTextHeight(data, style, r, c), doc.textStyles.get(tableKey(cellTextStyle(data, style, r, c)))];
    const wide = (k: number): number => ((l) => (finite(l) ? l.maxX - l.minX : 0))(engine.layoutMText({ text: p.src(k), height, width: Math.max(room, height), attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1, style: st }));
    const old = ((l) => (finite(l) ? l.maxX - l.minX : 0))(engine.layoutMText({ text: p.t.s.src, height, width: Math.max(room, height), attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1, style: st }));
    const last = r + (m?.rows ?? 1) - 1;
    const name = data.cells[r * data.cols + c]!.textStyle || style.cells[data.rowKinds[r] ?? 'data'].textStyle;
    const grows = (k: number): number => measureRow(p.src(k), height, Math.max(room, height), name) + 2 * style.vMargin - rows.slice(r, last + 1).reduce((s, v) => s + v, 0);
    const spills = (k: number): boolean => wide(k) > Math.max(room, old) + SLACK * height;
    if (spills(1) || grows(1) > 1e-6) {
      const k = widest((x) => !spills(x) && grows(x) <= 1e-6) ?? (spills(1) ? widest((x) => !spills(x)) : null);
      if (k !== null) [p.k, p.line.squeeze] = [k, k];
      else if (spills(1)) p.line.over = { by: 'column', need: wide(1), room };
    }
    texts.set(p, p.src(p.k));
    rows[last]! += Math.max(0, grows(p.k));
  }
  // 칸을 하나라도 고치면 표는 모든 행을 글에 맞춘다: 전부터 모자라던 행이 늘어나는 것까지, 표마다 한 번 말한다
  const grown = tableHeight(fitRowHeights(setTexts(data, [...texts].map(([o, text]) => ({ ...o.t.s.cell!, text }))), style, measureRow)) - tableHeight(data);
  if (grown > 1e-6) list[0]!.line.grown = grown;
}

// --- 확인할 도면 ------------------------------------------------------------------------

/** 고친 파일이 이래야 한다는 도면: 처음 도면에 한 것만 적어 넣는다. 표의 칸과 치수의 그림은 다시 지은 것이라 checkEdited가 글로 본다 */
export function plannedWords(first: CadDocument, did: WordDid): CadDocument {
  const doc: CadDocument = { ...first, textStyles: new Map(first.textStyles), blocks: new Map(first.blocks) };
  for (const s of did.styles) doc.textStyles.set(tableKey(s.name), s);
  const by = new Map<string, { texts: WordDid['texts']; looks: WordDid['looks'] }>();
  const of = (at: string): { texts: WordDid['texts']; looks: WordDid['looks'] } => {
    const h = at.split(':')[0]!;
    let v = by.get(h);
    if (!v) by.set(h, (v = { texts: [], looks: [] }));
    return v;
  };
  for (const t of did.texts) of(t.at).texts.push(t);
  for (const l of did.looks) of(l.at).looks.push(l);
  const more = new Map<string, Entity[]>();
  for (const a of did.adds) more.set(a.block, [...(more.get(a.block) ?? []), a.entity]);
  for (const [k, b] of doc.blocks) {
    if (!more.has(k) && !b.entities.some((e) => by.has(e.handle))) continue;
    doc.blocks.set(k, {
      ...b,
      entities: [
        ...b.entities.map((e) => {
          const job = by.get(e.handle);
          if (!job) return e;
          const after = cloneEntity(e);
          const fixed = !isLayoutBlock(k) && constantOf(after);
          const slots = fixed ? [] : textSlots(after, first, KINDS);
          for (const { at, src } of job.texts) {
            const s = slots.find((x) => placeKey(e.handle, x) === at);
            if (fixed) (fixed.mtext ? (fixed.mtext.text = src) : null, (fixed.text = fixed.mtext ? unmarked(markUp(src, 'mtext').text).replace(/\n/g, ' ') : src));
            else if (s && !s.cell) {
              const one = after.type === 'INSERT' ? after.attribs[s.attrib!] : undefined;
              const bare = one?.mtext && !one.text;
              writeSlot(after, s, src);
              // 여러 줄 속성의 한 줄 글은 판에 따라 비워 둔다
              if (bare) one.text = '';
            }
          }
          for (const { at, ...look } of job.looks) Object.assign(after.type === 'INSERT' ? (after as InsertEntity).attribs[Number(at.split(':')[1])]! : after, look);
          return after;
        }),
        ...(more.get(k) ?? []),
      ],
    });
  }
  const index = new Map(first.entityIndex);
  for (const b of doc.blocks.values()) for (const e of b.entities) if (by.has(e.handle) || !index.has(e.handle)) index.set(e.handle, e);
  doc.entityIndex = index;
  return doc;
}
/** 넣은 글의 서식까지 그대로인지 견줄 꼴 */
export const wordShape = (src: string, mode: TextSlot['mode']): string => JSON.stringify(markUp(src, mode));
