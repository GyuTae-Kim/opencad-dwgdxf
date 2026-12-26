/**
 * 점 번호와 좌표표(POINTSET — 803차)가 도면에 넣은 것의 표지. 확장 자료에 적어, 저장하고 다시 열어도 어느 점의 번호인지 안다.
 *  - 번호: 적은 번호와 설명, 어느 객체의 몇 번째 점인지(없으면 찍은 점)와 그 객체의 점의 수, 넣을 때의 자리
 *  - 잰 점(804차): 어느 파일의 몇 번인지. 다시 넣을 때 앞의 것을 바꾼다
 *  - 표: 점의 표인지 어느 경계의 표인지와, 좌표를 적은 법(다른 컴퓨터에서 열어도 같은 좌표가 나오게)
 */
import type { Entity, XData } from '../../core/model';

export const POINT_APP = 'OPENCAD_POINTS';
export const isPointMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === POINT_APP);

export interface PointMark {
  no: string;
  note: string;
  src: string;
  at: [number, number, number];
  /** 그 객체의 점의 수. 달라졌으면 귀를 더하거나 뺀 것이라 차례를 믿을 수 없다 */
  of: number;
}
/** 확장 자료의 글 하나는 255바이트까지다: 한글은 석 자가 9바이트 */
const chunks = (s: string, n = 80): string[] => Array.from({ length: Math.ceil(s.length / n) }, (_, i) => s.slice(i * n, i * n + n));
const strings = (e: Entity): string[] | null => ((x) => (x ? x.items.filter((i) => i.code === 1000).map((i) => String(i.value)) : null))(e.xdata?.find((x) => x.app === POINT_APP));

export const pointMark = ({ no, note, src, at, of }: PointMark): XData => ({ app: POINT_APP, items: [...['point', no.slice(0, 80), note.slice(0, 80), src.slice(0, 250)].map((value) => ({ code: 1000, value })), ...[...at, of].map((value) => ({ code: 1040, value }))] });
export function readPointMark(e: Entity): PointMark | null {
  if (!isPointMark(e)) return null;
  const [kind, no, note, src] = strings(e) ?? [];
  const at = e.xdata!.find((x) => x.app === POINT_APP)?.items.flatMap((i) => (i.code === 1040 && typeof i.value === 'number' ? [i.value] : [])) ?? [];
  return kind === 'point' && src !== undefined && at.length === 4 && at.every(Number.isFinite) ? { no: no!, note: note!, src, at: at.slice(0, 3) as PointMark['at'], of: at[3]! } : null;
}

export const shotMark = (file: string, no: string): XData => ({ app: POINT_APP, items: ['shot', file.slice(0, 80), no.slice(0, 80)].map((value) => ({ code: 1000, value })) });
export const readShotMark = (e: Entity): { file: string; no: string } | null => (isPointMark(e) ? (([kind, file, no]) => (kind === 'shot' ? { file: file ?? '', no: no ?? '' } : null))(strings(e) ?? []) : null);

export const tableMark = (key: string, how: object): XData => ({ app: POINT_APP, items: ['table', key.slice(0, 250), ...chunks(JSON.stringify(how))].map((value) => ({ code: 1000, value })) });
export function readTableMark(e: Entity): { key: string; how: unknown } | null {
  const [kind, key, ...more] = strings(e) ?? [];
  if (kind !== 'table' || key === undefined) return null;
  try {
    return { key, how: JSON.parse(more.join('')) };
  } catch {
    return { key, how: null };
  }
}
