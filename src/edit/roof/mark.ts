/** 지붕 물량에서 넣은 값과, 도면에 넣은 표의 표지(ROOFQTY — 827차). 저장하고 다른 데서 열어도 같은 값으로 다시 세어, 평면이 바뀌었는지 안다 */
import type { Entity, XData } from '../../core/model';
import { XD_LIMIT, xdataSize } from '../../core/xdsize';
import { packCfg, readCfg } from '../cfgmark';
import type { Name, Stuff, Use } from './calc';
import { pitchOf } from './words';

export const ROOF_APP = 'OPENCAD_ROOF';
export interface RoofCfg {
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
  /** 지붕의 선이 놓인 도면층. null이면 이름으로 짐작한다 */
  layers: string[] | null;
  /** 고른 선들만 지붕의 선으로 본다 */
  picks: string[];
  /** 모든 면의 물매를 적은 글(「4/10」 · 「40 %」 · 「22°」). 빈 글이면 모른다 */
  pitch: string;
  /** 처마 높이(mm) */
  eave: number | null;
  /** 도면에 적힌 물매와 화살표를 쓴다 · 화살표가 높은 쪽을 가리킨다 */
  trust: boolean;
  uphill: boolean;
  /** 면 하나에 정한 것. x, y가 든 면의 것이다(도면 좌표). dir = 낮아지는 쪽(°) */
  faces: { x: number; y: number; pitch?: string; dir?: number; eave?: number; use?: Use }[];
  /** 선 하나의 이름을 정한 것. null이면 세지 않는다 */
  edges: { x: number; y: number; name: Name | null }[];
  /** 둘레만 그린 지붕에서 마루와 추녀를 셈해 보인다 · 안쪽의 뚫린 데를 중정으로 보아 그 둘레도 처마로 한다(828차) */
  draft: boolean;
  yard: boolean;
  /** 둘레의 변 하나에 정한 것: 물매나 박공. 두 끝의 자리(도면 좌표) */
  rims: { x: number; y: number; x2: number; y2: number; pitch?: string; gable?: true }[];
  stuff: Stuff[];
}
export const LIMITS = { eave: [-100_000, 1_000_000], size: [1, 100_000], lap: [0, 10_000], waste: [0, 200], dir: [-360, 360] } as const;
const NAMES: readonly Name[] = ['ridge', 'hip', 'valley', 'bend', 'eave', 'gable', 'top', 'wall', 'rim', 'hole'];
const USES: readonly Use[] = ['hole', 'off', 'join', 'roof'];

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, most = 80): string => (typeof v === 'string' ? v.slice(0, most) : '');
const num = (v: unknown, [lo, hi]: readonly [number, number]): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const FAR = [-1e12, 1e12] as const;
const pitch = (v: unknown): string => ((t) => (pitchOf(t) === null ? '' : t))(text(v, 20));

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): RoofCfg {
  const o = obj(v);
  const at = (r: Raw): { x: number; y: number } | null => ((x, y) => (x === null || y === null ? null : { x, y }))(num(r.x, FAR), num(r.y, FAR));
  const stuff = list(o.stuff).map(obj).reduce<Stuff[]>((l, r) => {
    const id = text(r.id, 12);
    const names = list(r.on).filter((n): n is Name => NAMES.includes(n as Name));
    return [...l, { id: /^m\d+$/.test(id) && !l.some((x) => x.id === id) ? id : newStuffId(l), name: text(r.name), on: r.on === 'area' ? 'area' : names, w: num(r.w, LIMITS.size), h: num(r.h, LIMITS.size), lapW: num(r.lapW, LIMITS.lap), lapH: num(r.lapH, LIMITS.lap), waste: num(r.waste, LIMITS.waste) }];
  }, []);
  return {
    mm: num(o.mm, [0, 1e6]) ?? 0,
    layers: Array.isArray(o.layers) ? o.layers.filter((x): x is string => typeof x === 'string') : null,
    picks: list(o.picks).map((x) => text(x)).filter(Boolean),
    pitch: pitch(o.pitch), eave: num(o.eave, LIMITS.eave), trust: o.trust === true, uphill: o.uphill === true,
    faces: list(o.faces).map(obj).flatMap((r) => {
      const p = at(r);
      const [g, dir, eave, use] = [pitch(r.pitch), num(r.dir, LIMITS.dir), num(r.eave, LIMITS.eave), USES.find((u) => u === r.use)];
      return p && (g || dir !== null || eave !== null || use) ? [{ ...p, ...(g ? { pitch: g } : {}), ...(dir === null ? {} : { dir }), ...(eave === null ? {} : { eave }), ...(use ? { use } : {}) }] : [];
    }),
    edges: list(o.edges).map(obj).flatMap((r) => ((p) => (p && (r.name === null || NAMES.includes(r.name as Name)) ? [{ ...p, name: r.name as Name | null }] : []))(at(r))),
    draft: o.draft === true, yard: o.yard === true,
    rims: list(o.rims).map(obj).flatMap((r) => ((p, q, g) => (p && q && (r.gable === true || g) ? [{ ...p, x2: q.x, y2: q.y, ...(r.gable === true ? { gable: true as const } : { pitch: g }) }] : []))(at(r), at({ x: r.x2, y: r.y2 }), pitch(r.pitch))),
    stuff,
  };
}
export const newStuffId = (had: readonly { id: string }[]): string => `m${had.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;
/** 확장 자료는 객체 하나에 16,383바이트까지다. 길면 고른 선의 핸들을, 그래도 길면 면과 선마다 정한 것을 뺀다 */
export const tableMark = (c: RoofCfg): XData => [c, { ...c, picks: [] }, { ...c, picks: [], edges: [], faces: [], rims: [] }, cfgOf(null)].map((v) => packCfg(ROOF_APP, v)).find((x) => xdataSize([x]) <= XD_LIMIT - 1000)!;
export const readTableMark = (e: Entity | undefined): RoofCfg | null => ((v) => (v === undefined ? null : cfgOf(v)))(readCfg(ROOF_APP, e));
