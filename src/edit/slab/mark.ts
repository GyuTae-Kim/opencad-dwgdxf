/** 도면에 넣은 기초 · 슬래브 물량표에 적어 두는 것(SLABQTY — 817차): 셀 때 넣은 값. 저장하고 다른 데서 열어도 같은 값으로 다시 세어, 평면이나 일람표가 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { packCfg, readCfg } from '../cfgmark';
import { type BaseOpts, FIRST_OPTS } from './calc';

export const SLAB_APP = 'OPENCAD_SLAB';
export interface SlabCfg extends BaseOpts {
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
  /** 셀 네모(도면 좌표). null이면 모두 */
  area: [number, number, number, number] | null;
  /** 칸의 경계로 볼 도면층. null이면 이름으로 짐작한다 */
  layers: string[] | null;
  /** 터파기의 바닥에 더 둘 여유(mm) */
  room: number;
}
export const FIRST_CFG: SlabCfg = { ...FIRST_OPTS, mm: 0, area: null, layers: null, room: 0 };
/** 수의 칸과 한계 */
export const LIMITS = {
  times: [1, 200], lean: [0, 2000], leanOut: [0, 2000], rubble: [0, 5000], rubbleOut: [0, 2000], coverF: [0, 500], coverS: [0, 200], bend: [0, 3000],
  anchor: [0, 200], lap: [0, 200], extra: [0, 200], zone: [1, 49], inset: [0, 500], stock: [0, 100_000], room: [0, 10_000], coverP: [0, 500], hook: [0, 200], turns: [0, 10], mm: [0, 100_000],
} as const satisfies Partial<Record<keyof SlabCfg, readonly [number, number]>>;
export type NumKey = keyof typeof LIMITS;

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): SlabCfg {
  const o = typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: SlabCfg = { ...FIRST_CFG };
  for (const k of Object.keys(LIMITS) as NumKey[]) ((x) => typeof x === 'number' && x >= LIMITS[k][0] && x <= LIMITS[k][1] && (k !== 'times' || Number.isInteger(x)) && (out[k] = x))(o[k]);
  if (o.bare === 'one' || o.bare === 'two') out.bare = o.bare;
  if (Array.isArray(o.area) && o.area.length === 4 && o.area.every(Number.isFinite)) out.area = o.area as SlabCfg['area'];
  if (Array.isArray(o.layers)) out.layers = o.layers.filter((x): x is string => typeof x === 'string');
  return out;
}
export const tableMark = (c: SlabCfg): XData => packCfg(SLAB_APP, c);
export const readTableMark = (e: Entity | undefined): SlabCfg | null => ((v) => (v === undefined ? null : cfgOf(v)))(readCfg(SLAB_APP, e));
