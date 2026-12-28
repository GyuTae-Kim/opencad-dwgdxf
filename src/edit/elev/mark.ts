/**
 * 앱이 넣은 전개도의 표지(ROOMELEV — 819차). 그림 하나가 블록 참조 하나이고, 확장 자료에 어느 방의 몇째 벽인지와 그릴 때의 폭 · 개구부 · 높이를 모두 적는다: 저장하고 다시 연 뒤에도 지금의 평면과 견준다.
 * sum = 넣을 때의 그림의 자리들을 더한 값. 다르면 사람이 블록 안을 고친 것이다
 */
import type { Entity, XData } from '../../core/model';
import { packCfg, readCfg } from '../cfgmark';
import type { HoleKind } from '../wallqty/read';
import type { ElevSpec, OpenSpec, SignSpec, WallSpec } from './draw';
import type { Pose } from './follow';
import { ELEV_APP } from './name';

export type Own = 'door' | 'window' | 'open' | 'wall';
/** 판에서 넣는 값 */
export interface ElevCfg {
  /** 벽 읽기: 단위가 없는 도면의 단위(mm, 0 = 모름), 벽의 도면층, 읽을 네모, 사람이 정한 문과 창, 다른 도면의 창호표 */
  mm: number;
  walls: string[] | null;
  area: [number, number, number, number] | null;
  own: { x: number; y: number; as: Own }[];
  given: [string, number | null, number, number?][];
  /** 천장 · 걸레받이 · 몰딩의 높이. 방마다 다르게 넣은 것이 먼저다 */
  tall: number | null;
  skirt: number | null;
  mould: number | null;
  /** 창호표에 없는 문 · 창 · 창대 · 트인 데의 높이 */
  door: number | null;
  window: number | null;
  sill: number | null;
  open: number | null;
  /** 방 하나만의 천장 높이: 방 안의 한 점과 */
  rooms: { x: number; y: number; tall: number }[];
  /** 개구부 하나만의 높이와 창대: 자리와 폭 */
  highs: { x: number; y: number; w: number; h: number | null; sill: number | null }[];
  scale: number;
  /** 벽마다 따로 · 펼쳐 이어서 */
  mode: 'apart' | 'strip';
  dims: boolean;
  /** 마감표의 글을 넣는다, 평면에 방향 표시를 넣는다 */
  words: boolean;
  sign: boolean;
  /** 이만큼까지 튀어나오거나 들어간 데는 한 벽으로 */
  deep: number;
}
export const FIRST: ElevCfg = { mm: 0, walls: null, area: null, own: [], given: [], tall: null, skirt: null, mould: null, door: null, window: null, sill: null, open: null, rooms: [], highs: [], scale: 50, mode: 'apart', dims: true, words: true, sign: true, deep: 600 };
export type View = 'wall' | 'strip' | 'sign';
export interface ElevMark {
  /** 방 하나에 함께 넣은 것들의 이름표 */
  id: string;
  view: View;
  /** 그 방 안의 한 점(도면 좌표) */
  at: { x: number; y: number };
  /** 몇째 벽인지와, 넣을 때 그 방의 벽의 수 */
  i: number;
  of: number;
  /** 첫 벽(A)의 왼쪽 끝과 바라보는 쪽: 평면을 옮기거나 돌려도 방을 찾는다(820차) */
  pose: Pose | null;
  spec: ElevSpec | null;
  signs: SignSpec[];
  sum: number;
  /** 넣을 때의 값. 방마다 첫 그림에만 */
  cfg?: ElevCfg;
}
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, lo = 0, hi = 1e5): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const some = (v: unknown, lo = 1): number | null => num(v, lo);
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 200) : '');
const isAt = (o: Raw): boolean => Number.isFinite(o.x) && Number.isFinite(o.y);
const OWNS: readonly Own[] = ['door', 'window', 'open', 'wall'];
const KINDS: readonly HoleKind[] = ['door', 'window', 'open', 'unsure'];

/** 아무 값에서나 바른 것만 읽는다 */
export function cfgOf(v: unknown): ElevCfg {
  const o = obj(v);
  const area = list(o.area);
  return {
    mm: some(o.mm, 0) ?? 0,
    walls: Array.isArray(o.walls) ? o.walls.filter((x): x is string => typeof x === 'string') : null,
    area: area.length === 4 && area.every(Number.isFinite) ? (area as ElevCfg['area']) : null,
    own: list(o.own).map(obj).flatMap((k) => ((as) => (as && isAt(k) ? [{ x: Number(k.x), y: Number(k.y), as }] : []))(OWNS.find((a) => a === k.as))),
    given: list(o.given).flatMap((x): ElevCfg['given'] => ((l) => ((h, sill) => (text(l[0]) && h !== null ? [[text(l[0]), some(l[1]), h, ...(sill === null ? [] : [sill])] as ElevCfg['given'][number]] : []))(some(l[2]), num(l[3])))(list(x))),
    tall: some(o.tall), skirt: some(o.skirt), mould: some(o.mould), door: some(o.door), window: some(o.window), sill: num(o.sill), open: some(o.open),
    rooms: list(o.rooms).map(obj).flatMap((k) => ((tall) => (tall !== null && isAt(k) ? [{ x: Number(k.x), y: Number(k.y), tall }] : []))(some(k.tall))),
    highs: list(o.highs).map(obj).flatMap((k) => (isAt(k) && num(k.w) !== null ? [{ x: Number(k.x), y: Number(k.y), w: Number(k.w), h: some(k.h), sill: num(k.sill) }] : [])),
    scale: some(o.scale) ?? FIRST.scale,
    mode: o.mode === 'strip' ? 'strip' : 'apart',
    dims: o.dims !== false, words: o.words !== false, sign: o.sign !== false,
    deep: num(o.deep) ?? FIRST.deep,
  };
}
const r2 = (v: number): number => Math.round(v * 100) / 100;
/** 파일에 적을 꼴: 줄인 이름과 0.01 mm까지의 수 */
const packSpec = (s: ElevSpec): unknown => ({ n: s.name, t: s.tall, k: s.skirt, m: s.mould, s: s.scale, d: +s.dims, q: +s.said, f: [s.stuff.wall, s.stuff.base, s.stuff.ceiling], w: s.walls.map((w) => [w.letter, r2(w.w), w.steps.map((q) => [r2(q.x), q.k, ...(q.d === undefined ? [] : [r2(q.d)])]), w.opens.map((o) => [r2(o.x0), r2(o.x1), KINDS.indexOf(o.kind), o.z0, o.z1, o.mark])]) });
function readSpec(v: unknown): ElevSpec | null {
  const o = obj(v);
  const tall = some(o.t);
  const walls = list(o.w).flatMap((x): WallSpec[] => {
    const [letter, w, steps, opens] = list(x);
    if (some(w) === null) return [];
    return [{
      letter: text(letter), w: Number(w),
      steps: list(steps).flatMap((q) => ((l) => (num(l[0]) !== null && (l[1] === 'out' || l[1] === 'in' || l[1] === 'bend') ? [{ x: Number(l[0]), k: l[1], ...(num(l[2]) === null ? {} : { d: Number(l[2]) }) }] : []))(list(q)) as WallSpec['steps']),
      opens: list(opens).flatMap((q): OpenSpec[] => ((l) => (num(l[0]) !== null && num(l[1]) !== null && KINDS[Number(l[2])] ? [{ x0: Number(l[0]), x1: Number(l[1]), kind: KINDS[Number(l[2])]!, z0: num(l[3]), z1: num(l[4]), mark: text(l[5]) }] : []))(list(q))),
    }];
  });
  const f = list(o.f).map(text);
  return tall !== null && walls.length ? { name: text(o.n), walls, tall, skirt: num(o.k) ?? 0, mould: num(o.m) ?? 0, scale: some(o.s) ?? FIRST.scale, dims: o.d !== 0, said: o.q !== 0, stuff: { wall: f[0] ?? '', base: f[1] ?? '', ceiling: f[2] ?? '' } } : null;
}
/** 확장 자료는 객체 하나에 16,383바이트까지다. 다른 도면의 창호표가 길면 그것부터 뺀다 */
export function elevMark(m: ElevMark): XData {
  const all = (cfg: ElevCfg | undefined): XData => packCfg(ELEV_APP, { id: m.id, view: m.view, at: [m.at.x, m.at.y], i: m.i, of: m.of, sum: m.sum, ...(m.pose ? { on: [m.pose.p.x, m.pose.p.y, m.pose.look.x, m.pose.look.y] } : {}), ...(m.spec ? { spec: packSpec(m.spec) } : {}), ...(m.signs.length ? { signs: m.signs.map((s) => [s.letter, r2(s.at.x), r2(s.at.y), s.look.x, s.look.y, r2(s.h)]) } : {}), ...(cfg ? { cfg } : {}) });
  const size = (x: XData): number => x.items.reduce((n, i) => n + String(i.value).length + 4, 0);
  return [m.cfg, m.cfg && { ...m.cfg, given: [] }, undefined].map(all).find((x) => size(x) < 15_000) ?? all(undefined);
}
export function readElevMark(e: Entity): ElevMark | null {
  const o = obj(readCfg(ELEV_APP, e));
  const at = list(o.at);
  const on = list(o.on).map(Number);
  const view = (['wall', 'strip', 'sign'] as const).find((v) => v === o.view);
  const spec = readSpec(o.spec);
  const signs = list(o.signs).flatMap((q): SignSpec[] => ((l) => (l.length > 5 && l.slice(1, 6).every(Number.isFinite) ? [{ letter: text(l[0]), at: { x: Number(l[1]), y: Number(l[2]) }, look: { x: Number(l[3]), y: Number(l[4]) }, h: Number(l[5]) }] : []))(list(q)));
  if (!text(o.id) || !view || at.length !== 2 || !at.every(Number.isFinite) || !Number.isFinite(o.sum) || (view === 'sign' ? !signs.length : !spec)) return null;
  return { id: text(o.id), view, at: { x: Number(at[0]), y: Number(at[1]) }, i: num(o.i) ?? 0, of: num(o.of) ?? 0, pose: on.length === 4 && on.every(Number.isFinite) && Math.hypot(on[2]!, on[3]!) > 0.5 ? { p: { x: on[0]!, y: on[1]! }, look: { x: on[2]!, y: on[3]! } } : null, spec, signs, sum: Number(o.sum), ...(o.cfg ? { cfg: cfgOf(o.cfg) } : {}) };
}

// --- 견주기 ---------------------------------------------------------------------------------------

const near = (a: number | null, b: number | null, by = 0.5): boolean => (a === null || b === null ? a === b : Math.abs(a - b) <= by);
const sameWall = (a: WallSpec, b: WallSpec): boolean =>
  a.letter === b.letter && near(a.w, b.w) && a.steps.length === b.steps.length && a.steps.every((s, i) => near(s.x, b.steps[i]!.x)) &&
  a.opens.length === b.opens.length && a.opens.every((o, i) => ((q) => o.kind === q.kind && o.mark === q.mark && near(o.x0, q.x0) && near(o.x1, q.x1) && near(o.z0, q.z0) && near(o.z1, q.z1))(b.opens[i]!));
/** 두 그림이 같은 전개도인지. 반올림한 글이 아니라 값끼리 견준다 */
export const sameSpec = (a: ElevSpec, b: ElevSpec): boolean => a.name === b.name && near(a.tall, b.tall) && near(a.skirt, b.skirt) && near(a.mould, b.mould) && a.scale === b.scale && a.dims === b.dims && a.said === b.said && a.stuff.wall === b.stuff.wall && a.stuff.base === b.stuff.base && a.stuff.ceiling === b.stuff.ceiling && a.walls.length === b.walls.length && a.walls.every((w, i) => sameWall(w, b.walls[i]!));
export const sameSigns = (a: readonly SignSpec[], b: readonly SignSpec[]): boolean => a.length === b.length && a.every((s, i) => ((q) => s.letter === q.letter && near(s.at.x, q.at.x, 1) && near(s.at.y, q.at.y, 1) && near(s.h, q.h, 1) && Math.abs(s.look.x - q.look.x) < 1e-3 && Math.abs(s.look.y - q.look.y) < 1e-3)(b[i]!));
