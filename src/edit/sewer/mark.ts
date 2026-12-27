/**
 * 앱이 넣은 관로의 표지(SEWER — 812차). 도면에 적힌 것이 관로의 값이다: 저장하고 다시 연 뒤에도 고칠 수 있다
 *  - 평면의 선(way)에는 관로의 이름표만. 자리는 그 선에서 읽는다
 *  - 맨홀의 동그라미(hole)에 그 맨홀의 값과, 거기서 나가는 구간의 값과, 관로 모두의 값을 적는다. 어느 맨홀에서든 나가는 구간은 하나다
 *  - 글과 화살표에는 어느 맨홀의 것인지와, 넣은 글과, 넣은 자리를 적는다: 사람이 고치거나 옮겼는지 안다
 */
import type { Entity, Vec2, XData } from '../../core/model';
import type { Hole, Pipe } from './levels';

export const SEWER_APP = 'OPENCAD_SEWER';
export type MarkKind = 'way' | 'hole' | 'name' | 'pipe' | 'flow' | 'chart' | 'holes' | 'pipes';
const KINDS: readonly MarkKind[] = ['way', 'hole', 'name', 'pipe', 'flow', 'chart', 'holes', 'pipes'];

/** 관로 모두의 값. 차례를 바꾸지 말 것: 파일에 적힌 차례다. 새 값은 끝에 */
const REALS = ['slope', 'drop', 'cover', 'mild', 'steep', 'apart', 'wide', 'side', 'bed', 'hs', 'vs', 'base', 'tall', 'size'] as const;
const INTS = ['places', 'hasBase'] as const;
const WORDS = ['match', 'unit'] as const;
export interface Opts {
  /** 정하지 않은 구간의 기울기와 맨홀의 단차 */
  slope: number;
  drop: number;
  match: 'top' | 'low';
  cover: number;
  mild: number;
  steep: number;
  apart: number;
  wide: number;
  side: number;
  bed: number;
  /** 종단도의 가로와 세로의 축척, 세로 기준 높이 */
  hs: number;
  vs: number;
  base: number;
  hasBase: number;
  /** 글자 높이(m). 0이면 가로 축척에서 */
  tall: number;
  /** 맨홀의 지름(m) */
  size: number;
  /** 높이의 소수 자릿수 */
  places: number;
  unit: 'mille' | 'cent' | 'ratio';
}
export const FIRST_OPTS: Opts = { slope: 0.005, drop: 0.02, match: 'top', cover: 1, mild: 0, steep: 0, apart: 0.1, wide: 0, side: 0, bed: 0, hs: 500, vs: 100, base: 0, hasBase: 0, tall: 0, size: 1.2, places: 2, unit: 'mille' };
export const FIRST_PIPE: Pipe = { d: 300, t: 0, slope: null, up: null, down: null };

export interface HoleMark extends Hole, Pipe {
  net: string;
  id: string;
  name: string;
  /** 넣을 때의 자리(도면 좌표)와, 물이 내려가는 맨홀의 이름표. 나가는 끝이면 빈 글 */
  at: Vec2;
  to: string;
  /** 땅의 높이를 지반에서 읽었다 */
  read: boolean;
  opts: Opts;
}
export interface NoteMark {
  net: string;
  kind: 'name' | 'pipe' | 'flow' | 'chart';
  /** 맨홀의 이름표. 종단도면 그 줄기의 처음 */
  id: string;
  /** 넣은 글. 종단도면 넣을 때의 그림의 자리들을 더한 값 */
  text: string;
  at: Vec2;
  turn: number;
}

const item = (code: number) => (value: string | number): { code: number; value: string | number } => ({ code, value });
const mark = (words: string[], reals: number[] = [], ints: number[] = []): XData => ({ app: SEWER_APP, items: [...words.map(item(1000)), ...reals.map(item(1040)), ...ints.map(item(1070))] });
const itemsOf = (e: Entity | undefined): { words: string[]; reals: number[]; ints: number[] } | null => {
  const items = e?.xdata?.find((x) => x.app === SEWER_APP)?.items;
  if (!items) return null;
  const of = (code: number): number[] => items.filter((i) => i.code === code).map((i) => Number(i.value));
  return { words: items.filter((i) => i.code === 1000).map((i) => String(i.value)), reals: of(1040), ints: of(1070) };
};
export const isSewerMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === SEWER_APP);
export const kindOf = (e: Entity | undefined): MarkKind | null => ((m) => KINDS.find((k) => k === m?.words[1]) ?? null)(itemsOf(e));
export const netIdOf = (e: Entity): string => itemsOf(e)?.words[0] ?? '';
/** 평면의 선과 표: 관로의 이름표뿐 */
export const plainMark = (net: string, kind: 'way' | 'holes' | 'pipes'): XData => mark([net, kind]);
export const noteMark = ({ net, kind, id, text, at, turn }: NoteMark): XData => mark([net, kind, id, text.slice(0, 200)], [at.x, at.y, turn]);
export function readNote(e: Entity): NoteMark | null {
  const m = itemsOf(e);
  const [net, kind, id, text = ''] = m?.words ?? [];
  if (!m || !net || !id || (kind !== 'name' && kind !== 'pipe' && kind !== 'flow' && kind !== 'chart') || m.reals.length < 3 || !m.reals.every(Number.isFinite)) return null;
  return { net, kind, id, text, at: { x: m.reals[0]!, y: m.reals[1]! }, turn: m.reals[2]! };
}
/** 정하지 않은 값(null)은 0으로 적고 어느 것인지 비트로 남긴다 */
const OPEN = ['ground', 'drop', 'slope', 'up', 'down'] as const;
export const holeMark = (m: HoleMark): XData => mark([m.net, 'hole', m.id, m.name.slice(0, 120), m.to, ...WORDS.map((k) => m.opts[k])], [m.at.x, m.at.y, m.d, m.t, ...OPEN.map((k) => m[k] ?? 0), ...REALS.map((k) => m.opts[k])], [OPEN.reduce((n, k, i) => n + (m[k] === null ? 0 : 1 << i), 0) + (m.read ? 32 : 0), ...INTS.map((k) => m.opts[k])]);
export function readHole(e: Entity): HoleMark | null {
  const m = itemsOf(e);
  if (!m || m.words[1] !== 'hole' || m.words.length < 5 + WORDS.length || m.reals.length < 9 + REALS.length || m.ints.length < 1 + INTS.length || ![...m.reals, ...m.ints].every(Number.isFinite)) return null;
  const [net, , id, name, to, match, unit] = m.words as [string, string, string, string, string, string, string];
  const { reals, ints } = m;
  const opts = { ...Object.fromEntries([...REALS.map((k, i) => [k, reals[9 + i]!]), ...INTS.map((k, i) => [k, ints[1 + i]!])]), match: match === 'low' ? 'low' : 'top', unit: unit === 'cent' || unit === 'ratio' ? unit : 'mille' } as Opts;
  if (!net || !id || !(reals[2]! > 0) || !(opts.hs > 0) || !(opts.vs > 0) || opts.places < 0 || opts.places > 6) return null;
  const open = Object.fromEntries(OPEN.map((k, i) => [k, ints[0]! & (1 << i) ? reals[4 + i]! : null])) as Record<(typeof OPEN)[number], number | null>;
  return { net, id, name, to, at: { x: reals[0]!, y: reals[1]! }, d: reals[2]!, t: reals[3]!, ...open, read: !!(ints[0]! & 32), opts };
}
