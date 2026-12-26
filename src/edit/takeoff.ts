/**
 * 도면 하나에 든 것의 수량(여러 도면 수량 QTYSET — 794차): 블록 · 선의 길이 · 해치와 닫힌 도형의 넓이 · 글을, 넣고 뺄 수 있는 갈래마다 나눠 적는다. 워커에서 돌고 화면을 모른다.
 * 무엇을 넣을지는 app/qtyset.ts가 이 결과에서 고른다: 규칙을 바꿔도 도면을 다시 읽지 않는다.
 *
 * AutoCAD의 데이터 추출(DATAEXTRACTION)은 여러 도면을 고를 수 있으나 외부 참조와 블록 안을 넣을지만 고르고, 같은 참조가 여러 도면에 걸린 것은 가리지 않는다. 아래는 정한 것이다.
 *  - 길이와 넓이는 도면층 물량표(quantity.ts)와 같은 셈이다. 블록은 펼치지 않고, 정의마다 늘어난 정도마다 한 번 셈해 놓인 수를 곱한다
 *  - 것마다 놓인 자리(Slot)를 적는다: 공간, 도면층, 담은 참조들의 도면층(동결하면 함께 숨는다), 이름 있는 블록 안인지, 배열이나 다중 삽입인지, 범례 안인지
 *  - 외부 참조 안은 보지 않고 무엇이 몇 번 놓였는지만 적는다(refs). 그 파일의 수량을 곱하는 것은 app/qtyset.ts의 일이다
 *  - 일의 양: 맨 위 객체의 수 + (정의 × 그 정의가 늘어난 정도의 가짓수)마다의 객체 수. 놓인 수와는 상관이 없다
 */
import { minsertCells } from '../core/limits';
import { type CadDocument, type Entity, type InsertEntity, type TextEntity, MODEL_SPACE, isPaperView, tableKey } from '../core/model';
import { unitSettings } from '../core/units';
import { identity } from '../geom/matrix';
import { type FindKind, slotLines, textSlots } from './annot/textslots';
import { constantOf } from './batch/apply';
import type { TitleMap } from './batch/drawntitle';
import type { NeedRef } from './batch/pack';
import { behind } from './batch/through';
import { type TitleRow, readTitles } from './batch/titles';
import { blockDisplayName } from './extract';
import { planeScale, shapeArea, trueShape } from './geom/placed';
import { entityBounds, insertionPoint } from './geom/query';
import { mayEnclose } from './inner';
import { placeOf } from './nested';
import { SAME, type Stretch, areaIn, curveLength, isCurve, isHatch, kindOf, matOf, quantities, shrunk, stretched } from './quantity';
import { isLayoutBlock } from './session';
import { xclipParts } from './xclip';

/** 것이 놓인 자리의 갈래 */
export interface Slot {
  /** 배치 이름. 모형은 빈 글 */
  space: string;
  /** 도면층(표 열쇠). 블록 안의 도면층 0은 참조가 놓인 도면층 */
  layer: string;
  /** 담은 참조들의 도면층(제 도면층과 다른 것만). 이 가운데 하나라도 동결하면 숨는다 */
  via: string[];
  /** 이름 있는 블록 안 */
  inside: boolean;
  /** 배열(이름 없는 블록)이나 다중 삽입의 칸 */
  array: boolean;
  /** 객체에 숨김을 적은 것 */
  invisible: boolean;
  /** 범례 안 */
  legend: boolean;
}

interface Of {
  slot: number;
  n: number;
}
/** 블록 참조. attrs = 속성 태그와 값(숨긴 속성과 상수까지), sx · sy = 놓인 배율의 크기 */
export interface BlockQty extends Of {
  name: string;
  attrs: [string, string][];
  sx: number;
  sy: number;
}
export interface LengthQty extends Of {
  len: number;
}
export interface AreaQty extends Of {
  area: number;
}
export interface TextQty extends Of {
  text: string;
}
/** 놓인 외부 참조. k = 고른 배율. 가로세로가 다르면 null */
export interface RefQty extends Of {
  name: string;
  k: number | null;
}
/** 길이나 넓이가 있을 수 있지만 재지 못한 종류(DXF 이름) */
export interface KindQty extends Of {
  kind: string;
}

export interface RefFile {
  /** 블록 이름과 적힌 경로 */
  name: string;
  path: string;
  /** 파일 이름(소문자) */
  file: string;
  /** 덧씌운 참조: 이 도면을 다시 참조하면 보이지 않는다 */
  overlay: boolean;
  /** 불러오지 않은 참조라 도면에 보이지 않는다 */
  unloaded: boolean;
}

export interface QtyFacts {
  /** 도면의 단위($INSUNITS) */
  insunits: number;
  /** 공간들의 이름: 모형(빈 글) 다음에 배치를 탭의 차례로 */
  spaces: string[];
  slots: Slot[];
  blocks: BlockQty[];
  lines: LengthQty[];
  hatches: AreaQty[];
  /** 닫힌 폴리선 · 원 · 타원의 넓이 */
  closed: AreaQty[];
  texts: TextQty[];
  refs: RefQty[];
  unmeasured: KindQty[];
  layers: { name: string; off: boolean; frozen: boolean }[];
  /** 외부 참조 블록들 */
  files: RefFile[];
  /** 블록 이름(표 열쇠)마다 정의의 모양: 선의 수 · 길이 · 길이의 제곱의 합, 해치의 수 · 넓이, 닫힌 도형의 수 · 넓이, 글의 수. 동적 블록은 참조마다 모양이 달라 적지 않는다 */
  shapes: [string, number[]][];
  titles: TitleRow[];
  /** 외부 참조들과, 표제란을 알려면 풀어 보아야 하는 것의 열쇠(batch/through.ts — 800차) */
  links?: NeedRef[];
  veiled?: string[];
  /** 모형에서 같은 자리에 두 번 그린 것(값에 두 번 들었다) */
  twins: { blocks: number; lines: number; len: number; hatches: number };
  /** 자르기로 일부를 가린 참조의 수(가려진 것까지 셌다) */
  clipped: number;
  /** 범례로 본 틀의 수와, 「범례」라고 적혔지만 틀을 찾지 못한 글의 수 */
  legends: { framed: number; loose: number };
}

/** 것 하나: 갈래마다 다른 칸은 비운다 */
interface Item {
  k: 'block' | 'line' | 'hatch' | 'closed' | 'text' | 'ref' | 'kind';
  layer: string;
  via: readonly string[];
  inside: boolean;
  array: boolean;
  invisible: boolean;
  name: string;
  attrs: [string, string][];
  sx: number;
  sy: number;
  n: number;
  v: number;
  /** 선마다의 길이의 제곱의 합: 블록의 모양을 크기와 상관없이 견주는 데 쓴다 */
  q: number;
}

const FLAT = matOf(SAME);
const DEEP = 16;
const TEXTS: ReadonlySet<FindKind> = new Set<FindKind>(['text', 'mleader', 'table', 'dim']);
const UNMEASURED = new Set(['REGION', '3DSOLID', 'BODY', 'SURFACE', 'HELIX', 'UNKNOWN']);
const isNamed = (name: string): boolean => !name.startsWith('*');
const near = (v: number): string => v.toPrecision(6);
const keyOf = (i: Item): string => [i.k, i.layer, i.via.join('\u0001'), +i.inside + 2 * +i.array + 4 * +i.invisible, i.name, i.attrs.map((a) => a.join('\u0002')).join('\u0001'), i.k === 'block' || i.k === 'ref' ? `${near(i.sx)}:${near(i.sy)}` : ''].join('\u0000');

class Content {
  readonly items = new Map<string, Item>();
  clipped = 0;

  add(i: Item): void {
    const key = keyOf(i);
    const had = this.items.get(key);
    if (had) {
      had.n += i.n;
      had.v += i.v;
      had.q += i.q;
    } else this.items.set(key, i);
  }
}

/** 놓인 블록 하나에 든 것. at = 배율 k를 뗀 정의의 것을 담은 참조 */
interface Use {
  own: Content;
  k: number;
  n: number;
  layer: string;
  named: boolean;
  array: boolean;
  invisible: boolean;
}

/** measure = 길이와 넓이까지 잰다. 자리를 찾을 때는 갈래만 본다 */
class Reader {
  private readonly known = new Map<string, Content>();
  private readonly busy = new Set<string>();
  private readonly constants = new Map<string, [string, string][]>();

  constructor(
    readonly doc: CadDocument,
    private readonly measure: boolean,
  ) {}

  /** 객체들에 든 것. inner = 블록 안: 도면층 0은 비워 두었다가 놓을 때 채운다 */
  sum(list: readonly Entity[], g: Stretch, inner: boolean, depth = 0): Content {
    const out = new Content();
    const m = g === SAME ? FLAT : matOf(g);
    // 같은 정의를 같은 배율로 같은 도면층에 놓은 것은 모아서 한 번 더한다
    const uses = new Map<string, Use>();
    for (const e of list) this.one(e, g, m, inner, depth, out, uses);
    for (const u of uses.values()) this.settle(out, u);
    return out;
  }

  private one(e: Entity, g: Stretch, m: ReturnType<typeof matOf>, inner: boolean, depth: number, out: Content, uses: Map<string, Use>): void {
    if (isPaperView(e)) return;
    const own = tableKey(e.layer);
    const layer = inner && own === '0' ? '' : own;
    const base = { layer, via: [], inside: false, array: false, invisible: !!e.invisible, name: '', attrs: [], sx: 1, sy: 1, n: 1, v: 0, q: 0 };
    if (e.type === 'ATTDEF') {
      const a = constantOf(e);
      const text = a ? (a.mtext ? slotLines(a.mtext.text, 'mtext') : slotLines(a.text, 'text')) : inner ? '' : slotLines((e as { text?: string }).text ?? '', 'text');
      if (text.trim()) out.add({ ...base, k: 'text', name: text.trim() });
      return;
    }
    // 참조의 글(속성)과 그림으로 적힌 표는 참조와 그 블록에서 센다
    if (e.type === 'INSERT') return this.insert(e, g, layer, depth, out, uses);
    for (const s of textSlots(e, this.doc, TEXTS)) {
      const text = slotLines(s.src, s.mode).trim();
      if (text && text !== '<>') out.add({ ...base, k: 'text', name: text });
    }
    if (isCurve(e)) {
      const len = this.measure ? curveLength(e, m) : 0;
      out.add({ ...base, k: 'line', v: len, q: len * len });
      if (!mayEnclose(e)) return;
      const s = this.measure ? trueShape(e, m) : null;
      // 한 평면에 놓이지 않은 3D 폴리선에는 넓이가 없다
      if (!s?.skew) out.add({ ...base, k: 'closed', v: s ? (shapeArea(s) ?? 0) : 0 });
    } else if (isHatch(e)) out.add({ ...base, k: 'hatch', v: this.measure ? areaIn(e) * planeScale(e, m) : 0 });
    else if (UNMEASURED.has(e.type) || e.type.endsWith('SURFACE')) out.add({ ...base, k: 'kind', name: kindOf(e) });
  }

  private insert(e: InsertEntity, g: Stretch, layer: string, depth: number, out: Content, uses: Map<string, Use>): void {
    const { doc } = this;
    const key = tableKey(e.block);
    const def = doc.blocks.get(key);
    const cells = minsertCells(e);
    const invisible = !!e.invisible;
    const at = def ? stretched(g, placeOf(e, def, identity())) : SAME;
    const [sx, sy] = [Math.sqrt(at[0]), Math.sqrt(at[3])];
    const base = { layer, via: [], inside: false, array: cells > 1, invisible, n: cells, v: 0, q: 0 };
    if (def && def.flags & 4) {
      const s = shrunk(at);
      const even = s.g.every((v, i) => Math.abs(v - SAME[i]!) < 1e-9);
      // 배율을 모르면 sx를 0으로 둔다
      out.add({ ...base, k: 'ref', name: def.name, attrs: [], sx: even ? s.k : 0, sy: 1 });
      return;
    }
    const name = blockDisplayName(doc, e);
    const named = isNamed(name);
    if (named) out.add({ ...base, k: 'block', name, attrs: this.attrsOf(e, key), sx, sy });
    for (const a of e.attribs) {
      if (a.attFlags & 1) continue;
      const text = (a.mtext ? slotLines(a.mtext.text, 'mtext') : slotLines(a.text, 'text')).trim();
      const own = tableKey(a.layer);
      if (text) out.add({ ...base, layer: own === '0' ? layer : own, via: own === '0' || own === layer ? [] : [layer], invisible: invisible || !!a.invisible, k: 'text', name: text, attrs: [], sx: 1, sy: 1 });
    }
    // 저를 품은(망가진) 블록
    if (!def || depth >= DEEP || this.busy.has(key)) return;
    if (e.xdict && xclipParts(doc, e).filter?.displayBoundary) out.clipped += cells;
    const { k, g: rest } = shrunk(at);
    if (!k) return;
    const id = `${key}\n${rest.join()}`;
    let own = this.known.get(id);
    if (!own) {
      this.busy.add(key);
      try {
        this.known.set(id, (own = this.sum(def.entities, rest, true, depth + 1)));
      } finally {
        this.busy.delete(key);
      }
    }
    const use = `${id}\n${k}\n${layer}\n${+(cells > 1)}${+invisible}`;
    const had = uses.get(use);
    if (had) had.n += cells;
    else uses.set(use, { own, k, n: cells, layer, named, array: !named || cells > 1, invisible });
  }

  /** 정의에 든 것을 참조의 도면층으로 채워 n번 더한다 */
  private settle(out: Content, u: Use): void {
    for (const i of u.own.items.values()) {
      const layer = i.layer || u.layer;
      const via = [...new Set([u.layer, ...i.via.map((l) => l || u.layer)])].filter((l) => l !== layer).sort();
      const area = i.k === 'hatch' || i.k === 'closed';
      out.add({ ...i, layer, via, inside: i.inside || u.named, array: i.array || u.array, invisible: i.invisible || u.invisible, sx: i.k === 'block' || i.k === 'ref' ? i.sx * u.k : i.sx, sy: i.k === 'block' ? i.sy * u.k : i.sy, n: i.n * u.n, v: i.v * u.n * (area ? u.k * u.k : u.k), q: i.q * u.n * u.k * u.k });
    }
    out.clipped += u.own.clipped * u.n;
  }

  private attrsOf(e: InsertEntity, key: string): [string, string][] {
    let fixed = this.constants.get(key);
    if (!fixed) this.constants.set(key, (fixed = (this.doc.blocks.get(key)?.entities ?? []).flatMap((x): [string, string][] => ((a) => (a ? [[tableKey(a.tag), slotLines(a.text, 'text').trim()]] : []))(constantOf(x)))));
    if (!e.attribs.length) return fixed;
    return [...e.attribs.map((a): [string, string] => [tableKey(a.tag ?? ''), (a.mtext ? slotLines(a.mtext.text, 'mtext') : slotLines(a.text, 'text')).trim()]), ...fixed];
  }

  /** 정의의 모양: 어느 도면층에 있는지는 보지 않는다 */
  shape(key: string): number[] {
    const def = this.doc.blocks.get(key)!;
    const sum = { line: [0, 0], hatch: [0, 0], closed: [0, 0], text: [0, 0] };
    let squares = 0;
    const own = this.known.get(`${key}\n${SAME.join()}`) ?? this.sum(def.entities, SAME, true, 1);
    for (const i of own.items.values())
      if (i.k === 'line' || i.k === 'hatch' || i.k === 'closed' || i.k === 'text') {
        sum[i.k][0]! += i.n;
        sum[i.k][1]! += i.v;
        squares += i.q;
      }
    return [...sum.line, squares, ...sum.hatch, ...sum.closed, sum.text[0]!];
  }
}

// ---------------------------------------------------------------------------
// 범례
// ---------------------------------------------------------------------------

type Pt = { x: number; y: number };
/** 범례의 제목. 「범례」 「기호 범례」 「LEGEND」 「SYMBOL LEGEND」처럼 짧은 글만 */
const LEGEND = /^[\s\[\]()<>【】「」.:：*-]*(?:(?:기호|심볼|심벌|도면|설비|전기|기계|조명|소방|배관)\s*)?(?:범례|LEGENDS?|凡例|图例|圖例|LEGENDE|ZEICHENERKLÄRUNG)[\s\[\]()<>【】「」.:：*-]*$|^(?:[A-Z]+\s+){1,2}LEGENDS?$/i;
const LEGEND_NAME = /범례|LEGEND|凡例|图例|圖例/i;

const within = (ring: readonly Pt[], p: Pt): boolean => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
};
const cornersOf = (e: Entity): Pt[] | null => {
  if (!mayEnclose(e) || (e.type !== 'LWPOLYLINE' && e.type !== 'POLYLINE')) return null;
  const pieces = trueShape(e)?.plan ?? [];
  const pts = pieces.flatMap((p) => (p.k === 'line' ? [p.a] : []));
  return pts.length === pieces.length && pts.length >= 4 ? pts : null;
};
const spread = (pts: readonly Pt[]) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
  return { x0, y0, x1, y1, a: (x1 - x0) * (y1 - y0) };
};

/**
 * 공간 하나에서 범례 안의 맨 위 객체를 가린다. 범례 = 「범례」라고 적은 글이 든(또는 바로 아래에 있는) 가장 작은 닫힌 틀, 이름에 범례가 든 블록과 도면층.
 * 틀이 그 공간의 3분의 1보다 넓거나, 안에 같은 블록이 셋 넘게 있으면 범례가 아니다: 도면의 테두리 안에 제목만 적은 것이다
 */
function legendsIn(doc: CadDocument, list: readonly Entity[]): { has: (e: Entity) => boolean; framed: number; loose: number } {
  const named = (e: Entity): boolean => LEGEND_NAME.test(e.layer) || (e.type === 'INSERT' && LEGEND_NAME.test(blockDisplayName(doc, e)));
  const heads = list.filter((e): e is TextEntity => (e.type === 'TEXT' || e.type === 'MTEXT') && LEGEND.test(slotLines((e as TextEntity).text, e.type === 'TEXT' ? 'text' : 'mtext').trim()));
  if (!heads.length) return { has: named, framed: 0, loose: 0 };
  const frames = list.flatMap((e) => ((ring) => (ring ? [{ e, ring, ...spread(ring) }] : []))(cornersOf(e))).sort((a, b) => a.a - b.a);
  const boxOf = (e: Entity): { minX: number; minY: number; maxX: number; maxY: number } | null => {
    try {
      const b = entityBounds(e, doc);
      return b && [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite) ? b : null;
    } catch {
      return null;
    }
  };
  const seat = (e: Entity): Pt | null => (e.type === 'INSERT' ? insertionPoint(e) : ((b) => b && { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 })(boxOf(e)));
  const all = spread(list.flatMap((e) => ((b) => (b ? [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }] : []))(e.type === 'XLINE' || e.type === 'RAY' ? null : boxOf(e))));
  const found = new Set<(typeof frames)[number]>();
  let loose = 0;
  for (const t of heads) {
    const b = boxOf(t) ?? { minX: t.insert.x, maxX: t.insert.x, minY: t.insert.y, maxY: t.insert.y };
    const p = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    const h = t.height || b.maxY - b.minY;
    const ok = (f: (typeof frames)[number]): boolean => {
      if (f.a * 3 > all.a) return false;
      const times = new Map<string, number>();
      for (const e of list)
        if (e.type === 'INSERT' && within(f.ring, e.insert)) {
          const n = (times.get(e.block) ?? 0) + 1;
          if (n > 3) return false;
          times.set(e.block, n);
        }
      return true;
    };
    // 틀 안에 든 제목이거나, 틀 바로 위에 적은 제목. 제목만 두른 작은 틀이면 그다음 것
    const holds = (f: (typeof frames)[number]): boolean => list.some((e) => e !== t && e !== f.e && e.type === 'INSERT' && within(f.ring, e.insert));
    const f = frames.find((x) => within(x.ring, p) && holds(x) && ok(x)) ?? frames.find((x) => p.x >= x.x0 && p.x <= x.x1 && b.minY >= x.y1 - h && b.minY <= x.y1 + 3 * h && holds(x) && ok(x));
    if (f) found.add(f);
    else loose++;
  }
  const rings = [...found];
  const has = (e: Entity): boolean => {
    if (named(e) || rings.some((f) => f.e === e)) return true;
    const p = rings.length ? seat(e) : null;
    return !!p && rings.some((f) => p.x >= f.x0 && p.x <= f.x1 && p.y >= f.y0 && p.y <= f.y1 && within(f.ring, p));
  };
  return { has, framed: rings.length, loose };
}

// ---------------------------------------------------------------------------
// 모두
// ---------------------------------------------------------------------------

/** 도면의 공간들: 모형 다음에 배치를 탭의 차례로 */
function spacesOf(doc: CadDocument): { key: string; place: string }[] {
  const tabs = [...doc.layouts].sort((a, b) => a.tabOrder - b.tabOrder);
  const names = new Map(tabs.map((l) => [tableKey(l.blockName), l.name]));
  const keys = [...new Set([MODEL_SPACE, ...names.keys(), ...[...doc.blocks.keys()].filter(isLayoutBlock)])].filter((k) => doc.blocks.has(k));
  return keys.map((key) => ({ key, place: key === MODEL_SPACE ? '' : (names.get(key) ?? key) }));
}

const fileOf = (path: string): string => ((f) => (/\.[a-z]{3}$/.test(f) ? f : `${f}.dwg`))(path.replace(/^.*[\\/]/, '').trim().toLowerCase());

export async function readTakeoff(doc: CadDocument, maps?: readonly TitleMap[]): Promise<QtyFacts> {
  const reader = new Reader(doc, true);
  const titles = readTitles(doc, maps).rows;
  const facts: QtyFacts = { insunits: unitSettings(doc).insunits, spaces: spacesOf(doc).map((s) => s.place), slots: [], blocks: [], lines: [], hatches: [], closed: [], texts: [], refs: [], unmeasured: [], layers: [], files: [], shapes: [], titles, ...behind(doc, titles), twins: { blocks: 0, lines: 0, len: 0, hatches: 0 }, clipped: 0, legends: { framed: 0, loose: 0 } };
  const at = new Map<string, number>();
  const slotOf = (space: string, i: Item, legend: boolean): number => {
    const key = `${space}\u0000${i.layer}\u0000${i.via.join('\u0001')}\u0000${+i.inside}${+i.array}${+i.invisible}${+legend}`;
    let n = at.get(key);
    if (n === undefined) {
      at.set(key, (n = facts.slots.length));
      facts.slots.push({ space, layer: i.layer, via: [...i.via], inside: i.inside, array: i.array, invisible: i.invisible, legend });
    }
    return n;
  };
  const put = (space: string, c: Content, legend: boolean): void => {
    facts.clipped += c.clipped;
    for (const i of c.items.values()) {
      const [slot, n] = [slotOf(space, i, legend), i.n];
      if (i.k === 'block') facts.blocks.push({ slot, n, name: i.name, attrs: i.attrs, sx: i.sx, sy: i.sy });
      else if (i.k === 'line') facts.lines.push({ slot, n, len: i.v });
      else if (i.k === 'hatch') facts.hatches.push({ slot, n, area: i.v });
      else if (i.k === 'closed') facts.closed.push({ slot, n, area: i.v });
      else if (i.k === 'text') facts.texts.push({ slot, n, text: i.name });
      else if (i.k === 'ref') facts.refs.push({ slot, n, name: i.name, k: i.sx || null });
      else facts.unmeasured.push({ slot, n, kind: i.name });
    }
  };
  for (const { key, place } of spacesOf(doc)) {
    const list = doc.blocks.get(key)!.entities;
    const { has, framed, loose } = legendsIn(doc, list);
    facts.legends.framed += framed;
    facts.legends.loose += loose;
    const [inside, rest] = [list.filter(has), [] as Entity[]];
    const away = new Set(inside);
    for (const e of list) if (!away.has(e)) rest.push(e);
    put(place, reader.sum(rest, SAME, false), false);
    if (inside.length) put(place, reader.sum(inside, SAME, false), true);
  }
  facts.layers = [...doc.layers.values()].map((l) => ({ name: l.name, off: !!l.off, frozen: !!l.frozen }));
  for (const b of doc.blocks.values()) if (b.flags & 4) facts.files.push({ name: b.name, path: b.xrefPath || `${b.name}.dwg`, file: fileOf(b.xrefPath || b.name), overlay: !!(b.flags & 8), unloaded: !!b.xrefUnloaded });
  for (const name of new Set(facts.blocks.map((b) => tableKey(b.name)))) if (doc.blocks.has(name) && !doc.blockRecords.get(name)?.xdata?.some((x) => /^ACDBDYNAMICBLOCK/i.test(x.app))) facts.shapes.push([name, reader.shape(name)]);

  const state = (k: string): { on: boolean; frozen: boolean } | undefined => ((l) => l && { on: !l.off, frozen: !!l.frozen })(doc.layers.get(k));
  const q = await quantities({ sheet: { doc, state, color: () => '', linetype: () => '', named: (k) => k, block: '' }, entities: doc.blocks.get(MODEL_SPACE)?.entities ?? [] });
  for (const { twins: t } of q.layers) {
    facts.twins.blocks += t.bn;
    facts.twins.lines += t.n;
    facts.twins.len += t.len;
    facts.twins.hatches += t.hn;
  }
  return facts;
}

/** 자리를 찾을 때 묻는 것. 길이와 넓이는 재지 않는다 */
export type Sought = { kind: 'block'; slot: Slot; name: string; attrs: [string, string][]; sx: number; sy: number } | { kind: 'line' | 'hatch' | 'closed'; slot: Slot } | { kind: 'text'; slot: Slot; text: string } | { kind: 'ref'; slot: Slot; name: string };

/** 묻는 것이 든 맨 위 객체들의 핸들, 공간마다. 셈할 때와 같은 갈래로 보므로 세지 않은 것은 나오지 않는다 */
export function findTakeoff(doc: CadDocument, want: (s: Sought) => boolean): { space: string; handles: string[] }[] {
  const reader = new Reader(doc, false);
  const out: { space: string; handles: string[] }[] = [];
  for (const { key, place } of spacesOf(doc)) {
    const list = doc.blocks.get(key)!.entities;
    const { has } = legendsIn(doc, list);
    const handles = list
      .filter((e) => {
        const legend = has(e);
        for (const i of reader.sum([e], SAME, false).items.values()) {
          if (i.k === 'kind') continue;
          const slot: Slot = { space: place, layer: i.layer, via: [...i.via], inside: i.inside, array: i.array, invisible: i.invisible, legend };
          if (want(i.k === 'block' ? { kind: 'block', slot, name: i.name, attrs: i.attrs, sx: i.sx, sy: i.sy } : i.k === 'text' ? { kind: 'text', slot, text: i.name } : i.k === 'ref' ? { kind: 'ref', slot, name: i.name } : { kind: i.k, slot })) return true;
        }
        return false;
      })
      .map((e) => e.handle);
    if (handles.length) out.push({ space: key, handles });
  }
  return out;
}
