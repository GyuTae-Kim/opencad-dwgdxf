/**
 * 앱이 센 철근의 표지(REBAR — 813차). 도면에 적힌 것이 철근의 값이다: 저장하고 다시 연 뒤에도 고칠 수 있다
 *  - 값은 앱이 넣은 번호 글에 적는다. 철근의 선 · 범위의 선이나 치수 · 배근의 글에는 어느 번호의 무엇인지만 적는다: 한 선이 두 번호의 것일 수 있다
 *  - 길이와 범위는 그 선에서, 지름과 간격은 그 글에서 다시 읽는다. 글을 읽었던 때의 것도 적어, 그 뒤에 고쳤는지 안다
 */
import type { Entity, Vec2, XData } from '../../core/model';
import type { Ends } from './calc';

export const REBAR_APP = 'OPENCAD_REBAR';
export type Role = 'bar' | 'span' | 'says';
const ROLES: readonly Role[] = ['bar', 'span', 'says'];

/** 철근 하나의 값 */
export interface Values {
  name: string;
  grade: string;
  d: number;
  gap: number | null;
  /** 간격이 없는 철근의 모두의 개수 */
  n: number | null;
  /** 한 자리에 놓이는 가닥, 겹(위아래) */
  each: number;
  faces: number;
  ends: Ends;
  /** 그리지 않은 갈고리의 길이(처음 · 끝)와 더하는 정착(mm) */
  hookA: number;
  hookB: number;
  more: number;
  /** 사람이 넣은 범위들(mm) */
  ranges: number[];
  /** 한 글에 적혀 번갈아 놓이는 가짓수(814차 — 하나면 1)와, 그 가운데 몇째인지(0부터). full = 번갈아 놓지 않고 저마다 적힌 간격으로 센다 */
  of: number;
  turn: number;
  full: boolean;
  /** 이 지름의 이음 길이와 단위 무게. 정하지 않았으면 null */
  lap: number | null;
  unit: number | null;
}
/** 한 부재의 철근이 함께 쓰는 값 */
export interface Opts {
  title: string;
  /** 같은 부재의 수 */
  times: number;
  /** 그린 길이 1에 대한 실제의 길이 */
  scale: number;
  /** 범위의 양 끝에서 저마다 빼는 길이(mm) */
  inset: number;
  up: boolean;
  /** 정척(mm). 0이면 나누지 않는다 */
  stock: number;
  /** 글자 높이(mm). 0이면 배근의 글에서 */
  tall: number;
}
export const FIRST_OPTS: Opts = { title: '', times: 1, scale: 1, inset: 0, up: true, stock: 0, tall: 0 };
export const FIRST: Omit<Values, 'name'> = { grade: 'D', d: 13, gap: null, n: null, each: 1, faces: 1, ends: 'both', hookA: 0, hookB: 0, more: 0, ranges: [], of: 1, turn: 0, full: false, lap: null, unit: null };

export interface BarMark {
  id: string;
  set: string;
  /** 읽었던 배근의 글 */
  said: string;
  /** 넣을 때 앱이 정한 자리와 실제로 놓은 자리(도면 좌표) */
  at: Vec2;
  put: Vec2;
  order: number;
  v: Values;
  opts: Opts;
}
const ENDS: readonly Ends[] = ['both', 'one', 'none'];
const item = (code: number) => (value: string | number): { code: number; value: string | number } => ({ code, value });
const mark = (words: string[], reals: number[] = [], ints: number[] = []): XData => ({ app: REBAR_APP, items: [...words.map(item(1000)), ...reals.map(item(1040)), ...ints.map(item(1070))] });
const itemsOf = (e: Entity | undefined): { words: string[]; reals: number[]; ints: number[] } | null => {
  const items = e?.xdata?.find((x) => x.app === REBAR_APP)?.items;
  if (!items) return null;
  const of = (code: number): number[] => items.filter((i) => i.code === code).map((i) => Number(i.value));
  return { words: items.filter((i) => i.code === 1000).map((i) => String(i.value)), reals: of(1040), ints: of(1070) };
};
export const isRebarMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === REBAR_APP);
/** 앱이 넣은 것(번호 · 동그라미 · 일람표)인지: 배근도의 선과 글은 사람의 것이다 */
export const isRebarOwn = (e: Entity | undefined): boolean => ((k) => k === 'no' || k === 'ring' || k === 'sheet')(itemsOf(e)?.words[0]);

export const barMark = ({ id, set, said, at, put, order, v, opts }: BarMark): XData =>
  mark(
    ['no', id, set, v.name.slice(0, 60), v.grade, opts.title.slice(0, 120), said.slice(0, 250)],
    [at.x, at.y, put.x, put.y, v.d, v.gap ?? 0, v.n ?? 0, v.each, v.faces, v.hookA, v.hookB, v.more, v.lap ?? 0, v.unit ?? 0, opts.times, opts.scale, opts.inset, opts.stock, opts.tall, ...v.ranges],
    [(v.gap === null ? 1 : 0) + (v.n === null ? 2 : 0) + (v.lap === null ? 4 : 0) + (v.unit === null ? 8 : 0) + (opts.up ? 16 : 0) + (v.full ? 32 : 0), ENDS.indexOf(v.ends), order, ...(v.of > 1 || v.turn ? [v.of, v.turn] : [])],
  );
export function readBarMark(e: Entity): BarMark | null {
  const m = itemsOf(e);
  if (!m || m.words[0] !== 'no' || m.words.length < 7 || m.reals.length < 19 || m.ints.length < 3 || ![...m.reals, ...m.ints].every(Number.isFinite)) return null;
  const [, id, set, name, grade, title, said] = m.words as [string, string, string, string, string, string, string];
  const [x, y, px, py, d, gap, n, each, faces, hookA, hookB, more, lap, unit, times, scale, inset, stock, tall, ...ranges] = m.reals as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, ...number[]];
  const [open, ends, order, of = 1, turn = 0] = m.ints as [number, number, number, number?, number?];
  if (!id || !set || !name || !(d > 0) || !(scale > 0) || !(times > 0) || !ENDS[ends] || !(of >= 1) || !(turn >= 0)) return null;
  return { id, set, said, at: { x, y }, put: { x: px, y: py }, order, v: { name, grade, d, gap: open & 1 ? null : gap, n: open & 2 ? null : n, each, faces, ends: ENDS[ends]!, hookA, hookB, more, ranges, of, turn, full: !!(open & 32), lap: open & 4 ? null : lap, unit: open & 8 ? null : unit }, opts: { title, times, scale, inset, up: !!(open & 16), stock, tall } };
}
/** 사람의 선과 글에: 어느 번호의 무엇인지와, 그때의 자리. 베낀 것이면 어느 번호를 따라갔는지 가른다 */
export const linkMark = (links: readonly { role: Role; id: string }[], at: Vec2): XData => mark(['link', ...links.flatMap((l) => [l.role, l.id])], [at.x, at.y]);
export function readLinks(e: Entity): { links: { role: Role; id: string }[]; at: Vec2 } | null {
  const m = itemsOf(e);
  if (!m || m.words[0] !== 'link' || m.reals.length < 2) return null;
  const links: { role: Role; id: string }[] = [];
  for (let i = 1; i + 1 < m.words.length; i += 2) ((role) => role && links.push({ role, id: m.words[i + 1]! }))(ROLES.find((r) => r === m.words[i]));
  return { links, at: { x: m.reals[0]!, y: m.reals[1]! } };
}
export const ringMark = (id: string): XData => mark(['ring', id]);
export const ringOf = (e: Entity): string | null => ((m) => (m?.words[0] === 'ring' ? (m.words[1] ?? null) : null))(itemsOf(e));
/** 일람표: 부재의 이름표와, 넣을 때의 그림의 자리들을 더한 값 */
export const sheetMark = (set: string, sum: string): XData => mark(['sheet', set, sum]);
export const sheetOf = (e: Entity): { set: string; sum: string } | null => ((m) => (m?.words[0] === 'sheet' && m.words[1] ? { set: m.words[1], sum: m.words[2] ?? '' } : null))(itemsOf(e));
