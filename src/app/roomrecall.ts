/**
 * 간직한 방 목록(roomkeep.ts)을 지금 도면에서 다시 찾아 재는 길(779차). AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 *
 * 대어 볼 목록: 이름이 같거나 비슷한 파일의 것과 도면의 지문($FINGERPRINTGUID)이 같은 것만 본다. 둘 다 다르면 저절로 찾지 않고, 사용자가 「앞 목록 가져오기」로 고른다.
 * 어느 목록을 쓸지: 파일 이름(판 번호 · 날짜 · 사본 표시만 다른 것도)과 도면의 내용(목록의 방 절반 이상이 이름이나 모양 그대로 제자리에 있음)이 모두 맞으면
 * 바로 쓴다. 이름이 똑같으면 이 도면의 기록이고, 아니면 앞 판이다. 하나만 맞으면 까닭을 적어 묻는다. 도면의 지문만 같고 내용이 다르면(한 템플릿에서 나온 도면) 묻지 않는다.
 *
 * 어디에서 잴지: 제자리에서 맞지 않으면 도면이 옮겨졌거나 단위가 바뀐 것인지 본다. 이름 글들이 함께 옮겨진 만큼과 도면 범위의 구석을 맞춘 만큼을 후보로 삼아
 * 표본의 방을 재어 보고 가장 많이 맞는 것을 고른다. 도면 전체가 함께 옮겨진 것이 아니거나 같은 모양의 평면이 여럿이면 묻는다.
 * 그렇게도 맞지 않으면 도면이 돌아간 것인지 본다(roomturn.ts — 781차). 돌아간 듯한데 어느 각인지 알 수 없으면 따라가지 않고 그렇다고 말한다.
 * 한 움직임으로 방의 절반이 설명되지 않으면 평면이 저마다 움직였는지 본다(roomparts.ts — 782차). 한 자리에서 견준 뒤에도 그 자리에 없는 방들이 모여 있으면 다시 본다
 */
import { INSUNITS_NAMES } from '../core/units';
import { expandBudget } from '../core/limits';
import { MODEL_SPACE, tableKey } from '../core/model';
import type { Box } from '../edit/geom/math';
import type { DocState } from './docstate';
import { uiText } from './i18n-text';
import type { Measured, Room, RoomList, Rooms } from './roomcmd';
import { type KeptList, type KeptRoom, type Past, STAY, type Shift, keptLists, kinFile, markOf, sameFile, sliced } from './roomkeep';
import { type Field, Ground, type Group, groupsOf, loneOf, mirroredOf, partsOf, sameName } from './roomparts';
import { type NowRoom, facing, judge, nameKey, overlap, planOf, sameShape, sameSize, shapeOf, shiftBox, shiftPt } from './roompast';
import { SHEET_WORDS, deepPoints, pickName, twinsOf, unitsOf, within } from './rooms';
import { type Settled, isNoFinish, scaled, scaledFinish } from './roomfinish';
import { type RoomRule, isPlain, plainRule, ruleKey, scopeOf } from './roomrule';
import { type PlacedText, textsIn } from './roomtext';
import { type Seen, type Turned, findTurn, spread } from './roomturn';
import type { Picker } from './pick';
import { PlacedLong, lookPieces } from './snap-app';
import type { Pt } from './view';

/** 묻는 까닭: 이름만 맞음, 내용만 맞음, 도면의 일부만 옮겨짐, 같은 평면이 여럿 */
export type Why = 'name' | 'mark' | 'part' | 'twin';
export interface Offer {
  rec: KeptList;
  /** 간직한 자리에서 지금 도면의 자리로 */
  to: Shift;
  space: string;
  /** 이 도면의 기록인지. 아니면 앞 판이나 다른 도면의 것 */
  own: boolean;
  why: Why | null;
  /** 돌아가거나 뒤집힌 판으로 보이지만 따라가지 않은 까닭 */
  lost?: Lost;
  /** 평면이 저마다 움직였으면 함께 움직인 방들의 묶음. 첫 묶음의 옮김이 to다 */
  groups?: readonly Group[];
}
export type Lost = 'vague' | 'flip';
interface Trial {
  to: Shift;
  space: string;
  /** 이름이나 모양 그대로 제자리에 있는 방의 비율 */
  found: number;
  /** 옮긴 만큼이 확실하지 않은 까닭 */
  doubt: 'part' | 'twin' | null;
  /** 제자리에서 모두 그대로다 */
  all?: true;
  lost?: Lost;
  groups?: readonly Group[];
}

/** 견주어 볼 방의 수 */
const SAMPLE = 16;
/** 그 가운데 먼저 보아 하나도 맞지 않으면 그만둘 수 */
const PROBE = 5;
/** 이름은 다르고 지문만 같은 목록 가운데 옮긴 자리까지 볼 수: 한 템플릿에서 나온 도면은 지문이 모두 같다 */
const TRIES = 4;
const nowOf = (m: Measured): Omit<NowRoom, 'drawn'> => shapeOf(m.region, m.cover, m.turned);
const mmOf = (code: number): number | null => INSUNITS_NAMES[code]?.mm ?? null;
const nearTo = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b));

/** 간직한 방들의 크기(size)에 견주어 같은 옮김인지 */
const sameShift = (a: Shift, b: Shift, size: number): boolean => nearTo(a.s, b.s) && Math.hypot(a.x - b.x, a.y - b.y) <= 1e-7 * size * a.s;
const sizeOf = (b: Box): number => Math.max(b.maxX - b.minX, b.maxY - b.minY);

/** 간직한 목록의 공간이 이 도면에서는 어느 것인지. 배치는 이름으로 찾는다. 없으면 null */
export function spaceOf(st: DocState, rec: KeptList): string | null {
  if (rec.space === MODEL_SPACE) return MODEL_SPACE;
  const l = st.doc.layouts.find((x) => x.name === rec.layout && tableKey(x.blockName) !== MODEL_SPACE);
  return l ? tableKey(l.blockName) : null;
}
const vpOf = (st: DocState, vp: Room['vp']): Room['vp'] => (vp && st.doc.blocks.get(tableKey(vp.layout))?.entities.some((e) => e.type === 'VIEWPORT' && e.handle === vp.handle) ? vp : null);
/** 단위가 그대로면 고른 단위도 이어 쓴다 */
const unitFor = (st: DocState, rec: KeptList): number | null => (rec.ins === st.units.insunits ? rec.unit : null);
const ruleFor = (rec: KeptList, t: Shift): KeptList['rule'] => ({ ...rec.rule, gap: Number((rec.rule.gap * t.s).toPrecision(9)) });

/** 그 자리에 같은 이름의 글이 있는지. 간직한 줄에 이름 글이 없으면 null */
function nameThere(st: DocState, picker: Picker, k: KeptRoom, t: Shift): boolean | null {
  if (!k.text || !k.drawn) return null;
  const c = shiftPt(t, k.text.c);
  const h = k.text.h * t.s;
  const want = nameKey(k.drawn);
  return textsIn(st.doc, picker, { minX: c.x - h, minY: c.y - h, maxX: c.x + h, maxY: c.y + h }).some((x) => Math.hypot(x.c.x - c.x, x.c.y - c.y) <= h && nameKey(pickName([x], x.c)?.text ?? '') === want);
}

/** 도면 범위의 구석이 가로 · 세로 하나씩은 맞는지: 도면 전체가 함께 옮겨졌다 */
function wholeMoved(t: Shift, was: Box | null, now: Box | null): boolean {
  if (!was || !now) return false;
  const b = shiftBox(t, was);
  const slack = 1e-3 * sizeOf(now);
  const near = (...d: number[]): boolean => d.some((v) => Math.abs(v) <= slack);
  return near(b.minX - now.minX, b.maxX - now.maxX) && near(b.minY - now.minY, b.maxY - now.maxY);
}

/** 도면에 적힌 이름 글의 자리들. 한 번 찾는 동안 여러 목록이 함께 쓴다(공간마다 하나) */
type Names = Map<string, PlacedText[]>;
function namesOf(st: DocState, picker: Picker, now: Box): Names {
  const out: Names = new Map();
  for (const x of textsIn(st.doc, picker, now)) {
    const key = nameKey(pickName([x], x.c)?.text ?? '');
    const at = out.get(key);
    if (at) at.push(x);
    else out.set(key, [x]);
  }
  return out;
}

/**
 * 기울어 놓인 벽의 좌표를 어느 눈금으로 반올림해 적었는지: 기운 선과 폴리선의 좌표 열에 아홉이 배수인 가장 거친 눈금(1 ~ 0.000001). 끝까지 적었으면 0.
 * 가로 · 세로로 놓인 것은 보지 않는다: 치수가 정수인 다른 층이 많으면 1 mm까지 비켜도 같다고 하게 된다
 */
function grainOf(st: DocState, handles: readonly string[]): number {
  const all: number[] = [];
  const add = (a: number, b: number, c: number, d: number): void => {
    if (Math.min(Math.abs(c - a), Math.abs(d - b)) > 1e-6 * Math.hypot(c - a, d - b)) all.push(a, b, c, d);
  };
  for (const h of handles) {
    const e = st.doc.entityIndex.get(h);
    if (e?.type === 'LINE') add(e.start.x, e.start.y, e.end.x, e.end.y);
    else if (e?.type === 'LWPOLYLINE') for (let i = 0; i + 4 < Math.min(e.verts.length, 30); i += 3) add(e.verts[i]!, e.verts[i + 1]!, e.verts[i + 3]!, e.verts[i + 4]!);
  }
  const some = spread(all, 2000);
  if (!some.length) return 0;
  for (let d = 0; d < 7; d++) if (some.filter((v) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-4).length >= 0.9 * some.length) return 10 ** -d;
  return 0;
}

/** 이 도면에서 방을 찾아볼 때 함께 쓰는 것들. 여러 목록이 나눠 쓴다 */
interface Around {
  names: Map<string, Names>;
  grounds: Map<string, Ground>;
  grains: Map<string, number>;
}
const around = (): Around => ({ names: new Map(), grounds: new Map(), grains: new Map() });
function once<T>(memo: Map<string, T>, key: string, make: () => T): T {
  if (!memo.has(key)) memo.set(key, make());
  return memo.get(key)!;
}

/** 지금 도면에서 앞 목록의 방을 찾아보는 길. rule = 앞 도면에서 고른 것을 그만큼 옮긴 것, isles = 안쪽 도형을 빼는지 */
function fieldOf(rooms: Rooms, l: RoomList, space: string, base: Picker, ins: number, unit: number | null, isles: boolean, rule: (t: Shift) => RoomRule, memo: Around, pause: Field['pause']): Field {
  const { st } = l;
  const now = st.scenes.get(space)?.bounds ?? null;
  const [a, b] = [mmOf(ins), mmOf(st.units.insunits)];
  const pickerOf = (k: KeptRoom): Picker => rooms.picker(st, space, vpOf(st, k.vp)) ?? base;
  const handles = (): string[] => (now ? base.touching([[now.minX, now.minY, now.maxX, now.maxY]]) : []);
  return {
    pause,
    get names() {
      return once(memo.names, space, () => (now ? namesOf(st, base, now) : new Map()));
    },
    scales: [...new Set([1, a !== null && b !== null ? a / b : 1])],
    // 적어도 0.01 mm까지는 비켜도 된다: 앞 도면이 기울고 반올림해 적은 것일 수도 있다
    e: Math.max(b ? 0.01 / b : 0, once(memo.grains, space, () => grainOf(st, spread(handles(), 4000)))),
    look: (k, p, t) => {
      const picker = pickerOf(k);
      const m = rooms.look({ st, rule: rule(t), unit }, picker)(p, shiftBox(t, k.box));
      return typeof m === 'string' ? null : ({ ...nowOf(m), drawn: rooms.nameIn(l, m, picker, k.isle ?? isles, p)?.text ?? '', inside: m.inside } satisfies Seen);
    },
    walls: async ([least, most], off) => {
      if (!now) return [];
      const out: { p: Pt; u: Pt }[] = [];
      const c = { x: (now.minX + now.maxX) / 2, y: (now.minY + now.maxY) / 2 };
      const look = { at: [c], reach: sizeOf(now) / 2 };
      const budget = expandBudget(st.doc.entityIndex.size);
      const long = new PlacedLong();
      const { walls } = scopeOf(rule(STAY), unitsOf(st.units, unit, false).mm);
      for (const h of handles()) {
        await pause();
        const e = base.entity(h);
        if (!e) continue;
        for (const { pc } of lookPieces(st.doc, base, e, look, [now.minX, now.minY, now.maxX, now.maxY], budget, long, walls).items) {
          if (pc.k !== 'line' || pc.inf0 || pc.inf1) continue;
          const [x, y] = [pc.b.x - pc.a.x, pc.b.y - pc.a.y];
          const d = Math.hypot(x, y);
          if (d >= least && d <= most) out.push({ p: { x: (pc.a.x + pc.b.x) / 2, y: (pc.a.y + pc.b.y) / 2 }, u: { x: (-y / d) * off, y: (x / d) * off } });
        }
      }
      // 도면에 적힌 차례로 보면 한 방의 벽이 이어지므로 곳곳에서 고른다(황금비 걸음)
      return out
        .map((q, i) => ({ q, at: (i * 0.6180339887498949) % 1 }))
        .sort((p, q) => p.at - q.at)
        .flatMap(({ q: { p, u } }) => [{ x: p.x + u.x, y: p.y + u.y }, { x: p.x - u.x, y: p.y - u.y }]);
    },
  };
}
const groundOf = (memo: Around, space: string, rule: RoomRule, unit: number | null): Ground => once(memo.grounds, [space, ruleKey(rule), unit ?? ''].join(' '), () => new Ground());

/** 옮긴 만큼의 후보: 단위의 비, 범위의 구석, 함께 옮겨진 이름 글들 */
function shifts(st: DocState, rec: KeptList, now: Box | null, names: () => Names): Shift[] {
  const out: Shift[] = [STAY];
  const size = sizeOf(planOf(rec.rooms));
  const add = (t: Shift): void => {
    if (t.s > 0 && [t.s, t.x, t.y].every(Number.isFinite) && !out.some((o) => sameShift(o, t, size))) out.push(t);
  };
  const [a, b] = [mmOf(rec.ins), mmOf(st.units.insunits)];
  const unit = a !== null && b !== null ? a / b : 1;
  if (!nearTo(unit, 1)) add({ s: unit, x: 0, y: 0 });
  const was = rec.bounds;
  if (was && now) {
    const [w, h] = [(now.maxX - now.minX) / (was.maxX - was.minX), (now.maxY - now.minY) / (was.maxY - was.minY)];
    for (const s of new Set([1, unit, ...(Math.abs(w - h) <= 1e-4 * w ? [w] : [])]))
      for (const [p, q] of [['minX', 'minY'], ['maxX', 'maxY'], ['minX', 'maxY'], ['maxX', 'minY']] as const) add({ s, x: now[p] - s * was[p], y: now[q] - s * was[q] });
  }
  // 이름 글: 같은 이름끼리 짝지어 옮겨진 만큼을 세고, 많이 모인 것을 고른다
  const rows = rec.rooms.filter((k) => k.text && k.drawn);
  if (!rows.length || !now) return out;
  const places = names();
  const rare = rows.map((k) => ({ k, at: places.get(nameKey(k.drawn)) ?? [] })).filter((q) => q.at.length).sort((p, q) => p.at.length - q.at.length);
  const bins = new Map<string, Shift[]>();
  for (const { k, at } of rare.slice(0, 60))
    for (const q of at.slice(0, 100)) {
      const ratio = q.h / k.text!.h;
      for (const s of new Set([1, unit, nearTo(ratio, 1) ? 1 : nearTo(ratio, unit) ? unit : ratio])) {
        const t = { s, x: q.c.x - s * k.text!.c.x, y: q.c.y - s * k.text!.c.y };
        const cell = 2 * k.text!.h * s;
        const key = `${s.toPrecision(6)} ${Math.floor(t.x / cell)} ${Math.floor(t.y / cell)}`;
        const bin = bins.get(key);
        if (bin) bin.push(t);
        else bins.set(key, [t]);
      }
    }
  const mid = (v: number[]): number => v.sort((p, q) => p - q)[Math.floor(v.length / 2)]!;
  for (const bin of [...bins.values()].sort((p, q) => q.length - p.length).slice(0, 5)) add({ s: bin[0]!.s, x: mid(bin.map((t) => t.x)), y: mid(bin.map((t) => t.y)) });
  return out;
}

/**
 * 대어 본 목록이 이 도면의 기록인지: 쓰면 그 기록 위에 적는다. 이름만 같은 목록, 지문이 다르고 달라진 방이 있는 목록은
 * 다른 도면의 것일 수 있어(현장마다 「평면도.dwg」, 같은 평형) 그대로 두고 새로 적는다
 */
export function ownList(st: DocState, rec: KeptList, q: Trial): boolean {
  const mark = markOf(st);
  return q.found >= 0.5 && sameFile(rec.name, st.saveName) && (!!q.all || !mark || !rec.mark || rec.mark === mark);
}

/** 한 자리에 대어 본 것 */
interface Rated {
  t: Shift;
  score: number;
  /** 이름이나 모양 그대로 있는 방의 비율 */
  found: number;
  /** 대어 본 방이 모두 이름도 모양도 그대로인지 */
  all: boolean;
  /** 모양 그대로인 방이 절반은 되는지 */
  kept: boolean;
  /** 모양과 이름이 모두 그대로인 방의 수 */
  both: number;
  /** 그 자리에 있는 것으로 보이는 방의 수: 모양이나 이름이 그대로거나 네모가 절반 넘게 겹친다 */
  here: number;
  /** 조금 비켜난 후보를 바로잡은 자리 */
  near: Shift | null;
}

/** 간직한 목록을 지금 도면에 대어 본다. 그 배치가 없거나 그리지 못했으면 null */
export const tryKept = async (rooms: Rooms, l: RoomList, rec: KeptList): Promise<Trial | null> => (await tryStay(rooms, l, rec))?.settle() ?? null;

/** 먼저 제자리에만 대어 본다. settle은 옮긴 자리까지 보고 어디에서 잴지 정한다 */
async function tryStay(rooms: Rooms, l: RoomList, rec: KeptList, memo = around()): Promise<{ rec: KeptList; space: string; stay: Rated; settle: () => Promise<Trial> } | null> {
  const { st } = l;
  const space = spaceOf(st, rec);
  // 그 배치가 없거나, 찾는 사이 도면을 닫았다
  if (!space || !st.scenes.size) return null;
  try {
    await rooms.app.ensureScene(st, space);
  } catch {
    // 도면을 닫았거나 그리지 못했다
    return null;
  }
  const base = rooms.picker(st, space, null);
  if (!base) return null;
  const now = st.scenes.get(space)?.bounds ?? null;
  // 먼저 볼 방들을 목록의 곳곳에서 고른다
  const first = spread(rec.rooms, PROBE);
  const some = [...first, ...spread(rec.rooms, SAMPLE).filter((k) => !first.includes(k))];
  const pause = sliced(() => {});
  const names = (): Names => once(memo.names, space, () => (now ? namesOf(st, base, now) : new Map()));
  const rate = async (t: Shift): Promise<Rated> => {
    let [score, found, shapes, both, here, all] = [0, 0, 0, 0, 0, true];
    let near: Shift | null = null;
    for (const [i, k] of some.entries()) {
      // 하나도 맞지 않는 자리는 끝까지 재지 않는다
      if (i >= PROBE && !score && !near) break;
      await pause();
      const picker = rooms.picker(st, space, vpOf(st, k.vp)) ?? base;
      const at = shiftBox(t, k.box);
      const m = rooms.look({ st, rule: ruleFor(rec, t), unit: unitFor(st, rec) }, picker)(shiftPt(t, k.seed), at);
      const shape = typeof m !== 'string' && k.ok && sameShape(k, nowOf(m), t);
      // 바깥벽이나 이름 글이 조금 옮겨져 후보가 조금 어긋났다: 같은 모양의 방에 맞춘다
      if (typeof m !== 'string' && k.ok && !shape && !near) {
        const to = { s: t.s, x: t.x + m.cover.minX - at.minX, y: t.y + m.cover.minY - at.minY };
        if (sameShape(k, nowOf(m), to)) near = to;
      }
      const named = nameThere(st, picker, k, t);
      // 꼭 맞는 모양 하나가 이름 셋보다 조금 무겁다: 이름 글은 벽을 따라 함께 옮겨 다닌다
      score += (shape ? 31 : 0) + (named ? 10 : 0);
      if (shape) shapes++;
      if (shape && named !== false) both++;
      if (shape || named || (typeof m !== 'string' && overlap(...facing(k.box, m, t)).union >= 0.5)) here++;
      if (named || (shape && named === null)) found++;
      if ((k.ok && !shape) || named === false) all = false;
    }
    return { t, score, found: found / some.length, all, kept: 2 * shapes >= some.filter((k) => k.ok).length, both, here, near };
  };
  const stay = await rate(STAY);
  const field = (): Field => fieldOf(rooms, l, space, base, rec.ins, unitFor(st, rec), rec.rule.isles, (t) => ruleFor(rec, t), memo, pause);
  const turn = (flat: number): Promise<Turned> => findTurn({ ...field(), rooms: rec.rooms, some, was: rec.bounds, now, flat });
  const split = async (): Promise<Split> => {
    const f = field();
    const ground = groundOf(memo, space, rec.rule, unitFor(st, rec));
    const ok = rec.rooms.filter((k) => k.ok);
    const [still, bent, left]: KeptRoom[][] = [[], [], []];
    // 먼저 본 방 가운데 제자리에 있는 것이 하나도 없으면 모든 방을 제자리에서 재어 보지 않는다
    for (const k of ok) {
      await pause();
      const m = stay.here ? ground.at(f.look, k, k.seed, STAY) : null;
      (m && sameShape(k, m, STAY) && sameName(k, m, f.names) ? still : m && bentAt(k, m, STAY, f.e) ? bent : left)!.push(k);
    }
    const lone = loneOf(left!, [...still!, ...bent!]);
    const { groups, vague } = await groupsOf(still!.length ? { ...f, scales: [1] } : f, ground, lone, [...left!.filter((k) => !lone.has(k)), ...bent!], still!, still!.map((k) => k.seed));
    const all = [...(still!.length ? [{ to: STAY, rooms: still! }] : []), ...groups].sort((a, b) => b.rooms.length - a.rooms.length);
    return { all, vague, found: all.reduce((n, g) => n + g.rooms.length, 0) / Math.max(1, ok.length) };
  };
  return { rec, space, stay, settle: () => settle(rec, space, now, stay, () => shifts(st, rec, now, names).slice(1), rate, turn, split) };
}

/** 그 자리에 있지만 벽이 바뀐 방인지. 크기가 그대로인데 비켜 있는 것은 옮겨진 것일 수 있다 */
const bentAt = (k: KeptRoom, m: NowRoom, t: Shift, e: number): boolean => judge(k, m, t, t.s, false) === 'changed' && !sameSize(k, m, t.s, e);

/** 저마다 움직인 묶음들(많은 것부터)과, 그 묶음에 든 방의 비율 */
interface Split {
  all: readonly Group[];
  vague: boolean;
  found: number;
}

/** 제자리와 옮긴 자리들 가운데 어디에서 잴지. 어느 자리에서도 방의 절반이 그대로가 아니면 돌아간 자리를 본다 */
async function settle(rec: KeptList, space: string, now: Box | null, stay: Rated, moves: () => Shift[], rate: (t: Shift) => Promise<Rated>, turn: (flat: number) => Promise<Turned>, split: () => Promise<Split>): Promise<Trial> {
  if (stay.all) return { to: STAY, space, found: stay.found, doubt: null, all: true };
  const seen = [stay];
  const flat = await settleFlat(rec, space, now, stay, moves, async (t) => {
    const r = await rate(t);
    seen.push(r);
    return r;
  });
  const held = seen.some((r) => r.kept && r.found >= 0.5);
  // 제자리에 있는 방이 있는데 다른 자리가 더 맞으면, 그 평면은 그대로이고 똑같은 옆 평면으로 옮겨 간 듯이 보인 것일 수 있다
  if (held && (!flat.doubt || !stay.both)) return flat;
  const got = held ? null : await turn(seen.reduce((m, r) => Math.max(m, r.both), 0));
  if (got && typeof got !== 'string') return { ...got, space, doubt: null };
  if (!got) {
    const { all, vague, found } = await split();
    const [first] = all;
    if (first && found >= 0.5 && (held ? all.length > 1 && found > flat.found : all.length > 1 || first.to !== STAY))
      // 하나뿐인 평면이 돌지 않고 옮겨지기만 했으면 같은 평면인 다른 층과 가릴 수 없어 묻는다
      return { to: first.to, space, found, doubt: all.length > 1 || first.to.r ? null : 'part', ...(all.length > 1 ? { groups: all } : {}) };
    return vague && !held ? { ...flat, lost: 'vague' } : flat;
  }
  return { ...flat, lost: got };
}

/** 돌리지 않은 자리들 가운데 */
async function settleFlat(rec: KeptList, space: string, now: Box | null, stay: Rated, moves: () => Shift[], rate: (t: Shift) => Promise<Rated>): Promise<Trial> {
  const tries = moves();
  const others = [];
  for (const t of tries) others.push(await rate(t));
  for (const { near } of [stay, ...others]) if (near && !tries.some((t) => sameShift(t, near, sizeOf(planOf(rec.rooms))))) (tries.push(near), others.push(await rate(near)));
  const top = others.reduce((m, r) => Math.max(m, r.score), stay.score);
  if (stay.score === top) return { to: STAY, space, found: stay.found, doubt: null };
  const all = [stay, ...others];
  const whole = all.filter((r) => wholeMoved(r.t, rec.bounds, now));
  // 도면의 범위와 방의 절반이 제자리에 있으면 벽 몇 줄이 옮겨진 것이다. 모든 방이 함께 옮겨졌을 때만 그쪽을 묻는다
  const home = whole.find((r) => r.t.x === 0 && r.t.y === 0 && r.found >= 0.5);
  if (home && !others.some((r) => r.all && r.score > home.score)) return { to: home.t, space, found: home.found, doubt: null };
  const best = others.filter((r) => r.score === top);
  // 도면 전체가 함께 옮겨졌거나 단위만 바꿔 원점을 가운데로 크기를 맞췄고 방의 절반이 모양 그대로면 확실하다. 바깥벽 하나와 이름 글만 옮겨도
  // 도면이 옮겨진 것처럼 보이므로, 범위에 맞는 다른 자리가 절반만큼이라도 맞으면 묻는다
  const pick = best.find((r) => whole.includes(r) || (r.t.x === 0 && r.t.y === 0)) ?? best[0]!;
  const sure = pick.kept && (whole.includes(pick) || (pick.t.x === 0 && pick.t.y === 0)) && !all.some((r) => r !== pick && (r.score === top || (whole.includes(r) && 2 * r.score > top)));
  return { to: pick.t, space, found: pick.found, doubt: sure ? null : best.length > 1 ? 'twin' : 'part' };
}

/**
 * 이 도면에 쓸 간직한 목록을 찾는다. 없으면 null.
 * 현장마다 「평면도.dwg」이면 이름이 같은 목록이 많다: 수로 자르지 않고, 제자리에서 맞는 것이 하나도 없을 때만 옮긴 자리를 본다
 */
export async function findKept(rooms: Rooms, l: RoomList): Promise<Offer | null> {
  const { st } = l;
  const lists = keptLists();
  const mark = markOf(st);
  const marked = (r: KeptList): boolean => mark !== '' && r.mark === mark;
  const exact = lists.filter((r) => sameFile(r.name, st.saveName));
  const full = lists.filter((r) => r.rooms.length);
  const same = full.filter((r) => exact.includes(r));
  const kin = full.filter((r) => !exact.includes(r) && kinFile(r.name, st.saveName));
  const rest = full.filter((r) => marked(r) && !same.includes(r) && !kin.includes(r));
  const memo = around();
  // 이 도면의 목록을 모두 지웠다: 앞 판의 것을 다시 꺼내지 않는다. 다만 이름이 같은 다른 도면에서 지운 것일 수도 있으니, 모두 그대로인 목록이 있으면 그것이 이 도면의 것이다
  const last = exact.find(marked) ?? exact[0];
  if (last && !last.rooms.length && (marked(last) || !mark || !last.mark)) {
    for (const rec of same.filter((r) => marked(r) === marked(last))) {
      const q = await tryStay(rooms, l, rec, memo);
      if (q?.stay.all && q.stay.found >= 0.5) return { rec, to: STAY, space: q.space, own: true, why: null };
    }
    return { rec: last, to: STAY, space: l.space, own: true, why: null };
  }
  const doubts: Offer[] = [];
  type Try = NonNullable<Awaited<ReturnType<typeof tryStay>>>;
  /** 옮긴 자리까지 보고, 바로 쓸 것이면 돌려준다. 아니면 물을 것으로 적어 둔다 */
  const weigh = async ({ rec, settle }: Try, near: boolean): Promise<Offer | null> => {
    const q = await settle();
    const hit = q.found >= 0.5;
    const offer = { rec, to: q.to, space: q.space, own: ownList(st, rec, q), ...(q.lost ? { lost: q.lost } : {}), ...(q.groups ? { groups: q.groups } : {}) };
    if (hit && near && !q.doubt) return { ...offer, why: null };
    if (hit || near) doubts.push({ ...offer, why: !hit ? 'name' : near ? q.doubt : 'mark' });
    return null;
  };
  for (const group of [same, kin, rest]) {
    const near = group !== rest;
    const later: Try[] = [];
    // 지문이 같은 것부터
    for (const part of [group.filter(marked), group.filter((r) => !marked(r))]) {
      const hits: Try[] = [];
      for (const rec of part) {
        const q = await tryStay(rooms, l, rec, memo);
        if (!q) continue;
        const hit = q.stay.found >= 0.5;
        (hit ? hits : later).push(q);
        if (hit && q.stay.all) break;
      }
      // 같은 평형의 현장들처럼 여럿이 맞으면 모두 그대로인 것, 많이 맞는 것부터
      hits.sort((a, b) => Number(b.stay.all) - Number(a.stay.all) || b.stay.found - a.stay.found || b.stay.score - a.stay.score);
      for (const q of hits) {
        const sure = await weigh(q, near);
        if (sure) return sure;
      }
    }
    for (const q of near ? later : later.slice(0, TRIES)) {
      const sure = await weigh(q, near);
      if (sure) return sure;
    }
  }
  const rank: Record<Why, number> = { part: 0, twin: 0, mark: 1, name: 2 };
  return doubts.sort((a, b) => rank[a.why!] - rank[b.why!])[0] ?? null;
}

/** 간직한 목록의 방들을 지금 도면으로 다시 잰다. 제자리에서 모두 같으면 true */
/** 사용자가 정한 자리들을 지금 도면의 자리로. 그 자리가 달라졌으면 재면서 버린다(roomfinish.ts의 settle) */
const carried = ({ said }: KeptRoom, t: Shift): Settled[] => said.map((q) => ({ ...q, a: shiftPt(t, q.a), b: shiftPt(t, q.b) }));

export async function bring(rooms: Rooms, l: RoomList, { rec, to, space, own, lost, groups }: Offer): Promise<boolean> {
  const { st } = l;
  /** 묻는 동안 누른 방 */
  const mine = l.space === space ? l.rooms : [];
  l.space = space;
  l.unit ??= unitFor(st, rec);
  // 벽 끝을 막을지 고를 수 없던 때의 목록은 지금의 처음 값으로 잰다. 그래서 달라진 방은 그렇다고 적는다(roompast.ts)
  if (isPlain(l.rule)) l.rule = { ...ruleFor(rec, to), ...(rec.rule.ends === 'old' ? { ends: plainRule().ends } : {}) };
  // 넣은 높이는 판이 바뀌어도 따라간다. 도면의 크기가 바뀌었으면 그만큼
  if (isNoFinish(l.finish)) l.finish = scaledFinish(rec.finish, to.s);
  const { name, time, ins, unit, rule } = rec;
  const past: Past = (l.past = { name, time, ins, unit, rule, rooms: rec.rooms, to, ...(lost ? { lost } : {}) });
  let ways = new Map(rec.rooms.map((k) => [k, to]));
  if (groups) ways = follow(past, groups);
  if (own) l.kept = rec;
  l.sel = l.cleared = null;
  l.notes = new Map();
  const { table } = rec;
  if (table && !l.table) {
    l.table = { handle: table.handle, pyeong: table.pyeong, word: (ko) => table.words[SHEET_WORDS.indexOf(ko)] || uiText(ko) };
    if (!rooms.ownTable(l)) l.table = null;
  }
  // 재는 사이 줄을 지우거나 이름을 고칠 수 있다: 줄과 앞 값의 짝은 이 배열로 지킨다
  const s2 = to.s * to.s;
  const rows = rec.rooms.map((k) => {
    const r = rooms.blank(k.uid, shiftPt(ways.get(k)!, k.seed), shiftBox(ways.get(k)!, k.box));
    const out = k.isle ?? l.rule.isles;
    Object.assign(r, { name: k.name, typed: k.typed, isle: k.isle, vp: vpOf(st, k.vp), drawn: k.drawn, out, raw: k.raw * s2, isles: { n: k.isles.n, a: k.isles.a * s2 }, full: k.full * to.s, rim: k.rim * to.s, tall: scaled(k.tall, to.s), said: carried(k, ways.get(k)!) });
    [r.a, r.per] = out ? [r.raw, r.full] : [r.raw + r.isles.a, r.rim];
    const e = k.note && st.doc.entityIndex.get(k.note.handle);
    if (e?.type === 'MTEXT' && (e as { text?: string }).text === k.note!.text) l.notes.set(r.id, { handle: e.handle, named: k.note!.named });
    return r;
  });
  l.rooms = rows;
  // 다 재기 전에 누른 방은 기다린다. 재는 사이 도면이 바뀌면 이 열쇠가 묵어 처음부터 다시 잰다
  l.key = '';
  const key = rooms.keyOf(l);
  const pause = sliced(() => rooms.panel.render(l, true));
  rooms.panel.render(l, true);
  const hits: Hit[] = [];
  for (const [i, r] of rows.entries()) {
    await pause();
    // 그 사이 모두 지웠거나 장면을 버렸다
    if (l.past !== past || !st.scenes.get(space)) return false;
    hits.push(locate(rooms, l, r, rec.rooms[i]!, ways.get(rec.rooms[i]!)!));
  }
  // 견준 자리에 없는 방들이 모여 있으면 그 평면만 따로 움직였는지 본다
  const apart = lost ? null : await strays(rooms, l, past, rec, ways, hits, groups ?? [], pause);
  if (l.past !== past || !st.scenes.get(space)) return false;
  if (apart) {
    const next = follow(past, apart);
    for (const [i, k] of rec.rooms.entries()) {
      const t = next.get(k)!;
      if (t === ways.get(k)) continue;
      await pause();
      if (l.past !== past || !st.scenes.get(space)) return false;
      const box = shiftBox(t, k.box);
      Object.assign(rows[i]!, { seed: shiftPt(t, k.seed), box, cover: box, said: carried(k, t) });
      hits[i] = locate(rooms, l, rows[i]!, k, t);
    }
    ways = next;
  }
  // 한 층만 거울로 뒤집힌 판: 따라가지 않지만 몇 번 방이 그런지 말한다(통째로 뒤집힌 판은 lost가 말한다)
  if (!lost) {
    const mirror = await flips(rooms, l, rec, to.s, ways, hits, pause);
    if (l.past !== past || !st.scenes.get(space)) return false;
    if (mirror.length) past.mirror = mirror.map((k) => k.uid);
  }
  // 점들의 절반이 열린 자리에 있는 줄이 다른 줄의 방에 닿았으면 벽이 옮겨져 옆방에 걸친 것이다. 제 방은 닫히지 않았다
  const order = [...hits.filter((q) => q.best && !q.half), ...hits.filter((q) => q.best && q.half)];
  twinsOf(order.map(({ best }) => ({ a: best!.m.region.a, box: best!.m.box }))).forEach((t, i) => {
    if (t >= 0 && order[i]!.half) order[i]!.best = null;
  });
  for (const [i, r] of rows.entries()) fill(rooms, l, r, rec.rooms[i]!, ways.get(rec.rooms[i]!)!, hits[i]!);
  rooms.pair(l);
  const steady = to === STAY && !past.parts && rooms.steady(l);
  l.sames = steady ? { name, time } : null;
  if (own && steady) {
    l.past = rec.past;
    const sure = new Set(rec.rooms.filter((k) => k.sure).map((k) => k.uid));
    for (const r of l.rooms) r.sure = sure.has(r.uid);
  }
  const more = mine.filter((r) => !l.rooms.some((o) => o.state === 'ok' && o.inside(r.seed)));
  l.rooms.push(...more);
  l.key = more.length ? '' : key;
  return steady;
}

/** 묶음마다 다르게 따라가게 앞 목록에 적고, 방마다의 옮김을 돌려준다 */
function follow(past: Past, groups: readonly Group[]): Map<KeptRoom, Shift> {
  const of = partsOf(past.rooms, groups);
  const parts = groups.flatMap((g) => {
    const uids = g.to === past.to ? [] : past.rooms.filter((k) => of.get(k) === g).map((k) => k.uid);
    return uids.length ? [{ to: g.to, uids }] : [];
  });
  if (parts.length) past.parts = parts;
  return new Map(past.rooms.map((k) => [k, of.get(k)!.to]));
}

/** 견준 자리에 없는 방들 가운데 함께 움직인 묶음을 더 찾는다. 모두 제자리에 있거나 찾지 못하면 null */
async function strays(rooms: Rooms, l: RoomList, past: Past, rec: KeptList, ways: ReadonlyMap<KeptRoom, Shift>, hits: readonly Hit[], groups: readonly Group[], pause: () => Promise<unknown>): Promise<Group[] | null> {
  const { st, space } = l;
  const base = rooms.picker(st, space, null);
  if (!base) return null;
  let field: Field | null = null;
  const all = around();
  const ask = (): Field => (field ??= fieldOf(rooms, l, space, base, rec.ins, l.unit, l.rule.isles, () => l.rule, all, pause));
  const [stays, bent, left]: KeptRoom[][] = [[], [], []];
  const taken: Pt[] = [];
  for (const [i, k] of rec.rooms.entries()) {
    if (!k.ok) continue;
    const { best } = hits[i]!;
    const t = ways.get(k)!;
    const m = best && { ...nowOf(best.m), drawn: best.drawn };
    if (m && sameShape(k, m, t)) (stays!.push(k), taken.push(best.p));
    else (m && bentAt(k, m, t, ask().e) ? bent : left)!.push(k);
  }
  const lone = loneOf(left!, [...stays!, ...bent!]);
  if (lone.size < 2) return null;
  const more = await groupsOf({ ...ask(), scales: [past.to.s] }, new Ground(), lone, [...left!.filter((k) => !lone.has(k)), ...bent!], stays!, taken);
  if (!more.groups.length) return null;
  const moved = new Set(more.groups.flatMap((g) => g.rooms));
  const old = groups.length ? groups : [{ to: past.to, rooms: [] }];
  // 제자리에 있거나 벽이 바뀐 방은 견주던 자리에 둔다
  const here = [...stays!, ...bent!].filter((k) => !moved.has(k));
  return [...old.map((g) => ({ to: g.to, rooms: here.filter((k) => ways.get(k) === g.to) })), ...more.groups];
}

/** 견준 자리에 없는 방들 가운데 평면째로 거울에 비친 듯한 방들 */
async function flips(rooms: Rooms, l: RoomList, rec: KeptList, s: number, ways: ReadonlyMap<KeptRoom, Shift>, hits: readonly Hit[], pause: () => Promise<unknown>): Promise<KeptRoom[]> {
  const base = rooms.picker(l.st, l.space, null);
  if (!base) return [];
  const [stays, left, taken]: [KeptRoom[], KeptRoom[], Pt[]] = [[], [], []];
  // 제자리에서 벽만 바뀐 방은 뒤집힌 평면의 방일 수도 있다(가운데 복도). 그런 방뿐이면 찾아보지 않는다
  let gone = 0;
  for (const [i, k] of rec.rooms.entries()) {
    if (!k.ok) continue;
    const { best } = hits[i]!;
    const [m, t] = [best && { ...nowOf(best.m), drawn: best.drawn }, ways.get(k)!];
    if (m && sameShape(k, m, t)) (stays.push(k), taken.push(best!.p));
    else {
      left.push(k);
      if (!m || !bentAt(k, m, t, t.e ?? 0)) gone++;
    }
  }
  if (gone < 3) return [];
  const field = fieldOf(rooms, l, l.space, base, rec.ins, l.unit, l.rule.isles, () => l.rule, around(), pause);
  return mirroredOf({ ...field, scales: [s] }, left, stays, taken);
}

interface Spot {
  m: Measured;
  p: Pt;
  drawn: string;
  score: number;
  weak: boolean;
}
interface Hit {
  best: Spot | null;
  /** 닫히지 않은 점의 까닭 */
  bad: ('open' | 'cut')[];
  /** 점들의 절반이 닫히지 않은 자리에 있는지 */
  half: boolean;
  spots: Pt[];
}

const nameAt = (rooms: Rooms, l: RoomList, r: Room, picker: Picker, m: Measured, p: Pt): string => nameKey(rooms.nameIn(l, m, picker, r.isle ?? l.rule.isles, p)?.text ?? '');

/** 간직한 방 하나를 찾는다: 누른 자리, 이름 글의 자리, 방 안에 흩어진 점들 가운데 이름과 모양이 가장 맞는 자리 */
function locate(rooms: Rooms, l: RoomList, r: Room, was: KeptRoom, t: Shift): Hit {
  const at = shiftBox(t, was.box);
  const spots = [r.seed, ...(was.text ? [shiftPt(t, was.text.c)] : []), ...was.spots.map((p) => shiftPt(t, p))];
  const bad: Hit['bad'] = [];
  const picker = rooms.picker(l.st, l.space, r.vp);
  if (!picker) return { best: null, bad, half: true, spots };
  const look = rooms.look(l, picker, true);
  const want = nameKey(was.drawn);
  const seen: Spot[] = [];
  for (const p of spots) {
    if (seen.some((q) => q.m.inside(p))) continue;
    const m = look(p, at);
    if (typeof m === 'string') {
      bad.push(m);
      continue;
    }
    const drawn = nameAt(rooms, l, r, picker, m, p);
    const [shape, { union, small }] = [sameShape(was, nowOf(m), t), overlap(...facing(was.box, m, t))];
    const named = want !== '' && drawn === want;
    // 이름은 앞 방의 자리와 절반 넘게 겹칠 때 가장 무겁다: 「객실」이 이어진 곳에서는 벽이 옮겨져 걸친 옆방의 이름도 같다
    const near = small > 0.5;
    // 가구 안의 점 하나보다 나머지 점들이 든 자리가 그 방이다
    const score = (shape ? 2 : 0) + (named ? (near ? 1.5 : 0.5) : 0) + union + spots.filter((q) => m.inside(q)).length / (2 * spots.length);
    seen.push({ m, p, drawn, score, weak: !shape && union < 0.3 && !(named && near) });
    if (shape && (drawn === want || !want)) break;
  }
  const best = seen.reduce<Spot | null>((m, q) => (!m || q.score > m.score ? q : m), null);
  const half = bad.length * 2 >= spots.length;
  // 닫힌 것이 가구나 옆방뿐이면 그 방은 닫히지 않은 것이다. 앞 방의 자리 안에 있고 이름이 맞으면 나뉘고 남은 쪽이다.
  // 큰 가구는 점을 절반 넘게 덮기도 한다: 앞 방보다 작은 자리면 열린 점 하나로도 가구다
  const small = !!best && best.m.region.a < was.raw * t.s * t.s;
  return { best: best?.weak && (half || (small && bad.length)) ? null : best, bad, half, spots };
}

/** 찾은 자리로 줄을 채운다 */
function fill(rooms: Rooms, l: RoomList, r: Room, was: KeptRoom, t: Shift, { best, bad, spots }: Hit): void {
  const picker = rooms.picker(l.st, l.space, r.vp);
  if (!picker) return;
  if (!best) {
    r.state = bad[0] ?? 'open';
    return;
  }
  const { m, p, drawn } = best;
  // 이름이 여럿인 방이면 이름이 바뀌지 않는 자리로만 옮긴다
  const deep = clearOf(m, p);
  r.seed = nameAt(rooms, l, r, picker, m, deep) === drawn ? deep : p;
  // 재는 사이 고친 이름은 그대로 둔다
  const asWas = r.typed === was.typed && r.name === was.name;
  rooms.read(l, r, m, picker);
  if (asWas) name(rooms, l, r, was);
  // 앞 방의 자리에 남은 닫힌 자리: 방이 나뉘었다
  const whole = was.raw * t.s * t.s;
  if (!was.ok || r.state !== 'ok' || r.raw >= whole * (1 - 1e-6)) return;
  const at = shiftBox(t, was.box);
  const look = rooms.look(l, picker, true);
  for (const q of spots) {
    // 방 안의 기둥이나 가구는 나뉜 방이 아니다
    if (m.inside(q) || m.rings.slice(1).some((ring) => within(ring, q))) continue;
    const n = look(q, at);
    if (typeof n === 'string' || n.region.a > whole || overlap(...facing(was.box, n, t)).small < 0.9) continue;
    r.rest = clearOf(n, q);
    return;
  }
}

/** 새로 그은 벽에 거의 붙은 점이면 그 자리의 가장 깊은 점으로: 벽을 조금만 더 옮겨도 옆방을 재게 된다 */
function clearOf(m: Measured, p: Pt): Pt {
  const { box } = m;
  const slack = 0.01 * Math.min(box.maxX - box.minX, box.maxY - box.minY);
  const around = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: p.x + slack * Math.cos((i * Math.PI) / 4), y: p.y + slack * Math.sin((i * Math.PI) / 4) }));
  return around.every(m.inside) ? p : (deepPoints(m.rings, box, m.inside)[0]?.p ?? p);
}

/** 앞에서 고친 이름을 이어 쓸지: 그 방인 것이 분명하고 도면의 이름이 바뀌지 않았을 때만 */
function name(rooms: Rooms, l: RoomList, r: Room, was: KeptRoom): void {
  const v = rooms.verdict(l, r);
  const keep = v === 'same' || v === 'rule' || v === 'changed' ? was.typed || (!r.drawn && !!was.name) : v === 'renamed' ? was.typed && !was.drawn : v === 'back' && was.typed && !r.drawn;
  [r.typed, r.name] = keep && nameKey(was.name) !== nameKey(r.drawn) ? [true, was.name] : [false, r.drawn];
}
