/** 조도 계산에서 넣은 값과, 도면에 넣은 표와 등의 표지(ROOMLIGHT — 823차). 배광 파일의 내용은 표에 적지 않고 이름만 적는다: 길고, 다른 기기에서는 다시 고른다 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import type { Base } from './calc';

export const LIGHT_APP = 'OPENCAD_LIGHT';

/** 기구 하나의 값. 넣지 않은 것은 null */
export interface Lamp {
  /** 등인지. 정하지 않았으면 이름에서 */
  on: boolean | null;
  /** 등 하나의 광속(lm)과, 그것이 램프의 것인지 기구에서 나오는 것인지 */
  flux: number | null;
  base: Base;
  /** 기구의 효율(%) */
  eff: number | null;
  watt: number | null;
  /** 조명률: 값 하나이거나 붙여 넣은 표. ufBase = 어느 광속에 곱하는 것인지 */
  u: number | null;
  table: string;
  index: 'k' | 'rcr';
  ufBase: Base;
  /** 기구만의 보수율과 다는 높이(m) */
  keep: number | null;
  hang: number | null;
  /** 배광 파일의 이름. 없으면 넣은 각의 원뿔이거나 확산 */
  ies: string;
  beam: number | null;
  /** 배광의 0°를 더 돌리는 각(도) */
  turn: number;
}
/** 방 하나만의 값. 자리(도면 좌표)와 이름으로 찾는다 */
export interface RoomSet {
  x: number;
  y: number;
  name: string;
  lux: number | null;
  plane: number | null;
  hang: number | null;
  /** 넣을 등과 조명률 표의 칸. 빈 글이면 함께 쓰는 것 */
  lamp: string;
  col: string;
  /** 셈하지 않는 방 */
  off: boolean;
}
export interface LightCfg {
  lamps: Record<string, Lamp>;
  rooms: RoomSet[];
  /** 함께 쓰는 값: 밝기(lx), 작업면의 높이와 등을 다는 높이(m), 보수율 */
  lux: number | null;
  plane: number | null;
  hang: number | null;
  keep: number | null;
  lamp: string;
  col: string;
  /** 늘어놓기: 벽에서 첫 줄까지와 등 사이의 가장 먼 거리(m), 기구를 90° 돌림, 피할 도면층(null이면 이름에서) */
  wall: number | null;
  most: number | null;
  flip: boolean;
  avoid: string[] | null;
  /** 점의 간격(0이면 0.5 m, 넓은 방은 더)과 벽에서 뺄 폭(m) */
  step: number;
  rim: number;
  /** 같은 밝기의 선을 그을 밝기들(lx — 826차) */
  iso: number[];
  /** 고른 둘레들로 방을 삼는다: 저마다 이룬 객체의 핸들 */
  picks: string[][];
  mm: number;
}
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, most = 200): string => (typeof v === 'string' ? v.slice(0, most) : '');
const num = (v: unknown, [lo, hi]: readonly [number, number]): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const words = (v: unknown): string[] => list(v).map((x) => text(x)).filter(Boolean);
/** 넣을 수 있는 한계 */
export const RANGE = { flux: [1, 1e7], eff: [1, 100], watt: [0, 1e5], u: [0.01, 2], keep: [0.01, 1], hang: [0.1, 100], plane: [0, 50], lux: [0.1, 1e5], beam: [1, 180], turn: [-360, 360], wall: [0, 50], most: [0.1, 100], step: [0.05, 10], rim: [0, 10], iso: [0.1, 1e5] } as const;
/** 한 번에 그을 밝기의 수 */
export const LEVELS = 20;
const baseOf = (v: unknown): Base => (v === 'out' ? 'out' : 'lamp');
export function lampOf(v: unknown): Lamp {
  const o = obj(v);
  return { on: typeof o.on === 'boolean' ? o.on : null, flux: num(o.flux, RANGE.flux), base: baseOf(o.base), eff: num(o.eff, RANGE.eff), watt: num(o.watt, RANGE.watt), u: num(o.u, RANGE.u), table: text(o.table, 20_000), index: o.index === 'rcr' ? 'rcr' : 'k', ufBase: baseOf(o.ufBase), keep: num(o.keep, RANGE.keep), hang: num(o.hang, RANGE.hang), ies: text(o.ies), beam: num(o.beam, RANGE.beam), turn: num(o.turn, RANGE.turn) ?? 0 };
}
export const NO_LAMP: Lamp = lampOf(null);
/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): LightCfg {
  const o = obj(v);
  const far = [-1e12, 1e12] as const;
  return {
    lamps: Object.fromEntries(Object.entries(obj(o.lamps)).map(([k, x]) => [k, lampOf(x)])),
    rooms: list(o.rooms).map(obj).flatMap((r) => ((x, y) => (x === null || y === null ? [] : [{ x, y, name: text(r.name), lux: num(r.lux, RANGE.lux), plane: num(r.plane, RANGE.plane), hang: num(r.hang, RANGE.hang), lamp: text(r.lamp), col: text(r.col), off: r.off === true }]))(num(r.x, far), num(r.y, far))),
    lux: num(o.lux, RANGE.lux), plane: num(o.plane, RANGE.plane), hang: num(o.hang, RANGE.hang), keep: num(o.keep, RANGE.keep), lamp: text(o.lamp), col: text(o.col),
    wall: num(o.wall, RANGE.wall), most: num(o.most, RANGE.most), flip: o.flip === true, avoid: Array.isArray(o.avoid) ? words(o.avoid) : null,
    step: num(o.step, RANGE.step) ?? 0, rim: num(o.rim, RANGE.rim) ?? 0, iso: list(o.iso).flatMap((v) => num(v, RANGE.iso) ?? []).slice(0, LEVELS),
    picks: list(o.picks).map(words).filter((l) => l.length), mm: num(o.mm, [0, 1e6]) ?? 0,
  };
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 조명률 표를, 그래도 길면 넣은 값을 모두 뺀다 */
export const tableMark = (cfg: LightCfg): XData => pack({}, cfg);
/** 같은 밝기의 선과 그 글(826차). 넣은 것들 가운데 첫째에만 값을 적는다 */
export const isoMark = (cfg: LightCfg | null): XData => (cfg ? pack({ what: 'iso' }, cfg) : packCfg(LIGHT_APP, { what: 'iso' }));
function pack(what: object, cfg: LightCfg): XData {
  const bare = { ...cfg, lamps: Object.fromEntries(Object.entries(cfg.lamps).map(([k, l]) => [k, { ...l, table: '' }])) };
  return [cfg, bare].map((c) => packCfg(LIGHT_APP, { ...what, cfg: c })).find((x) => xdataSize([x]) <= XD_LIMIT - 1000) ?? packCfg(LIGHT_APP, what);
}
/** 넣은 표나 같은 밝기의 선인지와, 거기 적힌 값 */
export const readTableMark = (e: Entity | undefined): { iso: boolean; cfg: LightCfg | null } | null => ((o) => (typeof o === 'object' && o ? { iso: (o as Raw).what === 'iso', cfg: 'cfg' in o ? cfgOf((o as Raw).cfg) : null } : null))(readCfg(LIGHT_APP, e));
/** 같은 밝기의 선이나 그 글인지: 평면을 읽을 때 보지 않는다 */
export const isIsoMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === LIGHT_APP) && !!readTableMark(e)?.iso;
/** 앱이 늘어놓은 등: 다시 늘어놓으면 이것만 걷는다. 회로와 수량은 여느 등처럼 센다 */
export const lampMark = (room: string): XData => ({ app: LIGHT_APP, items: ['lamp', room].map((value) => ({ code: 1000, value })) });
export const isLampMark = (e: Entity | undefined): boolean => e?.xdata?.find((x) => x.app === LIGHT_APP)?.items[0]?.value === 'lamp';
/** 도면에 넣은 표나 선인지: 인쇄하기 전에 지금과 견준다 */
export const isLightTable = (e: Entity | undefined): boolean => e?.xdata?.find((x) => x.app === LIGHT_APP)?.items[0]?.value === 'table';
