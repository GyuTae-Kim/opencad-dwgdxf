/**
 * 글로 적은 표제란(796차)의 바탕: 공간 하나의 글과 곧은 선을 모으고, 글의 방향으로 돌린 자리에서 글을 두른 칸 · 옆 칸 · 도면의 테두리를 찾는다. 무슨 글인지는 모른다.
 *  - 블록 안의 것까지 펼친다. 꺼지거나 동결한 도면층 · 숨긴 객체 · 불러오지 않은 외부 참조 안은 보지 않는다
 *  - 칸 = 글에서 네 쪽으로 가장 가까운 선 넷. 한 쪽을 다 덮지 않는 선(밑줄 · 옆 칸의 짧은 선)은 지나친다
 *  - 일의 양: 펼친 객체의 수(선은 이름이 있는 도면에서만 모은다) + 칸 하나를 찾을 때마다 그 줄에 걸친 선의 수. 선은 256줄로 나눠 둔다
 */
import type { CadDocument, Entity, MTextEntity, TextEntity, Vec2 } from '../../core/model';
import { tableKey } from '../../core/model';
import { type Affine, type Box, affApply, affIdentity, affLin, affMul, growBox } from '../geom/math';
import { mtextDir } from '../geom/xtext';
import { planProj } from '../geom/ocs';
import { cellsOf, isShown } from '../nested';
import { type TextSlot, slotLines, textSlots } from '../annot/textslots';
import { parseRich } from '../../text/mtextedit';
import { isEditableTable } from '../table/entity';
import { cellRect } from '../table/model';
import { readTable } from '../table/read';
import { placementMatrix } from '../viewtools/xcompare';
import { constantOf, skipped } from './apply';
import { placeKey } from './job';

/** x0, y0, x1, y1 */
export type Rect = [number, number, number, number];

/** 글 하나. x · y는 글이 시작하는(정렬에 따라 끝나거나 가운데인) 자리의 글자 속 */
export interface Word {
  at: string;
  text: string;
  slot: TextSlot;
  x: number;
  y: number;
  h: number;
  /** 글의 방향(라디안) */
  dir: number;
  /** 줄마다의 간격과 첫 줄의 가운데(글의 위쪽으로 y에서 얼마나) */
  first: number;
  /** 줄마다의 글자 높이(서식으로 높이를 바꾼 여러 줄 문자) */
  sizes?: number[];
  /** 너비의 어림과, 자리에서 왼쪽 끝까지 */
  w: number;
  left: number;
  locked: boolean;
  /** 맨 위 객체의 핸들 */
  top: string;
  /** 글이 든 블록 정의. 맨 위면 빈 글 */
  home: string;
  attrib?: true;
  /** 분해하고 남은 속성 정의: 값이 아니라 태그가 보인다 */
  dead?: true;
  constant?: true;
  /** 글이 든 문자 객체와, 그것을 이 공간으로 옮기는 행렬. 표의 칸이면 없다(800차 — 두 말 도면이 자리를 잰다) */
  of?: TextEntity | MTextEntity;
  m?: Affine;
}

const KINDS = new Set(['text'] as const);
/** 글의 너비 어림: 한글 · 한자는 글자 높이만큼, 나머지는 그 0.75배. 줄 하나의 */
const widthOf = (line: string, h: number, factor: number): number => [...line].reduce((s, c) => s + (c > '\u1100' ? 1.15 : 0.75), 0) * h * factor;

const isTable = (e: Entity): boolean => isEditableTable(e);

/** 공간 하나에서 모은 것 */
export class SheetInk {
  readonly words: Word[] = [];
  /** 놓인 외부 참조가 있다 */
  xref = false;
  private lines: Float64Array | null = null;

  constructor(
    private readonly doc: CadDocument,
    readonly space: string,
    /** 블록 정의마다 화면에 놓인 수: 여럿이면 글 하나를 고칠 때 모두 바뀐다 */
    uses: Map<string, number>,
    /** 글이 든 블록의 다중 삽입을 칸마다 편다(810차): 평면에 늘어놓은 부호를 셀 때 */
    private readonly spread = false,
  ) {
    this.walk((e, m, top, home, inner) => this.word(e, m, top, home, inner), (key) => void uses.set(key, (uses.get(key) ?? 0) + 1));
  }

  /** 곧은 선들: x0, y0, x1, y1이 이어진다. only를 주면 그 맨 위 객체들의 것만 */
  segments(only?: ReadonlySet<string>, see?: (top: string, from: number) => void): Float64Array {
    if (this.lines && !only) return this.lines;
    let [out, n] = [new Float64Array(4096), 0];
    const put = (m: Affine, x0: number, y0: number, x1: number, y1: number): void => {
      if (n + 4 > out.length) {
        const more = new Float64Array(out.length * 2);
        more.set(out);
        out = more;
      }
      const [a, b] = [affApply(m, { x: x0, y: y0 }), affApply(m, { x: x1, y: y1 })];
      if ([a.x, a.y, b.x, b.y].every(Number.isFinite)) out.set([a.x, a.y, b.x, b.y], (n += 4) - 4);
    };
    this.walk((e, m, top) => {
      if (only && !only.has(top)) return;
      see?.(top, n);
      if (e.type === 'LINE') put(m, e.start.x, e.start.y, e.end.x, e.end.y);
      else if (e.type === 'LWPOLYLINE') {
        const p = affMul(m, planProj(e.extrusion, e.elevation));
        const [v, k] = [e.verts, e.verts.length / 3];
        for (let i = 0; i < (e.closed ? k : k - 1); i++) {
          const j = (i + 1) % k;
          if (!v[i * 3 + 2]) put(p, v[i * 3]!, v[i * 3 + 1]!, v[j * 3]!, v[j * 3 + 1]!);
        }
      } else if (e.type === 'POLYLINE' && (e.kind === '2d' || e.kind === '3d')) {
        const p = e.kind === '2d' ? affMul(m, planProj(e.extrusion, 0)) : m;
        const [v, k] = [e.verts, e.verts.length / 3];
        for (let i = 0; i < (e.flags & 1 ? k : k - 1); i++) {
          const j = (i + 1) % k;
          if (!e.bulges?.[i]) put(p, v[i * 3]!, v[i * 3 + 1]!, v[j * 3]!, v[j * 3 + 1]!);
        }
      } else if (isTable(e))
        this.cells(e, m, (q, [x0, y0, x1, y1]) => {
          put(q, x0, y0, x1, y0);
          put(q, x1, y0, x1, y1);
          put(q, x1, y1, x0, y1);
          put(q, x0, y1, x0, y0);
        });
    });
    const made = out.slice(0, n);
    return only ? made : (this.lines = made);
  }
  /** 맨 위 객체마다 그 곧은 선들의 점 */
  pointsOf(tops: ReadonlySet<string>): Map<string, Vec2[]> {
    const marks: { top: string; from: number }[] = [];
    const segs = this.segments(tops, (top, from) => void (marks.at(-1)?.top !== top && marks.push({ top, from })));
    const out = new Map<string, Vec2[]>();
    marks.forEach(({ top, from }, i) => {
      const own = out.get(top) ?? [];
      out.set(top, own);
      for (let k = from; k < (marks[i + 1]?.from ?? segs.length); k += 2) own.push({ x: segs[k]!, y: segs[k + 1]! });
    });
    return out;
  }

  private readonly worded = new Map<string, boolean>();
  /** 블록 안에 글이 있는지 */
  private hasWords(key: string): boolean {
    const had = this.worded.get(key);
    if (had !== undefined) return had;
    this.worded.set(key, false);
    const on = !!this.doc.blocks.get(key)?.entities.some((e) => e.type === 'TEXT' || e.type === 'MTEXT' || (e.type === 'ATTDEF' && !!constantOf(e)) || (e.type === 'INSERT' && (e.attribs.length > 0 || this.hasWords(tableKey(e.block)))));
    this.worded.set(key, on);
    return on;
  }

  /** 보이는 객체를 블록 안까지 하나씩. 다중 삽입은 첫 칸만 본다(표제란을 늘어놓지 않는다). spread면 글이 든 것은 칸마다 */
  walk(see: (e: Entity, m: Affine, top: string, home: string, inner: boolean) => void, enter?: (key: string) => void): void {
    const busy = new Set<string>();
    const go = (list: readonly Entity[], m: Affine, top: string, home: string, depth: number): void => {
      for (const e of list) {
        if (!isShown(this.doc, e, depth > 0)) continue;
        const own = depth ? top : e.handle;
        see(e, m, own, home, depth > 0);
        if (e.type !== 'INSERT' || isTable(e)) continue;
        const key = tableKey(e.block);
        const def = this.doc.blocks.get(key);
        if (!def || busy.has(key) || depth > 16) continue;
        if (def.flags & 4) this.xref = true;
        if (skipped(def)) continue;
        enter?.(key);
        busy.add(key);
        const many = this.spread && (e.columnCount > 1 || e.rowCount > 1) && this.hasWords(key);
        for (const x of many ? cellsOf(e) : [{ e }]) go(def.entities, affMul(m, placementMatrix(def.basePoint, x.e)), own, key, depth + 1);
        busy.delete(key);
      }
    };
    go(this.doc.blocks.get(this.space)?.entities ?? [], affIdentity(), '', '', 0);
  }

  private word(e: Entity, m: Affine, top: string, home: string, inner: boolean): void {
    const base = { top, home, locked: !!this.doc.layers.get(tableKey(e.layer))?.locked };
    if (e.type === 'TEXT' || e.type === 'MTEXT') {
      const slot = textSlots(e, this.doc, KINDS)[0]!;
      this.put(e as TextEntity | MTextEntity, m, slot, { ...base, at: placeKey(e.handle, slot) });
    } else if (e.type === 'ATTDEF') {
      const a = constantOf(e);
      const slot: TextSlot = a?.mtext ? { kind: 'attrib', mode: 'mtext', src: a.mtext.text } : { kind: 'attrib', mode: 'text', src: inner || a ? e.text : ((e as { tag?: string }).tag ?? '') };
      // 정의 안의 보통 속성 정의는 보이지 않는다. 맨 위에 남은 것은 태그가 보인다
      if (a) this.put(a.mtext ?? e, m, slot, { ...base, at: placeKey(e.handle, {}), constant: true });
      else if (!inner) this.put(e, m, slot, { ...base, at: placeKey(e.handle, {}), dead: true });
    } else if (isTable(e)) {
      const slots = textSlots(e, this.doc, new Set(['table'] as const));
      if (slots.length)
        this.cells(e, m, (q, [x0, y0, x1, y1], r, c, h) => {
          const slot = slots.find((s) => s.cell!.r === r && s.cell!.c === c);
          if (slot) this.add(slot, q, (x0 + x1) / 2, (y0 + y1) / 2, { ...base, at: placeKey(e.handle, slot) }, h, 1, 0, 0);
        });
    } else if (e.type === 'INSERT')
      for (const s of textSlots(e, this.doc, new Set(['attrib'] as const))) {
        const a = e.attribs[s.attrib!]!;
        if (!s.hidden && isShown(this.doc, a, tableKey(a.layer) === '0')) this.put(a.mtext ?? a, m, s, { ...base, at: placeKey(e.handle, s), attrib: true });
      }
  }

  /** 표의 칸마다: 표의 자리로 옮기는 행렬과 칸의 네모, 글자 높이 */
  private cells(e: Entity, m: Affine, see: (q: Affine, box: Rect, r: number, c: number, h: number) => void): void {
    const t = isEditableTable(e) ? readTable(e, this.doc) : null;
    if (!t || (e.type !== 'ACAD_TABLE' && e.type !== 'INSERT')) return;
    const u = e.type === 'ACAD_TABLE' ? (e as { direction?: { x: number; y: number } }).direction : null;
    const turn = e.type === 'INSERT' ? e.rotation : u ? Math.atan2(u.y, u.x) : 0;
    const q = affMul(m, [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), e.insert.x, e.insert.y]);
    const { data, style } = t;
    const inside = new Set(data.merges.flatMap((g) => Array.from({ length: g.rows * g.cols }, (_, i) => `${g.row + Math.floor(i / g.cols)},${g.col + (i % g.cols)}`).slice(1)));
    for (let r = 0; r < data.rows; r++)
      for (let c = 0; c < data.cols; c++) {
        if (inside.has(`${r},${c}`)) continue;
        const b = cellRect(data, r, c, style.flow);
        see(q, [b.x0, b.y0, b.x1, b.y1], r, c, data.cells[r * data.cols + c]!.height ?? style.cells[data.rowKinds[r]!]?.height ?? data.rowHeights[r]! / 2);
      }
  }

  private put(e: TextEntity | MTextEntity, m: Affine, slot: TextSlot, own: Pick<Word, 'at' | 'top' | 'home' | 'locked'> & Partial<Word>): void {
    const h = e.height;
    own = { ...own, of: e, m };
    if (e.type === 'MTEXT') {
      const [d, a] = [mtextDir(e), Math.min(9, Math.max(1, e.attachment || 1)) - 1];
      const [col, row] = [a % 3, Math.floor(a / 3)];
      const q = affMul(m, [d.x, d.y, -d.y, d.x, e.insert.x, e.insert.y]);
      const more = (slotLines(slot.src, slot.mode).split('\n').length - 1) * (5 / 3) * h * (e.lineSpacingFactor || 1);
      const sizes = more && /\\H/.test(slot.src) ? { sizes: parseRich(slot.src, { mode: 'mtext' }).paras.map((p) => p.items.reduce((m, i) => Math.max(m, ((f) => (!f ? h : f.rel ? f.v * h : f.v))(i.f.height)), 0)) } : {};
      this.add(slot, q, [0.4, 0, -0.4][col]! * h, [-0.5, 0, 0.5][row]! * h, { ...own, ...sizes }, h, 1, col, [0, more / 2, more][row]!);
      return;
    }
    // 좌우 · 상하로 뒤집어 적은 글은 읽지 않는다
    if (e.generation & 6) return;
    const end = e.alignPoint;
    const [mid, fit] = [e.halign === 4, e.halign === 3 || e.halign === 5];
    const p = !end || (!e.halign && !e.valign) ? e.insert : fit ? { x: (e.insert.x + end.x) / 2, y: (e.insert.y + end.y) / 2, z: e.insert.z } : end;
    const [c, s] = [Math.cos(e.rotation), Math.sin(e.rotation)];
    const q = affMul(m, affMul(planProj(e.extrusion, p.z), [c, s, -s, c, p.x, p.y]));
    const col = e.halign === 0 ? 0 : e.halign === 2 ? 2 : 1;
    this.add(slot, q, [0.4, 0, -0.4][col]! * h, (mid ? 0 : [0.45, 0.5, 0, -0.5][e.valign]!) * h, own, h, e.widthFactor || 1, col, 0);
  }

  private add(slot: TextSlot, q: Affine, x: number, y: number, own: Pick<Word, 'at' | 'top' | 'home' | 'locked'> & Partial<Word>, h: number, factor: number, col: number, first: number): void {
    const text = slotLines(slot.src, slot.mode).replace(/\t/g, ' ');
    // 빈 속성도 그 칸이 속성의 것임을 말해 준다
    if (!text.trim() && !own.attrib) return;
    const [p, u, v] = [affApply(q, { x, y }), affLin(q, { x: 1, y: 0 }), affLin(q, { x: 0, y: 1 })];
    const [ku, kv] = [Math.hypot(u.x, u.y), Math.hypot(v.x, v.y)];
    // 거울에 비친 글
    if (!(u.x * v.y - u.y * v.x > 0) || !(h * kv > 0) || ![p.x, p.y].every(Number.isFinite)) return;
    const w = text.split('\n').reduce((s, l) => Math.max(s, widthOf(l, h, factor)), 0) * ku;
    this.words.push({ ...own, text, slot, x: p.x, y: p.y, h: h * kv, dir: Math.atan2(u.y, u.x), first: first * kv, w, left: -([0.4 * h * ku, w / 2, w - 0.4 * h * ku][col] ?? 0) });
  }
}

// --- 돌린 자리 ------------------------------------------------------------------------

/** 한 방향의 선들. at = 그 선의 자리, a ~ b = 뻗은 데 */
class Rails {
  private readonly bins: number[][] = Array.from({ length: 256 }, () => []);
  private readonly order: number[];
  private readonly lo: number;
  private readonly step: number;

  constructor(readonly at: readonly number[], readonly a: readonly number[], readonly b: readonly number[]) {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < at.length; i++) [lo, hi] = [Math.min(lo, a[i]!), Math.max(hi, b[i]!)];
    // 곧은 선이 하나도 없는 도면도 있다
    [this.lo, this.step] = at.length ? [lo, (hi - lo) / 256 || 1] : [0, 1];
    for (let i = 0; i < at.length; i++) for (let k = this.bin(a[i]!); k <= this.bin(b[i]!); k++) this.bins[k]!.push(i);
    this.order = at.map((_, i) => i).sort((x, y) => at[x]! - at[y]!);
  }
  private bin = (t: number): number => Math.min(255, Math.max(0, Math.floor((t - this.lo) / this.step)));

  /** t에 걸친 선들의 자리를 가까운 것부터. up = 큰 쪽으로 */
  near(t: number, from: number, up: boolean, reach: number, slack: number): number[] {
    const out: number[] = [];
    for (const i of this.bins[this.bin(t)]!) {
      const d = up ? this.at[i]! - from : from - this.at[i]!;
      if (d >= 0 && d <= reach && this.a[i]! <= t + slack && this.b[i]! >= t - slack) out.push(this.at[i]!);
    }
    return out.sort((x, y) => (up ? x - y : y - x));
  }

  /** 자리가 v보다 작지 않은 첫 선(order의 차례) */
  private from(v: number): number {
    let [l, r] = [0, this.order.length];
    while (l < r) {
      const k = (l + r) >> 1;
      if (this.at[this.order[k]!]! < v) l = k + 1;
      else r = k;
    }
    return l;
  }

  /** 자리가 c인 선들이 s ~ e를 덮는 몫 */
  covers(c: number, s: number, e: number, tol: number): number {
    const got: [number, number][] = [];
    for (let l = this.from(c - tol); l < this.order.length && this.at[this.order[l]!]! <= c + tol; l++) {
      const i = this.order[l]!;
      if (this.b[i]! > s && this.a[i]! < e) got.push([Math.max(s, this.a[i]!), Math.min(e, this.b[i]!)]);
    }
    got.sort((x, y) => x[0] - y[0]);
    let [sum, end] = [0, s];
    for (const [x, y] of got) if (y > end) [sum, end] = [sum + y - Math.max(end, x), y];
    return sum / (e - s || 1);
  }

  /** 자리가 c에서 tol 안인 선 가운데 s ~ e에 가장 길게 걸친 것의 자리. 없으면 c */
  snap(c: number, s: number, e: number, tol: number): number {
    let [best, top] = [c, 0];
    for (let l = this.from(c - tol); l < this.order.length && this.at[this.order[l]!]! <= c + tol; l++) {
      const i = this.order[l]!;
      const over = Math.min(e, this.b[i]!) - Math.max(s, this.a[i]!);
      if (over > top) [best, top] = [this.at[i]!, over];
    }
    return best;
  }

  /** len보다 긴 조각들을 그대로 */
  over(len: number): Rails {
    const own = this.at.map((_, i) => i).filter((i) => this.b[i]! - this.a[i]! >= len);
    return new Rails(own.map((i) => this.at[i]!), own.map((i) => this.a[i]!), own.map((i) => this.b[i]!));
  }

  /** 한 자리에 이어진 조각들을 하나로. len보다 긴 것만 */
  long(len: number, tol: number): Rails {
    const [at, a, b]: number[][] = [[], [], []];
    for (let i = 0; i < this.order.length; ) {
      const list: number[] = [this.order[i]!];
      while (++i < this.order.length && this.at[this.order[i]!]! - this.at[list[0]!]! <= tol) list.push(this.order[i]!);
      list.sort((x, y) => this.a[x]! - this.a[y]!);
      // 이은 것의 자리는 그 가운데 가장 긴 조각의 것이다: 옆 도면의 조금 어긋난 선의 자리를 받지 않게(797차)
      let [s, e, top] = [NaN, NaN, -1];
      const size = (k: number): number => this.b[k]! - this.a[k]!;
      const flush = (): void => {
        if (e - s >= len) [at!.push(this.at[top]!), a!.push(s), b!.push(e)];
      };
      for (const k of list) {
        if (this.a[k]! <= e + tol) [e, top] = [Math.max(e, this.b[k]!), size(k) > size(top) ? k : top];
        else {
          flush();
          [s, e, top] = [this.a[k]!, this.b[k]!, k];
        }
      }
      flush();
    }
    return new Rails(at!, a!, b!);
  }
}

/** 돌린 자리의 글. q = 이 자리에서 글이 몇 번 90도 돌았나. 비스듬한 글은 −1 */
export interface Seat {
  w: Word;
  x: number;
  y: number;
  q: number;
}

const HALF = Math.PI / 2;
/** 글의 방향을 이 자리에서 본 90도의 수 */
const quarter = (dir: number, turn: number): number => {
  const k = (dir - turn) / HALF;
  return Math.abs(k - Math.round(k)) < 0.03 ? ((Math.round(k) % 4) + 4) % 4 : -1;
};
export const areaOf = (r: Rect): number => (r[2] - r[0]) * (r[3] - r[1]);
export const inRect = (r: Rect, x: number, y: number, slack = 0): boolean => x >= r[0] - slack && x <= r[2] + slack && y >= r[1] - slack && y <= r[3] + slack;
export const holds = (r: Rect, s: Rect, slack: number): boolean => s[0] >= r[0] - slack && s[1] >= r[1] - slack && s[2] <= r[2] + slack && s[3] <= r[3] + slack;

/** 글의 방향으로 돌린 평면 */
export class Plane {
  readonly sets: Seat[];
  private readonly v: Rails;
  private readonly h: Rails;
  private readonly byY: Seat[];
  private readonly c: number;
  private readonly s: number;

  constructor(
    words: readonly Word[],
    segs: Float64Array,
    readonly turn: number,
  ) {
    [this.c, this.s] = [Math.cos(turn), Math.sin(turn)];
    this.sets = words.map((w) => ({ w, ...this.to(w.x, w.y), q: quarter(w.dir, turn) }));
    this.byY = [...this.sets].sort((a, b) => a.y - b.y);
    const [v, h] = [[[], [], []] as number[][], [[], [], []] as number[][]];
    for (let i = 0; i < segs.length; i += 4) {
      const [p, q] = [this.to(segs[i]!, segs[i + 1]!), this.to(segs[i + 2]!, segs[i + 3]!)];
      const [dx, dy] = [Math.abs(q.x - p.x), Math.abs(q.y - p.y)];
      if (dy > 0 && dx <= dy * 0.004) [v[0]!.push((p.x + q.x) / 2), v[1]!.push(Math.min(p.y, q.y)), v[2]!.push(Math.max(p.y, q.y))];
      else if (dx > 0 && dy <= dx * 0.004) [h[0]!.push((p.y + q.y) / 2), h[1]!.push(Math.min(p.x, q.x)), h[2]!.push(Math.max(p.x, q.x))];
    }
    this.v = new Rails(v[0]!, v[1]!, v[2]!);
    this.h = new Rails(h[0]!, h[1]!, h[2]!);
  }
  to = (x: number, y: number): { x: number; y: number } => ({ x: x * this.c + y * this.s, y: y * this.c - x * this.s });
  from = (x: number, y: number): { x: number; y: number } => ({ x: x * this.c - y * this.s, y: y * this.c + x * this.s });
  /** 돌린 네모를 두르는 도면의 상자 */
  world(r: Rect): Box {
    const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const [x, y] of [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]] as const) growBox(b, this.from(x, y).x, this.from(x, y).y);
    return b;
  }

  /** 네모 안의 글들 */
  within(r: Rect): Seat[] {
    let [l, k] = [0, this.byY.length];
    while (l < k) {
      const m = (l + k) >> 1;
      if (this.byY[m]!.y < r[1]) l = m + 1;
      else k = m;
    }
    const out: Seat[] = [];
    for (; l < this.byY.length && this.byY[l]!.y <= r[3]; l++) if (this.byY[l]!.x >= r[0] && this.byY[l]!.x <= r[2]) out.push(this.byY[l]!);
    return out;
  }

  /** 그 점을 두른 칸. h = 글자 높이: 선이 이만큼의 4분의 1 어긋나도 이어진 것으로 본다. 너무 넓으면(도면 안의 빈 자리) null */
  cellAt(x: number, y: number, h: number): Rect | null {
    const [slack, wide, tall] = [h * 0.25, h * 160, h * 160];
    const [l, r] = [this.v.near(y, x, false, wide, slack), this.v.near(y, x, true, wide, slack)];
    const [d, u] = [this.h.near(x, y, false, tall, slack), this.h.near(x, y, true, tall, slack)];
    for (;;) {
      if (!l.length || !r.length || !d.length || !u.length) return null;
      const box: Rect = [l[0]!, d[0]!, r[0]!, u[0]!];
      const bad = ([[l, this.v, 0], [r, this.v, 2], [d, this.h, 1], [u, this.h, 3]] as const).find(([, rails, i]) => rails.covers(box[i], i % 2 ? box[0] : box[1], i % 2 ? box[2] : box[3], slack) < 0.9);
      if (!bad) return Math.min(box[2] - box[0], box[3] - box[1]) > 40 * h ? null : box;
      const at = bad[0][0]!;
      while (bad[0].length && Math.abs(bad[0][0]! - at) <= slack) bad[0].shift();
    }
  }

  /** 칸의 옆 칸. dir = 0 오른쪽 · 1 위 · 2 왼쪽 · 3 아래. 두 줄로 그린 선 사이의 틈은 건너뛴다 */
  beside(c: Rect, dir: number, h: number): Rect | null {
    const mid = [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2] as const;
    let edge = [c[2], c[3], c[0], c[1]][dir]!;
    const sign = dir < 2 ? 1 : -1;
    for (let i = 0; i < 3; i++) {
      const at = edge + sign * 0.3 * h;
      const next = dir % 2 ? this.cellAt(mid[0], at, h) : this.cellAt(at, mid[1], h);
      if (!next) return null;
      if ((dir % 2 ? next[3] - next[1] : next[2] - next[0]) >= 0.9 * h) return next;
      edge = [next[2], next[3], next[0], next[1]][dir]!;
    }
    return null;
  }

  /**
   * 네 변이 다 있는 큰 네모들. len = 짧은 변의 가장 작은 길이, tol = 어긋나도 되는 만큼. keep이 받는 것만. apart면 잇지 않은 선으로도 찾는다(797차): 귀나 변이 닿은 이웃 도면의
   * 선까지 한 줄로 이으면 저마다의 네모가 보이지 않는다
   */
  frames(len: number, tol: number, keep: (r: Rect) => boolean = () => true, apart = false): Rect[] {
    const [v, h] = [this.v.long(len, tol / 2), this.h.long(len, tol / 2)];
    const out: Rect[] = [];
    const put = (r: Rect): void => {
      if (keep(r) && !out.some((o) => o.every((k, i) => Math.abs(k - r[i]!) <= tol))) out.push(r);
    };
    /** 같은 데서 같은 데까지 뻗은 선들을 모아 이웃한 둘과 양 끝의 둘로 네모를 짓는다 */
    const pairs = (one: Rails, other: Rails, flip: boolean): void => {
      const groups: number[][] = [];
      const key = new Map<string, number[][]>();
      one.at.forEach((_, i) => {
        const [a, b] = [Math.round(one.a[i]! / (tol * 4)), Math.round(one.b[i]! / (tol * 4))];
        for (const p of [a - 1, a, a + 1])
          for (const q of [b - 1, b, b + 1]) {
            const near = key.get(`${p},${q}`)?.find((g) => Math.abs(one.a[g[0]!]! - one.a[i]!) <= tol && Math.abs(one.b[g[0]!]! - one.b[i]!) <= tol);
            if (near) return void near.push(i);
          }
        const g = [i];
        groups.push(g);
        const k = `${a},${b}`;
        key.set(k, [...(key.get(k) ?? []), g]);
      });
      for (const g of groups) {
        if (g.length < 2) continue;
        g.sort((p, q) => one.at[p]! - one.at[q]!);
        const box = (p: number, q: number): void => {
          // 끝의 자리는 그 둘의 것: 조금 어긋난 다른 도면의 선과 한 묶음일 수 있다(797차)
          const [a, b] = [one.a[g[p]!]!, one.b[g[p]!]!];
          const [s, e] = [one.at[g[p]!]!, one.at[g[q]!]!];
          if (e - s < len || other.covers(a, s, e, tol) < 0.98 || other.covers(b, s, e, tol) < 0.98) return;
          put(flip ? [s, a, e, b] : [a, s, b, e]);
        };
        for (let i = 1; i < g.length; i++) box(i - 1, i);
        // 사이가 끊긴 데마다 양 끝의 둘
        for (let i = 0, j = 0; i < g.length; i = j + 1) {
          for (j = i; j + 1 < g.length && other.covers(one.a[g[i]!]!, one.at[g[j]!]!, one.at[g[j + 1]!]!, tol) >= 0.98; ) j++;
          if (j > i + 1) box(i, j);
        }
      }
    };
    pairs(h, v, false);
    pairs(v, h, true);
    if (apart) {
      pairs(this.h.over(len), v, false);
      pairs(this.v.over(len), h, true);
    }
    return out.sort((a, b) => areaOf(b) - areaOf(a));
  }

  /** 네모의 속을 지나는 곧은 선이 있는지(800차). 가로와 세로의 가운데 줄에 걸친 것만 본다. slack = 가장자리에서 봐주는 만큼. 지나는 첫 선이 왼쪽 끝에서 얼마나 떨어졌는지, 없으면 null */
  crossed(r: Rect, slack: number): number | null {
    const [w, h] = [r[2] - r[0] - 2 * slack, r[3] - r[1] - 2 * slack];
    if (!(w > 0) || !(h > 0)) return null;
    const v = this.v.near((r[1] + r[3]) / 2, r[0] + slack, true, w, 0)[0];
    if (v !== undefined) return v - r[0];
    // 글을 가로로 지나는 선은 폭을 줄여도 그대로다: 글의 처음 · 가운데 · 끝에서 본다
    return [0.05, 0.5, 0.95].some((k) => this.h.near(r[0] + k * (r[2] - r[0]), r[1] + slack, true, h, 0).length) ? 0 : null;
  }

  /** 네모의 네 변을 거기에 그린 선의 자리로: 찾은 네모의 끝은 옆 변의 끝이라 조금 넘거나 모자랄 수 있다(797차) */
  snapped(r: Rect, tol: number): Rect {
    return [this.v.snap(r[0], r[1], r[3], tol), this.h.snap(r[1], r[0], r[2], tol), this.v.snap(r[2], r[1], r[3], tol), this.h.snap(r[3], r[0], r[2], tol)];
  }

  /** 네모들과, 그것을 끝에서 끝까지 가르는 선으로 나눈 네모들(797차): 행과 열로 맞붙은 도면은 변이 이어져 한 줄이나 한 열만 네모로 보인다. 일의 양: 네모의 수와 긴 선의 수의 곱 */
  divided(rects: readonly Rect[], len: number, tol: number, keep: (r: Rect) => boolean): Rect[] {
    const [v, h] = [this.v.long(len, tol / 2), this.h.long(len, tol / 2)];
    const out = [...rects];
    const near = new Set(rects.map((r) => r.map((x) => Math.round(x / tol)).join()));
    for (const r of rects) {
      const cut = (rails: Rails, i: 0 | 1): number[] => {
        const [lo, hi, s, e] = [r[i], r[i + 2]!, r[1 - i]!, r[3 - i]!];
        const at = rails.at.filter((c, k) => c > lo + len && c < hi - len && rails.a[k]! <= s + tol && rails.b[k]! >= e - tol).sort((a, b) => a - b);
        return [lo, ...at.filter((c, k) => !k || c - at[k - 1]! > tol), hi];
      };
      const [xs, ys] = [cut(v, 0), cut(h, 1)];
      if (xs.length < 3 && ys.length < 3) continue;
      for (let i = 1; i < xs.length; i++)
        for (let j = 1; j < ys.length; j++) {
          const c: Rect = [xs[i - 1]!, ys[j - 1]!, xs[i]!, ys[j]!];
          const key = c.map((x) => Math.round(x / tol)).join();
          if (near.has(key) || !keep(c) || out.some((o) => o.every((k, n) => Math.abs(k - c[n]!) <= tol))) continue;
          near.add(key);
          out.push(c);
        }
    }
    return out.sort((a, b) => areaOf(b) - areaOf(a));
  }

  /** 네모 안의 곧은 선들(칸을 찍는 그림에 쓴다) */
  linesIn(r: Rect): number[] {
    const out: number[] = [];
    for (const [rails, up] of [[this.v, true], [this.h, false]] as const)
      rails.at.forEach((c, i) => {
        const [lo, hi, s, e] = up ? [r[0], r[2], r[1], r[3]] : [r[1], r[3], r[0], r[2]];
        if (c < lo || c > hi || rails.b[i]! < s || rails.a[i]! > e) return;
        const [a, b] = [Math.max(s, rails.a[i]!), Math.min(e, rails.b[i]!)];
        if (up) out.push(c, a, c, b);
        else out.push(a, c, b, c);
      });
    return out;
  }
}
