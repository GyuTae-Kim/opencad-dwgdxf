/** 철골 물량에서 넣은 값과, 도면에 넣은 표의 표지(STEELQTY — 831차). 저장하고 다른 데서 열어도 같은 값으로 다시 세어, 도면이 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import { pitchOf } from '../roof/words';
import { type Given, type Skin, readSection } from './section';
import { BARS } from './stock';

export const STEEL_APP = 'OPENCAD_STEEL';
/** 기운 부재의 참길이를 아는 법: 두 끝의 높이 차(mm)나 물매의 글 */
export interface Slope {
  rise?: number;
  pitch?: string;
}
/** 부재 하나에 정한 것: 그 부재 위의 한 점(도면 좌표 — plan.ts의 spotOf) */
export interface Own extends Slope {
  x: number;
  y: number;
  name?: string;
  /** 철골이 아니다 */
  off?: true;
  /** 이름에 정한 높이 차와 물매를 이 부재에는 쓰지 않는다 */
  flat?: true;
}
export interface SteelCfg {
  mm: number;
  /** 이 평면의 층과 같은 층의 수, 셀 네모(도면 좌표) */
  floor: number | null;
  times: number;
  area: [number, number, number, number] | null;
  /** 철골의 선이 놓인 도면층. null이면 이름으로 짐작한다 */
  layers: string[] | null;
  joint: 'heart' | 'face';
  through: 'cut' | 'run';
  pair: boolean;
  /** 떼어 그린 끝을 잇는 거리(mm) */
  reach: number;
  /** 기둥의 길이(mm). 평면에는 없다 */
  tall: number | null;
  /** 칠하거나 덮는 면. null이면 셈하지 않는다 */
  skin: Skin | null;
  /** 이음 · 볼트 · 거싯의 몫(%) */
  extra: number | null;
  /** 규격마다 사람이 넣은 표준의 값 */
  given: Record<string, Given>;
  /** 일람표에 없는 부호에 사람이 적은 규격 */
  typed: Record<string, string>;
  slopes: Record<string, Slope>;
  own: Own[];
  /** 정척에서 자르기(832차): 시킬 길이(규격마다 고른 것이 먼저), 톱날의 폭, 한 가락에서 못 쓰는 끝, 이어 쓰기 */
  stock: { bar: number | null; each: Record<string, number>; saw: number | null; trim: number | null; splice: boolean };
}
export const LIMITS = { saw: [0, 50], trim: [0, 3000], reach: [0, 3000], tall: [1, 100_000], extra: [0, 100], times: [1, 999], kg: [0.01, 10_000], r: [0, 100], skin: [0.001, 100], rise: [0, 100_000], floor: [-20, 200] } as const;
const SKINS: readonly Skin[] = ['all', 'top', 'wrap', 'wrapTop'];

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const text = (v: unknown, most = 80): string => (typeof v === 'string' ? v.slice(0, most) : '');
const num = (v: unknown, [lo, hi]: readonly [number, number]): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const FAR = [-1e12, 1e12] as const;
const slopeOf = (r: Raw): Slope => ((rise, pitch) => (rise !== null ? { rise } : pitchOf(pitch) === null ? {} : { pitch }))(num(r.rise, LIMITS.rise), text(r.pitch, 20));
const pairs = <T extends object>(v: unknown, read: (x: unknown) => T | null): Record<string, T> => Object.fromEntries(Object.entries(obj(v)).flatMap(([k, x]) => ((got) => (k && k.length <= 60 && got && Object.keys(got).length ? [[k, got] as const] : []))(read(x))));

const barOf = (v: unknown): number | null => BARS.find((b) => b === v) ?? null;

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): SteelCfg {
  const o = obj(v);
  const area = Array.isArray(o.area) && o.area.length === 4 && o.area.every((x) => num(x, FAR) !== null) ? (o.area as SteelCfg['area']) : null;
  const floor = num(o.floor, LIMITS.floor);
  return {
    mm: num(o.mm, [0, 1e6]) ?? 0,
    floor: floor === null ? null : Math.round(floor), times: Math.round(num(o.times, LIMITS.times) ?? 1), area,
    layers: Array.isArray(o.layers) ? o.layers.filter((x): x is string => typeof x === 'string') : null,
    joint: o.joint === 'face' ? 'face' : 'heart', through: o.through === 'run' ? 'run' : 'cut', pair: o.pair !== false, reach: num(o.reach, LIMITS.reach) ?? 300,
    tall: num(o.tall, LIMITS.tall), skin: SKINS.find((s) => s === o.skin) ?? null, extra: num(o.extra, LIMITS.extra),
    given: pairs(o.given, (x): Given => ((r) => ((kg, rr, skin) => ({ ...(kg === null ? {} : { kg }), ...(rr === null ? {} : { r: rr }), ...(skin === null ? {} : { skin }) }))(num(r.kg, LIMITS.kg), num(r.r, LIMITS.r), num(r.skin, LIMITS.skin)))(obj(x))),
    typed: Object.fromEntries(Object.entries(obj(o.typed)).flatMap(([k, x]) => (k && k.length <= 20 && readSection(text(x)) ? [[k, text(x)]] : []))),
    slopes: pairs(o.slopes, (x) => slopeOf(obj(x))),
    stock: ((r) => ({ bar: barOf(r.bar), each: Object.fromEntries(Object.entries(obj(r.each)).flatMap(([k, x]) => ((b) => (k && k.length <= 60 && b !== null ? [[k, b]] : []))(barOf(x)))), saw: num(r.saw, LIMITS.saw), trim: num(r.trim, LIMITS.trim), splice: r.splice === true }))(obj(o.stock)),
    own: (Array.isArray(o.own) ? o.own : []).map(obj).flatMap((r): Own[] => {
      const [x, y, name, slope] = [num(r.x, FAR), num(r.y, FAR), text(r.name, 60), slopeOf(r)];
      return x === null || y === null || !(name || r.off === true || r.flat === true || Object.keys(slope).length) ? [] : [{ x, y, ...(name ? { name } : {}), ...(r.off === true ? { off: true as const } : {}), ...(r.flat === true ? { flat: true as const } : {}), ...slope }];
    }),
  };
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 부재마다 정한 것을 뺀다 */
export const tableMark = (c: SteelCfg): XData => [c, { ...c, own: [] }, cfgOf(null)].map((v) => packCfg(STEEL_APP, v)).find((x) => xdataSize([x]) <= XD_LIMIT - 1000)!;
export const readTableMark = (e: Entity | undefined): SteelCfg | null => ((v) => (v === undefined ? null : cfgOf(v)))(readCfg(STEEL_APP, e));
