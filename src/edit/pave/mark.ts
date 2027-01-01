/** 포장 · 경계석 물량에서 넣은 값과, 도면에 넣은 표의 표지(PAVEQTY — 828차). 저장하고 다른 데서 열어도 같은 값으로 다시 세어, 평면이 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import { type Bed, KEEP, type Kerb, type Kind, type Match, OUT, type Role, SKIP, pairKey } from './calc';

export const PAVE_APP = 'OPENCAD_PAVE';
export interface PaveCfg {
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
  /** 포장의 선이 놓인 도면층. null이면 이름으로 짐작한다 */
  layers: string[] | null;
  /** 고른 선들만 본다 */
  picks: string[];
  /** 이만큼까지 벌어진 데는 잇는다(mm) */
  join: number;
  /** 해치의 테두리도 면을 나누는 선으로 본다 */
  rims: boolean;
  /** 이보다 작은 것은 빼지 않는다(m²). null이면 정하지 않음 */
  least: number | null;
  kinds: Kind[];
  /** 읽은 것마다의 자재 */
  by: { key: string; kind: string }[];
  /** 면 하나에 정한 것. x, y가 든 면의 것이다(도면 좌표) */
  hands: { x: number; y: number; kind: string }[];
  kerbs: Kerb[];
  matches: Match[];
}
export const LIMITS = { join: [0, 1000], least: [0, 1000], slope: [0, 1000], size: [1, 100_000], joint: [0, 1000], waste: [0, 200], thick: [1, 10_000], radius: [0, 1_000_000], corner: [0, 10_000] } as const;
const ROLES: readonly Role[] = ['pave', 'hole', 'wall'];

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, most = 80): string => (typeof v === 'string' ? v.slice(0, most) : '');
const num = (v: unknown, [lo, hi]: readonly [number, number]): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const FAR = [-1e12, 1e12] as const;
export const newId = (head: string, had: readonly { id: string }[]): string => `${head}${had.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;
/** 저마다의 이름표를 지닌 것들: 겹치거나 꼴이 다른 이름표는 새로 단다 */
const named = <T extends { id: string }>(v: unknown, head: string, of: (r: Raw) => Omit<T, 'id'>): T[] => list(v).map(obj).reduce<T[]>((l, r) => ((id) => [...l, { ...of(r), id: id.startsWith(head) && /^\d{1,6}$/.test(id.slice(1)) && !l.some((x) => x.id === id) ? id : newId(head, l) } as T])(text(r.id, 12)), []);

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): PaveCfg {
  const o = obj(v);
  const kinds = named<Kind>(o.kinds, 'k', (r) => ({ name: text(r.name), role: ROLES.find((x) => x === r.role) ?? 'pave', slope: num(r.slope, LIMITS.slope), w: num(r.w, LIMITS.size), h: num(r.h, LIMITS.size), joint: num(r.joint, LIMITS.joint), waste: num(r.waste, LIMITS.waste), beds: named<Bed>(r.beds, 'b', (b) => ({ name: text(b.name), t: num(b.t, LIMITS.thick), more: num(b.more, LIMITS.waste) })) }));
  const kerbs = named<Kerb>(o.kerbs, 's', (r) => ({ name: text(r.name), long: num(r.long, LIMITS.size), wide: num(r.wide, LIMITS.size), joint: num(r.joint, LIMITS.joint), short: num(r.short, LIMITS.size), radius: num(r.radius, LIMITS.radius), corner: num(r.corner, LIMITS.corner), waste: num(r.waste, LIMITS.waste) }));
  const isKind = (x: unknown): x is string => typeof x === 'string' && (x === KEEP || x === SKIP || kinds.some((k) => k.id === x));
  const ends = new Set([OUT, ...kinds.map((k) => k.id)]);
  return {
    mm: num(o.mm, [0, 1e6]) ?? 0,
    layers: Array.isArray(o.layers) ? o.layers.filter((x): x is string => typeof x === 'string') : null,
    picks: list(o.picks).map((x) => text(x)).filter(Boolean),
    join: num(o.join, LIMITS.join) ?? 0, rims: o.rims === true, least: num(o.least, LIMITS.least),
    kinds,
    by: list(o.by).map(obj).flatMap((r) => (isKind(r.kind) && text(r.key, 300) ? [{ key: text(r.key, 300), kind: r.kind }] : [])),
    hands: list(o.hands).map(obj).flatMap((r) => ((x, y) => (x !== null && y !== null && isKind(r.kind) ? [{ x, y, kind: r.kind }] : []))(num(r.x, FAR), num(r.y, FAR))),
    kerbs,
    matches: list(o.matches).map(obj).reduce<Match[]>((l, r) => {
      const [a, b] = [text(r.a, 12), text(r.b, 12)];
      if (!ends.has(a) || !ends.has(b) || a === b || l.some((m) => pairKey(m.a, m.b) === pairKey(a, b))) return l;
      return [...l, { a, b, kerb: kerbs.some((k) => k.id === r.kerb) ? (r.kerb as string) : null, side: r.side === a || r.side === b ? (r.side as string) : '' }];
    }, []),
  };
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 고른 선의 핸들을, 그래도 길면 면마다 정한 것을 뺀다 */
export const tableMark = (c: PaveCfg): XData => [c, { ...c, picks: [] }, { ...c, picks: [], hands: [] }, cfgOf(null)].map((v) => packCfg(PAVE_APP, v)).find((x) => xdataSize([x]) <= XD_LIMIT - 1000)!;
export const readTableMark = (e: Entity | undefined): PaveCfg | null => ((v) => (v === undefined ? null : cfgOf(v)))(readCfg(PAVE_APP, e));
