/**
 * 타일 나누기에서 넣은 값과 표지(TILELAYOUT — 820차). 줄눈의 그림 하나가 블록 참조 하나이고, 확장 자료에 어느 면을 어떻게 나눴는지와 그 면의 지문이 적힌다: 저장하고 다시 연 뒤에도 지금의 면과 견준다. 표에는 넣은 값이 적힌다
 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import { TILE_APP } from '../elev/name';
import type { Bond, Lay, Start, Tile } from './lay';

export type Group = 'wall' | 'floor' | 'shape';
export const GROUPS: readonly Group[] = ['wall', 'floor', 'shape'];
/** 타일 하나의 규격과 붙이는 법. 규격을 넣지 않았으면 null */
export interface Spec {
  w: number | null;
  h: number | null;
  g: number | null;
  /** 타일과 붙임재의 두께 */
  t: number | null;
  bond: Bond;
  sx: Start;
  sy: Start;
}
/** 면 하나만 다르게 한 것 */
export interface Own {
  key: string;
  sx?: Start;
  sy?: Start;
  p?: { x: number; y: number };
  dx?: number;
  dy?: number;
}
export interface TileCfg {
  wall: Spec;
  floor: Spec;
  shape: Spec;
  /** 벽에 붙이는 높이: 바닥에서 아래 끝까지와 위 끝까지(null이면 천장) */
  base: number;
  top: number | null;
  /** 고른 면들: 전개도의 묶음과 몇째 벽, 방의 안쪽 점과 이름, 닫힌 도형의 핸들 */
  walls: [string, number][];
  floors: { x: number; y: number; name: string }[];
  shapes: string[];
  own: Own[];
  /** 가장 좁아도 되는 조각 */
  least: number | null;
  /** 조각을 다시 쓴다 · 톱날의 폭 · 90° 돌려 써도 된다 */
  reuse: boolean;
  kerf: number | null;
  turn: boolean;
  /** 여유(%) */
  spare: number;
  /** 구석에서 먼저 붙이는 벽: 두께를 빼지 않음 · 첫째와 셋째 · 둘째와 넷째 */
  lap: 'none' | 'odd' | 'even';
  /** 구석을 돌아 다음 벽으로 이어 붙인다(822차). 그 벽만의 시작을 정한 벽에서는 새로 시작한다 */
  wrap: boolean;
  /** 바닥과 벽: 빼지 않음 · 벽을 먼저 · 바닥을 먼저 */
  under: 'none' | 'wall' | 'floor';
  /** 그림에 조각의 치수를 적는다 */
  sizes: boolean;
}
const NONE: Spec = { w: null, h: null, g: null, t: null, bond: 'stack', sx: 'tile', sy: 'lo' };
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 200) : '');
const BONDS: readonly Bond[] = ['stack', 'half', 'third', 'diag'];
const STARTS: readonly Start[] = ['tile', 'joint', 'lo', 'hi', 'point'];
/** 넣을 수 있는 한계(mm) */
export const RANGE = { side: [5, 5000], g: [0, 50], t: [0, 100], base: [0, 30_000], least: [1, 2000], kerf: [0, 20], spare: [0, 100] } as const;
const specOf = (v: unknown, first: Spec): Spec => ((o) => ({
  w: num(o.w, ...RANGE.side), h: num(o.h, ...RANGE.side), g: num(o.g, ...RANGE.g), t: num(o.t, ...RANGE.t),
  bond: BONDS.find((b) => b === o.bond) ?? first.bond, sx: STARTS.find((b) => b === o.sx) ?? first.sx, sy: STARTS.find((b) => b === o.sy) ?? first.sy,
}))(obj(v));

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): TileCfg {
  const o = obj(v);
  const at = (q: Raw): boolean => Number.isFinite(q.x) && Number.isFinite(q.y);
  return {
    wall: specOf(o.wall, NONE), floor: specOf(o.floor, { ...NONE, sy: 'tile' }), shape: specOf(o.shape, { ...NONE, sy: 'tile' }),
    base: num(o.base, ...RANGE.base) ?? 0, top: num(o.top, 1, 30_000),
    walls: list(o.walls).map(list).flatMap(([id, i]): TileCfg['walls'] => (text(id) && num(i, 0, 1e4) !== null ? [[text(id), Number(i)]] : [])),
    floors: list(o.floors).map(obj).flatMap((q) => (at(q) ? [{ x: Number(q.x), y: Number(q.y), name: text(q.name) }] : [])),
    shapes: list(o.shapes).map(text).filter(Boolean),
    own: list(o.own).map(obj).flatMap((q): Own[] => (text(q.key) ? [{
      key: text(q.key),
      ...((s) => (s ? { sx: s } : {}))(STARTS.find((b) => b === q.sx)), ...((s) => (s ? { sy: s } : {}))(STARTS.find((b) => b === q.sy)),
      ...(at(obj(q.p)) ? { p: { x: Number(obj(q.p).x), y: Number(obj(q.p).y) } } : {}),
      ...(num(q.dx, -1e5, 1e5) ? { dx: Number(q.dx) } : {}), ...(num(q.dy, -1e5, 1e5) ? { dy: Number(q.dy) } : {}),
    }] : [])),
    least: num(o.least, ...RANGE.least), reuse: o.reuse === true, kerf: num(o.kerf, ...RANGE.kerf), turn: o.turn === true, spare: num(o.spare, ...RANGE.spare) ?? 0,
    lap: o.lap === 'odd' || o.lap === 'even' ? o.lap : 'none', wrap: o.wrap === true, under: o.under === 'wall' || o.under === 'floor' ? o.under : 'none', sizes: o.sizes !== false,
  };
}
export interface TileMark {
  key: string;
  print: number[][];
  tile: Tile;
  lay: Lay;
  /** 글자 높이. 0이면 치수를 적지 않았다 */
  th: number;
  /** 넣을 때의 그림의 자리들을 더한 값 */
  sum: number;
  cfg?: TileCfg;
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 넣은 값부터 뺀다: 면은 지문으로 안다 */
export function tileMark(m: TileMark): XData {
  const all = (cfg: TileCfg | undefined): XData => packCfg(TILE_APP, { key: m.key, print: m.print, tile: [m.tile.w, m.tile.h, m.tile.g], lay: m.lay, th: m.th, sum: m.sum, ...(cfg ? { cfg } : {}) });
  const x = all(m.cfg);
  return xdataSize([x]) <= XD_LIMIT - 1000 ? x : all(undefined);
}
export function readTileMark(e: Entity): TileMark | null {
  const o = obj(readCfg(TILE_APP, e));
  const lay = obj(o.lay);
  const [w, h, g] = list(o.tile);
  const print = list(o.print).map((l) => list(l).map(Number));
  const [bond, sx, sy] = [BONDS.find((b) => b === lay.bond), STARTS.find((b) => b === lay.sx), STARTS.find((b) => b === lay.sy)];
  if (e.type !== 'INSERT' || !text(o.key) || ![w, h, g, o.sum].every(Number.isFinite) || !bond || !sx || !sy) return null;
  const p = obj(lay.p);
  return { key: text(o.key), print, tile: { w: Number(w), h: Number(h), g: Number(g) }, lay: { bond, sx, sy, p: { x: Number(p.x) || 0, y: Number(p.y) || 0 }, dx: Number(lay.dx) || 0, dy: Number(lay.dy) || 0 }, th: num(o.th, 0, 1e5) ?? 0, sum: Number(o.sum), ...(o.cfg ? { cfg: cfgOf(o.cfg) } : {}) };
}
export const tableMark = (c: TileCfg): XData => packCfg(TILE_APP, { table: c });
export const readTableMark = (e: Entity | undefined): TileCfg | null => ((o) => (o.table ? cfgOf(o.table) : null))(obj(readCfg(TILE_APP, e)));
export const sameLay = (a: TileMark, b: Pick<TileMark, 'tile' | 'lay' | 'th'>): boolean => {
  const near = (p: number, q: number): boolean => Math.abs(p - q) < 1e-3;
  return near(a.tile.w, b.tile.w) && near(a.tile.h, b.tile.h) && near(a.tile.g, b.tile.g) && near(a.th, b.th) && a.lay.bond === b.lay.bond && a.lay.sx === b.lay.sx && a.lay.sy === b.lay.sy && near(a.lay.dx, b.lay.dx) && near(a.lay.dy, b.lay.dy) && ((a.lay.sx !== 'point' || near(a.lay.p.x, b.lay.p.x)) && (a.lay.sy !== 'point' || near(a.lay.p.y, b.lay.p.y)));
};
