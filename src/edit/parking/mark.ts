/**
 * 앱이 넣은 주차 구획의 표지(PARKING — 810차). 구획 하나가 블록 참조 하나이고, 번호는 보이는 속성, 종류 · 층 · 구역은 숨긴 속성이다: 다른 프로그램의 데이터 추출에서도 센다.
 * 확장 자료에 어느 줄의 몇째 자리인지와, 그 줄을 다시 놓는 데 드는 값, 앱이 매긴 번호를 적는다: 구획을 지우거나 줄을 통째로 옮긴 뒤에도 남은 것에서 줄을 되살리고, 번호가 처음과 다르면 사람이 고친 것이다
 */
import type { Entity, InsertEntity, XData } from '../../core/model';
import type { Kind, Lay, Side } from './row';

export const PARK_APP = 'OPENCAD_PARKING';
export const TAGS = { no: 'NO', kind: 'KIND', floor: 'FLOOR', zone: 'ZONE' } as const;

export interface RowMark extends Lay {
  /** 줄의 이름 */
  row: string;
  /** 번호를 매기는 줄의 차례 */
  seq: number;
  side: Side;
  /** 줄의 길이, 이 구획의 자리, 차로의 폭, 기둥과의 사이(mm) */
  long: number;
  x: number;
  /** 이 줄에 놓은 몇째이고 모두 몇인지: 빠진 차례는 사람이 지운 자리다 */
  i: number;
  n: number;
  aisle: number;
  clear: number;
  back: boolean;
  /** 이 층과 구역의 첫 번호: 첫 구획을 지운 뒤에도 거기서부터 다시 매긴다 */
  start: number;
  /** 굽은 줄이면 도는 가운데까지의 거리(왼쪽이면 +). 곧으면 0(811차) */
  bend: number;
  /** 채울 때 두른 객체의 핸들. 선을 따라 놓은 것이면 빈 글 */
  area: string;
}
export interface BayMark extends RowMark {
  kind: Kind;
  /** 앱이 매긴 번호 */
  auto: string;
}
export const isParkMark = (e: Entity | undefined): e is InsertEntity => e?.type === 'INSERT' && !!e.xdata?.some((x) => x.app === PARK_APP);

export function parkMark(m: BayMark): XData {
  return {
    app: PARK_APP,
    items: [...[m.row, m.kind.name.slice(0, 120), m.auto.slice(0, 120)].map((value) => ({ code: 1000, value })), ...[m.kind.w, m.kind.l, m.angle, m.long, m.x, m.aisle, m.clear, m.start, m.bend].map((value) => ({ code: 1040, value })), ...(m.area ? [{ code: 1005, value: m.area }] : []), ...[m.seq, m.side, m.lean, m.back ? 1 : 0, m.i, m.n].map((value) => ({ code: 1070, value }))],
  };
}
export function readParkMark(e: Entity): BayMark | null {
  const items = e.xdata?.find((x) => x.app === PARK_APP)?.items;
  if (!items) return null;
  const words = items.filter((i) => i.code === 1000).map((i) => String(i.value));
  const reals = items.filter((i) => i.code === 1040).map((i) => Number(i.value));
  const ints = items.filter((i) => i.code === 1070).map((i) => Number(i.value));
  if (words.length < 3 || reals.length < 8 || ints.length < 6 || ![...reals, ...ints].every(Number.isFinite)) return null;
  const [row, name, auto] = words as [string, string, string];
  const [w, l, angle, long, x, aisle, clear, start] = reals as [number, number, number, number, number, number, number, number];
  const bend = reals[8] ?? 0;
  if (!(w > 0) || !(l > 0) || !(long > 0)) return null;
  return { row, auto, kind: { name, w, l }, angle, long, x, aisle, clear, start, bend, seq: ints[0]!, side: ints[1]! < 0 ? -1 : 1, lean: ints[2]! < 0 ? -1 : 1, back: !!ints[3], i: ints[4]!, n: ints[5]!, area: String(items.find((i) => i.code === 1005)?.value ?? '') };
}
/** 구획의 속성 하나의 글. 없으면 빈 글 */
export const attrOf = (e: InsertEntity, tag: string): string => e.attribs.find((a) => a.tag.toUpperCase() === tag)?.text ?? '';

/** 번호의 글: 머리글과 자릿수를 맞춘 수 */
export const numberText = (head: string, n: number, digits: number): string => head + String(n).padStart(digits, '0');
