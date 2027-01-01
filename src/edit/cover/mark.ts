/** 덮는 범위에서 넣은 값과, 도면에 넣은 표와 둘레와 기호의 표지(COVERAGE — 824차) */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';

export const COVER_APP = 'OPENCAD_COVER';

/** line = 곧게 잰 반경(벽을 넘지 않음), over = 곧게 잰 반경(벽을 넘겨도 덮음), walk = 걸어가는 거리 */
export type How = 'line' | 'over' | 'walk';
/** 함께 보는 것 하나: 「감지기」 · 「소화기」 */
export interface Job {
  id: string;
  name: string;
  how: How;
  /** 덮는 기호마다의 덮는 거리(m). null이면 함께 쓰는 거리 */
  kinds: Record<string, number | null>;
  /** 함께 쓰는 덮는 거리(m) */
  r: number | null;
  /** 곧게 잴 때 문 없이 트인 데를 지나 옆방까지 봄 */
  open: boolean;
  /** 하나가 맡는 가장 넓은 넓이(m²) */
  most: number | null;
  /** 벽에서의 가장 가까운 · 먼 거리와, 기호끼리의 가장 가까운 · 먼 거리(m) */
  wall: [number | null, number | null];
  gap: [number | null, number | null];
}
/** 보지 않는 방. 자리(도면 좌표)와 이름으로 찾는다 */
export interface Off {
  x: number;
  y: number;
  name: string;
}
export interface CoverCfg {
  jobs: Job[];
  /** 지금 보는 것 */
  at: string;
  off: Off[];
  /** 고른 둘레들로 방을 삼는다: 저마다 이룬 객체의 핸들 */
  picks: string[][];
  mm: number;
}
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, most = 200): string => (typeof v === 'string' ? v.slice(0, most) : '');
const num = (v: unknown, [lo, hi]: readonly [number, number]): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const pair = (v: unknown, range: readonly [number, number]): [number | null, number | null] => [num(list(v)[0], range), num(list(v)[1], range)];
/** 넣을 수 있는 한계(m, m²) */
export const RANGE = { r: [0.1, 1000], most: [0.1, 1e6], wall: [0, 100], gap: [0, 1000] } as const;
const newId = (had: readonly string[]): string => ((n) => `j${n}`)(had.reduce((m, id) => Math.max(m, Number(id.slice(1)) || 0), 0) + 1);
export function jobOf(v: unknown, had: readonly string[]): Job {
  const o = obj(v);
  const id = text(o.id, 20);
  return { id: /^j\d+$/.test(id) && !had.includes(id) ? id : newId(had), name: text(o.name, 60), how: o.how === 'over' || o.how === 'walk' ? o.how : 'line', kinds: Object.fromEntries(Object.entries(obj(o.kinds)).map(([k, r]) => [k, num(r, RANGE.r)])), r: num(o.r, RANGE.r), open: o.open === true, most: num(o.most, RANGE.most), wall: pair(o.wall, RANGE.wall), gap: pair(o.gap, RANGE.gap) };
}
/** 아무 값에서나 바른 것만 읽는다. 볼 것은 하나 넘게 있다 */
export function cfgOf(v: unknown): CoverCfg {
  const o = obj(v);
  const far = [-1e12, 1e12] as const;
  const jobs = list(o.jobs).reduce<Job[]>((l, j) => [...l, jobOf(j, l.map((x) => x.id))], []);
  if (!jobs.length) jobs.push(jobOf(null, []));
  const at = text(o.at, 20);
  return {
    jobs, at: jobs.some((j) => j.id === at) ? at : jobs[0]!.id,
    off: list(o.off).map(obj).flatMap((r) => ((x, y) => (x === null || y === null ? [] : [{ x, y, name: text(r.name) }]))(num(r.x, far), num(r.y, far))),
    picks: list(o.picks).map((l) => list(l).map((x) => text(x)).filter(Boolean)).filter((l) => l.length), mm: num(o.mm, [0, 1e6]) ?? 0,
  };
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 볼 것 하나만, 그래도 길면 이름표만 적는다 */
function pack(what: 'table' | 'gap' | 'path' | 'add', job: string, cfg: CoverCfg | null): XData {
  const one = cfg && { ...cfg, jobs: cfg.jobs.filter((j) => j.id === job), at: job, picks: [] };
  return [...(cfg ? [{ what, job, cfg }, { what, job, cfg: one }] : []), { what, job }].map((v) => packCfg(COVER_APP, v)).find((x) => xdataSize([x]) <= XD_LIMIT - 1000)!;
}
export const tableMark = (job: string, cfg: CoverCfg): XData => pack('table', job, cfg);
/** 빠진 데의 둘레와 먼 길. 넣은 것들 가운데 첫째에만 값을 적는다 */
export const drawnMark = (what: 'gap' | 'path', job: string, cfg: CoverCfg | null): XData => pack(what, job, cfg);
export interface CoverMark {
  what: string;
  job: string;
  cfg: CoverCfg | null;
}
export const readMark = (e: Entity | undefined): CoverMark | null => ((o) => (typeof o === 'object' && o ? ((r: Raw) => ({ what: text(r.what, 20), job: text(r.job, 20), cfg: 'cfg' in r ? cfgOf(r.cfg) : null }))(o as Raw) : null))(e?.xdata ? readCfg(COVER_APP, e) : null);
/** 덮는 범위가 넣은 것인지: 인쇄하기 전에 지금과 견주고, 평면을 읽을 때는 보지 않는다 */
export const isCoverMark = (e: Entity | undefined): boolean => !!e?.xdata?.some((x) => x.app === COVER_APP);
