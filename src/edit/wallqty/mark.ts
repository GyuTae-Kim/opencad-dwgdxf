/** 도면에 넣은 벽 물량표에 적어 두는 것(WALLQTY — 816차): 셀 때 넣은 값. 저장하고 다른 데서 열어도 같은 값으로 다시 세어, 평면이 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { type Kind, type Make, NO_MAKE } from './calc';
import type { WallOpts } from './read';

export const WALL_APP = 'OPENCAD_WALL';
export interface WallCfg {
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
  /** 벽 · 문 · 창의 높이(mm). 넣지 않았으면 null */
  tall: number | null;
  door: number | null;
  window: number | null;
  /** 같은 층의 수 */
  times: number;
  cut: boolean;
  plies: WallOpts['plies'];
  /** 벽으로 볼 도면층. null이면 이름과 그림으로 짐작한다 */
  walls: string[] | null;
  /** 셀 네모(도면 좌표). null이면 모두 */
  area: [number, number, number, number] | null;
  kinds: Kind[];
  /** 사람이 정한 문과 창: 자리와 정한 것 */
  own: { x: number; y: number; as: Own }[];
}
export type Own = 'door' | 'window' | 'open' | 'wall';
const OWNS: readonly Own[] = ['door', 'window', 'open', 'wall'];
export const FIRST_CFG: WallCfg = { mm: 0, tall: null, door: null, window: null, times: 1, cut: true, plies: 'ask', walls: null, area: null, kinds: [], own: [] };

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const some = (v: unknown, lo = 0, hi = 1e6): number | null => (typeof v === 'number' && Number.isFinite(v) && v > lo && v <= hi ? v : null);
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 200) : '');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export function makeOf(v: unknown): Make {
  const o = obj(v);
  const whole = (x: unknown, hi: number): number | null => ((n) => (n !== null && Number.isInteger(n) ? n : null))(some(x, 0, hi));
  return { how: o.how === 'brick' || o.how === 'board' ? o.how : '', per: some(o.per, 0, 10_000), spare: some(o.spare, 0, 100), plyA: whole(o.plyA, 10), plyB: whole(o.plyB, 10), wide: some(o.wide, 49, 10_000), high: some(o.high, 49, 10_000), step: some(o.step, 49, 5_000) };
}
/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): WallCfg {
  const o = obj(v);
  const area = list(o.area);
  return {
    mm: some(o.mm, 0, 1e5) ?? 0,
    tall: some(o.tall), door: some(o.door), window: some(o.window),
    times: ((n) => (n !== null && Number.isInteger(n) ? n : 1))(some(o.times, 0, 200)),
    cut: o.cut !== false,
    plies: o.plies === 'whole' || o.plies === 'each' ? o.plies : 'ask',
    walls: Array.isArray(o.walls) ? o.walls.filter((x): x is string => typeof x === 'string') : null,
    area: area.length === 4 && area.every(Number.isFinite) ? (area as WallCfg['area']) : null,
    kinds: list(o.kinds).flatMap((x): Kind[] => ((k) => (some(k.t) === null ? [] : [{ ...NO_MAKE, ...makeOf(k), t: Number(k.t), layer: text(k.layer), pat: text(k.pat), mark: text(k.mark), name: text(k.name), off: k.off === true, tall: some(k.tall) }]))(obj(x))),
    own: list(o.own).flatMap((x) => ((k) => ((as) => (as && Number.isFinite(k.x) && Number.isFinite(k.y) ? [{ x: Number(k.x), y: Number(k.y), as }] : []))(OWNS.find((a) => a === k.as)))(obj(x))),
  };
}
/** 확장 자료의 글 하나에 드는 길이. 한글은 \u로 적어 글자 수가 바이트 수다 */
const CHUNK = 240;
export function tableMark(c: WallCfg): XData {
  const all = JSON.stringify(c).replace(/[^\x21-\x7e]/g, (x) => `\\u${x.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return { app: WALL_APP, items: ['table', ...Array.from({ length: Math.ceil(all.length / CHUNK) }, (_, i) => all.slice(i * CHUNK, (i + 1) * CHUNK))].map((value) => ({ code: 1000, value })) };
}
export function readTableMark(e: Entity | undefined): WallCfg | null {
  const words = e?.xdata?.find((x) => x.app === WALL_APP)?.items.filter((i) => i.code === 1000).map((i) => String(i.value)) ?? [];
  if (words[0] !== 'table') return null;
  try {
    return cfgOf(JSON.parse(words.slice(1).join('')));
  } catch {
    return null;
  }
}
