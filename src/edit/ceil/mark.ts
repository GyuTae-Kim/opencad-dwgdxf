/** 천장 나누기에서 넣은 값과, 줄눈의 그림과 표에 적는 표지(CEILLAYOUT — 830차). 저장하고 다른 데서 열어도 같은 값으로 다시 나눠, 평면이 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import { CEIL_APP } from '../elev/name';
import { type ElevCfg, cfgOf as planOf } from '../elev/mark';
import type { Lay, Start, Tile } from '../tile/lay';
import { type Bars, NO_BARS } from './bars';

/** 놓는 쪽: 판의 가로가 방의 긴 쪽 · 짧은 쪽 · 평면의 가로 · 세로 */
export type Along = 'long' | 'short' | 'plan' | 'cross';
/** 천장재 하나. 수와 놓는 법은 사람이 넣는다: 비었으면 null */
export interface Kind {
  id: string;
  name: string;
  w: number | null;
  h: number | null;
  g: number | null;
  bond: 'stack' | 'half';
  along: Along | null;
  sx: Start | null;
  sy: Start | null;
  least: number | null;
  /** 판의 버리는 몫(%)과, 자른 나머지를 다시 쓰는지 · 톱날의 폭 · 돌려 써도 되는지 */
  waste: number | null;
  reuse: boolean;
  kerf: number | null;
  turn: boolean;
  /** 기구가 통째로 차지한 칸의 판을 뺀다 */
  less: boolean;
  /** 몰딩을 센다 · 트인 데에도 · 버리는 몫(%) */
  mold: boolean;
  gates: boolean;
  spare: number | null;
  /** 몰딩 한 가락의 길이(831차) */
  stick: number | null;
  /** 틀과 행거 볼트 */
  bars: Bars;
  /** 틀과 몰딩의 자르고 남은 것을 다시 쓴다 */
  again: boolean;
}
/** 방 하나에 정한 것: 방 안의 한 점(도면 좌표)과 이름 */
export interface RoomSet {
  x: number;
  y: number;
  name: string;
  off: boolean;
  /** 어느 말의 방으로 보는지. null이면 이름대로 */
  as: string | null;
  along: Along | null;
  sx: Start | null;
  sy: Start | null;
  /** 찍은 시작점(도면 좌표) */
  p: { x: number; y: number } | null;
  dx: number;
  dy: number;
}
/** 줄눈과 견줄 기구: 블록이나 두른 기호의 종류와, 도면의 그림과 다르면 실제의 긴 변과 짧은 변 */
export interface FixSet {
  key: string;
  l: number | null;
  s: number | null;
}
export interface CeilCfg {
  /** 벽 읽기: 방의 전개도와 같은 꼴이지만 이 표만의 값이다 */
  plan: ElevCfg;
  kinds: Kind[];
  /** 이름의 말마다 어느 천장재인지 */
  puts: { key: string; kind: string }[];
  rooms: RoomSet[];
  fixes: FixSet[];
  /** 그림에 조각의 치수를 적는다 */
  sizes: boolean;
}
export const LIMITS = { side: [50, 5000], g: [0, 50], least: [1, 2000], waste: [0, 200], kerf: [0, 20], fix: [10, 10_000], gap: [50, 5000], edge: [0, 3000], stick: [100, 12_000] } as const;
const ALONGS: readonly Along[] = ['long', 'short', 'plan', 'cross'];
const STARTS: readonly Start[] = ['tile', 'joint', 'lo', 'hi', 'point'];

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, most = 80): string => (typeof v === 'string' ? v.slice(0, most) : '');
const num = (v: unknown, [lo, hi]: readonly [number, number]): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const one = <T extends string>(v: unknown, of: readonly T[]): T | null => of.find((x) => x === v) ?? null;
const FAR = [-1e12, 1e12] as const;
export const newId = (had: readonly { id: string }[]): string => `k${had.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;
/** 새로 더할 것의 처음 값. 수와 놓는 법은 모두 비어 있다 */
export const BLANK: Omit<Kind, 'id' | 'name'> = { w: null, h: null, g: null, bond: 'stack', along: null, sx: null, sy: null, least: null, waste: null, reuse: false, kerf: null, turn: false, less: false, mold: true, gates: true, spare: null, stick: null, bars: NO_BARS, again: false };

const barsOf = (r: Raw): Bars => ({
  how: one(r.how, ['none', 'joint', 'rows'] as const) ?? 'none', cross: r.cross === true,
  main: num(r.main, LIMITS.gap), edge: num(r.edge, LIMITS.edge), stick: num(r.stick, LIMITS.stick),
  sub: num(r.sub, LIMITS.gap), subEdge: num(r.subEdge, LIMITS.edge), subStick: num(r.subStick, LIMITS.stick),
  bolt: num(r.bolt, LIMITS.gap), boltEdge: num(r.boltEdge, LIMITS.edge), spare: num(r.spare, LIMITS.waste),
});
/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): CeilCfg {
  const o = obj(v);
  const kinds = list(o.kinds).map(obj).reduce<Kind[]>((l, r) => {
    const id = text(r.id, 12);
    return [...l, {
      id: /^k\d{1,6}$/.test(id) && !l.some((x) => x.id === id) ? id : newId(l), name: text(r.name),
      w: num(r.w, LIMITS.side), h: num(r.h, LIMITS.side), g: num(r.g, LIMITS.g), bond: r.bond === 'half' ? 'half' : 'stack', along: one(r.along, ALONGS), sx: one(r.sx, STARTS), sy: one(r.sy, STARTS),
      least: num(r.least, LIMITS.least), waste: num(r.waste, LIMITS.waste), reuse: r.reuse === true, kerf: num(r.kerf, LIMITS.kerf), turn: r.turn === true, less: r.less === true, mold: r.mold !== false, gates: r.gates !== false, spare: num(r.spare, LIMITS.waste), stick: num(r.stick, LIMITS.stick), bars: barsOf(obj(r.bars)), again: r.again === true,
    }];
  }, []);
  return {
    plan: planOf(o.plan), kinds,
    puts: list(o.puts).map(obj).reduce<CeilCfg['puts']>((l, r) => (typeof r.key !== 'string' || !kinds.some((k) => k.id === r.kind) || l.some((p) => p.key === r.key) ? l : [...l, { key: text(r.key), kind: String(r.kind) }]), []),
    rooms: list(o.rooms).map(obj).flatMap((r): RoomSet[] => {
      const [x, y, p] = [num(r.x, FAR), num(r.y, FAR), obj(r.p)];
      const [px, py] = [num(p.x, FAR), num(p.y, FAR)];
      return x === null || y === null ? [] : [{ x, y, name: text(r.name), off: r.off === true, as: typeof r.as === 'string' ? text(r.as) : null, along: one(r.along, ALONGS), sx: one(r.sx, STARTS), sy: one(r.sy, STARTS), p: px === null || py === null ? null : { x: px, y: py }, dx: num(r.dx, [-1e5, 1e5]) ?? 0, dy: num(r.dy, [-1e5, 1e5]) ?? 0 }];
    }),
    fixes: list(o.fixes).map(obj).reduce<FixSet[]>((l, r) => (!text(r.key, 300) || l.some((f) => f.key === r.key) ? l : [...l, { key: text(r.key, 300), l: num(r.l, LIMITS.fix), s: num(r.s, LIMITS.fix) }]), []),
    sizes: o.sizes !== false,
  };
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 다른 도면의 창호표를, 그래도 길면 방마다 정한 것을 뺀다 */
export const tableMark = (c: CeilCfg): XData => [c, { ...c, plan: { ...c.plan, given: [] } }, { ...c, plan: { ...c.plan, given: [], own: [], rooms: [], highs: [] }, rooms: [] }, cfgOf(null)].map((table) => packCfg(CEIL_APP, { table })).find((x) => xdataSize([x]) <= XD_LIMIT - 1000)!;
export const readTableMark = (e: Entity | undefined): CeilCfg | null => ((o) => (o.table ? cfgOf(o.table) : null))(obj(readCfg(CEIL_APP, e)));

/** 줄눈의 그림 하나에 적는 것 */
export interface CeilMark {
  key: string;
  /** 나눈 면의 지문 */
  print: number[][];
  tile: Tile;
  lay: Lay;
  /** 글자 높이. 0이면 치수를 적지 않았다 */
  th: number;
  /** 넣을 때의 그림의 자리들을 더한 값 */
  sum: number;
}
export const ceilMark = (m: CeilMark): XData => packCfg(CEIL_APP, { key: m.key, print: m.print, tile: [m.tile.w, m.tile.h, m.tile.g], lay: m.lay, th: m.th, sum: m.sum });
export function readCeilMark(e: Entity): CeilMark | null {
  const o = obj(readCfg(CEIL_APP, e));
  const [lay, [w, h, g]] = [obj(o.lay), list(o.tile)];
  const [sx, sy, bond] = [one(lay.sx, STARTS), one(lay.sy, STARTS), one(lay.bond, ['stack', 'half'] as const)];
  if (e.type !== 'INSERT' || !text(o.key) || ![w, h, g, o.sum].every(Number.isFinite) || !sx || !sy || !bond) return null;
  const p = obj(lay.p);
  return { key: text(o.key), print: list(o.print).map((l) => list(l).map(Number)), tile: { w: Number(w), h: Number(h), g: Number(g) }, lay: { bond, sx, sy, p: { x: Number(p.x) || 0, y: Number(p.y) || 0 }, dx: Number(lay.dx) || 0, dy: Number(lay.dy) || 0 }, th: num(o.th, [0, 1e5]) ?? 0, sum: Number(o.sum) };
}
