/**
 * 글로 적은 표제란에서 사람이 칸을 찍어 둔 자리표(796차). 이 브라우저에 두고, 표제란을 읽는 창 모두(고치기 · 점검 · 수량과 목록 · 보낼 묶음 · 바꾸기 · 비교)가 함께 쓰며, 파일로 주고받는다.
 * 어느 도면에 쓸지는 워커가 정한다(edit/batch/drawntitle.ts): 테두리의 가로세로 비와 칸의 선이 같은 것
 */
import type { MapCell, TitleMap } from '../edit/batch/drawntitle';
import { prefJson, prefSet } from './prefstore';

const KEY = 'opencad.titlemaps';
const TYPE = 'opencad-titlemaps';
const ROLES = ['number', 'name', 'rev', 'date', 'scale'];

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function cellOf(v: unknown): MapCell | null {
  const c = v as Partial<MapCell> | null;
  if (typeof c !== 'object' || !c || typeof c.tag !== 'string' || !c.tag.trim()) return null;
  const box = c.box;
  if (!Array.isArray(box) || box.length !== 4 || !box.every(isNumber)) return null;
  return { tag: c.tag, ...(ROLES.includes(c.role as string) ? { role: c.role! } : {}), box, lined: c.lined === true, ...(c.off === true ? { off: true as const } : {}) };
}
function mapOf(v: unknown): TitleMap | null {
  const m = v as Partial<TitleMap> | null;
  if (typeof m !== 'object' || !m || !isNumber(m.ratio) || !(m.ratio > 0) || !Array.isArray(m.cells)) return null;
  const cells = m.cells.flatMap((c) => cellOf(c) ?? []);
  return cells.length ? { ratio: m.ratio, paper: m.paper === true, cells } : null;
}
/** 자리표 파일이 아니면 null */
export function readMaps(raw: unknown): TitleMap[] | null {
  const v = raw as { type?: unknown; maps?: unknown } | null | undefined;
  return typeof v === 'object' && v?.type === TYPE && Array.isArray(v.maps) ? v.maps.flatMap((m) => mapOf(m) ?? []) : null;
}
export const packMaps = (maps: readonly TitleMap[]): string => JSON.stringify({ type: TYPE, version: 1, maps });

/** 간직한 자리표들, 새것부터 */
export const keptMaps = (): TitleMap[] => readMaps(prefJson(KEY)) ?? [];
/** 이 브라우저에 남겼으면 참 */
export const keepMaps = (maps: readonly TitleMap[]): boolean => prefSet(KEY, maps.length ? packMaps(maps) : null);

/** 같은 테두리의 같은 자리표인지: 새로 찍은 것이 앞의 것을 갈음한다 */
export const sameSheet = (a: TitleMap, b: TitleMap): boolean => a.paper === b.paper && Math.abs(a.ratio / b.ratio - 1) < 0.005;
/** 앞에 둔다. 같은 테두리의 앞 자리표에서는 새것에 없는 칸만 이어받는다 */
export function withMap(maps: readonly TitleMap[], m: TitleMap): TitleMap[] {
  const old = maps.find((x) => sameSheet(x, m));
  const same = (a: MapCell, b: MapCell): boolean => a.tag === b.tag || (!!a.role && a.role === b.role);
  const cells = [...m.cells, ...(old?.cells.filter((c) => !m.cells.some((x) => same(x, c))) ?? [])];
  return [...(cells.length ? [{ ...m, cells }] : []), ...maps.filter((x) => x !== old)];
}
