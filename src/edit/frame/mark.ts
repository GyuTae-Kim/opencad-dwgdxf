/** 도면에 넣은 보 · 기둥 물량표에 적어 두는 것(FRAMEQTY — 815차): 셀 때 넣은 값. 저장하고 다른 데서 열어도 같은 값으로 다시 세어, 도면이 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { FIRST_OPTS, type Opts, type SideHow } from './calc';

export const FRAME_APP = 'OPENCAD_FRAME';
export interface FrameCfg extends Opts {
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
  /** 이 평면의 층. null이면 정하지 않음 */
  floor: number | null;
  /** 셀 네모(도면 좌표). null이면 모두 */
  area: [number, number, number, number] | null;
  /** 슬래브의 두께를 이 도면의 슬래브 평면에서 칸마다 읽는다(818차). 거짓이면 넣은 하나 */
  per: boolean;
  /** 보마다 사람이 정한 슬래브가 닿는 옆: 부호 글의 핸들 → */
  own: Record<string, SideHow>;
}
export const FIRST_CFG: FrameCfg = { ...FIRST_OPTS, mm: 0, floor: null, area: null, per: false, own: {} };
const REALS = ['tall', 'slab', 'times', 'coverB', 'coverC', 'anchor', 'lap', 'extra', 'hook', 'zone', 'zoneC', 'inset', 'stock', 'mm'] as const;
const HOWS: readonly SideHow[] = ['auto', 'both', 'one', 'none'];

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): FrameCfg {
  const o = typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: FrameCfg = { ...FIRST_CFG, own: {} };
  for (const k of REALS) ((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && (out[k] = x))(o[k]);
  if (!(out.times >= 1)) out.times = 1;
  if (!(out.zone > 0 && out.zone < 50)) out.zone = FIRST_CFG.zone;
  if (o.first === 'slab') out.first = 'slab';
  out.per = o.per === true;
  out.sides = HOWS.find((h) => h === o.sides) ?? 'auto';
  if (typeof o.floor === 'number' && Number.isInteger(o.floor)) out.floor = o.floor;
  if (Array.isArray(o.area) && o.area.length === 4 && o.area.every(Number.isFinite)) out.area = o.area as FrameCfg['area'];
  if (typeof o.own === 'object' && o.own) for (const [h, x] of Object.entries(o.own)) ((how) => how && (out.own[h] = how))(HOWS.find((y) => y === x));
  return out;
}
export const tableMark = (c: FrameCfg): XData => ({
  app: FRAME_APP,
  items: [
    ...['table', c.first, c.sides, ...(c.per ? ['per=1'] : []), ...Object.entries(c.own).map(([h, x]) => `${h}=${x}`)].map((value) => ({ code: 1000, value })),
    ...[...REALS.map((k) => c[k]), ...(c.area ?? [])].map((value) => ({ code: 1040, value })),
    ...(c.floor === null ? [] : [{ code: 1070, value: c.floor }]),
  ],
});
export function readTableMark(e: Entity | undefined): FrameCfg | null {
  const items = e?.xdata?.find((x) => x.app === FRAME_APP)?.items;
  const words = items?.filter((i) => i.code === 1000).map((i) => String(i.value)) ?? [];
  if (!items || words[0] !== 'table') return null;
  const reals = items.filter((i) => i.code === 1040).map((i) => Number(i.value));
  const floor = items.find((i) => i.code === 1070)?.value;
  return cfgOf({ ...Object.fromEntries(REALS.map((k, i) => [k, reals[i]])), first: words[1], sides: words[2], per: words.includes('per=1'), own: Object.fromEntries(words.slice(3).map((w) => w.split('='))), area: reals.length >= REALS.length + 4 ? reals.slice(REALS.length, REALS.length + 4) : null, floor: floor === undefined ? null : Number(floor) });
}
