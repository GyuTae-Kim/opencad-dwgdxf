/**
 * 방 면적표의 목록을 이 브라우저에 간직하는 곳(779차). AutoCAD에 같은 기능이 없어 모두 정한 것이다.
 *
 *  - 도면 파일이 아니라 이 브라우저에 둔다: 새 판은 대개 남이 만든 파일이라 앞 파일에 적은 것이 따라오지 않고, 보기만 한 도면을 고치지 않으며,
 *    보기 모드에서도 쓸 수 있다. 다른 기기로 옮길 것은 CSV와 도면에 넣은 표다
 *  - 도면마다 기록 하나: 파일 이름 · 도면의 지문 · 고르기(벽 도면층 · 막을 틈 · 안쪽 도형) · 단위 · 방마다의 자리와 값. 견주는 앞 목록이 있으면 그것도 함께
 *  - 다른 탭이 그 사이 더한 줄은 남기고 이 탭이 지운 줄은 뺀다. 이 앱보다 새 판이 적은 기록은 읽지 못해도 그대로 둔다
 *  - 모두 200만 글자까지. 넘으면 오래된 도면의 기록부터 버린다(다른 설정이 쓸 자리를 남긴다)
 */
import type { Box } from '../edit/geom/math';
import type { DocState } from './docstate';
import { prefGet, prefJson, prefSet, unknownFields, withUnknown } from './prefstore';
import { type Choice, type Finish, type Settled, noFinish } from './roomfinish';
import type { Ends, RoomRule } from './roomrule';
import type { Pt } from './view';

/** 이 조각을 다시 재는 데 이어서 쓰는 시간(밀리초) */
const SLICE = 12;
/** 일을 나눈다: 오래 걸리면 화면을 그릴 틈을 준다. 쉬었으면 true */
export function sliced(show: () => void): () => Promise<boolean> {
  let until = performance.now() + SLICE;
  return async () => {
    if (performance.now() <= until) return false;
    show();
    await new Promise((ok) => setTimeout(ok));
    until = performance.now() + SLICE;
    return true;
  };
}
/** 앞 목록의 그 줄을 어디로 옮겨 견주는지: 제 묶음의 옮김 */
const partOf = new WeakMap<Past, ReadonlyMap<string, Shift>>();
export function shiftOf(p: Past, uid: string): Shift {
  if (!p.parts) return p.to;
  let of = partOf.get(p);
  if (!of) partOf.set(p, (of = new Map(p.parts.flatMap(({ to, uids }) => uids.map((u) => [u, to] as const)))));
  return of.get(uid) ?? p.to;
}

export const newUid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
/** 도면의 지문. 없으면 빈 글 */
export function markOf(st: DocState): string {
  const v = st.doc.header.get('$FINGERPRINTGUID');
  return typeof v === 'string' ? v.trim().toUpperCase() : '';
}

export const ROOMS_KEY = 'opencad.rooms.v1';
export const KEEP_LIMIT = 2_000_000;

/** 배율과 돌림과 옮김: q = s · R(r) · p + (x, y) */
export interface Shift {
  s: number;
  x: number;
  y: number;
  /** 돌린 각(도, 반시계가 +, -180 ~ 180). 돌리지 않았으면 없다(781차) */
  r?: number;
  /** 90°의 배수가 아닌 각으로 돌린 판에서 벽이 이만큼 비켜도 같은 자리로 본다: 좌표를 반올림해 적으면 기울인 방마다 넓이가 조금씩 달라진다(782차) */
  e?: number;
}
export const STAY: Shift = { s: 1, x: 0, y: 0 };

export interface KeptRoom {
  uid: string;
  name: string;
  /** 사용자가 고친 이름 */
  typed: boolean;
  /** 이 줄만 안쪽 도형을 빼거나 넣는다 */
  isle: boolean | null;
  /** 사용자가 앞 줄과 같은 방이라고 했다 */
  sure: boolean;
  /** 저장하지 않은 고침에서만 잰 값 */
  loose: boolean;
  vp: { layout: string; handle: string } | null;
  /** 도면에 적힌 이름과 그 글의 가운데 · 높이 */
  drawn: string;
  text: { c: Pt; h: number } | null;
  /** 다시 잴 자리와 방 안에 흩어진 점들 */
  seed: Pt;
  spots: Pt[];
  /** 그때 닫힌 자리였는지. 아니면 아래는 마지막으로 잰 값 */
  ok: boolean;
  /** 안쪽 도형을 뺀 넓이 · 안쪽 도형의 수와 넓이 · 안쪽 도형까지의 둘레 · 바깥 둘레 */
  raw: number;
  isles: { n: number; a: number };
  full: number;
  rim: number;
  box: Box;
  /** 도면에 넣은 글자 */
  note: { handle: string; named: boolean; text: string } | null;
  /** 이 방만의 천장 높이(도면 단위 — 787차). 넣지 않았으면 null */
  tall: number | null;
  /** 문인지 창인지 모르는 자리를 사용자가 정한 것들 */
  said: Settled[];
}

/** 견주는 앞 목록 */
export interface Past {
  name: string;
  time: number;
  /** 도면의 단위와 고른 단위(코드) */
  ins: number;
  unit: number | null;
  rule: RoomRule;
  rooms: KeptRoom[];
  /** 앞 도면의 자리에서 지금 도면의 자리로 */
  to: Shift;
  /** 평면이 저마다 움직였으면 to와 다르게 따라간 방들(uid)과 그 옮김(782차) */
  parts?: { to: Shift; uids: string[] }[];
  /** 돌아가거나 뒤집힌 판으로 보이지만 따라가지 않은 까닭. 간직하지 않는다 */
  lost?: 'vague' | 'flip';
  /** 평면째로 거울에 비친 듯해 따라가지 않은 방들(uid). 간직하지 않는다(783차) */
  mirror?: readonly string[];
}

export interface KeptList extends Omit<Past, 'to' | 'parts' | 'mirror'> {
  id: string;
  /** 도면의 지문($FINGERPRINTGUID). 없으면 빈 글 */
  mark: string;
  space: string;
  /** 배치의 이름. 모형이면 빈 글 */
  layout: string;
  /** 그 공간의 범위 */
  bounds: Box | null;
  table: { handle: string; words: string[]; pyeong: boolean } | null;
  past: Past | null;
  /** 마감 물량을 적는지와 넣은 높이들(787차) */
  finish: Finish;
}

// ---------------------------------------------------------------------------
// 읽기와 쓰기의 꼴
// ---------------------------------------------------------------------------

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(isNum);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const code = (v: unknown): number | null => (Number.isInteger(v) ? (v as number) : null);
/** 유효 숫자 열두 자리: 자리와 값을 견주는 데 넉넉하고 글이 짧다 */
const n = (v: number): number => Number(v.toPrecision(12));

const packPt = (p: Pt): number[] => [n(p.x), n(p.y)];
const packBox = (b: Box): number[] => [n(b.minX), n(b.minY), n(b.maxX), n(b.maxY)];
const pt = ([x, y]: number[]): Pt => ({ x: x!, y: y! });
const box = ([minX, minY, maxX, maxY]: number[]): Box => ({ minX: minX!, minY: minY!, maxX: maxX!, maxY: maxY! });

const ENDS: readonly Ends[] = ['sure', 'all', 'no'];
const packRule = (r: RoomRule): Raw => ({ only: r.layers.only, names: [...r.layers.names], broken: r.broken, isles: r.isles, gap: n(r.gap), ends: r.ends });
function readRule(v: unknown): RoomRule | null {
  if (!isObj(v) || !Array.isArray(v.names) || !isNum(v.gap) || v.gap < 0) return null;
  return { layers: { only: v.only === true, names: new Set(v.names.filter((x): x is string => typeof x === 'string')) }, broken: v.broken !== false, isles: v.isles !== false, gap: v.gap, ends: ENDS.find((x) => x === v.ends) ?? 'old' };
}

const height = (v: unknown): number | null => (isNum(v) && v > 0 ? v : null);
const packFinish = ({ on, tall, door, window }: Finish): Raw => ({ ...(on ? { on } : {}), ...(tall === null ? {} : { tall: n(tall) }), ...(door === null ? {} : { door: n(door) }), ...(window === null ? {} : { window: n(window) }) });
const readFinish = (v: unknown): Finish => (isObj(v) ? { on: v.on === true, tall: height(v.tall), door: height(v.door), window: height(v.window) } : noFinish());

const AS: readonly Choice[] = ['door', 'window', 'open', 'wall'];
function readSaid(v: unknown): Settled | null {
  if (!Array.isArray(v)) return null;
  const [at, as, ink] = [v.slice(0, 4), AS.find((x) => x === v[4]), v.slice(5)];
  return as && nums(at, 4) && ink.every(isNum) ? { a: pt(at.slice(0, 2)), b: pt(at.slice(2)), as, ink } : null;
}

function packRoom(r: KeptRoom): Raw {
  return {
    uid: r.uid, name: r.name, at: packPt(r.seed), spots: r.spots.map(packPt), v: [r.raw, r.isles.n, r.isles.a, r.full, r.rim].map(n), box: packBox(r.box),
    ...(r.typed ? { typed: true } : {}), ...(r.isle === null ? {} : { isle: r.isle }), ...(r.sure ? { sure: true } : {}), ...(r.loose ? { loose: true } : {}), ...(r.ok ? {} : { bad: true }),
    ...(r.drawn === r.name ? {} : { drawn: r.drawn }), ...(r.text ? { text: [...packPt(r.text.c), n(r.text.h)] } : {}), ...(r.vp ? { vp: [r.vp.layout, r.vp.handle] } : {}),
    ...(r.note ? { note: [r.note.handle, r.note.text, r.note.named] } : {}), ...(r.tall === null ? {} : { tall: n(r.tall) }), ...(r.said.length ? { said: r.said.map((q) => [...packPt(q.a), ...packPt(q.b), q.as, ...q.ink.map(n)]) } : {}),
  };
}
function readRoom(v: unknown): KeptRoom | null {
  if (!isObj(v) || !text(v.uid) || !nums(v.at, 2) || !nums(v.v, 5) || !nums(v.box, 4)) return null;
  const [raw, count, a, full, rim] = v.v as [number, number, number, number, number];
  const [vp, note] = [v.vp, v.note];
  return {
    uid: text(v.uid), name: text(v.name), typed: v.typed === true, isle: typeof v.isle === 'boolean' ? v.isle : null, sure: v.sure === true, loose: v.loose === true,
    vp: Array.isArray(vp) && text(vp[0]) && text(vp[1]) ? { layout: text(vp[0]), handle: text(vp[1]) } : null,
    drawn: typeof v.drawn === 'string' ? v.drawn : text(v.name), text: nums(v.text, 3) ? { c: pt(v.text), h: v.text[2]! } : null,
    seed: pt(v.at), spots: Array.isArray(v.spots) ? v.spots.filter((q) => nums(q, 2)).map(pt) : [],
    ok: v.bad !== true, raw, isles: { n: count, a }, full, rim, box: box(v.box),
    note: Array.isArray(note) && text(note[0]) ? { handle: text(note[0]), text: text(note[1]), named: note[2] === true } : null,
    tall: height(v.tall), said: Array.isArray(v.said) ? v.said.flatMap((q) => readSaid(q) ?? []) : [],
  };
}

const packShift = (t: Shift): number[] => [t.s, t.x, t.y, ...(t.r ? [t.r, ...(t.e ? [t.e] : [])] : [])];
function readShift(v: unknown): Shift | null {
  if (!nums(v, 3) && !nums(v, 4) && !nums(v, 5)) return null;
  const [s, x, y, r, e] = v as [number, number, number, number?, number?];
  return s > 0 ? { s, x, y, ...(r ? { r } : {}), ...(e ? { e } : {}) } : null;
}
function readParts(v: unknown): Past['parts'] | null {
  if (v === undefined) return undefined;
  const all = Array.isArray(v) ? v.map((q) => (Array.isArray(q) ? { to: readShift(q[0]), uids: q.slice(1).map(text) } : { to: null, uids: [] })) : [];
  return all.length && all.every((q) => q.to) ? (all as NonNullable<Past['parts']>) : null;
}

const packPast = (p: Omit<Past, 'to' | 'parts'>): Raw => ({ name: p.name, time: p.time, ins: p.ins, unit: p.unit, rule: packRule(p.rule), rooms: p.rooms.map(packRoom) });
function readPast(v: Raw): Omit<Past, 'to' | 'parts'> | null {
  const rule = readRule(v.rule);
  if (!rule || !text(v.name) || !isNum(v.time) || !Array.isArray(v.rooms)) return null;
  const rooms = v.rooms.map(readRoom);
  // 한 줄이라도 읽지 못하면 새 판의 앱이 적은 것이다: 반쪽 목록을 쓰지 않는다
  return rooms.every((r) => r !== null) ? { name: text(v.name), time: v.time, ins: code(v.ins) ?? 0, unit: code(v.unit), rule, rooms } : null;
}

export function packList(l: KeptList): Raw {
  const { past, table } = l;
  const finish = packFinish(l.finish);
  return {
    ...(Object.keys(finish).length ? { finish } : {}),
    id: l.id, mark: l.mark, space: l.space, ...(l.layout ? { layout: l.layout } : {}), ...(l.bounds ? { bounds: packBox(l.bounds) } : {}), ...(table ? { table: [table.handle, table.pyeong, ...table.words] } : {}),
    ...packPast(l), ...(past ? { past: { ...packPast(past), to: packShift(past.to), ...(past.parts ? { parts: past.parts.map((q) => [packShift(q.to), ...q.uids]) } : {}) } } : {}),
  };
}
export function readList(v: unknown): KeptList | null {
  if (!isObj(v) || !text(v.id) || !text(v.space)) return null;
  const own = readPast(v);
  if (!own) return null;
  const { table: t, past } = v;
  const to = isObj(past) ? readShift(past.to) : null;
  const parts = to && readParts((past as Raw).parts);
  // 묶음을 읽지 못하면 새 판의 앱이 적은 것이다: 모두 한 자리에서 견주면 틀린 말이 된다
  const was = to && parts !== null ? readPast(past as Raw) : null;
  return {
    ...own, id: text(v.id), mark: text(v.mark), space: text(v.space), layout: text(v.layout), bounds: nums(v.bounds, 4) ? box(v.bounds) : null,
    table: Array.isArray(t) && text(t[0]) ? { handle: text(t[0]), pyeong: t[1] === true, words: t.slice(2).map(text) } : null,
    past: was && { ...was, to: to!, ...(parts ? { parts } : {}) }, finish: readFinish(v.finish),
  };
}

// ---------------------------------------------------------------------------
// 간직하기
// ---------------------------------------------------------------------------

/** 저장소의 기록들. 읽지 못하는 것도 자리를 지킨다 */
function shelf(): { all: unknown[]; rest: Raw } {
  const v = prefJson(ROOMS_KEY);
  return { all: isObj(v) && Array.isArray(v.lists) ? v.lists : [], rest: unknownFields(v, ['lists']) };
}

/** 간직한 목록들, 새것부터 */
export function keptLists(): KeptList[] {
  if (prefGet(ROOMS_KEY) === null) return [];
  return shelf()
    .all.map(readList)
    .filter((l): l is KeptList => l !== null)
    .sort((a, b) => b.time - a.time);
}

const idOf = (v: unknown): string => (isObj(v) ? text(v.id) : '');
const timeOf = (v: unknown): number => (isObj(v) && isNum(v.time) ? v.time : 0);
const write = (all: readonly unknown[], rest: Raw): boolean => prefSet(ROOMS_KEY, all.length || Object.keys(rest).length ? withUnknown(rest, { lists: all }) : null);

/**
 * 목록 하나를 간직한다. had = 이 탭이 마지막으로 읽거나 쓴 줄들의 uid: 그 뒤에 다른 탭이 더한 줄은 남긴다.
 * 적은 기록을 돌려준다. kept가 false면 저장소가 막혔거나 가득 차 이 창만 기억한다
 */
export function putList(l: KeptList, had: ReadonlySet<string>): { list: KeptList; kept: boolean } {
  const { all, rest } = shelf();
  const i = all.findIndex((v) => idOf(v) === l.id);
  const mine = new Set(l.rooms.map((r) => r.uid));
  const added = (readList(all[i])?.rooms ?? []).filter((r) => !had.has(r.uid) && !mine.has(r.uid));
  const list = added.length ? { ...l, rooms: [...l.rooms, ...added] } : l;
  const packed = packList(list);
  const next = i < 0 ? [...all, packed] : all.map((v, k) => (k === i ? packed : v));
  const size = new Map(next.map((v) => [v, JSON.stringify(v).length]));
  let sum = [...size.values()].reduce((s, v) => s + v, 0);
  const out = new Set<unknown>();
  for (const v of next.filter((v) => v !== packed).sort((a, b) => timeOf(a) - timeOf(b))) {
    if (sum <= KEEP_LIMIT) break;
    out.add(v);
    sum -= size.get(v)!;
  }
  return { list, kept: write(out.size ? next.filter((v) => !out.has(v)) : next, rest) };
}

export function dropList(id: string): void {
  const { all, rest } = shelf();
  write(all.filter((v) => idOf(v) !== id), rest);
}

// ---------------------------------------------------------------------------
// 파일 이름
// ---------------------------------------------------------------------------

const plain = (s: string): string => s.normalize('NFKC').trim().toLowerCase();
export const sameFile = (a: string, b: string): boolean => plain(a) === plain(b);

const digits = (t: string | undefined, low: number, high: number): boolean => !!t && /^\d{1,4}$/.test(t) && +t >= low && +t <= high;
/** 파일 이름에서 확장자, 판 번호(v2 · r3 · rev 4 · ver1.2), 날짜(20261224 · 261224 · 2026-12-24), 사본 표시((2) · 복사본 · 최종 · 수정)를 뺀 것. 남는 것이 없으면 빈 글 */
export function stem(name: string): string {
  const words =
    plain(name)
      .replace(/\.(dwg|dxf|dxb|dwt)$/, '')
      .replace(/\s*\(\d+\)$/, '')
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const mark = /^(v|r|rev|ver)(\d+)?$/.exec(w);
    if (mark && (mark[2] || /^(\d+|[a-z])$/.test(words[i + 1] ?? ''))) {
      if (!mark[2]) i++;
      // ver1.2의 뒷자리
      while (/^\d{1,2}$/.test(words[i + 1] ?? '')) i++;
    } else if (/^(최종|수정|복사본|사본|final|copy)\d*$/.test(w)) continue;
    else if (/^(\d\d)?\d{6}$/.test(w) && digits(w.slice(-4, -2), 1, 12) && digits(w.slice(-2), 1, 31)) continue;
    else if (/^(\d\d)?\d\d$/.test(w) && digits(words[i + 1], 1, 12) && digits(words[i + 2], 1, 31)) i += 2;
    else out.push(w);
  }
  return out.join(' ');
}
/** 이름이 같거나, 판 번호 · 날짜 · 사본 표시만 다르다 */
export const kinFile = (a: string, b: string): boolean => sameFile(a, b) || (!!stem(a) && stem(a) === stem(b));
