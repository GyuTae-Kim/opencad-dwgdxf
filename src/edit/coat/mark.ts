/** 바르는 것의 물량에서 넣은 값과, 도면에 넣은 표의 표지(COATQTY — 829차). 저장하고 다른 데서 열어도 같은 값으로 다시 세어, 평면이 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import { type ElevCfg, cfgOf as planOf } from '../elev/mark';
import type { Coat, How, Put, WallSet } from './calc';

export const COAT_APP = 'OPENCAD_COAT';
export interface CoatCfg {
  /** 벽 읽기와 천장 · 문 · 창의 높이: 방의 전개도와 같은 꼴이지만 이 표만의 값이다 */
  plan: ElevCfg;
  coats: Coat[];
  puts: Put[];
  /** 방 하나에 정한 것: 방 안의 한 점(도면 좌표)과 이름, 세지 않음, 드레인의 수, 어느 말의 방으로 보는지(null이면 이름대로) */
  rooms: { x: number; y: number; name: string; off: boolean; drains: number | null; as: string | null }[];
  /** 벽 하나에 정한 것: 벽 위의 한 점 */
  walls: { x: number; y: number; coat: string; as: WallSet }[];
}
export const LIMITS = { plies: [1, 20], t: [0.01, 1000], per: [0.0001, 100_000], waste: [0, 200], lap: [1, 5000], drain: [0, 5000], more: [1, 20], deep: [1, 1000], h: [1, 30_000], sill: [0, 2000], drains: [0, 999] } as const;
const HOWS: readonly How[] = ['per', 'vol', 'area'];

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, most = 80): string => (typeof v === 'string' ? v.slice(0, most) : '');
const num = (v: unknown, [lo, hi]: readonly [number, number]): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const whole = (v: unknown, r: readonly [number, number]): number | null => ((n) => (n === null ? null : Math.round(n)))(num(v, r));
const FAR = [-1e12, 1e12] as const;
export const newId = (had: readonly { id: string }[]): string => `c${had.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;

/** 새로 더할 것의 처음 값. 수는 모두 비어 있다. 갈래마다 다른 것은 무엇을 묻는지뿐이다 */
export const BLANK: Omit<Coat, 'id' | 'name'> = { how: 'per', plies: null, t: null, per: null, unit: '', waste: null, laps: false, lap: null, drain: null, more: null, corners: true, sills: false, jamb: false, deep: null };

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): CoatCfg {
  const o = obj(v);
  const coats = list(o.coats).map(obj).reduce<Coat[]>((l, r) => {
    const id = text(r.id, 12);
    return [...l, {
      id: /^c\d{1,6}$/.test(id) && !l.some((x) => x.id === id) ? id : newId(l), name: text(r.name), how: HOWS.find((x) => x === r.how) ?? 'per',
      plies: whole(r.plies, LIMITS.plies), t: num(r.t, LIMITS.t), per: num(r.per, LIMITS.per), unit: text(r.unit, 12), waste: num(r.waste, LIMITS.waste),
      laps: r.laps === true, lap: num(r.lap, LIMITS.lap), drain: num(r.drain, LIMITS.drain), more: whole(r.more, LIMITS.more), corners: r.corners !== false,
      sills: r.sills === true, jamb: r.jamb === true, deep: num(r.deep, LIMITS.deep),
    }];
  }, []);
  const known = (id: unknown): id is string => coats.some((c) => c.id === id);
  return {
    plan: planOf(o.plan), coats,
    puts: list(o.puts).map(obj).reduce<Put[]>((l, r) => (!known(r.coat) || typeof r.key !== 'string' || l.some((p) => p.coat === r.coat && p.key === r.key) ? l : [...l, { coat: r.coat, key: text(r.key), floor: r.floor === true, ceil: r.ceil === true, wall: r.wall === 'high' || r.wall === 'full' ? r.wall : '', h: num(r.h, LIMITS.h), out: r.out === true, sill: num(r.sill, LIMITS.sill) }]), []),
    rooms: list(o.rooms).map(obj).flatMap((r) => ((x, y) => (x === null || y === null ? [] : [{ x, y, name: text(r.name), off: r.off === true, drains: whole(r.drains, LIMITS.drains), as: typeof r.as === 'string' ? text(r.as) : null }]))(num(r.x, FAR), num(r.y, FAR))),
    walls: list(o.walls).map(obj).flatMap((r) => ((x, y, as) => (x === null || y === null || as === null || !known(r.coat) ? [] : [{ x, y, coat: r.coat, as }]))(num(r.x, FAR), num(r.y, FAR), r.as === 'on' || r.as === 'off' ? (r.as as WallSet) : num(r.as, LIMITS.h))),
  };
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 다른 도면의 창호표를, 그래도 길면 벽과 방마다 정한 것을 뺀다 */
export const tableMark = (c: CoatCfg): XData => [c, { ...c, plan: { ...c.plan, given: [] } }, { ...c, plan: { ...c.plan, given: [], own: [], rooms: [], highs: [] }, rooms: [], walls: [] }, cfgOf(null)].map((v) => packCfg(COAT_APP, v)).find((x) => xdataSize([x]) <= XD_LIMIT - 1000)!;
export const readTableMark = (e: Entity | undefined): CoatCfg | null => ((v) => (v === undefined ? null : cfgOf(v)))(readCfg(COAT_APP, e));
