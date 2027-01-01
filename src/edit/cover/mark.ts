/** 덮는 범위에서 넣은 값과, 도면에 넣은 표와 둘레와 기호의 표지(COVERAGE — 824차) */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import type { Where } from './seats';

export const COVER_APP = 'OPENCAD_COVER';

/** line = 곧게 잰 반경(벽을 넘지 않음), over = 곧게 잰 반경(벽을 넘겨도 덮음), walk = 걸어가는 거리, see = 카메라에 보이는 데(825차) */
export type How = 'line' | 'over' | 'walk' | 'see';
/** 카메라의 값들(825차). 비우면 모르는 것이고, 앱이 정하지 않는다 */
export interface EyeSet {
  /** 블록을 돌리지 않았을 때 그림에서 보는 쪽(°, 오른쪽이 0이고 반시계) */
  face: number | null;
  /** 가로로 보는 각(°) */
  fov: number | null;
  /** 바로 밑의 못 보는 거리(m) */
  near: number | null;
  /** 다는 높이와 보려는 높이(m), 가운데가 내려다보는 각과 세로로 보는 각(°) */
  up: number | null;
  low: number | null;
  down: number | null;
  tall: number | null;
  /** 가로 화소의 수 */
  px: number | null;
}
export interface See extends EyeSet {
  /** 바로 밑의 못 보는 거리를 넣거나, 높이와 각에서 셈한다 */
  by: 'near' | 'tilt';
  /** 카메라의 자리: 그림의 가운데나 블록의 삽입점 */
  from: 'middle' | 'base';
  /** 종류마다 다른 값 */
  kinds: Record<string, Partial<EyeSet>>;
  /** 기호 하나의 보는 쪽을 사람이 정한 것: 제 축에서 잰 각이라 블록을 돌리면 함께 돈다. sig = 축을 믿지 못하는 것의 그때 모양 */
  turned: { k: string; a: number; sig: string }[];
}
/** 빠진 데를 없앨 더할 자리에서 넣은 값(826차) */
export interface AddSet {
  /** 더할 기호의 종류. 빈 글이면 하나뿐인 것 */
  kind: string;
  where: Where;
  /** 격자의 칸(m)과, 칸을 방의 가운데에서 양쪽으로 나누는지 */
  grid: [number | null, number | null];
  centred: boolean;
  /** 가장 많이 더할 수 */
  most: number;
  /** 카메라(827차): 문과 트인 데를 먼저 봄 */
  doors: boolean;
  /** 번호를 이어서 매길 속성(829차). 빈 글이면 매기지 않음 */
  tag: string;
}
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
  see: See;
  add: AddSet;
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
  /** 보이는지 물을 선들(825차) */
  lines: string[];
  mm: number;
}
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, most = 200): string => (typeof v === 'string' ? v.slice(0, most) : '');
const num = (v: unknown, [lo, hi]: readonly [number, number]): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const pair = (v: unknown, range: readonly [number, number]): [number | null, number | null] => [num(list(v)[0], range), num(list(v)[1], range)];
/** 넣을 수 있는 한계(m, m²) */
export const RANGE = { r: [0.1, 1000], most: [0.1, 1e6], wall: [0, 100], gap: [0, 1000], grid: [0.05, 100], add: [1, 999] } as const;
export const WHERES = ['any', 'wall', 'grid', 'mid'] as const;
function addOf(v: unknown): AddSet {
  const o = obj(v);
  return { kind: text(o.kind), where: WHERES.find((w) => w === o.where) ?? 'any', grid: pair(o.grid, RANGE.grid), centred: o.centred === true, doors: o.doors === true, most: Math.round(num(o.most, RANGE.add) ?? 30), tag: text(o.tag) };
}
/** 카메라의 값마다 넣을 수 있는 한계 */
export const EYE: Record<keyof EyeSet, readonly [number, number]> = { face: [-360, 360], fov: [1, 360], near: [0, 1000], up: [0, 200], low: [0, 200], down: [0, 90], tall: [1, 179], px: [1, 100_000] };
const EYES = Object.keys(EYE) as (keyof EyeSet)[];
function seeOf(v: unknown): See {
  const o = obj(v);
  const own = Object.fromEntries(EYES.map((k) => [k, num(o[k], EYE[k])])) as unknown as EyeSet;
  return {
    ...own, by: o.by === 'tilt' ? 'tilt' : 'near', from: o.from === 'base' ? 'base' : 'middle',
    kinds: Object.fromEntries(Object.entries(obj(o.kinds)).map(([k, r]) => [k, Object.fromEntries(EYES.flatMap((e) => ((x) => (x === null ? [] : [[e, x]]))(num(obj(r)[e], EYE[e]))))])),
    turned: list(o.turned).map(obj).flatMap((t) => ((k, a) => (k && a !== null ? [{ k, a, sig: text(t.sig, 400) }] : []))(text(t.k), num(t.a, [-360, 360]))),
  };
}
const newId = (had: readonly string[]): string => ((n) => `j${n}`)(had.reduce((m, id) => Math.max(m, Number(id.slice(1)) || 0), 0) + 1);
export function jobOf(v: unknown, had: readonly string[]): Job {
  const o = obj(v);
  const id = text(o.id, 20);
  return { id: /^j\d+$/.test(id) && !had.includes(id) ? id : newId(had), name: text(o.name, 60), how: o.how === 'over' || o.how === 'walk' || o.how === 'see' ? o.how : 'line', kinds: Object.fromEntries(Object.entries(obj(o.kinds)).map(([k, r]) => [k, num(r, RANGE.r)])), r: num(o.r, RANGE.r), open: o.open === true, most: num(o.most, RANGE.most), wall: pair(o.wall, RANGE.wall), gap: pair(o.gap, RANGE.gap), see: seeOf(o.see), add: addOf(o.add) };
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
    picks: list(o.picks).map((l) => list(l).map((x) => text(x)).filter(Boolean)).filter((l) => l.length), lines: list(o.lines).map((x) => text(x)).filter(Boolean), mm: num(o.mm, [0, 1e6]) ?? 0,
  };
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 볼 것 하나만, 그래도 길면 이름표만 적는다 */
function pack(what: 'table' | 'gap' | 'path' | 'add', job: string, cfg: CoverCfg | null): XData {
  const one = cfg && { ...cfg, jobs: cfg.jobs.filter((j) => j.id === job), at: job, picks: [], lines: [] };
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
