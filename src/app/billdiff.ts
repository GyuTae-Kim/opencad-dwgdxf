/**
 * 두 판의 도면에서 늘고 준 물량과 금액(BILLQTY의 견주기 — 833차): 앞 판의 도면과 지금 도면을 한 설정으로 세어, 품목마다 늘어난 것과 줄어든 것을 놓인 자리로 가린다. 셈은 edit/bill/overlay와 delta, 판은 billdiff-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 818차의 「앞의 내역서와 견주기」는 저장한 표의 합끼리만 견주어, 헐고 새로 세운 것이 같으면 차이가 0으로 보인다. 여기서는 두 도면을 다시 센다. AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다
 *  - 두 판의 설정(높이 · 여유 · 할증)이 다르면 무엇이 다른지 말하고, 어느 쪽으로 둘 다 셀지 고르기 전에는 답하지 않는다. 사람이 자리마다 정한 것(문인지 창인지 · 방의 천장 높이)은 저마다의 도면 것을 쓴다
 *  - 단위나 원점이 다르면 얼마나 다른지 말하고, 맞출지 고르기 전에는 답하지 않는다
 *  - 한쪽에서 읽지 못한 것은 늘거나 준 것이라고 하지 않는다: 선은 그대로 있는데 읽은 것이 없는 데를 따로 센다
 *  - 벽 · 방의 마감 · 타일 · 천장 · 바르는 것 · 철골 · 포장과, 보 · 기둥 · 기초 · 슬래브 · 지붕(834차)이다. 나머지 물량은 들지 않는다고 말한다
 *  - 도면은 표나 그림을 넣을 때만 바뀐다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { type Bill, type BillOpts, type Price, type Take, billOf, dec, grouped, text as plainText } from '../edit/bill/calc';
import type { BillCfg } from '../edit/bill/mark';
import { type Delta, type Row, type Spot, deltaOf, isChanged, signed } from '../edit/bill/delta';
import { type Shape, type Shift, agreed, carried, shiftOf, trustOf } from '../edit/bill/overlay';
import { isBasisMark } from '../edit/basis/mark';
import type { ExtractResult } from '../edit/extract';
import { type AxisPlan, type Ink, axesOf, axisPlans } from '../edit/plandim/axes';
import { isPlanMark } from '../edit/plandim/mark';
import { fixed } from '../edit/points/frame';
import { Grid, far, toSeg } from '../edit/runs/plane';
import { isEditableTable } from '../edit/table/entity';
import { type XCell, type XSheet, sheetNames } from '../edit/util/xlsx';
import { type Piece, Splitter, apportion } from '../edit/zone/cut';
import type { App } from './app';
import { BillQty, COMMANDS, KEY as BILL, type Part, SOURCES, type Source, partsOf, unitText } from './bill';
import { KEY as CEIL, ceilsOf, knownCeils } from './ceil';
import { KEY as COAT, coatFor, knownCoat } from './coat';
import type { DocState } from './docstate';
import { KEY as ELEV } from './elev';
import type { Rect } from './endless';
import { fileGet, fileLend, filePut } from './filekeep';
import { KEY as FRAME, frameOf, knownFrame } from './frame';
import { uiFill, uiText } from './i18n-text';
import { nameOrder } from './nameorder';
import { inkOf } from './planink';
import { KEY as PAVE, knownPave, paveFor } from './pave';
import { askedRooms, openedRooms, roomsOf } from './roomcmd';
import { KEY as ROOF, knownRoof, roofOf } from './roof';
import { scaledFinish } from './roomfinish';
import { KEY as SLAB, knownSlab, slabOf } from './slab';
import { KEY as STEEL, knownSteel, steelOf } from './steel';
import { KEY as TILE, knownTiles, tilesOf } from './tile';
import { KEY as WALL, knownWalls, wallsOf } from './wallqty';
import { mmOf, readZones } from './zones';

const KEY = 'opencad.billdiff.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
/** 견주는 물량들 */
export const COMPARED = ['wall', 'room', 'tile', 'ceil', 'coat', 'steel', 'pave', 'frame', 'slab', 'roof'] as const satisfies readonly Source[];
type Src = (typeof COMPARED)[number];
type Side = 'was' | 'now';
const SIDES = ['was', 'now'] as const;
type Obj = Record<string, unknown>;

/** 자리마다 정한 것: 두 도면의 것을 저마다 쓴다. 나머지가 견줄 때 같아야 하는 설정이다 */
const PLAN_SPOTS = ['mm', 'area', 'own', 'rooms', 'highs'];
const SPOTS: Record<Exclude<Src, 'room'>, string[]> = { wall: ['mm', 'area', 'own'], steel: ['mm', 'area', 'own'], frame: ['mm', 'area', 'own'], slab: ['mm', 'area'], roof: ['mm', 'picks', 'faces', 'edges', 'rims'], pave: ['mm', 'picks', 'hands'], coat: ['rooms', 'walls', ...PLAN_SPOTS.map((k) => `plan.${k}`)], ceil: ['rooms', ...PLAN_SPOTS.map((k) => `plan.${k}`)], tile: ['walls', 'floors', 'shapes', 'own', ...PLAN_SPOTS.map((k) => `elev.${k}`)] };
/** 물량을 바꾸지 않는 고르기: 그림에 적는 것과 정척 */
const LOOKS = new Set(['sizes', 'steel.stock', 'eave', 'draft', 'yard', 'slab.room', 'plan.scale', 'plan.mode', 'plan.dims', 'plan.words', 'plan.sign', 'plan.skirt', 'plan.mould', 'elev.scale', 'elev.mode', 'elev.dims', 'elev.words', 'elev.sign', 'elev.skirt', 'elev.mould']);
/** 설정의 이름: 그 판의 칸에 적힌 말 */
const NAMES: Record<string, string> = {
  tall: '벽 높이(mm)', door: '문 높이(mm)', window: '창 높이(mm)', times: '같은 층의 수', cut: '기둥이 있는 데', plies: '속에 줄이 더 있는 벽', walls: '벽의 도면층', kinds: '종류마다 넣은 값', given: '창호표', sched: '창호표', layers: '도면층',
  'frame.tall': '층고(mm)', 'frame.slab': '슬래브 두께(mm)', first: '슬래브와 겹치는 두께', sides: '슬래브가 닿는 보의 옆', per: '슬래브의 두께', coverB: '보의 피복(mm)', coverC: '기둥의 피복(mm)', 'frame.anchor': '주근의 정착(지름의 배)', 'slab.anchor': '정착(지름의 배)', 'frame.lap': '이음 길이(지름의 배)', 'slab.lap': '이음 길이(지름의 배)', 'frame.extra': '잘라 낸 주근의 여장(지름의 배)', 'slab.extra': '잘라 낸 상부근의 여장(지름의 배)', 'frame.hook': '갈고리 하나(지름의 배)', 'slab.hook': '띠철근의 갈고리(지름의 배)', turns: '나선의 두 끝에서 더 감는 수', 'frame.zone': '보의 단부(안목 길이의 %)', 'slab.zone': '슬래브의 단부(짧은 쪽 안목 길이의 %)', zoneC: '기둥의 단부(mm)', 'frame.inset': '첫 늑근까지(mm)', 'slab.inset': '슬래브의 첫 가닥까지(mm)', stock: '정척(mm). 0이면 나누지 않음',
  coverF: '기초의 피복(mm)', coverS: '슬래브의 피복(mm)', coverP: '말뚝의 피복(mm)', bend: '기초 철근의 끝을 구부린 길이(mm)', lean: '버림콘크리트 두께(mm)', leanOut: '버림콘크리트를 내민 폭(mm)', rubbleOut: '잡석을 내민 폭(mm)', rubble: '잡석 두께(mm)', bare: '위와 아래를 적지 않은 기초의 배근', pitch: '모든 면의 물매', trust: '도면에 적힌 물매와 화살표 쓰기', uphill: '화살표가 높은 쪽을 가리킴', 'roof.layers': '지붕의 선', stuff: '자재의 장수',
  'steel.tall': '기둥의 길이(mm)', joint: '부재의 끝', through: '기둥을 지나는 보', pair: '플랜지의 폭만큼 떨어진 두 줄을 한 부재로 봄', reach: '떼어 그린 끝을 잇는 거리(mm)', skin: '칠하거나 덮는 면', extra: '이음 \u00b7 볼트 \u00b7 거싯의 몫(%)', typed: '부호의 규격', 'steel.given': '규격마다 넣은 값', slopes: '기운 부재', floor: '이 평면의 층(지하 1층은 -1, 지붕은 99)',
  join: '이만큼 벌어진 데는 이음(mm)', rims: '해치의 테두리도 면을 나누는 선으로', 'pave.least': '이보다 작은 것은 빼지 않음(m²)', by: '면마다의 자재', kerbs: '경계석', matches: '경계석을 놓는 데',
  coats: '종류마다 넣은 값', puts: '방의 이름마다 정한 것', fixes: '줄눈과 견줄 기구', 'plan.tall': '천장 높이(mm)', 'plan.door': '문 높이(mm)', 'plan.window': '창 높이(mm)', 'plan.sill': '창대 높이(mm)', 'plan.open': '트인 데의 높이(mm)', 'plan.walls': '벽의 도면층', 'plan.given': '창호표', 'plan.deep': '한 벽으로 보는 깊이(mm)',
  wall: '벽의 타일', 'tile.floor': '바닥의 타일', shape: '고른 면의 타일', base: '아래 끝의 높이(mm)', top: '위 끝의 높이(mm)', least: '가장 좁아도 되는 조각(mm)', reuse: '자르고 남은 조각을 다시 씀', kerf: '톱날의 폭(mm)', turn: '조각을 90° 돌려 써도 됨', spare: '여유(%)', lap: '구석에서 먼저 붙이는 벽', wrap: '구석을 돌아 다음 벽으로 이어 붙이기', under: '바닥과 벽',
  rule: '벽과 틈 설정', unit: '단위', on: '마감 물량', steel: '철근', board: '벽의 석고보드', tile: '타일', parts: '콘크리트와 거푸집을 부위마다 나누기', off: '넣을 물량', places: '수량의 소수 자리', step: '금액의 끝수', tail: '끝맺는 법', split: '단가 나누기', own: '할증 \u00b7 이름 \u00b7 공종',
};
/** 설정 하나가 두 판에서 다르다 */
export interface SetDiff {
  /** 어느 물량의 설정인지. 빈 글이면 내역서의 것 */
  src: Src | '';
  name: string;
  was: string;
  now: string;
}
const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const at = (o: Obj, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (v as Obj | undefined)?.[k], o);
function put(o: Obj, path: string, v: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  (keys.reduce<unknown>((x, k) => (x as Obj)[k], o) as Obj)[last] = v;
}
const showOf = (v: unknown): string => (v === null || v === undefined || v === '' ? uiText('넣지 않음') : typeof v === 'boolean' ? uiText(v ? '켜짐' : '꺼짐') : typeof v === 'number' || typeof v === 'string' ? String(v) : uiFill('{0}가지', String(Array.isArray(v) ? v.length : Object.keys(v).length)));

type Named = Obj & { id: string; name?: string };
/** 이름표가 있는 목록들(h = 이름표의 머리글자)과, 그 이름표를 가리키는 칸들, 무엇마다 하나인지 */
const LISTS: Partial<Record<Src, { key: string; h: string }[]>> = { pave: [{ key: 'kinds', h: 'k' }, { key: 'kerbs', h: 's' }], coat: [{ key: 'coats', h: 'c' }], ceil: [{ key: 'kinds', h: 'k' }], roof: [{ key: 'stuff', h: 'm' }] };
const REFS = ['kind', 'coat', 'kerb', 'a', 'b', 'side'];
const ONCE: Partial<Record<Src, Record<string, string[]>>> = { wall: { kinds: ['t', 'layer', 'pat', 'mark'] }, pave: { by: ['key'], matches: ['a', 'b'] }, coat: { puts: ['coat', 'key'] }, ceil: { puts: ['key'], fixes: ['key'] } };
const TABLES: Partial<Record<Src, string[]>> = { steel: ['given', 'typed', 'slopes'] };
const keyIn = (src: Src, k: string, v: Obj): string => ONCE[src]![k]!.map((f) => String(v[f])).join('\n');
/** 이름표를 바꿔 적는다 */
const renamed = (v: unknown, by: ReadonlyMap<string, string>): unknown => (Array.isArray(v) ? v.map((x) => renamed(x, by)) : typeof v === 'object' && v ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, REFS.includes(k) && typeof x === 'string' ? (by.get(x) ?? x) : x])) : v);
/** 한 설정에 다른 판에서만 정한 것을 더한 것. ids = 다른 판의 이름표를 여기 것으로 */
function joined(src: Src, first: Obj, other: Obj | null): { cfg: Obj; ids: (v: unknown) => unknown } {
  const cfg = clone(first);
  if (!other) return { cfg, ids: (v) => v };
  const by = new Map<string, string>();
  for (const { key, h } of LISTS[src] ?? []) {
    const list = cfg[key] as Named[];
    for (const x of clone(other[key]) as Named[]) {
      const had = list.find((y) => (y.name ?? '') === (x.name ?? ''));
      if (!had) list.push({ ...x, id: `${h}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}` });
      by.set(x.id, (had ?? list.at(-1)!).id);
    }
  }
  for (const k of Object.keys(ONCE[src] ?? {})) {
    const list = cfg[k] as Obj[];
    for (const x of renamed(clone(other[k]), by) as Obj[]) if (!list.some((y) => keyIn(src, k, y) === keyIn(src, k, x))) list.push(x);
  }
  for (const k of TABLES[src] ?? []) cfg[k] = { ...(clone(other[k]) as Obj), ...(cfg[k] as Obj) };
  return { cfg, ids: (v) => renamed(v, by) };
}
/** 견줄 꼴: 이름표 대신 이름으로, 두 판에 모두 있는 것만. 한 판에만 있는 재료는 다른 설정이 아니다 */
function leveled(src: Src, was: Obj, now: Obj): [Obj, Obj] {
  const [A, B] = [clone(was), joined(src, was, now)];
  const b: Obj = { ...clone(now), ...Object.fromEntries([...(LISTS[src] ?? []).map((l) => l.key), ...Object.keys(ONCE[src] ?? {})].map((k) => [k, B.ids(clone(now[k]))])) };
  for (const { key } of LISTS[src] ?? []) {
    const names = (l: unknown): Map<string, Named> => new Map((l as Named[]).map((x) => [x.name ?? '', x]));
    const [p, q] = [names(A[key]), names(now[key])];
    const both = [...p.keys()].filter((n) => q.has(n)).sort();
    [A[key], b[key]] = [both.map((n) => ({ ...p.get(n)!, id: '' })), both.map((n) => ({ ...q.get(n)!, id: '' }))];
  }
  for (const k of Object.keys(ONCE[src] ?? {})) {
    const by = (l: unknown): Map<string, Obj> => new Map((l as Obj[]).map((x) => [keyIn(src, k, x), x]));
    const [p, q] = [by(A[k]), by(b[k])];
    const both = [...p.keys()].filter((n) => q.has(n)).sort();
    [A[k], b[k]] = [both.map((n) => p.get(n)!), both.map((n) => q.get(n)!)];
  }
  for (const k of TABLES[src] ?? []) {
    const [p, q] = [A[k] as Obj, b[k] as Obj];
    const both = Object.keys(p).filter((n) => n in q).sort();
    [A[k], b[k]] = [Object.fromEntries(both.map((n) => [n, p[n]])), Object.fromEntries(both.map((n) => [n, q[n]]))];
  }
  return [A, b];
}

/** 견준 것 하나마다 간직하는 고르기 */
interface Kept {
  was: string;
  tol: number;
  side: Side | null;
  align: Align | null;
  pairs: [string, string][];
}
/** 앞 판을 지금 판에 맞춘 법(mm): on이 거짓이면 사람이 맞추지 않기로 했다. sure = 사람이 이대로 두기로 해 다시 묻지 않는다 */
export interface Align {
  on: boolean;
  x: number;
  y: number;
  sure?: boolean;
}
/** 한 판에서 센 것 */
interface Half {
  st: DocState;
  /** 한 설정으로 세려고 그 도면인 척하는 것 */
  view: DocState;
  parts: Part[];
  q: BillQty;
  k: number;
  /** 그린 선들(mm, 지금 판의 좌표) */
  ink: Grid<{ a: Vec2; b: Vec2 }>;
  /** 기능마다의 자리들(mm, 지금 판의 좌표) */
  on: Map<Take, Piece[]>;
  all: Map<string, Piece[]>;
  dark: Map<string, Vec2[]>;
  /** 다른 판의 방이나 면(둘레)을 이 판에서 읽지 못했는지 */
  missed: Map<unknown, boolean>;
}

const diffs = new WeakMap<DocState, BillDiff>();
export const diffFor = (set: BillQty): BillDiff | null => diffs.get(set.st) ?? null;
export function diffWith(app: App, set: BillQty, was: DocState | null): BillDiff | null {
  if (!was) {
    diffs.delete(set.st);
    return null;
  }
  const had = diffs.get(set.st);
  if (had?.was === was) return had;
  const d = new BillDiff(app, set, was);
  diffs.set(set.st, d);
  return d;
}

export class BillDiff {
  tol = 10;
  /** 두 판을 어느 쪽 설정으로 세는지. 다른데 고르지 않았으면 null */
  side: Side | null = null;
  align: Align | null = null;
  pairs: [string, string][] = [];
  /** 두 판에서 다른 설정들과, 한 판에만 있어 그것으로 센 물량들 */
  diffs: SetDiff[] = [];
  lone: { src: Src; from: Side }[] = [];
  /** 앞 판을 옮길 거리(mm)와 그 근거(겹친 수나 같은 이름들), 두 판의 단위. 믿을 만한 것이 없으면 null이고 vague에 센 것만 둔다(834차) */
  guess: (Shift & { by?: 'axis' | 'zone'; names?: string[] }) | null = null;
  vague: Shift | null = null;
  units: { was: string; now: string; same: boolean } = { was: '', now: '', same: true };
  delta: Delta | null = null;
  /** 견주지 않은 물량: 어느 한 판에서 센 것이 있다 */
  left: Source[] = [];
  /** 두 판에서 모두 세지 못한 데 · 한쪽에서만 세지 못한 데의 수 */
  blind = { both: 0, was: 0, now: 0 };
  /** 방 면적표의 방을 앞 판에서 센 적이 없어 지금 판의 자리로 찾았다: 찾은 수와 찾지 못한 수 */
  sought: { side: Side; n: number; lost: number } | null = null;
  /** 단가가 앞 판의 내역서에서 온 것인지 */
  priced = false;
  private gens: [number, number] = [-1, -1];

  constructor(
    readonly app: App,
    readonly set: BillQty,
    readonly was: DocState,
  ) {
    const k = fileGet(KEY, set.st) as Partial<Kept> | undefined;
    if (k?.was !== was.saveName) return;
    if (typeof k.tol === 'number' && k.tol >= 0 && k.tol <= 200) this.tol = k.tol;
    if (k.side === 'was' || k.side === 'now') this.side = k.side;
    if (k.align && [k.align.x, k.align.y].every(Number.isFinite)) this.align = { on: !!k.align.on, x: k.align.x, y: k.align.y, ...(k.align.sure ? { sure: true } : {}) };
    if (Array.isArray(k.pairs)) this.pairs = k.pairs.filter((p): p is [string, string] => Array.isArray(p) && p.length === 2 && p.every((s) => typeof s === 'string'));
  }
  put(to: Partial<Pick<BillDiff, 'tol' | 'side' | 'align' | 'pairs'>>): void {
    Object.assign(this, to);
    filePut(KEY, this.set.st, { was: this.was.saveName, tol: this.tol, side: this.side, align: this.align, pairs: this.pairs } satisfies Kept);
  }
  get late(): boolean {
    return this.was.gen !== this.gens[0] || this.set.st.gen !== this.gens[1];
  }
  get gone(): boolean {
    return !this.app.docs.includes(this.was);
  }
  /** 지금 맞춘 데서 더 옮겨야 한다 */
  get shifted(): boolean {
    return !!this.guess && (this.guess.x !== 0 || this.guess.y !== 0);
  }
  /** 물어볼 것이 남았다: 답하지 않는다 */
  get asks(): { set: boolean; align: boolean } {
    return { set: this.diffs.length > 0 && !this.side, align: (!this.align && !this.units.same) || ((this.shifted || !!this.vague) && !this.align?.sure) };
  }

  // --- 설정 -------------------------------------------------------------------------------

  /** 그 도면에서 그 물량을 센 적이 있으면 그 설정 */
  private async cfgOf(src: Exclude<Src, 'room'>, st: DocState): Promise<Obj | null> {
    const { app } = this;
    if (src === 'wall') return knownWalls(st) ? (clone(wallsOf(app, st).cfg) as unknown as Obj) : null;
    if (src === 'steel') return knownSteel(st) ? (clone(steelOf(app, st).cfg) as unknown as Obj) : null;
    if (src === 'frame') return ((f) => (knownFrame(st) || (st === this.set.st && f.rows.length) ? (clone(f.cfg) as unknown as Obj) : null))(frameOf(app, st));
    if (src === 'slab') return ((f) => (knownSlab(st) || (st === this.set.st && f.rows.length) ? (clone(f.cfg) as unknown as Obj) : null))(slabOf(app, st));
    if (src === 'roof') return knownRoof(st) ? (clone(roofOf(app, st).cfg) as unknown as Obj) : null;
    if (src === 'pave') return knownPave(st) ? (clone(paveFor(app, st).cfg) as unknown as Obj) : null;
    if (src === 'coat') return knownCoat(st) ? (clone(coatFor(app, st).cfg) as unknown as Obj) : null;
    if (src === 'ceil') return knownCeils(st) ? (clone((await ceilsOf(app, st)).cfg) as unknown as Obj) : null;
    if (!knownTiles(st)) return null;
    const t = tilesOf(app, st);
    return clone({ ...t.cfg, elev: t.elevs.cfg }) as unknown as Obj;
  }
  private differ(src: Src | '', was: Obj, now: Obj, skip: ReadonlySet<string>, head = ''): SetDiff[] {
    return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap((k): SetDiff[] => {
      const path = head + k;
      if (skip.has(path) || LOOKS.has(path) || LOOKS.has(`${src}.${path}`)) return [];
      if (path === 'plan' || path === 'elev') return this.differ(src, was[k] as Obj, now[k] as Obj, skip, `${path}.`);
      if (same(was[k], now[k])) return [];
      const name = NAMES[`${src}.${path}`] ?? NAMES[path.replace(/^elev\./, 'plan.')] ?? '그 밖의 고르기';
      const [a, b] = [showOf(was[k]), showOf(now[k])];
      return [{ src, name, was: a, now: a === b ? uiText('값이 다름') : b }];
    });
  }
  /** 자리로 적은 것을 다른 판의 도면 좌표로 옮긴다 */
  private carry(v: unknown, to: Side): unknown {
    const f = (p: Vec2): Vec2 => this.into(p, to === 'now' ? 'was' : 'now', to);
    if (Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'number')) return ((a, b) => [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)])(f({ x: v[0] as number, y: v[1] as number }), f({ x: v[2] as number, y: v[3] as number }));
    if (Array.isArray(v)) return v.map((x) => this.carry(x, to));
    if (typeof v !== 'object' || !v) return v;
    const o = v as Obj;
    return { ...o, ...(typeof o.x2 === 'number' && typeof o.y2 === 'number' ? ((q) => ({ x2: q.x, y2: q.y }))(f({ x: o.x2, y: o.y2 })) : {}), ...(o.p ? { p: this.carry(o.p, to) } : {}), ...(typeof o.x === 'number' && typeof o.y === 'number' ? f({ x: o.x, y: o.y }) : {}) };
  }
  /** 한 도면의 점을 다른 도면의 좌표로: 맞추기로 했으면 그만큼 */
  into(p: Vec2, from: Side, to: Side): Vec2 {
    if (from === to) return p;
    const [ka, kb] = [mmOf(this.was), mmOf(this.set.st)];
    const d = this.align?.on ? this.align : { x: 0, y: 0 };
    return from === 'was' ? { x: (p.x * ka + d.x) / kb, y: (p.y * ka + d.y) / kb } : { x: (p.x * kb - d.x) / ka, y: (p.y * kb - d.y) / ka };
  }

  // --- 세기 -------------------------------------------------------------------------------

  /** 두 판을 다시 센다. 세는 사이 도면이 닫히거나 바뀌었으면 거짓 */
  async load(): Promise<boolean> {
    const { app, set, was } = this;
    const now = set.st;
    const docs = { was, now };
    for (const s of SIDES) await app.ensureScene(docs[s], MODEL_SPACE);
    const gens: [number, number] = [was.gen, now.gen];
    const label = (st: DocState): string => INSUNITS_NAMES[unitSettings(st.doc).insunits]?.abbr ?? uiText('모름');
    this.units = { was: label(was), now: label(now), same: mmOf(was) === mmOf(now) };

    // --- 두 판의 설정
    const own = new Map<Src, { was: Obj | null; now: Obj | null }>();
    for (const src of COMPARED) if (src !== 'room') own.set(src, { was: await this.cfgOf(src, was), now: await this.cfgOf(src, now) });
    const lists = { was: openedRooms(app, was)?.list ?? null, now: openedRooms(app, now)?.list ?? null };
    const wrote = { was: ((q) => (fileGet(BILL, was) !== undefined || q.wrote ? q.cfg : null))(new BillQty(app, was)), now: set.cfg };
    this.diffs = [...own].flatMap(([src, c]) => (c.was && c.now ? this.differ(src, ...leveled(src, c.was, c.now), new Set(SPOTS[src as Exclude<Src, 'room'>])) : []));
    const scale = mmOf(was) / mmOf(now);
    const ruleOf = (l: NonNullable<typeof lists.was>, k: number): Obj => ({ rule: { ...l.rule, layers: [l.rule.layers.only, [...l.rule.layers.names].sort()], gap: Math.round(l.rule.gap * k * 1e6) / 1e6 }, ...scaledFinish(l.finish, k), sched: null, given: null });
    if (lists.was && lists.now) this.diffs.push(...this.differ('room', ruleOf(lists.was, scale), ruleOf(lists.now, 1), new Set()));
    const plain = (c: BillCfg): Obj => ({ steel: c.steel, board: c.board, tile: c.tile, parts: c.parts, off: [...c.off].sort(), places: c.places, step: c.step, tail: c.tail, split: c.split, own: Object.fromEntries(Object.entries(c.own).flatMap(([id, { p: _p, one: _one, unit: _unit, ...v }]) => (Object.keys(v).length ? [[id, v]] : [])).sort()) });
    if (wrote.was) this.diffs.push(...this.differ('', plain(wrote.was), plain(wrote.now), new Set()));
    const side = this.side ?? 'now';
    const cfg: BillCfg = side === 'was' && wrote.was ? { ...wrote.was, money: wrote.now.money, docs: [], zones: wrote.now.zones } : { ...wrote.now, docs: [] };
    this.lone = [...own].flatMap(([src, c]) => (!!c.was !== !!c.now ? [{ src, from: c.was ? 'was' as const : 'now' as const }] : []));
    if (!!lists.was !== !!lists.now) this.lone.push({ src: 'room', from: lists.was ? 'was' : 'now' });
    this.lone = this.lone.filter((x) => !cfg.off.includes(x.src));
    this.left = (Object.keys(SOURCES) as Source[]).filter((s) => !(COMPARED as readonly Source[]).includes(s) && set.parts.some((p) => p.src === s && p.takes.length));

    // --- 한 설정으로 두 판을
    const halves = {} as Record<Side, Half>;
    for (const s of SIDES) {
      const st = docs[s];
      const view = Object.create(st) as DocState;
      for (const [src, c] of own) {
        const first = c[side] ?? c[side === 'was' ? 'now' : 'was'];
        if (!first) continue;
        const from: Side = c[side] ? side : side === 'was' ? 'now' : 'was';
        const mine = c[s];
        // 한 판에서만 정한 재료와 방의 이름은 더한다: 고른 쪽에 없다고 모르는 것이 되지 않게
        const { cfg: to, ids } = joined(src, first, c[from === 'was' ? 'now' : 'was']);
        for (const path of SPOTS[src as Exclude<Src, 'room'>]) put(to, path, mine && from !== s ? ids(clone(at(mine, path))) : from === s ? clone(at(first, path)) : path.endsWith('mm') ? 0 : this.carry(at(first, path), s));
        const { elev, ...rest } = to;
        if (src === 'tile') fileLend(ELEV, view, elev);
        fileLend({ wall: WALL, steel: STEEL, frame: FRAME, slab: SLAB, roof: ROOF, pave: PAVE, coat: COAT, ceil: CEIL, tile: TILE }[src as Exclude<Src, 'room'>], view, src === 'tile' ? rest : to);
      }
      // 일람표가 다른 도면에 있으면 그 도면을 본다. 앞 판에서 고른 적이 없으면 지금 판이 보는 것을
      for (const of of [frameOf, slabOf] as const) ((from) => from && from !== st && of(app, view).setFrom(from))(of(app, st).from ?? of(app, now).from);
      const opened = await this.roomsIn(view, s, side, lists);
      const parts = (await partsOf(app, view, 0, opened)).filter((p) => (COMPARED as readonly Source[]).includes(p.src));
      if (opened?.lost.length) parts.filter((p) => p.src === 'room').forEach((p) => (p.dark = opened.lost));
      const q = new BillQty(app, view);
      Object.assign(q, { cfg: clone(cfg), docs: [view], parts });
      q.cfg.prices = cfg.prices;
      halves[s] = { st, view, parts, q, k: mmOf(st), ink: new Grid(1000), on: new Map(), all: new Map(), dark: new Map(), missed: new Map() };
    }
    if (gens[0] !== was.gen || gens[1] !== now.gen || !app.docs.includes(was) || !app.docs.includes(now)) return false;
    this.gens = gens;
    this.halves = halves;
    this.place(wrote.was, cfg);
    return true;
  }
  private halves: Record<Side, Half> | null = null;
  /** 방 면적표의 방들을 한 고르기로 다시 잰다. 한쪽에만 적은 자리도 다른 쪽에서 잰다 */
  private async roomsIn(view: DocState, s: Side, side: Side, lists: Record<Side, NonNullable<ReturnType<typeof openedRooms>>['list'] | null>): Promise<(NonNullable<ReturnType<typeof openedRooms>> & { lost: Vec2[] }) | null> {
    const { app } = this;
    const other: Side = s === 'was' ? 'now' : 'was';
    const from: Side = lists[side] ? side : side === 'was' ? 'now' : 'was';
    const like = lists[from];
    if (!like || like.space !== MODEL_SPACE || SIDES.some((x) => lists[x] && lists[x].space !== MODEL_SPACE) || !askedRooms(app, like.st)) return null;
    const docs = { was: this.was, now: this.set.st };
    const scale = mmOf(docs[from]) / mmOf(docs[s]);
    const move = (p: Vec2): Vec2 => this.into(p, other, s);
    const seeds = [
      ...(lists[s]?.rooms ?? []),
      ...(lists[other]?.rooms ?? []).map((r) => ((a, b) => ({ seed: move(r.seed), box: { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) }, isle: r.isle, tall: r.tall === null ? null : r.tall * (mmOf(docs[other]) / mmOf(docs[s])), said: r.said.map((q) => ({ ...q, a: move(q.a), b: move(q.b) })), typed: false, name: '' }))(move({ x: r.box.minX, y: r.box.minY }), move({ x: r.box.maxX, y: r.box.maxY }))),
    ];
    const rooms = roomsOf(app);
    const list = await rooms.lent(view, { rule: { ...like.rule, gap: like.rule.gap * scale }, unit: like.unit, finish: scaledFinish(like.finish, scale) }, seeds);
    const lost = list.rooms.filter((r, i) => r.state !== 'ok' && r.state !== 'same' && i >= (lists[s]?.rooms.length ?? 0)).map((r) => r.seed);
    if (!lists[s]) this.sought = { side: s, n: list.rooms.filter((r) => r.state === 'ok').length, lost: lost.length };
    return { rooms, list, lost };
  }

  /** 자리를 한 좌표로 모으고 늘고 준 것을 낸다 */
  private place(wrote: BillCfg | null, cfg: BillCfg): void {
    const { halves, app } = this;
    if (!halves) return;
    const inks: Partial<Record<Side, Ink>> = {};
    const into = (s: Side): ((p: Vec2) => Vec2) => ((k) => (p: Vec2): Vec2 => ((q) => ({ x: q.x * k, y: q.y * k }))(this.into(p, s, 'now')))(halves.now.k);
    for (const s of SIDES) {
      const h = halves[s];
      h.q.count((w) => w);
      const f = into(s);
      for (const t of h.q.takes) {
        const list = (t.on?.() ?? []).map((p) => carried(p, f, h.k));
        h.on.set(t, list);
        h.all.set(t.src, [...(h.all.get(t.src) ?? []), ...list]);
      }
      for (const p of h.parts) h.dark.set(p.src, (p.dark ?? []).map(f));
      const picker = app.pickerFor(h.st, MODEL_SPACE);
      if (!picker) continue;
      const ink = inkOf(h.st.doc, picker, EVERY, h.k, (e) => isEditableTable(e) || isBasisMark(e) || isPlanMark(e), true);
      const line = (a: Vec2, b: Vec2): void => ((p, q) => h.ink.put({ a: p, b: q }, p, q))(f(a), f(b));
      inks[s] = ink;
      for (const x of ink.strokes) line(x.a, x.b);
      for (const b of ink.bends) for (let i = 1; i < b.pts.length; i++) line(b.pts[i - 1]!, b.pts[i]!);
    }
    const size = (s: Side): Piece[] => ['wall', 'steel', 'frame', 'slab', 'roof', 'pave', 'coat', 'ceil', 'room', 'tile'].flatMap((src) => halves[s].all.get(src) ?? []);
    const shift = shiftOf(size('was'), size('now'), Math.max(this.tol, 5));
    const trust = shift && trustOf(shift);
    const said = this.byName(inks);
    this.vague = !said && trust === 'ask' ? shift : null;
    this.guess = this.vague || (!said && !shift) ? null : { n: 0, stay: 0, of: 0, next: 0, ...shift, x: 0, y: 0, ...(said ?? (trust === 'move' ? { x: shift!.x, y: shift!.y } : {})) };
    const { set: ask, align } = this.asks;
    if (ask || align) return void (this.delta = null);

    // --- 앞 판의 단가: 앞 판의 도면에 넣은 내역서나 그 줄에 넣은 단가. 없으면 지금의 것
    const own = (c: BillCfg): BillCfg['own'] => Object.fromEntries(Object.entries(c.own).map(([id, v]) => [id, { ...v, p: undefined, one: undefined, unit: undefined }]));
    const typed = (c: BillCfg): BillCfg['own'] => Object.fromEntries(Object.entries(c.own).flatMap(([id, v]) => (v.p || v.one !== undefined ? [[id, { p: v.p, one: v.one, unit: v.unit }]] : [])));
    const mix = (c: BillCfg): BillOpts => ({ ...cfg, own: ((a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((id) => [id, { ...a[id], ...b[id] }])))(own(cfg), typed(c)) });
    const table = new BillQty(app, this.was).wrote?.prices ?? [];
    this.priced = table.length > 0 || (!!wrote && Object.keys(typed(wrote)).length > 0);
    const nowOpts = mix(this.set.cfg);
    this.named = nowOpts.own;
    const prices: Price[] = this.set.cfg.prices;
    const bill = (s: Side, list: readonly Price[], o: BillOpts): Bill => billOf(halves[s].q.takes, 1, list, o, uiText);
    const [A, B] = [bill('was', prices, nowOpts), bill('now', prices, nowOpts)];
    const P = this.priced && wrote ? bill('was', [...table, ...prices.filter((p) => !table.some((t) => t.name === p.name && t.spec === p.spec))], ((o) => ({ ...o, own: { ...nowOpts.own, ...o.own } }))(mix(wrote))) : A;
    this.count();
    this.delta = deltaOf({
      was: A, now: B, priced: P, opts: nowOpts, tol: this.tol, pairs: this.pairs,
      on: (t, s) => halves[s].on.get(t) ?? null,
      dark: (t, s, shape, piece) => this.unread(t.src, s === 'was' ? 'now' : 'was', shape, piece),
      gaps: (t, s) => (!!t.least || t.qty === null) && this.only(t.src, s) > 0,
    });
  }
  /** 두 판에 같은 이름으로 있는 축이나 구역이 말하는, 앞 판을 더 옮길 거리(834차): 꼴로 어림한 것보다 먼저 쓴다. 평면이 여럿이라 답이 갈리면 쓰지 않는다 */
  private byName(inks: Partial<Record<Side, Ink>>): { x: number; y: number; by: 'axis' | 'zone'; names: string[] } | null {
    const reach = Math.max(this.tol, 5);
    const shift = { x: 0, y: 0, ...(this.align?.on ? this.align : {}) };
    const left = (x: number, y: number): { x: number; y: number } => ((p) => (Math.hypot(p.x, p.y) <= reach ? { x: 0, y: 0 } : { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }))({ x: x - shift.x, y: y - shift.y });
    const one = <T extends { x: number; y: number }>(l: readonly T[]): T | null => (l.length && l.every((q) => Math.hypot(q.x - l[0]!.x, q.y - l[0]!.y) <= reach) ? l[0]! : null);
    // --- 축
    const plans = (s: Side): { p: AxisPlan; k: number }[] => ((ink, k) => (ink ? axisPlans(axesOf({ ...ink, mm: k }), k).map((p) => ({ p, k })) : []))(inks[s], this.halves![s].k);
    const now = plans('now');
    const once = (l: AxisPlan['x'], k: number): Map<string, number> => new Map(l.filter((q) => l.filter((o) => o.axis.name === q.axis.name).length === 1).map((q) => [q.axis.name, q.at * k]));
    const axis = one((now.length ? plans('was') : []).flatMap((a) => now.flatMap((b) => {
      if (Math.abs(a.p.angle - b.p.angle) > 1e-4) return [];
      const [x, y] = [agreed(once(a.p.x, a.k), once(b.p.x, b.k), reach), agreed(once(a.p.y, a.k), once(b.p.y, b.k), reach)];
      const [c, s] = [Math.cos(b.p.angle), Math.sin(b.p.angle)];
      return x && y ? [{ x: x.d * c - y.d * s, y: x.d * s + y.d * c, names: [...x.names, ...y.names] }] : [];
    })));
    if (axis) return { ...left(axis.x, axis.y), by: 'axis', names: axis.names.sort(nameOrder) };
    // --- 구역: 이름과 크기가 같은 것
    const boxes = (s: Side): { name: string; x: number; y: number; w: number; h: number }[] => ((st, k) => readZones(st, s === 'now' ? this.set.cfg.zones : new BillQty(this.app, st).cfg.zones).names.flatMap((z) => {
      const l = z.outlines.flatMap((o) => o.rings.flat());
      if (z.nameless || !l.length) return [];
      const [x0, y0, x1, y1] = [l.reduce((m, q) => Math.min(m, q.x), Infinity), l.reduce((m, q) => Math.min(m, q.y), Infinity), l.reduce((m, q) => Math.max(m, q.x), -Infinity), l.reduce((m, q) => Math.max(m, q.y), -Infinity)];
      return [{ name: z.name, x: x0 * k, y: y0 * k, w: (x1 - x0) * k, h: (y1 - y0) * k }];
    }))(this.halves![s].st, this.halves![s].k);
    const mine = boxes('now');
    const hits = (mine.length ? boxes('was') : []).flatMap((a) => mine.flatMap((b) => (a.name === b.name && Math.abs(a.w - b.w) <= 2 && Math.abs(a.h - b.h) <= 2 ? [{ x: b.x - a.x, y: b.y - a.y, name: a.name }] : [])));
    const zone = one(hits);
    return zone ? { ...left(zone.x, zone.y), by: 'zone', names: hits.map((q) => q.name).sort(nameOrder) } : null;
  }
  /** 세지 못한 데를 두 판에서 견준다 */
  private count(): void {
    const srcs = [...new Set(SIDES.flatMap((s) => [...this.halves![s].dark.keys()]))];
    this.blind = { was: srcs.reduce((n, x) => n + this.only(x, 'was'), 0), now: srcs.reduce((n, x) => n + this.only(x, 'now'), 0), both: srcs.reduce((n, x) => n + (this.halves!.now.dark.get(x)?.length ?? 0) - this.only(x, 'now'), 0) };
  }
  /** 그 기능이 이 판에서만 세지 못한 데의 수 */
  private only(src: string, s: Side): number {
    const [a, b] = [this.halves![s].dark.get(src) ?? [], this.halves![s === 'was' ? 'now' : 'was'].dark.get(src) ?? []];
    const reach = Math.max(300, this.tol);
    return a.filter((p) => !b.some((q) => far(p, q) <= reach)).length;
  }
  /** 그 자리를 그 판에서 읽지 못했는지: 선은 그대로 있는데 그 기능이 센 것이 없다 */
  private unread(src: string, s: Side, shape: Shape, piece: Piece): boolean {
    const h = this.halves![s];
    const all = h.all.get(src) ?? [];
    const slack = this.tol + 1;
    const mine = this.halves![s === 'was' ? 'now' : 'was'].ink;
    const near = (ink: Half['ink'], p: Vec2): boolean => [...ink.near(p, p)].some((l) => toSeg(p, l.a, l.b).d <= slack);
    /** 제 판에서 선이 있던 데 가운데 다른 판에도 선이 있는 몫이 least를 넘는지. 문의 자리는 두 판 모두 선이 없어 세지 않는다 */
    const inked = (pts: readonly Vec2[], shut: boolean, least = 0.7): boolean => {
      let [n, on] = [0, 0];
      for (let i = shut ? 0 : 1; i < pts.length; i++) {
        const [a, b] = [pts[(i || pts.length) - 1]!, pts[i]!];
        const long = far(a, b);
        const m = Math.min(40, Math.max(1, Math.round(long / 150)));
        for (let j = 0; j < m; j++) {
          const p = { x: a.x + ((b.x - a.x) * (j + 0.5)) / m, y: a.y + ((b.y - a.y) * (j + 0.5)) / m };
          if (!near(mine, p)) continue;
          n += long / m;
          if (near(h.ink, p)) on += long / m;
        }
      }
      return n > 0 && on / n >= least;
    };
    if (shape.k === 'dot') return false;
    if (shape.k === 'line') {
      const [a, b] = shape.pts;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (piece.k === 'line') return !all.some((p) => p.k === 'line' && p.pts.slice(1).some((q, i) => toSeg(m, p.pts[i]!, q).d <= Math.max(50, this.tol))) && inked(shape.pts, false);
    }
    // 벽 하나를 3 m쯤 틔운 작은 방은 선이 65 %만 남는다. 포장은 이웃과 변을 함께 써서, 하나를 지워도 선이 그만큼 남는다
    // 방과 면과 그 둘레에 드는 것: 그 방의 거의 모두를 다른 판에서 읽지 못했을 때만. 벽을 헐어 넓어진 데는 읽지 못한 데가 아니다
    if (piece.k === 'room' || piece.k === 'area') {
      const key = piece.loops;
      let got = h.missed.get(key);
      if (got === undefined) {
        const pts = insideOf(piece.loops);
        const rooms = all.filter((p) => p.k === 'room' || p.k === 'area');
        got = pts.length > 0 && pts.filter((q) => rooms.some((p) => within((p as typeof piece).loops, q))).length < 0.3 * pts.length && inked(piece.loops[0]!, true, piece.k === 'room' ? 0.6 : 0.7);
        h.missed.set(key, got);
      }
      return got;
    }
    if (piece.k !== 'wall' || shape.k !== 'quads') return false;
    const big = shape.quads.reduce((m, q) => (size(q) > size(m) ? q : m), shape.quads[0]!);
    const c = { x: big.reduce((n, p) => n + p.x, 0) / big.length, y: big.reduce((n, p) => n + p.y, 0) / big.length };
    return !all.some((p) => p.k === 'wall' && within(p.loops, c)) && [[0, 1], [2, 3]].every(([i, j]) => inked([big[i!]!, big[j!]!], false));
  }

  // --- 보이는 것 --------------------------------------------------------------------------

  get rows(): Row[] {
    return this.delta?.rows.filter(isChanged) ?? [];
  }
  /** 지금 판의 도면 좌표로 */
  shown = (p: Vec2): Vec2 => ((k) => ({ x: p.x / k, y: p.y / k }))(mmOf(this.set.st));
  /** 구역마다의 늘고 준 수량과 금액(832차의 구역): 끝줄은 구역 밖 · 겹친 데 · 자리를 모르는 것 */
  zones(rows: readonly Row[]): { names: string[]; by: { row: Row; up: bigint[]; down: bigint[]; cash: bigint[] }[]; cash: bigint[] } | null {
    const { set } = this;
    const z = set.cfg.zones.on ? readZones(set.st, set.cfg.zones) : null;
    if (!z?.names.length) return null;
    const n = z.names.length;
    const cut = new Splitter(z.zones, n, { ...set.cfg.zones, room: 'cut', line: 'cut' }, z.k);
    const pieceOf = (s: Spot): Piece[] => ((v) => (s.shape.k === 'dot' ? [{ k: 'spot', id: '', v, at: this.shown(s.shape.at) }] : s.shape.k === 'line' ? [{ k: 'line', id: '', v, pts: s.shape.pts.map(this.shown) }] : ((all) => (s.shape as Extract<Shape, { k: 'quads' }>).quads.map((q): Piece => ({ k: 'area', id: '', v: (v * size(q)) / all, loops: [q.map(this.shown)] })))(s.shape.quads.reduce((m, q) => m + size(q), 0) || 1)))(Number(s.q));
    const split = (v: bigint, l: readonly Spot[]): bigint[] => ((w) => apportion(v, w.reduce((a, b) => a + b, 0) > 0 ? w : w.map((_, i) => (i === n + 2 ? 1 : 0))))(cut.sums(l.flatMap(pieceOf)).by);
    const by = rows.map((row) => {
      const [up, down] = [split(row.up, row.spots.filter((s) => s.side === 'now')), split(row.down, row.spots.filter((s) => s.side === 'was'))];
      const money = (v: bigint, w: readonly bigint[]): bigint[] => ((t) => apportion(v, t.reduce((a, b) => a + b, 0) > 0 ? t : t.map((_, i) => (i === n + 2 ? 1 : 0))))(w.map(Number));
      return { row, up, down, cash: row.cash ? ((u, d) => u.map((x, i) => x - d[i]!))(money(row.cash.up, up), money(row.cash.down, down)) : up.map(() => 0n) };
    });
    return { names: [...z.names.map((x) => x.name), uiText('구역 밖'), uiText('구역이 겹친 데'), uiText('자리를 모르는 것')], by, cash: Array.from({ length: n + 3 }, (_, i) => by.reduce((m, x) => m + x.cash[i]!, 0n)) };
  }
  /** 차이를 말하는 글: 한쪽에서 읽지 못한 것이 있으면 꼭 그 값이라고 하지 않는다 */
  diffText(r: Row, word: (ko: string) => string = uiText): string {
    if (r.a === null && r.was) return word('모름');
    if (r.b === null && r.now) return word('모름');
    const v = signed(r.up - r.down, this.set.cfg.places);
    return r.sure === 'none' ? `${word('모름')} (${v})` : `${r.sure === 'least' ? '\u2265 ' : r.sure === 'most' ? '\u2264 ' : ''}${v}`;
  }
  /** 그 줄에서 알릴 것 */
  notes(r: Row, word: (ko: string) => string = uiText): string[] {
    const { places } = this.set.cfg;
    const q = (v: bigint): string => `${grouped(plainText(v, places))} ${unitText(r.unit, word)}`;
    const fill = (ko: string, ...v: string[]): string => v.reduce((t, x, i) => t.replaceAll(`{${i}}`, () => x), word(ko));
    return [
      ...(!r.was ? [word('새것')] : !r.now ? [word('없어짐')] : []),
      ...(r.was && r.now && this.nameOf(r, word, r.was).join(' ') !== this.nameOf(r, word, r.now).join(' ') ? [`${word('앞 판의 이름')}: ${this.nameOf(r, word, r.was).filter(Boolean).join(' ')}`] : []),
      ...(r.downDark > 0n ? [fill('줄어든 것 가운데 선이 그대로인데 지금 판에서 읽지 못한 것: {0}. 줄지 않았을 수 있습니다.', q(r.downDark))] : []),
      ...(r.upDark > 0n ? [fill('늘어난 것 가운데 선이 그대로인데 앞 판에서 읽지 못한 것: {0}. 늘지 않았을 수 있습니다.', q(r.upDark))] : []),
      ...(r.sure !== 'exact' && !r.downDark && !r.upDark && r.a !== null && r.b !== null ? [word('한쪽에서만 세지 못한 데가 있어 차이가 꼭 이 값은 아닙니다.')] : []),
      ...(r.spots.some((s) => s.same) && (r.upSame > 0n || r.downSame > 0n) ? [`${word('그 가운데 같은 자리에서 양만 바뀐 것')}: ${[...(r.upSame > 0n ? [`+${q(r.upSame)}`] : []), ...(r.downSame > 0n ? [`\u2212${q(r.downSame)}`] : [])].join(', ')}`] : []),
      ...(r.moved ? [fill('{0} mm 안으로 비켜 같은 것으로 본 것 {1}개', String(this.tol), String(r.moved))] : []),
      ...(r.blind ? [word('놓인 자리를 모르는 물량이 있어 합만 견준 몫이 있습니다.')] : []),
      ...(r.cash && r.cash.price !== 0n ? [`${word('단가')} ${grouped(r.p0!)} \u2192 ${grouped(r.p1!)}`] : []),
      ...(r.lent && this.priced ? [word('앞 판의 내역서에 이 품목의 단가가 없어 지금 단가로 셈했습니다.')] : []),
    ];
  }
  /** 그 줄의 이름과 규격을 그 낱말로: 화면의 언어와 도면에 적는 언어가 다를 수 있다 */
  nameOf(r: Row, word: (ko: string) => string, it = (r.now ?? r.was)!): [string, string] {
    const t = it.takes[0]!;
    const own = it.ids.map((id) => this.named[id]).find((x) => x?.name || x?.spec !== undefined);
    const say = (s: string): string => (t.named || !s ? s : word(s));
    return [own?.name || say(t.name), own?.spec ?? say(t.spec)];
  }
  private named: BillCfg['own'] = {};
  private get money(): { p: number; won: string } {
    return { p: this.delta?.p ?? 0, won: this.set.cfg.money ? `(${this.set.cfg.money})` : '' };
  }
  heads(word: (ko: string) => string): string[] {
    const { won } = this.money;
    return [word('품명'), word('규격'), word('단위'), word('앞 판'), word('늘어난 것'), word('줄어든 것'), word('지금 판'), word('차이'), `${word('단가(앞 판)')}${won}`, `${word('늘어난 금액')}${won}`, `${word('줄어든 금액')}${won}`, `${word('단가가 바뀐 차이')}${won}`, `${word('금액의 차이')}${won}`, word('비고')];
  }
  /** 줄들. 바뀐 것만 */
  sheet(word: (ko: string) => string, show: (s: string) => string = grouped): string[][] {
    const { delta } = this;
    if (!delta) return [];
    const { p } = this.money;
    const { places } = this.set.cfg;
    const q = (v: bigint): string => (v ? show(plainText(v, places)) : '');
    const c = (v: bigint): string => show(signed(v, p, false).replace('\u2212', '-'));
    const total = (x: Delta['cash']): string[] => [c(x.up), c(x.down), c(x.price), c(x.up - x.down + x.price)];
    return [
      this.heads(word),
      ...this.rows.map((r) => [...this.nameOf(r, word), unitText(r.unit, word), r.was ? (r.a === null ? '?' : show(r.a)) : '0', q(r.up), q(r.down), r.now ? (r.b === null ? '?' : show(r.b)) : '0', this.diffText(r, word).replace('\u2212', '-'), r.p0 === null ? '' : show(r.p0), ...(r.cash ? total(r.cash) : ['', '', '', '']), this.notes(r, word).join(' / ')]),
      [word('합계'), ...Array.from({ length: 8 }, () => ''), ...total(delta.cash), delta.open ? `${word('금액이 없는 줄')} ${delta.open}` : ''],
      [word('앞 판'), ...Array.from({ length: 11 }, () => ''), c(delta.cash.a), ''],
      [word('지금 판'), ...Array.from({ length: 11 }, () => ''), c(delta.cash.b), ''],
    ];
  }
  csv(word: (ko: string) => string): ExtractResult {
    const [columns, ...rows] = this.sheet(word, (s) => s) as [string[], ...string[][]];
    const { places } = this.set.cfg;
    const k = mmOf(this.set.st);
    // 늘고 준 것 하나마다의 자리
    return { columns, rows: [...rows, ...this.rows.flatMap((r) => r.spots.map((s) => ((m) => [...this.nameOf(r, word), unitText(r.unit, word), '', s.side === 'now' ? plainText(s.q, places) : '', s.side === 'was' ? plainText(s.q, places) : '', '', '', '', '', '', '', '', `${word('자리')} (${fixed(m.x / k, 3)}, ${fixed(m.y / k, 3)})${s.same ? ` / ${word('같은 자리에서 양만 바뀜')}` : ''}${s.dark ? ` / ${word('다른 판에서 읽지 못한 데')}` : ''}`])(midOf(s.shape))))] };
  }
  /** 엑셀: 차이 · 앞 · 뒤 · 늘어난 것 · 줄어든 것의 장. 차이의 장은 나머지 장을 가리키는 식이다 */
  book(word: (ko: string) => string): XSheet[] {
    const { delta } = this;
    if (!delta) return [];
    const { p, won } = this.money;
    const { places } = this.set.cfg;
    const k = mmOf(this.set.st);
    const names = sheetNames([word('차이'), word('앞 판'), word('지금 판'), word('늘어난 것'), word('줄어든 것')]);
    const ref = (i: number, cell: string): string => `'${names[i]!.replace(/'/g, "''")}'!${cell}`;
    const num = (v: string | null, d: number, f?: string): XCell => (v === null ? '' : { v, places: d, ...(f ? { f } : {}) });
    const int = (v: bigint, d: number, f?: string): XCell => num((v < 0n ? '-' : '') + plainText(v < 0n ? -v : v, d), d, f);
    const rows = delta.rows;
    const last = rows.length + 1;
    const unit = (v: string | null): XCell => num(v, v?.split('.')[1]?.length ?? 0);
    /** 끝맺은 값과 식의 값이 다른 만큼은 식의 끝에 적는다 */
    const off = (want: bigint, got: bigint): string => ((d) => (d ? `${d > 0n ? '+' : '-'}${plainText(d < 0n ? -d : d, p, true)}` : ''))(want - got);
    const head = [word('품명'), word('규격'), word('단위'), word('수량'), `${word('단가')}${won}`, `${word('금액')}${won}`];
    const one = (side: Side): XCell[][] => [head, ...rows.map((r): XCell[] => ((x, q, price, cash) => [...(x ? this.nameOf(r, word, x) : ['', '']), x ? unitText(x.unit, word) : '', x ? (q === null ? '?' : num(q, places)) : int(0n, places), unit(x ? price : null), x && cash !== null ? int(cash, p) : ''])(side === 'was' ? r.was : r.now, side === 'was' ? r.a : r.b, side === 'was' ? r.p0 : r.p1, r.cash && (side === 'was' ? r.cash.a : r.cash.b))), [word('합계'), '', '', '', '', int(side === 'was' ? delta.cash.a : delta.cash.b, p, `SUM(F2:F${last})`)]];
    /** 품목마다의 줄이 그 장의 어디에서 어디까지인지 */
    const moves = (side: Side): { rows: XCell[][]; at: Map<Row, [number, number]> } => {
      const out: XCell[][] = [[word('품명'), word('규격'), word('단위'), word('수량'), 'X', 'Y', word('비고')]];
      const where = new Map<Row, [number, number]>();
      for (const r of rows) {
        const [all, list] = [side === 'now' ? r.up : r.down, r.spots.filter((s) => s.side === side)];
        if (!all) continue;
        const from = out.length + 1;
        for (const s of list) ((m) => out.push([...this.nameOf(r, word), unitText(r.unit, word), int(s.q, places), num(fixed(m.x / k, 3), 3), num(fixed(m.y / k, 3), 3), [s.same ? word('같은 자리에서 양만 바뀜') : '', s.dark ? word('다른 판에서 읽지 못한 데') : ''].filter(Boolean).join(' / ')]))(midOf(s.shape));
        const rest = all - list.reduce((n, s) => n + s.q, 0n);
        if (rest) out.push([...this.nameOf(r, word), unitText(r.unit, word), int(rest, places), '', '', word('자리를 적을 수 없는 나머지')]);
        where.set(r, [from, out.length]);
      }
      return { rows: out, at: where };
    };
    const [up, down] = [moves('now'), moves('was')];
    const step = dec(this.set.cfg.step)!;
    const sum = (i: number, m: Map<Row, [number, number]>, r: Row): string => ((a) => (a ? `SUM(${ref(i, `D${a[0]}:D${a[1]}`)})` : '0'))(m.get(r));
    const first: XCell[][] = [this.heads(word), ...rows.map((r, i): XCell[] => {
      const n = i + 2;
      const known = r.cash !== null;
      const price = r.p0 === null ? null : r.p0;
      // 식: 수량 × 단가를 고른 끝수로. 품목의 금액의 차이와 어긋나는 끝수는 뒤에 적는다
      const fn = { near: 'ROUND', down: 'ROUNDDOWN', up: 'ROUNDUP' }[this.set.cfg.tail];
      const digits = step.p || 1 - this.set.cfg.step.length;
      const plain = (v: bigint): bigint => (price === null ? 0n : this.cash(v, price));
      const cash = (c: string, v: bigint, want: bigint): XCell => int(want, p, `${fn}(ROUND(${c}${n}*I${n},7),${digits})${off(want, plain(v))}`);
      return [
        ...this.nameOf(r, word), unitText(r.unit, word), r.a === null && r.was ? '?' : num(r.a ?? '0', places, ref(1, `D${n}`)), int(r.up, places, sum(3, up.at, r)), int(r.down, places, sum(4, down.at, r)),
        r.b === null && r.now ? '?' : num(r.b ?? '0', places, r.a === null && r.was ? ref(2, `D${n}`) : `ROUND(D${n}+E${n}-F${n},${places})`), int(r.up - r.down, places, `ROUND(E${n}-F${n},${places})`),
        unit(price), ...(known ? [cash('E', r.up, r.cash!.up), cash('F', r.down, r.cash!.down), int(r.cash!.price, p, `${ref(2, `F${n}`)}-${ref(1, `F${n}`)}-(J${n}-K${n})`), int(r.cash!.up - r.cash!.down + r.cash!.price, p, `J${n}-K${n}+L${n}`)] : ['', '', '', '']),
        this.notes(r, word).concat(r.sure === 'exact' ? [] : [`${word('차이')} ${this.diffText(r, word)}`]).join(' / '),
      ];
    }), [word('합계'), ...Array.from({ length: 8 }, () => ''), ...(['up', 'down', 'price'] as const).map((x, i): XCell => int(delta.cash[x], p, `SUM(${'JKL'[i]}2:${'JKL'[i]}${last})`)), int(delta.cash.up - delta.cash.down + delta.cash.price, p, `SUM(M2:M${last})`), delta.open ? `${word('금액이 없는 줄')} ${delta.open}` : '']];
    return [{ name: names[0]!, rows: first, widths: [26, 18, 8, 12, 12, 12, 12, 12, 12, 14, 14, 14, 14, 44] }, ...([one('was'), one('now')].map((l, i) => ({ name: names[i + 1]!, rows: l, widths: [26, 18, 8, 14, 12, 16] }))), ...[up, down].map((m, i) => ({ name: names[i + 3]!, rows: m.rows, widths: [26, 18, 8, 14, 16, 16, 30] }))];
  }
  private cash = (q: bigint, price: string): bigint => ((d, step, places) => ((a, b) => (this.set.cfg.tail === 'down' ? a / b : this.set.cfg.tail === 'up' ? (a + b - 1n) / b : (2n * a + b) / (2n * b)) * step.n)(q * d.n * 10n ** BigInt(step.p), 10n ** BigInt(places + d.p) * step.n))(dec(price)!, dec(this.set.cfg.step)!, this.set.cfg.places);
  /** 세지 않은 물량을 여는 명령 */
  commandOf = (src: Source): string => COMMANDS[src];
}
const size = (l: readonly Vec2[]): number => Math.abs(l.reduce((n, p, i) => ((q) => n + (p.x - l[0]!.x) * (q.y - l[0]!.y) - (q.x - l[0]!.x) * (p.y - l[0]!.y))(l[(i + 1) % l.length]!), 0)) / 2;
/** 그 꼴의 가운데: 조각이 여럿이면 가장 큰 것의 */
export const midOf = (s: Shape): Vec2 => (s.k === 'dot' ? s.at : ((l) => ({ x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length }))(s.k === 'line' ? s.pts : s.quads.reduce((m, q) => (size(q) > size(m) ? q : m))));
/** 둘레 안에 고르게 놓인 점들 */
function insideOf(loops: readonly (readonly Vec2[])[]): Vec2[] {
  const l = loops.flat();
  const [x0, y0, x1, y1] = [l.reduce((m, p) => Math.min(m, p.x), Infinity), l.reduce((m, p) => Math.min(m, p.y), Infinity), l.reduce((m, p) => Math.max(m, p.x), -Infinity), l.reduce((m, p) => Math.max(m, p.y), -Infinity)];
  return Array.from({ length: 81 }, (_, i) => ({ x: x0 + ((x1 - x0) * ((i % 9) + 0.5)) / 9, y: y0 + ((y1 - y0) * (Math.floor(i / 9) + 0.5)) / 9 })).filter((p) => within(loops, p));
}
/** 짝수 번 두르면 밖이다 */
const within = (loops: readonly (readonly Vec2[])[], p: Vec2): boolean => {
  let on = false;
  for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i]!.y > p.y !== l[j]!.y > p.y && p.x < ((l[j]!.x - l[i]!.x) * (p.y - l[i]!.y)) / (l[j]!.y - l[i]!.y) + l[i]!.x) on = !on;
  return on;
};
