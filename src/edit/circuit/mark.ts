/** 회로에서 고른 것과 도면에 넣은 번호 · 화살표 · 부하표의 표지(CIRCUITS — 822차). 번호의 글에는 어느 기구의 것인지와 넣을 때의 기구의 자리가 적힌다: 기구를 옮기면 글도 그만큼 옮기고, 사람이 옮긴 글의 자리와 고친 번호는 따른다 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import { CIRCUIT_APP } from '../elev/name';
import { type Cls, type Kind, type Rule, type System, CLASSES } from './calc';

/** 회로에서 넣은 값을 간직하는 열쇠(filekeep.ts) */
export const CIRCUIT_KEEP = 'opencad.circuits.v1';

export interface CircuitCfg {
  /** 배선의 도면층. null이면 짐작한다 */
  layers: string[] | null;
  /** 기구에서 이만큼(mm) 안에서 끝난 선은 닿은 것이고, 이만큼까지의 틈은 다른 것이 지나면 이어진 것이다 */
  reach: number;
  gap: number;
  /** 회로를 나누는 법: 그려진 배선 · 방마다 */
  how: 'wire' | 'room';
  /** 기구의 종류마다 정한 것 */
  kinds: Record<string, Partial<Kind>>;
  /** 고른 객체로 정한 분전반 */
  boxes: { id: string; of: string[] }[];
  /** 분전반의 이름 */
  names: Record<string, string>;
  /** 사람이 묶은 회로들 */
  hand: { panel: string; keys: string[] }[];
  /** 회로에 적은 번호와 상. 그 회로에 든 기구 하나에 매어 둔다 */
  pins: Record<string, { no?: string; ph?: number }>;
  rules: Record<Cls, Rule>;
  /** 번호를 갈래마다 1부터 */
  each: boolean;
  /** 도면에 넣은 번호를 버리고 다시 매긴다 */
  anew: boolean;
  sys: System;
  /** 상 전압(V) */
  volt: number | null;
  /** 이 분전반만의 상과 전압(823차). 없는 분전반은 위의 것을 쓴다 */
  feeds: Record<string, { sys: System; volt: number | null }>;
  /** 간선으로 이어진 분전반 가운데 맨 위라고 사람이 정한 것들(823차) */
  tops: string[];
  /** 굵기마다의 저항(Ω/km). 빈 글은 굵기를 모르는 선 */
  ohm: Record<string, number>;
  turn: 'turn' | 'even';
  /** 분전반마다의 예비 회로의 수 */
  spare: number;
  /** 단위가 없는 도면의 단위 하나(mm) */
  mm: number;
}
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 200) : '');
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const words = (v: unknown): string[] => list(v).map(text).filter(Boolean);
/** 넣을 수 있는 한계 */
export const RANGE = { reach: [0, 1000], gap: [0, 3000], size: [0, 1e6], pf: [0.1, 1], rise: [0, 100], n: [1, 1000], va: [1, 1e7], use: [1, 100], volt: [1, 1000], ohm: [0, 1000], spare: [0, 100] } as const;
const whole = (v: unknown, [lo, hi]: readonly [number, number]): number | null => ((n) => (n === null ? null : Math.round(n)))(num(v, lo, hi));
const kindOf = (v: unknown): Partial<Kind> => ((o): Partial<Kind> => ({
  ...((r) => (r ? { role: r } : {}))((['load', 'pass', 'panel', 'off', 'open'] as const).find((r) => r === o.role)),
  ...((c) => (c ? { cls: c } : {}))(CLASSES.find((c) => c === o.cls)),
  ...((n) => (n === null ? {} : { size: n }))(num(o.size, ...RANGE.size)), ...(o.unit === 'W' ? { unit: 'W' as const } : {}), ...((n) => (n === null ? {} : { pf: n }))(num(o.pf, ...RANGE.pf)),
  ...(o.every === true ? { every: true } : {}), ...((n) => (n ? { rise: n } : {}))(num(o.rise, ...RANGE.rise)),
}))(obj(v));
const sysOf = (v: unknown): System => (v === 'split' || v === 'three' ? v : 'one');
const FIRST: Record<Cls, string> = { light: 'L', outlet: 'R', other: 'P' };
const ruleOf = (v: unknown, c: Cls): Rule => ((o) => ({ pre: typeof o.pre === 'string' ? o.pre.slice(0, 20) : FIRST[c], n: whole(o.n, RANGE.n), va: num(o.va, ...RANGE.va), use: num(o.use, ...RANGE.use) }))(obj(v));
const each = <T>(v: unknown, of: (x: unknown) => T | null): Record<string, T> => Object.fromEntries(Object.entries(obj(v)).flatMap(([k, x]) => ((t) => (t === null ? [] : [[k, t]]))(of(x)))) as Record<string, T>;

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): CircuitCfg {
  const o = obj(v);
  const rules = obj(o.rules);
  return {
    layers: Array.isArray(o.layers) ? words(o.layers) : null,
    reach: num(o.reach, ...RANGE.reach) ?? 50, gap: num(o.gap, ...RANGE.gap) ?? 300,
    how: o.how === 'room' ? 'room' : 'wire',
    kinds: each(o.kinds, kindOf),
    boxes: list(o.boxes).map(obj).flatMap((b) => (text(b.id) && words(b.of).length ? [{ id: text(b.id), of: words(b.of) }] : [])),
    names: each(o.names, (x) => text(x).trim() || null),
    hand: list(o.hand).map(obj).flatMap((h) => (words(h.keys).length ? [{ panel: text(h.panel), keys: words(h.keys) }] : [])),
    pins: each(o.pins, (x) => ((p) => ({ ...(text(p.no) ? { no: text(p.no) } : {}), ...((n) => (n === null ? {} : { ph: n }))(whole(p.ph, [0, 2])) }))(obj(x))),
    rules: Object.fromEntries(CLASSES.map((c) => [c, ruleOf(rules[c], c)])) as Record<Cls, Rule>,
    each: o.each !== false, anew: o.anew === true,
    sys: sysOf(o.sys), volt: num(o.volt, ...RANGE.volt),
    feeds: each(o.feeds, (x) => ((f) => ({ sys: sysOf(f.sys), volt: num(f.volt, ...RANGE.volt) }))(obj(x))), tops: words(o.tops),
    ohm: each(o.ohm, (x) => num(x, ...RANGE.ohm)), turn: o.turn === 'even' ? 'even' : 'turn', spare: whole(o.spare, RANGE.spare) ?? 0, mm: num(o.mm, 0, 1e6) ?? 0,
  };
}

/** 넣은 글 하나: 기구의 번호이거나, 회로의 화살표와 그 곁의 글 */
export interface Note {
  kind: 'no' | 'arrow';
  /** 기구의 이름표, 화살표면 그 회로의 분전반과 번호 */
  key: string;
  /** 넣을 때의 기구의 자리. 화살표면 끝점과 쪽 */
  at: number[];
}
/** cfg를 주면 넣은 값도 함께 적는다: 부하표 없이 번호만 넣은 도면을 다른 데서 열어도 같은 회로로 다시 읽는다. 길면 뺀다 */
export function noteMark({ kind, key, at }: Note, cfg?: CircuitCfg): XData {
  const items: XData['items'] = [...[kind, key].map((value) => ({ code: 1000, value })), ...at.map((value) => ({ code: 1040, value }))];
  if (cfg) {
    const x: XData = { app: CIRCUIT_APP, items: [...items, { code: 1000, value: 'cfg' }, ...packCfg(CIRCUIT_APP, cfg).items.slice(1)] };
    if (xdataSize([x]) <= XD_LIMIT - 1000) return x;
  }
  return { app: CIRCUIT_APP, items };
}
/** 화살표의 글에 적어 둔 값 */
export function readNoteCfg(e: Entity): CircuitCfg | null {
  const words = e.xdata?.find((d) => d.app === CIRCUIT_APP)?.items.flatMap((i) => (i.code === 1000 ? [String(i.value)] : [])) ?? [];
  if (words[2] !== 'cfg') return null;
  const v = readCfg(CIRCUIT_APP, { xdata: [{ app: CIRCUIT_APP, items: ['table', ...words.slice(3)].map((value) => ({ code: 1000, value })) }] } as Entity);
  return v ? cfgOf(v) : null;
}
export function readNote(e: Entity): Note | null {
  const x = e.xdata?.find((d) => d.app === CIRCUIT_APP);
  const [kind, key] = x?.items.flatMap((i) => (i.code === 1000 ? [String(i.value)] : [])) ?? [];
  return x && key && (kind === 'no' || kind === 'arrow') ? { kind, key, at: x.items.flatMap((i) => (i.code === 1040 && typeof i.value === 'number' ? [i.value] : [])) } : null;
}
export interface Sheeted {
  /** 어느 분전반의 표인지 */
  panel: string;
  cfg: CircuitCfg | null;
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 넣은 값을 뺀다 */
export function tableMark(panel: string, cfg: CircuitCfg): XData {
  const x = packCfg(CIRCUIT_APP, { panel, cfg });
  return xdataSize([x]) <= XD_LIMIT - 1000 ? x : packCfg(CIRCUIT_APP, { panel });
}
export const readTableMark = (e: Entity | undefined): Sheeted | null => ((o) => (typeof o.panel === 'string' ? { panel: o.panel, cfg: o.cfg ? cfgOf(o.cfg) : null } : null))(obj(readCfg(CIRCUIT_APP, e)));
/** 화살표의 자리가 그대로인지: 끝점은 far, 쪽은 0.5도 안 */
export const sameArrow = (a: readonly number[], b: readonly number[], far: number): boolean => a.length === 3 && b.length === 3 && Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) <= far && Math.abs(Math.sin((a[2]! - b[2]!) / 2)) < 0.0044;
