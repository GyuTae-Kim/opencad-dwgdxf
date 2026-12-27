/**
 * 보 · 기둥 일람표 읽기(FRAMEQTY — 815차): 표 객체와 선으로 그린 표에서 부호마다의 단면과 배근. AutoCAD에 같은 기능이 없어 모두 정한 것이다
 *  - 칸의 뜻은 그 칸의 왼쪽과 위에 있는 머리글에서 안다: 부호 · 층 · 무엇(단면 · 상부근 · 하부근 · 주근 · 늑근) · 어디(단부 · 중앙). 부호를 옆으로 늘어놓은 표와 아래로 늘어놓은 표가 같은 셈이다
 *  - 합친 칸은 걸친 부호와 자리 모두의 것이다
 *  - 한 칸에 「상부근 5-D22」처럼 여러 줄을 적은 것은 줄마다 읽는다. 단면 그림만 있고 글이 없으면 그림의 치수(가로로 적은 가장 큰 수 = 폭, 세로로 적은 것 = 춤)를 읽는다
 *  - 한 부호의 같은 칸이 둘이고 값이 다르면 고르지 않는다
 * 일의 양: 표의 칸의 수 × 그 표의 머리글의 수. 표가 아닌 데는 머리글이 없어 보지 않는다
 */
import { type Rect, type Seat, Plane, type Word } from '../batch/titleplane';
import type { Box } from '../compare/sets';
import { type Bars, type Kind, NARROW, type Part, type Role, type Size, type Span, type Tie, barsOf, barsText, floorsOf, markCell, partOf, roleOf, sameSize, sizeOf, swapped, tieOf, tieText } from './words';

type By<T> = Partial<Record<Part, T>>;
export interface Entry {
  name: string;
  kind: Kind;
  /** 층의 구간들. 적지 않았으면 null */
  floors: Span[] | null;
  size: Size | null;
  top: By<Bars[]>;
  bottom: By<Bars[]>;
  main: By<Bars[]>;
  web: By<Bars[]>;
  tie: By<Tie>;
  /** 읽지 못한 칸의 글(무엇인지는 아는 것) */
  unread: string[];
  /** 값이 둘인 칸이 있다 */
  twice: boolean;
  /** 부호 칸의 자리 */
  box: Box;
  /** 글이 든 객체들 */
  on: Set<string>;
}
export interface Schedule {
  list: Entry[];
  /** 읽은 표가 놓인 자리: 평면을 읽을 때 뺀다 */
  areas: Box[];
}
/** 표의 칸 하나: 자리와 그 안의 글들. 글이 없는 칸은 주지 않는다 */
export interface RawCell {
  r: Rect;
  seats: Seat[];
  text: string;
  h: number;
}
interface Cell extends RawCell {
  names: { name: string; kind: Kind }[] | null;
  span: Span | null;
  floors: Span[] | 'all' | null;
  role: Role | null;
  part: Part | null;
  swap: boolean;
}

/** 칸들. 같은 칸을 두른 선이 겹쳐 그려졌으면 끝자리가 조금 다른 네모로 나온다: 반올림한 열쇠로 가르지 않고 글자 높이의 4분의 1 안에서 견준다 */
class Rects {
  readonly list: Rect[] = [];
  private readonly rows = new Map<number, number[]>();
  constructor(private readonly tol: number) {}
  /** 있으면 그 차례, 없으면 넣고 그 차례와 참 */
  find(r: Rect): [number, boolean] {
    const step = 8 * this.tol;
    const k = Math.floor(r[1] / step);
    for (const i of [k - 1, k, k + 1].flatMap((x) => this.rows.get(x) ?? [])) if (this.list[i]!.every((v, n) => Math.abs(v - r[n]!) <= this.tol)) return [i, false];
    const i = this.list.push(r) - 1;
    ((l) => (l ? void l.push(i) : void this.rows.set(k, [i])))(this.rows.get(k));
    return [i, true];
  }
}
/** 위에서 아래로, 왼쪽에서 오른쪽으로 이은 글 */
function textOf(l: readonly Seat[]): string {
  const rows: Seat[][] = [];
  for (const s of [...l].filter((x) => x.q === 0).sort((a, b) => b.y - a.y)) ((row) => (row && Math.abs(row[0]!.y - s.y) < 0.6 * s.w.h ? void row.push(s) : void rows.push([s])))(rows.at(-1));
  return rows.map((r) => r.sort((a, b) => a.x - b.x).map((s) => s.w.text.trim()).join(' ')).join('\n').trim();
}
export const over = (a0: number, a1: number, b0: number, b1: number): boolean => Math.min(a1, b1) - Math.max(a0, b0) > 0.1 * Math.min(a1 - a0, b1 - b0);

/** k = 도면 단위 하나의 mm, dims = 단면 그림의 치수(글과 자리와 방향) */
export function readSchedules(words: readonly Word[], segs: Float64Array, inch: boolean): Schedule {
  const out: Schedule = { list: [], areas: [] };
  // 머리글이 있는 방향마다
  const turns: number[] = [];
  for (const w of words) if (roleOf(w.text) && !turns.some((t) => Math.abs(Math.sin(t - w.dir)) < 0.02 && Math.cos(t - w.dir) > 0)) turns.push(w.dir);
  const done = new Set<string>();
  for (const turn of turns) {
    const plane = new Plane(words, segs, turn);
    for (const raw of tablesOf(plane, (text) => !!roleOf(text))) {
      const table = raw.map(cellOf);
      const id = [...new Set(table.flatMap((c) => c.seats.map((s) => s.w.at)))].sort().join();
      if (done.has(id)) continue;
      done.add(id);
      const had = out.list.length;
      readTable(table, plane, inch, out.list);
      if (out.list.length > had) out.areas.push(plane.world(table.reduce<Rect>((b, c) => [Math.min(b[0], c.r[0]), Math.min(b[1], c.r[1]), Math.max(b[2], c.r[2]), Math.max(b[3], c.r[3])], [Infinity, Infinity, -Infinity, -Infinity])));
    }
  }
  return out;
}

/** 머리글이 든 칸에서 이웃한 칸으로 번져 표 하나씩(마감표 읽기도 함께 쓴다 — 816차) */
export function tablesOf(plane: Plane, isHead: (text: string) => boolean): RawCell[][] {
  const tall = plane.sets.filter((s) => s.q === 0 && isHead(s.w.text)).map((s) => s.w.h).sort((a, b) => a - b);
  if (!tall.length) return [];
  const rects = new Rects(tall[0]! / 4);
  const own = new Map<number, Seat[]>();
  const starts: number[] = [];
  for (const s of plane.sets) {
    if (s.q < 0) continue;
    const r = plane.cellAt(s.x, s.y, s.w.h);
    if (!r) continue;
    const [k] = rects.find(r);
    ((l) => (l ? void l.push(s) : void own.set(k, [s])))(own.get(k));
    if (s.q === 0 && isHead(s.w.text)) starts.push(k);
  }
  const seen = new Set<number>();
  const out: RawCell[][] = [];
  for (const first of starts) {
    if (seen.has(first)) continue;
    seen.add(first);
    const table: number[] = [];
    const queue = [first];
    const h = own.get(first)![0]!.w.h;
    while (queue.length) {
      const k = queue.pop()!;
      const r = rects.list[k]!;
      table.push(k);
      // 네 변 바깥을 셋씩: 합친 칸은 이웃이 여럿이다
      for (const [x, y] of [0.17, 0.5, 0.83].flatMap((t): [number, number][] => ((u, v) => [[r[0] - 0.3 * h, v], [r[2] + 0.3 * h, v], [u, r[1] - 0.3 * h], [u, r[3] + 0.3 * h]])(r[0] + t * (r[2] - r[0]), r[1] + t * (r[3] - r[1])))) {
        const n = plane.cellAt(x, y, h);
        if (!n) continue;
        const [m] = rects.find(n);
        if (seen.has(m)) continue;
        seen.add(m);
        queue.push(m);
      }
    }
    out.push(table.flatMap((k): RawCell[] => ((l) => (l ? [{ r: rects.list[k]!, seats: l, text: textOf(l), h: l[0]!.w.h }] : []))(own.get(k))));
  }
  return out;
}
function cellOf(raw: RawCell): Cell {
  const { text } = raw;
  const mark = markCell(text);
  // 값이 든 칸의 글(「D10@150(단부)」)은 머리글이 아니다
  const value = /\d/.test(text) && (!!sizeOf(text) || /@|\d\s?-\s?[SUEH]{0,3}D\d/i.test(text));
  return { ...raw, names: mark?.names ?? null, span: mark?.span ?? null, floors: mark || value ? null : floorsOf(text), role: mark || value ? null : roleOf(text), part: mark || value ? null : partOf(text), swap: swapped(text) };
}

function readTable(table: readonly Cell[], plane: Plane, inch: boolean, out: Entry[]): void {
  const marks = table.filter((c) => c.names);
  if (!marks.length || !table.some((c) => c.role && c.role !== 'mark' && c.role !== 'story')) return;
  // 「층」의 줄이나 열에서는 수만 적은 것도 층이다
  for (const c of table) if (!c.floors && !c.names && !c.role && /^[\dBR~,\s-]+$/i.test(c.text) && table.some((s) => s.role === 'story' && (over(s.r[0], s.r[2], c.r[0], c.r[2]) || over(s.r[1], s.r[3], c.r[1], c.r[3])))) c.floors = floorsOf(c.text, true);
  const heads = table.filter((c) => c.names || c.role || c.part || c.floors);
  const slack = 0.5 * table[0]!.h;
  const entries = new Map<string, Entry>();
  const figures: { to: Entry[]; c: Cell }[] = [];
  for (const c of table) {
    if (c.names) continue;
    const left = heads.filter((x) => x !== c && x.r[2] <= c.r[0] + slack && over(x.r[1], x.r[3], c.r[1], c.r[3])).sort((a, b) => b.r[2] - a.r[2]);
    const up = heads.filter((x) => x !== c && x.r[1] >= c.r[3] - slack && over(x.r[0], x.r[2], c.r[0], c.r[2])).sort((a, b) => a.r[1] - b.r[1]);
    /** 가장 가까운 줄의 것들 */
    const near = (l: readonly Cell[], has: (x: Cell) => boolean, at: (x: Cell) => number): Cell[] => ((first) => (first ? l.filter((x) => has(x) && Math.abs(at(x) - at(first)) <= slack) : []))(l.find(has));
    const [atL, atU] = [(x: Cell): number => x.r[2], (x: Cell): number => x.r[1]];
    const isRole = (x: Cell): boolean => !!x.role && x.role !== 'mark' && x.role !== 'story';
    const [roleL, roleU] = [near(left, isRole, atL), near(up, isRole, atU)];
    let [markL, markU] = [near(left, (x) => !!x.names, atL), near(up, (x) => !!x.names, atU)];
    // 위에서 부호보다 무엇인지가 먼저 나오면, 그 부호는 위에 얹힌 다른 표의 것이다
    if (markU[0] && roleU[0] && roleU[0].r[1] < markU[0].r[1] - slack) markU = [];
    if (markL.length && markU.length) roleL.length ? (markL = []) : (markU = []);
    const mark = markL.length ? markL : markU;
    if (!mark.length) continue;
    /** 부호 너머의 머리글은 다른 줄의 것이다 */
    const within = (x: Cell): boolean => (markU.length ? x.r[1] <= markU[0]!.r[1] + slack || x.r[2] <= c.r[0] + slack : true);
    const roles = new Set([...roleL, ...(markU.length ? [] : roleU)].filter(within).map((x) => x.role!));
    const role = c.role ?? NARROW.find((x) => roles.has(x)) ?? null;
    const wide = [...left, ...up].filter(within);
    const parts = [...near(left, (x) => !!x.part, atL), ...near(up, (x) => !!x.part, atU)].filter((x) => wide.includes(x)).map((x) => x.part!);
    const part: Part = new Set(parts).size === 1 ? parts[0]! : 'all';
    const floor = [...near(left, (x) => !!x.floors, atL), ...near(up, (x) => !!x.floors, atU)][0]?.floors ?? null;
    const swap = [...roleL, ...roleU].some((x) => x.swap);
    const to = mark.flatMap((m) =>
      m.names!.map(({ name, kind }) => {
        const floors = m.span ? [m.span] : floor && floor !== 'all' ? floor : null;
        const id = `${name}|${floors?.join(';') ?? ''}`;
        let e = entries.get(id);
        if (!e) entries.set(id, (e = { name, kind, floors, size: null, top: {}, bottom: {}, main: {}, web: {}, tie: {}, unread: [], twice: false, box: plane.world(m.r), on: new Set(m.seats.map((s) => s.w.top)) }));
        return e;
      }),
    );
    const text = c.text.trim();
    // 한 칸에 여러 줄: 줄마다 무엇인지 적었으면 줄마다
    const lines = text.split('\n');
    const each = !c.role && lines.length > 1 && lines.filter((l) => roleOf(l)).length > 1;
    let took = false;
    for (const l of each ? lines : [text]) took = take(to, (each ? roleOf(l) : null) ?? role, part, l, inch, swap) || took;
    if (took) for (const e of to) for (const s of c.seats) e.on.add(s.w.top);
    else if (role === 'size' && !c.role) figures.push({ to, c });
  }
  for (const { to, c } of figures) {
    const own = (up: boolean): number => c.seats.filter((s) => s.q % 2 === (up ? 1 : 0)).flatMap((s) => (/^\d{2,4}$/.test(s.w.text.trim().replace(',', '')) ? [Number(s.w.text.trim().replace(',', ''))] : [])).reduce((m, v) => Math.max(m, v), 0);
    const size = sizeOf(`${own(false)}x${own(true)}`, inch);
    if (size) for (const e of to) e.size ??= size;
  }
  for (const e of entries.values()) if (e.size || [e.top, e.bottom, e.main, e.tie].some((x) => Object.keys(x).length) || e.unread.length) out.push(e);
}

/** 칸 하나의 값을 적는다. 무엇인지 모르거나 비었으면 거짓 */
function take(to: readonly Entry[], role: Role | null, part: Part, raw: string, inch: boolean, swap: boolean): boolean {
  if (!raw || /^[-\s]*$/.test(raw)) return false;
  const size = sizeOf(raw, inch, swap);
  if (size && (role === 'size' || role === null) && !/@/.test(raw)) {
    for (const e of to) {
      if (e.size && !sameSize(e.size, size)) e.twice = true;
      e.size = size;
    }
    return true;
  }
  if (role === null || role === 'mark' || role === 'story' || role === 'size') return false;
  const put = <T>(by: (e: Entry) => By<T>, at: Part, v: T, say: (v: T) => string): void => {
    for (const e of to) {
      const had = by(e)[at];
      if (had && say(had) !== say(v)) e.twice = true;
      by(e)[at] = v;
    }
  };
  if (role === 'tie') {
    // 「D10@150(단부), D10@250(중앙)」: 저마다 어디인지 적은 것
    const bits = raw.split(/[\n,;]|\/(?=\s*(?:\d-|[SUEH]{0,3}D\d|단|중|양|외|내))/i).map((x) => x.trim()).filter(Boolean);
    const got = bits.map((b) => ({ at: partOf(b) ?? (bits.length > 1 ? null : part), tie: tieOf(b) }));
    if (got.length && got.every((g) => g.at && g.tie) && new Set(got.map((g) => g.at)).size === got.length) {
      for (const g of got) put((e) => e.tie, g.at!, g.tie!, tieText);
      return true;
    }
  } else if (role !== 'sub') {
    const bars = barsOf(raw.replace(/^[^\d]*?[:\s](?=\d)|\(?(?:상부|하부|주근|TOP|BOT(?:TOM)?|MAIN|단부|중앙|양단|외단|내단)(?:근|철근)?\)?\s?:?/gi, ''));
    if (bars) {
      put((e) => e[role], partOf(raw) ?? part, bars, barsText);
      return true;
    }
  }
  if (!/\d/.test(raw)) return false;
  for (const e of to) e.unread.push(raw.replace(/\n/g, ' '));
  return true;
}
