/**
 * 철골의 부호와 일람표 읽기(STEELQTY — 831차). 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 부호 = 짧은 글자와 번호(SB1 · 2SG3A · BR-1 · VB2). 글자와 번호 사이의 줄표만 가리지 않는다(SB-1 = SB1). 비슷한 이름을 같은 것으로 짐작하지 않는다
 *  - 글자가 C로 끝나면(C1 · SC1 · MC2) 기둥이다
 *  - 규격을 부호와 함께 적었거나, 바로 밑 · 바로 옆에 따로 적은 글은 그 부호의 것이다
 *  - 일람표: 규격이 든 칸의 왼쪽(없으면 위)에서 가장 가까운 부호의 칸이 그 이름이다. 층을 적은 칸이 그 줄이나 열에 있으면 그 층의 것이다. 한 부호의 규격이 둘이면 고르지 않는다
 */
import { type Plane, Plane as PlaneOf, type Word } from '../batch/titleplane';
import type { Box } from '../compare/sets';
import { type RawCell, over, tablesOf } from '../frame/schedule';
import { type Span, flat, floorsOf, roleOf } from '../frame/words';
import { type Section, readSection } from './section';

/** 층이나 지붕의 머리(2 · R · B1)와 글자, 번호, 꼬리 */
const NAME = /^(?:\d{1,2}|R(?=[A-Z])|B\d(?=[A-Z]))?([A-Z]{1,4})-?\d{1,3}[A-Z]{0,2}(?:-\d{1,2}[A-Z]?)?'?$/;
/** 견주는 이름: 대문자로, 빈칸 없이, 글자와 번호 사이의 줄표 없이 */
export const nameKey = (s: string): string => flat(s).toUpperCase().replace(/\s+/g, '').replace(/^((?:\d{1,2}|B\d)?[A-Z]{1,5})-(?=\d)/, '$1');
/** 부호인지. 「B1F」 「2FL」은 층이고, D10 · M16 따위는 철근과 볼트다 */
export const isName = (s: string): boolean => s.length <= 10 && NAME.test(s) && !/\dFL?$/.test(s) && !/^(?:H?D|SD|HD|UHD|SHD|M|R|T|THK|EL|GL|FL|SL|PL|NO|Ø|KS|SS|SM|SN|SHN|STK|STKR|FB|A|X|Y)-?\d/.test(s);
/** 일람표에 없어도 철골의 부호로 보이는 이름: 보 · 기둥 · 가새 · 중도리 · 트러스 */
export const isSteelName = (s: string): boolean => /^(?:\d{1,2}|R|B\d)?(?:[STMWPRVHCLEF]?(?:G|B|C|BR|GB)|P|ST|BR|TR|PU|GT|VT|HT)\d/.test(s) && isName(s);
export const isPostName = (s: string): boolean => /^(?:\d{1,2}|R|B\d)?[SMPTW]?C\d/.test(s);

export interface Mark {
  /** 적힌 이름. 규격만 적었으면 그 규격 */
  name: string;
  section: Section | null;
  /** 앞에 적은 개수(2L-…) */
  n: number;
  /** 부호 없이 규격만 */
  bare: boolean;
}
/** 글 하나: 부호 · 규격 · 둘 다. 아무것도 아니면 null */
export function readMark(text: string): Mark | null {
  const line = text.replace(/[\r\n]+/g, ' ');
  const got = readSection(line);
  const head = got ? got.head : flat(line);
  const m = /^\(?\s*((?:\d{1,2}|B\d)?[A-Za-z]{1,5}-?\d{1,3}[A-Za-z]{0,2}(?:-\d{1,2}[A-Za-z]?)?'?)\s*\)?\s*(?:$|[\s(:=,[])/.exec(head);
  const name = m ? nameKey(m[1]!) : '';
  // 「SB1, SB2」는 어느 것인지 모른다
  if (name && head.slice(m![0].length).split(/[\s,/()]+/).some((t) => isSteelName(nameKey(t)))) return null;
  if (name && isName(name)) return { name, section: got?.section ?? null, n: got?.n ?? 1, bare: false };
  // 규격의 앞에 다른 말이 길게 있으면 주석이다
  return got && head.replace(/[^\p{L}\d]/gu, '').length <= 3 ? { name: got.section.key, section: got.section, n: got.n, bare: true } : null;
}

export interface Entry {
  name: string;
  section: Section;
  n: number;
  floors: Span[] | null;
}
export interface Schedule {
  list: Entry[];
  areas: Box[];
}
/** 부호의 칸: 「SB1, SB2」 */
const namesIn = (text: string): string[] => ((l) => (l.length && l.every(isName) ? l : []))(flat(text).replace(/[\r\n]+/g, ',').split(/[,/&\u00b7]+/).map(nameKey).filter(Boolean));
const isHead = (text: string): boolean => ((r) => r === 'mark' || r === 'size')(roleOf(text)) || /^(?:부재|부재명|MEMBER|SECTION|部材|構件|构件)$/i.test(flat(text));

export function readSchedules(words: readonly Word[], segs: Float64Array): Schedule {
  const out: Schedule = { list: [], areas: [] };
  const turns: number[] = [];
  for (const w of words) if (isHead(w.text) && !turns.some((t) => Math.abs(Math.sin(t - w.dir)) < 0.02 && Math.cos(t - w.dir) > 0)) turns.push(w.dir);
  const done = new Set<string>();
  for (const turn of turns) {
    const plane: Plane = new PlaneOf(words, segs, turn);
    for (const table of tablesOf(plane, isHead)) {
      const id = [...new Set(table.flatMap((c) => c.seats.map((s) => s.w.at)))].sort().join();
      if (done.has(id)) continue;
      done.add(id);
      const had = out.list.length;
      readTable(table, out.list);
      if (out.list.length > had) out.areas.push(plane.world(table.reduce<[number, number, number, number]>((b, c) => [Math.min(b[0], c.r[0]), Math.min(b[1], c.r[1]), Math.max(b[2], c.r[2]), Math.max(b[3], c.r[3])], [Infinity, Infinity, -Infinity, -Infinity])));
    }
  }
  return out;
}
function readTable(table: readonly RawCell[], out: Entry[]): void {
  const cells = table.map((c) => ({ ...c, names: namesIn(c.text), got: readSection(c.text), head: isHead(c.text) }));
  const marks = cells.filter((c) => c.names.length && !c.got);
  const floors = cells.flatMap((c) => (c.got || c.names.length || c.head ? [] : ((f) => (f && f !== 'all' ? [{ c, f }] : []))(floorsOf(c.text))));
  const slack = 0.5 * (table[0]?.h ?? 0);
  for (const c of cells) {
    if (!c.got) continue;
    // 한 칸에 「SB1 : H-…」
    const own = readMark(c.text);
    const rowOf = (x: { r: RawCell['r'] }): boolean => over(x.r[1], x.r[3], c.r[1], c.r[3]);
    const colOf = (x: { r: RawCell['r'] }): boolean => over(x.r[0], x.r[2], c.r[0], c.r[2]);
    const left = marks.filter((x) => x.r[2] <= c.r[0] + slack && rowOf(x)).sort((a, b) => b.r[2] - a.r[2])[0];
    const up = marks.filter((x) => x.r[1] >= c.r[3] - slack && colOf(x)).sort((a, b) => a.r[1] - b.r[1])[0];
    const names = own && !own.bare ? [own.name] : (left ?? up)?.names ?? [];
    const at = floors.filter((x) => (x.c.r[2] <= c.r[0] + slack && rowOf(x.c)) || (x.c.r[1] >= c.r[3] - slack && colOf(x.c))).sort((a, b) => Math.abs(a.c.r[2] - c.r[0]) - Math.abs(b.c.r[2] - c.r[0]))[0];
    for (const name of names) out.push({ name, section: c.got.section, n: c.got.n, floors: at?.f ?? null });
  }
}
