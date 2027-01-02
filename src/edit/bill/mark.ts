/** 도면에 넣은 내역서에 적어 두는 것(BILLQTY — 818차): 고른 물량 · 할증 · 단가 · 끝수. 저장하고 다른 데서 열어도 같은 값으로 다시 셈해, 도면이나 물량이 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import { type BillOpts, type Own, type Price, type Tail, dec } from './calc';

export const BILL_APP = 'OPENCAD_BILL';
/** 구역 하나: 도면의 닫힌 객체(h)나 찍은 점들(pts, 도면 좌표). 이름이 같으면 한 구역이다(832차) */
export interface ZoneDef {
  name: string;
  h: string;
  pts: [number, number][];
}
export interface ZoneCfg {
  on: boolean;
  list: ZoneDef[];
  room: 'whole' | 'cut';
  line: 'cut' | 'mid';
  over: 'apart' | 'first';
  /** 구역 밖의 것: 따로 둠 · 구역마다의 양의 몫으로 나눔 */
  rest: 'apart' | 'share';
}
export const NO_ZONES: ZoneCfg = { on: false, list: [], room: 'whole', line: 'cut', over: 'apart', rest: 'apart' };
/** 두 기능이 같은 것을 셀 수 있는 자리에서 고른 것. null이면 아직 고르지 않음 */
export type Steel = 'calc' | 'drawn' | 'both';
export type Board = 'wall' | 'room' | 'both';
export type Tiled = 'count' | 'room' | 'both';
export interface BillCfg extends BillOpts {
  /** 넣지 않을 기능 */
  off: string[];
  /** 콘크리트와 거푸집을 부위(보 · 기둥 · 슬래브 · 기초)마다의 규격으로 나눈다 */
  parts: boolean;
  steel: Steel | null;
  board: Board | null;
  /** 타일을 나눠 센 장수와 마감표에서 더한 넓이(820차) */
  tile: Tiled | null;
  /** 돈의 이름 */
  money: string;
  /** 함께 모은 다른 도면의 이름 */
  docs: string[];
  /** 모은 물량들: 기능의 이름표, 다른 도면이면 뒤에 「@도면의 이름」. 다음에 열었을 때 빠진 것을 안다 */
  had: string[];
  /** 단가표. 넣은 표에는 쓴 것만 */
  prices: Price[];
  /** 넣은 표에 단가와 고친 것을 다 적지 못했다 */
  cut?: boolean;
  zones: ZoneCfg;
}
export const FIRST_CFG: BillCfg = { off: [], parts: false, steel: null, board: null, tile: null, split: false, money: '', places: 3, step: '1', tail: 'near', own: {}, trades: [], docs: [], had: [], prices: [], zones: NO_ZONES };
export const STEPS = ['0.01', '1', '10', '100', '1000'] as const;
export const TAILS: Record<Tail, string> = { near: '반올림', down: '버림', up: '올림' };

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const words = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const num = (v: unknown): string | null => (typeof v === 'string' && dec(v) ? v : null);
const three = (v: unknown): [string | null, string | null, string | null] => ((l) => [num(l[0]), num(l[1]), num(l[2])])(Array.isArray(v) ? v : []) as [string | null, string | null, string | null];
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): BillCfg {
  const o = obj(v);
  const out: BillCfg = { ...FIRST_CFG, own: {}, off: words(o.off), docs: words(o.docs), had: words(o.had) };
  if (o.cut === true) out.cut = true;
  out.parts = o.parts === true;
  out.split = o.split === true;
  if (o.steel === 'calc' || o.steel === 'drawn' || o.steel === 'both') out.steel = o.steel;
  if (o.board === 'wall' || o.board === 'room' || o.board === 'both') out.board = o.board;
  if (o.tile === 'count' || o.tile === 'room' || o.tile === 'both') out.tile = o.tile;
  if (typeof o.money === 'string') out.money = o.money.slice(0, 12);
  if (typeof o.places === 'number' && Number.isInteger(o.places) && o.places >= 0 && o.places <= 3) out.places = o.places;
  if (STEPS.some((s) => s === o.step)) out.step = o.step as string;
  if (o.tail === 'down' || o.tail === 'up') out.tail = o.tail;
  for (const [id, x] of Object.entries(obj(o.own))) {
    const w = obj(x);
    const own: Own = { ...(text(w.name) ? { name: text(w.name) } : {}), ...(typeof w.spec === 'string' ? { spec: w.spec } : {}), ...(text(w.trade) ? { trade: text(w.trade) } : {}), ...(num(w.waste) !== null ? { waste: num(w.waste)! } : {}), ...(Array.isArray(w.p) ? { p: three(w.p) } : {}), ...(num(w.one) !== null ? { one: num(w.one) } : {}), ...(text(w.unit) ? { unit: text(w.unit) } : {}) };
    if (Object.keys(own).length) out.own[id] = own;
  }
  out.trades = (Array.isArray(o.trades) ? o.trades : []).map(obj).flatMap((t) => (text(t.id) ? [{ id: text(t.id), name: text(t.name) }] : []));
  out.prices = pricesOf(o.prices);
  out.zones = zonesOf(o.zones);
  return out;
}
function zonesOf(v: unknown): ZoneCfg {
  const o = obj(v);
  const far = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e12;
  const list = (Array.isArray(o.list) ? o.list : []).map(obj).flatMap((z): ZoneDef[] => {
    const pts = (Array.isArray(z.pts) ? z.pts : []).filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(far));
    return text(z.h) || pts.length > 2 ? [{ name: text(z.name).slice(0, 40), h: text(z.h), pts: text(z.h) ? [] : pts }] : [];
  });
  return { on: o.on === true, list, room: o.room === 'cut' ? 'cut' : 'whole', line: o.line === 'mid' ? 'mid' : 'cut', over: o.over === 'first' ? 'first' : 'apart', rest: o.rest === 'share' ? 'share' : 'apart' };
}
/** 표에 적을 때는 이름표 없이 차례로만 적는다 */
const slim = (p: Price): unknown[] => [p.name, p.spec, p.unit, ...p.p, p.one, p.waste];
const thick = (v: unknown): Record<string, unknown> => (Array.isArray(v) ? { name: v[0], spec: v[1], unit: v[2], p: v.slice(3, 6), one: v[6], waste: v[7] } : obj(v));
export const pricesOf = (v: unknown): Price[] => (Array.isArray(v) ? v : []).map(thick).flatMap((p) => (text(p.name) ? [{ name: text(p.name), spec: text(p.spec), unit: text(p.unit), p: three(p.p), one: num(p.one), waste: num(p.waste) }] : []));
/** 표에 적을 값. 표 자신의 자료와 함께 객체 하나의 한도에 들어야 한다: 넘은 파일은 다른 프로그램이 열지 못할 수 있다. 길면 단가와 고친 것을 빼고 그렇게 적는다 */
export function tableMark(c: BillCfg): XData {
  const x = packCfg(BILL_APP, { ...c, prices: c.prices.map(slim) });
  const fits = (y: XData): boolean => xdataSize([y]) <= XD_LIMIT - 4000;
  if (fits(x)) return x;
  const y = packCfg(BILL_APP, { ...c, own: {}, prices: [], cut: true });
  return fits(y) ? y : packCfg(BILL_APP, { ...c, own: {}, prices: [], zones: { ...c.zones, list: [] }, cut: true });
}
export const readTableMark = (e: Entity | undefined): BillCfg | null => ((v) => (v === undefined ? null : cfgOf(v)))(readCfg(BILL_APP, e));
