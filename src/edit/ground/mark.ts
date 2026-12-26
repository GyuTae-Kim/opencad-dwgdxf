/** 지반의 명령(TERRAIN — 805차)이 도면에 넣은 것의 표지: 무엇인지와, 넣을 때의 자료의 지문(도면을 고친 뒤 옛것인지 안다), 단면을 놓은 자리 */
import type { Entity, XData } from '../../core/model';

export const GROUND_APP = 'OPENCAD_GROUND';
export type GroundKind = 'mesh' | 'contour' | 'zone' | 'profile' | 'cross' | 'volume' | 'stations' | 'shot';
export interface GroundMark {
  kind: GroundKind;
  sum: string;
  at: [number, number] | null;
}
export const isGroundMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === GROUND_APP);
export const groundMark = ({ kind, sum, at }: GroundMark): XData => ({ app: GROUND_APP, items: [...[kind, sum].map((value) => ({ code: 1000, value })), ...(at ?? []).map((value) => ({ code: 1040, value }))] });
export function readGroundMark(e: Entity): GroundMark | null {
  const items = e.xdata?.find((x) => x.app === GROUND_APP)?.items;
  if (!items) return null;
  const [kind, sum] = items.filter((i) => i.code === 1000).map((i) => String(i.value));
  const at = items.filter((i) => i.code === 1040).map((i) => Number(i.value));
  return { kind: kind as GroundKind, sum: sum ?? '', at: at.length === 2 && at.every(Number.isFinite) ? (at as [number, number]) : null };
}
/** 자료의 지문. 두 갈래로 섞은 64비트. 수는 백만분의 1까지: 파일로 오가며 흔들린 끝자리는 같은 것이다 */
export function sumOf(parts: Iterable<string | number>): string {
  let [a, b] = [0x811c9dc5, 0x1b873593];
  const eat = (c: number): void => {
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ (c + 0x9e37), 0x85ebca6b);
    b ^= b >>> 13;
  };
  for (const p of parts) {
    const s = typeof p === 'number' ? String(Math.round(p * 1e6) / 1e6) : p;
    for (let i = 0; i < s.length; i++) eat(s.charCodeAt(i));
    eat(0x1f);
  }
  return `${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`;
}
