/**
 * 물량을 한 장의 내역서로(BILLQTY — 818차): 벽 · 방의 마감 · 보와 기둥 · 기초와 슬래브 · 철근 · 배관과 배선 · 토공의 물량을 저마다의 기능에서 받아 품목마다 모으고, 넣은 할증과 단가로 공종의 소계와 합계를 낸다. 셈은 edit/bill, 판은 bill-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 물량을 다시 셈하지 않는다. 기능들이 지금의 도면에서 센 줄을 그대로 받는다. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 한 자리를 두 번 더하지 않는다: 보와 슬래브가 겹친 데는 두 기능이 이미 하나로 나눴다. 일람표에서 셈한 철근과 배근도에서 센 철근, 벽 물량의 보드와 마감표의 보드는 어느 것을 쓸지 묻고, 고르기 전에는 앞의 것만 더한다
 *  - 세지 못한 것이 있던 물량은 그 줄에 「≥」와 까닭을 적는다. 단가가 없는 줄은 금액을 비우고 몇 줄인지 말한다
 *  - 벽 · 타일 · 배관 · 토공은 그 기능을 연 적이 있는 도면에서만 받는다: 넣은 값이 없으면 짐작이다
 *  - 도면은 표를 넣을 때만 바뀐다. 고른 것과 쓴 단가는 표에 적어 둔다
 */
import { currentLanguage } from '../../site/i18n-core.mjs';
import { type Entity, MODEL_SPACE, type Vec2 } from '../core/model';
import type { ExtractResult } from '../edit/extract';
import { type Bill, type Group, type Item, type Old, type Take, billOf, cashOf, dec, grouped, orderOf, text as plainText, unitOf as billUnit, unitPrice } from '../edit/bill/calc';
import { BILL_APP, type BillCfg, cfgOf, pricesOf, readTableMark, tableMark } from '../edit/bill/mark';
import { type Place, sumStuff } from '../edit/finish/schedule';
import { fixed } from '../edit/points/frame';
import type { EditOp } from '../edit/session';
import { type XCell, type XSheet, sheetNames } from '../edit/util/xlsx';
import { kindOf, wallBits } from '../edit/wallqty/calc';
import type { Hole } from '../edit/wallqty/read';
import { toDrawing } from '../edit/plandim/walls';
import { type Piece, Splitter } from '../edit/zone/cut';
import { type ZoneItem, type Zoned, offText, zoneBill } from '../edit/bill/zones';
import { circuitsOf, knownCircuits } from './circuit';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import { fileGet, filePut } from './filekeep';
import { frameOf, topOf } from './frame';
import { uiFill, uiText } from './i18n-text';
import { nameOrder } from './nameorder';
import { prefJson, prefSet } from './prefstore';
import { rebarOf, spotOf } from './rebar';
import { askedRooms, openedRooms } from './roomcmd';
import { finishesIn, roomQty } from './roomstuff-ui';
import { toM, toM2 } from './rooms';
import { itemOf, knownRuns, runsOf } from './runqty';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { type BarSum, ceilsOf, knownCeils } from './ceil';
import { lapOf, netOf } from '../edit/coat/calc';
import { coatFor, knownCoat } from './coat';
import { type ZoneRead, readZones } from './zones';
import { KEEP } from '../edit/pave/calc';
import { knownPave, paveFor } from './pave';
import { LINES, knownRoof, roofOf } from './roof';
import { unitOf as orderUnit, upTo } from '../edit/coat/calc';
import { slabOf } from './slab';
import { familyOf } from '../edit/slab/words';
import { SHORT, SKINS, knownSteel, steelOf } from './steel';
import { knownTerrain, terrainOf } from './terrain';
import { parseCsv } from './titleset';
import { GROUP, knownTiles, mmText, sizeOf, tilesOf } from './tile';
import { knownWalls, wallsOf } from './wallqty';

export const KEY = 'opencad.bill.v1';
/** 단가표는 도면마다가 아니라 이 브라우저에 하나다 */
const BOOK = 'opencad.bill.prices.v1';
export const SOURCES = { frame: '보 · 기둥 물량', steel: '철골 물량', slab: '기초 · 슬래브 물량', rebar: '철근 일람표', wall: '벽 물량', roof: '지붕 물량', coat: '방수 · 단열 · 미장 물량', pave: '포장 · 경계석 물량', room: '마감재마다 더하기', tile: '타일 나누기', ceil: '천장 나누기', load: '전기 회로 · 부하표', run: '배관 · 배선 수량', ground: '지반' } as const;
export type Source = keyof typeof SOURCES;
export const COMMANDS: Record<Source, string> = { frame: 'FRAMEQTY', steel: 'STEELQTY', slab: 'SLABQTY', rebar: 'REBAR', wall: 'WALLQTY', roof: 'ROOFQTY', coat: 'COATQTY', pave: 'PAVEQTY', room: 'ROOMAREAS', tile: 'TILELAYOUT', ceil: 'CEILLAYOUT', load: 'CIRCUITS', run: 'RUNQTY', ground: 'TERRAIN' };
export interface Spot {
  handles: string[];
  pts: Vec2[];
}
/** 한 도면에서 한 기능이 준 것 */
export interface Part {
  src: Source;
  doc: number;
  takes: Omit<Take, 'doc' | 'src'>[];
  /** 세지 못한 것의 수 */
  gaps: number;
  /** 넣을 수 없는 까닭이나 알릴 것 */
  notes: string[];
  /** 보와 슬래브의 겹친 두께를 슬래브가 갖기로 했다: 보에서는 뺐고, 슬래브에서는 그 줄이 있다 */
  over?: boolean;
  /** 곱한 같은 층의 수. 그 칸이 없는 기능은 그린 한 층의 것이라 1 */
  times?: number;
  /** 필요한 것(마감표)을 찾지 못해 비었다 */
  blind?: boolean;
  /** 세지 못한 데의 자리들(도면 좌표): 두 판을 견줄 때 한쪽에서만 읽지 못한 것을 가린다(833차) */
  dark?: Vec2[];
  spot: (row: string) => Spot;
}
const PLACE: Record<Place, string> = { floor: '바닥재', base: '걸레받이', wall: '벽', ceiling: '천장' };
/** 벽 물량이 보드로 세는 것과 같은 재료의 이름 */
const isBoard = (name: string): boolean => /보드|석고|BOARD|GYP|DRYWALL|ボード|石膏/i.test(name.normalize('NFKC'));
/** 타일 나누기가 장수로 세는 것과 같은 재료의 이름 */
const isTile = (name: string): boolean => /타일|TILE|タイル|瓷砖|墙砖|地砖|FLIESE/i.test(name.normalize('NFKC'));
/** 세지 못한 것이 아닌 까닭들 */
const FINE = new Set(['apart', 'single', 'steps', 'loner']);
const NONE: Spot = { handles: [], pts: [] };
const lengthOf = (l: readonly Vec2[]): number => l.reduce((n, p, i) => (i ? n + Math.hypot(p.x - l[i - 1]!.x, p.y - l[i - 1]!.y) : 0), 0);
const sizeIn = (l: readonly Vec2[]): number => Math.abs(l.reduce((n, p, i) => ((q) => n + (p.x - l[0]!.x) * (q.y - l[0]!.y) - (q.x - l[0]!.x) * (p.y - l[0]!.y))(l[(i + 1) % l.length]!), 0)) / 2;
const boundsIn = (l: readonly Vec2[]): [number, number] => [l.reduce((m, p) => Math.max(m, p.x), -Infinity) - l.reduce((m, p) => Math.min(m, p.x), Infinity), l.reduce((m, p) => Math.max(m, p.y), -Infinity) - l.reduce((m, p) => Math.min(m, p.y), Infinity)];
const centreOf = (l: readonly Vec2[]): Vec2 => ({ x: l.reduce((n, p) => n + p.x, 0) / l.length, y: l.reduce((n, p) => n + p.y, 0) / l.length });
const inLoop = (l: readonly Vec2[], p: Vec2): boolean => l.reduce((on, a, i) => ((b) => (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !on : on))(l[(i + 1) % l.length]!), false);

/** 방 하나의 물량: 통째로 넣을 때도 자를 때도 방의 둘레로. rim = 벽과 걸레받이처럼 둘레를 따라 드는 것 */
const roomPiece = (src: Source, r: { no: number; ring: readonly Vec2[]; inner?: readonly (readonly Vec2[])[] }, v: number, rim = false, line?: readonly Vec2[]): Piece => ({ k: 'room', id: `${src} ${r.no}`, v, loops: [r.ring, ...(r.inner ?? [])], ...(rim ? { rim: line ? [line] : [[...r.ring, r.ring[0]!]] } : {}) });
/** 벽 토막에서 문과 창 하나가 차지한 네모(도면 좌표) */
const holeLoop = ({ ends: [a, b] }: Hole, t: number): Vec2[] => ((l) => ((u) => [[a, 1], [b, 1], [b, -1], [a, -1]].map(([p, s]) => ({ x: (p as Vec2).x + (s as number) * u.x, y: (p as Vec2).y + (s as number) * u.y })))({ x: (-(b.y - a.y) * t) / 2 / l, y: ((b.x - a.x) * t) / 2 / l }))(Math.hypot(b.x - a.x, b.y - a.y) || 1);

type Bar = { pts: readonly Vec2[]; v: number };
/** 둘레를 따라 고르게 든 양(gross)에서 문과 창이 난 데를 뺀 토막들. 방 면적표의 벽과 걸레받이 */
function barsOf(rings: readonly (readonly Vec2[])[], gross: number, holes: readonly { a: Vec2; b: Vec2; v: number }[], near: number): Bar[] {
  const edges = rings.flatMap((r) => r.map((a, i) => ({ a, b: r[(i + 1) % r.length]! })));
  const all = edges.reduce((n, { a, b }) => n + Math.hypot(b.x - a.x, b.y - a.y), 0);
  return edges.flatMap(({ a, b }): Bar[] => {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(l > 0)) return [];
    const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    const to = (p: Vec2): [number, number] => [(p.x - a.x) * u.x + (p.y - a.y) * u.y, (p.y - a.y) * u.x - (p.x - a.x) * u.y];
    const own = holes.flatMap((h) => (([p, q]) => {
      const [s0, s1] = [Math.min(p![0], q![0]), Math.max(p![0], q![0])];
      return Math.max(Math.abs(p![1]), Math.abs(q![1])) <= near && s1 - s0 > near / 10 && s1 > 0 && s0 < l ? [{ s0, s1, d: h.v / (s1 - s0) }] : [];
    })([to(h.a), to(h.b)]));
    const cuts = [0, l, ...own.flatMap((h) => [h.s0, h.s1])].filter((s) => s >= 0 && s <= l).sort((p, q) => p - q);
    return cuts.slice(1).flatMap((s1, i): Bar[] => ((s0) => (s1 - s0 > 1e-9 ? [{ pts: [s0, s1].map((s) => ({ x: a.x + u.x * s, y: a.y + u.y * s })), v: Math.max(0, gross / all - own.reduce((n, h) => n + (h.s0 < (s0 + s1) / 2 && h.s1 > (s0 + s1) / 2 ? h.d : 0), 0)) * (s1 - s0) }] : []))(cuts[i]!));
  });
}

/** 한 도면의 물량들. 도면의 그림이 준비된 뒤에 부른다. opened = 방 면적표의 방들(두 판을 견줄 때는 한 고르기로 다시 잰 것) */
export async function partsOf(app: App, st: DocState, doc: number, opened = openedRooms(app, st)): Promise<Part[]> {
  const out: Part[] = [];
  // --- 보와 기둥 ------------------------------------------------------------------------
  const f = frameOf(app, st);
  const s = slabOf(app, st);
  if (f.rows.length) {
    const gaps = f.faults.length + (f.plan?.gaps.length ?? 0) + (f.plan?.bare.length ?? 0);
    const takes: Part['takes'] = f.rows.flatMap((r): Part['takes'] => {
      const part = r.kind === 'beam' ? '보' : '기둥';
      const own = { row: r.key, label: r.name, trade: 'rc' as const, least: gaps > 0 };
      /** 보는 안목의 선에, 기둥은 그 자리에. 철근은 길이의 몫으로 나눈다 */
      const on = (of: 'concrete' | 'form' | 'run') => (): Piece[] => [...r.beams, ...r.columns].map((i, n): Piece => (r.kind === 'beam'
        ? ((b) => ({ k: 'line', id: `beam ${i}`, v: r.own[n]![of], pts: b.ends.map((e) => ({ x: (b.o.x + b.u.x * e.s) / f.k, y: (b.o.y + b.u.y * e.s) / f.k })) }))(f.plan!.beams[i]!)
        : ((c) => ({ k: 'spot', id: `column ${i}`, v: r.own[n]![of], at: { x: c.x / f.k, y: c.y / f.k } }))(f.plan!.columns[i]!.c)));
      return [
        { ...own, name: '콘크리트', spec: part, unit: 'm³' as const, qty: r.concrete, on: on('concrete') },
        { ...own, name: '거푸집', spec: part, unit: 'm²' as const, qty: r.form, on: on('form') },
        ...(r.kg === null ? [{ ...own, name: '철근', spec: '?', unit: 'kg' as const, qty: null }] : r.steel.map((x) => ({ ...own, name: '철근', spec: x.bar, unit: 'kg' as const, qty: x.kg, rough: true, on: on('run') }))),
      ];
    });
    out.push({
      src: 'frame', doc, takes, gaps, notes: [], dark: [...f.faults.map((x) => x.at), ...[...(f.plan?.gaps.map((g) => g.at) ?? []), ...(f.plan?.bare.map((b) => b.c) ?? [])].map((p) => ({ x: p.x / f.k, y: p.y / f.k }))], over: f.cfg.first === 'slab', times: f.cfg.times,
      spot: (row) => ((r) => (r ? { handles: f.handles(r), pts: [...r.beams.flatMap((i) => ((b) => b.ends.map((e) => ({ x: (b.o.x + b.u.x * e.s) / f.k, y: (b.o.y + b.u.y * e.s) / f.k })))(f.plan!.beams[i]!)), ...r.columns.map((i) => ((c) => ({ x: c.x / f.k, y: c.y / f.k }))(f.plan!.columns[i]!.c))] } : NONE))(f.rows.find((x) => x.key === row)),
    });
  }
  // --- 기초와 슬래브 ----------------------------------------------------------------------
  if (s.rows.length) {
    // 부호가 없는 칸은 기초의 물량을 모자라게 하지 않는다
    const foot = s.faults.filter((x) => familyOf(x.name) !== 'slab').length + s.lone.length + s.loose.length;
    const bay = s.faults.length + s.bare.length + s.lone.length + s.loose.length - foot;
    const takes: Part['takes'] = s.rows.flatMap((r): Part['takes'] => {
      const miss = r.kind === 'slab' || r.kind === 'over' ? bay : foot;
      /** 기초와 칸과 말뚝 하나마다. 보와 기둥에 겹친 몫은 그 띠들에, 버림과 잡석은 한 둘레에 넓이로 */
      const on = (of: 'concrete' | 'form' | 'area' | 'n') => (): Piece[] => r.items.flatMap((x, i): Piece[] => (r.kind === 'over'
        ? x.rings.map((l, j): Piece => ({ k: 'area', id: `over ${j}`, v: sizeIn(l), loops: [l] }))
        : r.kind === 'pile' ? [{ k: 'spot', id: `pile ${r.key} ${i}`, v: 1, at: centreOf(x.rings[0]!) }]
          : [{ k: 'area', id: `slab ${r.key} ${i}`, v: of === 'n' ? 1 : (of === 'area' ? undefined : x[of]) ?? x.area, loops: x.rings }]));
      const own = { row: r.key, miss, label: r.name || uiText(r.kind === 'over' ? '보와 기둥에 겹친 슬래브' : r.kind === 'lean' ? '버림콘크리트' : '잡석'), least: miss > 0, on: on('concrete') };
      if (r.kind === 'lean') return [{ ...own, trade: 'rc' as const, name: '버림콘크리트', spec: '', unit: 'm³' as const, qty: r.concrete }];
      if (r.kind === 'rubble') return [{ ...own, trade: 'earth' as const, name: '잡석', spec: '', unit: 'm³' as const, qty: r.concrete }];
      // 말뚝(819차): 길이의 합. 현장에서 타설하는 것은 콘크리트와 철근(821차)도. 길이를 모르면 물량을 비운다
      if (r.kind === 'pile') return [
        { ...own, trade: 'rc' as const, name: '말뚝', spec: r.size, unit: 'm' as const, qty: r.run ?? null },
        ...(r.concrete || r.short ? [{ ...own, trade: 'rc' as const, name: '콘크리트', spec: '말뚝', unit: 'm³' as const, qty: r.short ? null : r.concrete }] : []),
        ...(r.kg === null ? [{ ...own, trade: 'rc' as const, name: '철근', spec: '?', unit: 'kg' as const, qty: null }] : r.steel.map((x) => ({ ...own, trade: 'rc' as const, name: '철근', spec: x.bar, unit: 'kg' as const, qty: x.kg }))),
      ];
      const part = r.kind === 'slab' || r.kind === 'over' ? '슬래브' : '기초';
      return [
        { ...own, trade: 'rc' as const, name: '콘크리트', spec: part, unit: 'm³' as const, qty: r.concrete },
        { ...own, trade: 'rc' as const, name: '거푸집', spec: part, unit: 'm²' as const, qty: r.form, least: miss > 0 || r.dark > 0, on: on('form') },
        ...(r.kg === null ? [{ ...own, trade: 'rc' as const, name: '철근', spec: '?', unit: 'kg' as const, qty: null }] : r.steel.map((x) => ({ ...own, trade: 'rc' as const, name: '철근', spec: x.bar, unit: 'kg' as const, qty: x.kg, rough: true, on: on('area') }))),
      ];
    });
    out.push({ src: 'slab', doc, takes, gaps: foot + bay, notes: [], dark: [...s.faults.map((x) => x.at), ...s.bare.map((x) => x.at), ...s.lone, ...s.loose], over: s.rows.some((r) => r.kind === 'over'), ...(s.rows.some((r) => r.kind === 'slab') ? { times: s.cfg.times } : {}), spot: (row) => ((r) => (r ? { handles: r.items.map((x) => x.h).filter((h) => h), pts: r.items.flatMap((x) => x.rings.flat()) } : NONE))(s.rows.find((x) => x.key === row)) });
  }
  // --- 배근도의 철근 ----------------------------------------------------------------------
  const b = rebarOf(app, st);
  if (b.groups.length) {
    const takes: Part['takes'] = b.groups.flatMap((g) => {
      const lines = b.lines(g, (w) => w);
      const open = lines.some((l) => l.kg === null);
      const own = { row: g.id, label: g.opts.title || uiText('철근'), trade: 'rc' as const, name: '철근', unit: 'kg' as const };
      const by = new Map<string, number>();
      for (const l of lines) if (l.kg !== null) by.set(l.bar, (by.get(l.bar) ?? 0) + Math.round(l.kg * 100));
      return [...[...by].map(([spec, n]) => ({ ...own, spec, qty: n / 100, least: open })), ...(open && !by.size ? [{ ...own, spec: '?', qty: null }] : [])];
    });
    const gaps = b.groups.reduce((n, g) => n + b.lines(g, (w) => w).filter((l) => l.kg === null).length, 0) + b.unread();
    out.push({ src: 'rebar', doc, takes, gaps, notes: [], spot: (row) => ((l) => ({ handles: l.map((e) => e.handle), pts: l.map(spotOf) }))(b.groups.find((g) => g.id === row)?.bars.flatMap((o) => (o.e ? [o.e as Entity] : [])) ?? []) });
  }
  // --- 벽 -------------------------------------------------------------------------------
  if (knownWalls(st)) {
    const w = wallsOf(app, st);
    if (w.rows.length) {
      const gaps = w.faults.filter((x) => !FINE.has(x.why)).length;
      // 기둥 사이만 이어진 것처럼 벽은 없고 모르는 자리뿐인 줄: 0을 품목으로 올리지 않고 말한다
      const empty = w.rows.filter((r) => r.sum.area !== null && r.sum.area < 0.005);
      const dark = w.faults.filter((x) => !FINE.has(x.why)).map((x) => x.at);
      const takes: Part['takes'] = w.rows.filter((r) => !empty.includes(r)).flatMap((r): Part['takes'] => {
        const kind = kindOf(w.cfg.kinds, r.groups[0]!);
        const label = w.label(r);
        const [name, spec] = r.name ? [r.name, `${r.t.map((t) => fixed(t, 0)).join(' \u00b7 ')} mm`] : [label, ''];
        const on = (): Piece[] => r.groups.flatMap((g) => ((own) => g.spans.flatMap((s, i): Piece[] => {
          const b = wallBits(s, { tall: own?.tall ?? w.cfg.tall, door: w.cfg.door, window: w.cfg.window });
          const big = s.polys.reduce<readonly Vec2[] | null>((m, p) => (!m || sizeIn(p) > sizeIn(m) ? p : m), null);
          const id = `wall ${w.groups.indexOf(g)} ${i}`;
          const v = b.v - b.less.reduce((n, l) => n + l.v, 0);
          return big ? [{ k: 'wall', id, v, loops: s.polys, mid: centreOf(big), t: s.look.t / w.k, less: b.less.map((l) => ({ v: l.v, loop: holeLoop(l.hole, s.look.t / w.k) })) }] : [{ k: 'lost', id, v }];
        }))(kindOf(w.cfg.kinds, g)));
        const own = { row: r.key, label, least: gaps > 0 || r.least, on };
        if (kind?.how === 'brick' && r.sum.bricks !== null) return [{ ...own, trade: 'masonry' as const, name, spec, named: true, unit: '장' as const, qty: r.sum.bricks, rough: true, ...(kind.spare ? { had: kind.spare } : {}) }];
        const { boards, studs } = r.sum;
        // 겹수를 넣었는데 높이가 없어 장수를 모르는 것도 말없이 빠뜨리지 않는다
        const plies = !!(kind?.plyA || kind?.plyB) && !!kind.wide && !!kind.high;
        if (kind?.how === 'board' && (plies || studs))
          return [
            ...(plies ? [{ ...own, trade: 'wall' as const, name: '석고보드', spec: '', unit: '장' as const, qty: boards?.area ?? null, rough: true }] : []),
            ...(studs ? [{ ...own, trade: 'wall' as const, name: '스터드', spec: '', unit: 'm' as const, qty: studs.run && Math.round(studs.run * 100) / 100, rough: true }, { ...own, trade: 'wall' as const, name: '러너', spec: '', unit: 'm' as const, qty: Math.round(studs.track * 100) / 100, rough: true }] : []),
          ];
        return [{ ...own, trade: kind?.how === 'brick' ? ('masonry' as const) : ('wall' as const), name, spec, named: true, unit: 'm²' as const, qty: r.sum.area && Math.round(r.sum.area * 100) / 100 }];
      });
      out.push({ src: 'wall', doc, takes, gaps, dark, times: w.cfg.times, notes: [...(w.rows.some((r) => r.sum.lack.length) ? ['벽이나 문이나 창의 높이를 넣지 않아 넓이를 모르는 벽이 있습니다. 벽 물량에서 넣으십시오.'] : []), ...(empty.length ? ['벽 물량에 문인지 창인지 모르는 자리뿐이라 넓이가 0인 줄이 있어 넣지 않았습니다. 벽 물량에서 정하십시오.'] : [])], spot: (row) => ((r) => (r ? { handles: [], pts: r.groups.flatMap((g) => g.spans.flatMap((x) => x.polys.flat())) } : NONE))(w.rows.find((x) => x.key === row)) });
    }
  }
  // --- 방의 마감 --------------------------------------------------------------------------
  if (opened) {
    const { rooms, list } = opened;
    await rooms.fresh(list);
    // 마감표가 이 도면에 없으면 열린 다른 도면에서 찾는다: 방 면적표의 「마감재마다 더하기」와 같다
    const table = [st, ...app.docs.filter((d) => d !== st)].map(finishesIn).find((t) => t.length) ?? [];
    const qty = roomQty(rooms, list);
    const got = sumStuff(qty, table, false);
    const u = rooms.units(list);
    const gaps = got.missed.length + got.blank.length;
    /** 벽과 걸레받이를 둘레를 따라: 문과 트인 데에는 걸레받이가 없고, 벽은 그 높이만큼 적다 */
    const around = (no: number, place: 'base' | 'wall', v: number): Bar[] => {
      const x = list.rooms[no - 1]!;
      const told = rooms.highs(list);
      const { mm } = u;
      const tall = x.tall ?? list.finish.tall ?? Infinity;
      const holes = (x.walls?.ways ?? []).flatMap((q) => ((h) => (h > 0 ? [{ a: q.a, b: q.b, v: q.w * h }] : []))(q.kind === 'door' || q.kind === 'open' ? (place === 'base' ? 1 : Math.min(((t) => (t && mm ? t.h / mm : list.finish.door))(told.get(q)) ?? 0, tall)) : q.kind === 'window' && place === 'wall' ? Math.min(((t) => (t && mm ? t.h / mm : list.finish.window))(told.get(q)) ?? 0, tall) : 0));
      const ring = x.rings[0]!;
      const [wide, high] = boundsIn(ring);
      return barsOf([ring], v + holes.reduce((n, h) => n + h.v, 0), holes, mm ? 60 / mm : Math.max(wide, high) / 200);
    };
    /** 양을 mm로: 단위가 다른 두 판을 견준다 */
    const inMm = (p: Piece, n: 1 | 2): Piece => ((k) => ({ ...p, v: p.v * k, ...(p.k === 'room' && p.bars ? { bars: p.bars.map((b) => ({ ...b, v: b.v * k })) } : {}) }))((u.mm || 1) ** n);
    const takes = got.rows.flatMap((r): Part['takes'] => {
      const flat = r.place === 'base';
      const v = flat ? toM(r.sum, u) : toM2(r.sum, u);
      return [{ row: `${r.place}|${r.name}`, label: `${uiText(PLACE[r.place])} ${r.name}`, trade: 'finish', name: r.name, spec: PLACE[r.place], named: true, unit: flat ? 'm' : 'm²', qty: r.rooms.length && v !== null ? Math.round(v * 1000) / 1000 : null, least: gaps > 0 || r.dark.length > 0 || r.loose.length > 0, on: () => r.rooms.map((no): Piece => ((x, v) => (x?.rings[0]?.length && list.space === MODEL_SPACE ? { ...roomPiece('room', { no, ring: x.rings[0], inner: x.rings.slice(1) }, v, r.place === 'base' || r.place === 'wall'), ...(r.place === 'base' || r.place === 'wall' ? { bars: around(no, r.place, v) } : {}) } : { k: 'lost', id: `room ${no}`, v }))(list.rooms[no - 1], qty.find((q) => q.no === no)?.of[r.place] ?? 0)).map((p): Piece => inMm(p, r.place === 'base' ? 1 : 2)) }];
    });
    out.push({ src: 'room', doc, takes, gaps, times: 1, blind: !table.length, notes: table.length ? (list.finish.on ? [] : ['방 면적표에서 마감 물량을 켜지 않아 걸레받이와 벽의 양을 모릅니다.']) : ['마감표를 찾지 못해 방의 마감을 넣지 않았습니다. 마감표가 든 도면을 여십시오.'], spot: (row) => ((r) => ({ handles: [], pts: (r?.rooms ?? []).flatMap((no) => ((x) => (x ? [{ x: x.box.minX, y: x.box.minY }, { x: x.box.maxX, y: x.box.maxY }] : []))(list.rooms[no - 1])) }))(got.rows.find((r) => `${r.place}|${r.name}` === row)) });
  }
  // --- 철골 -----------------------------------------------------------------------------
  if (knownSteel(st)) {
    const q = steelOf(app, st);
    const t = q.total();
    const { extra, skin, times } = q.cfg;
    const more = t.least;
    /** 부재마다의 몫: 참길이에 each를 곱한 것을 평면의 선에 */
    const on = (rows: readonly (typeof q.rows)[number][], each: (r: (typeof q.rows)[number]) => number): Piece[] => rows.flatMap((r) => r.list.map((i): Piece => {
      if (r.post) return { k: 'spot', id: `post ${i}`, v: each(r) * (q.cfg.tall ?? 1), at: q.back(q.read.posts[i]!.c) };
      const m = q.read.members[i]!;
      return { k: 'line', id: `member ${i}`, v: each(r) * q.trueOf(m, r.name).long, pts: (m.pts ?? [m.a, m.b]).map(q.back) };
    }));
    if (q.rows.length)
      out.push({
        src: 'steel', doc, dark: [...q.faults.map((f) => f.at), ...q.bare.map((i) => ((m) => q.back({ x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 }))(q.read.members[i]!)), ...q.blank.map((i) => q.back(q.read.posts[i]!.c))], gaps: q.faults.length + q.bare.length + q.blank.length + q.rows.filter((r) => r.kg === null).length, times,
        notes: [...(extra === null ? ['철골의 무게에 이음 \u00b7 볼트 \u00b7 거싯의 몫이 들지 않았습니다. 「철골 물량」에서 넣으십시오.'] : []), ...(t.short ? [SHORT] : [])],
        takes: [
          ...q.bySection().map((s) => ({ row: s.section.key, label: s.section.key, trade: 'steel' as const, name: '철골', spec: s.section.key, unit: 'kg' as const, qty: s.kg === null ? null : Math.round(s.kg * (100 + (extra ?? 0)) * 10) / 1000, least: more || s.short, ...(extra ? { had: extra } : {}), on: () => on(q.rows.filter((r) => r.spec?.section.key === s.section.key), (r) => r.spec!.n) })),
          ...q.rows.filter((r) => !r.spec).map((r) => ({ row: r.key, label: r.name, trade: 'steel' as const, name: '철골', spec: r.name, named: true, unit: 'kg' as const, qty: null, least: true })),
          ...(t.skin === null ? [] : [{ row: 'skin', label: uiText(SKINS[skin!]), trade: 'steel' as const, name: skin === 'all' || skin === 'top' ? '철골 칠' : '철골을 두르는 넓이', spec: '', unit: 'm²' as const, qty: t.skin, least: more || t.bald, on: () => on(q.rows.filter((r) => r.skin && r.run), (r) => (r.skin! / r.run!) * r.spec!.n) }]),
        ],
        spot: (row) => ((l) => ({ handles: l.flatMap((r) => q.handles(r)), pts: l.flatMap((r) => r.list.flatMap((i) => (r.post ? q.read.posts[i]!.ring : ((m) => m.pts ?? [m.a, m.b])(q.read.members[i]!)).map(q.back))) }))(q.rows.filter((r) => row === 'skin' || r.key === row || r.spec?.section.key === row)),
      });
  }
  // --- 지붕 -----------------------------------------------------------------------------
  if (knownRoof(st)) {
    const r = roofOf(app, st);
    const t = r.total();
    const area = r.roofs.reduce((n, f) => n + (f.area === null ? 0 : 1), 0);
    /** 지붕면은 기운 넓이를 평면의 면에, 마루와 추녀는 기운 길이를 평면의 선에 */
    const faces = (): Piece[] => r.roofs.flatMap((f): Piece[] => (f.area === null ? [] : [{ k: 'area', id: `roof ${f.no}`, v: f.area, loops: f.loops.map((l) => l.map(r.back)) }]));
    const edges = (names: readonly string[]): Piece[] => r.read.runs.flatMap((x, i): Piece[] => (names.includes(x.name) ? [{ k: 'line', id: `edge ${i}`, v: x.long, pts: x.pts.map(r.back) }] : []));
    if (r.roofs.length)
      out.push({
        src: 'roof', doc, gaps: r.roofs.length - area + r.read.faces.filter((f) => f.kind === 'isle').length + r.read.dark.length, times: 1, notes: [], dark: [...[...r.roofs.filter((f) => f.area === null), ...r.read.faces.filter((f) => f.kind === 'isle')].map((f) => r.back(centreOf(f.loops[0]!))), ...r.read.dark.map((d) => r.back({ x: (d.a.x + d.b.x) / 2, y: (d.a.y + d.b.y) / 2 }))],
        takes: [
          { row: 'area', label: uiText('지붕면'), trade: 'roof', name: '지붕면', spec: '기운 넓이', unit: 'm²', qty: area ? t.area : null, least: t.least, on: faces },
          ...t.lines.map((l) => ({ row: l.name, label: uiText(LINES[l.name]), trade: 'roof' as const, name: LINES[l.name], spec: '지붕', unit: 'm' as const, qty: l.long, least: t.short, on: () => edges([l.name]) })),
          ...r.cfg.stuff.flatMap((x, i) => ((n) => (n === null ? [] : [{ row: x.id, label: x.name || uiFill('자재 {0}', String(i + 1)), trade: 'roof' as const, name: x.name || uiFill('자재 {0}', String(i + 1)), spec: x.on === 'area' ? `${x.w}\u00d7${x.h}` : `L=${x.h}`, named: true, unit: '장' as const, qty: n, least: x.on === 'area' ? t.least : t.short, rough: true, on: x.on === 'area' ? faces : () => edges(x.on as readonly string[]), ...(x.waste ? { had: x.waste } : {}) }]))(r.count(x))),
        ],
        spot: (row) => ({ handles: [], pts: (row === 'area' || r.cfg.stuff.some((x) => x.id === row) ? r.roofs.flatMap((f) => f.loops[0]!) : r.read.runs.filter((x) => x.name === row).flatMap((x) => x.pts)).map(r.back) }),
      });
  }
  // --- 방수 · 단열 · 미장 ----------------------------------------------------------------------
  if (knownCoat(st)) {
    const q = coatFor(app, st);
    const sums = q.sums.filter((s) => s.rows.some((r) => r.got));
    const spot = (p: Vec2): Vec2 => toDrawing(q.plan.walls!.read!.frame, p);
    /** 바닥과 천장의 몫은 방의 넓이를, 벽과 덧바르는 것의 몫은 둘레를 따라 */
    const coatPieces = (c: (typeof sums)[number]['coat'], rows: (typeof sums)[number]['rows']): Piece[] => rows.flatMap(({ room, got }): Piece[] => {
      if (!got) return [];
      const flat = (got.floor + got.ceil) * (c.plies ?? 1);
      // 벽과 문의 안쪽 면과 구석에 덧바르는 것은 둘레의 토막마다, 드레인에 덧바르는 것은 둘레에 고르게
      const bars = got.own.flatMap((o): Bar[] => ((v) => (v > 0 ? [{ pts: [o.edge.a, o.edge.b].map(spot), v }] : []))((o.wall + o.jamb) * (c.plies ?? 1) + lapOf(c, { ...o, drains: 0 })));
      return [roomPiece('coat', room.r, flat), { ...roomPiece('coat', room.r, netOf(got) * (c.plies ?? 1) + lapOf(c, got) - flat, true), bars } as Piece];
    });
    const takes: Part['takes'] = sums.map(({ coat: c, sum, least }) => ({ trade: 'coat', named: true, row: c.id, label: q.nameOf(c, uiText), name: q.nameOf(c, uiText), spec: [...(c.plies === null ? [] : [uiFill('{0}켜', String(c.plies))]), ...(c.t === null ? [] : [`T=${c.t}`])].join(' \u00b7 '), unit: billUnit(orderUnit(c)) || '?', qty: sum.qty === null ? null : upTo(sum.qty), least, ...(c.waste ? { had: c.waste } : {}), on: () => coatPieces(c, q.sums.find((s) => s.coat === c)!.rows) }));
    const miss = (s: (typeof q.sums)[number]): number => s.lost + s.rows.reduce((n, { got }) => n + (got ? got.dark.holes.length + got.unsure.walls.length + Number(got.drains === null) : 1), 0);
    if (takes.length) out.push({ src: 'coat', doc, dark: q.strays.map((s) => s.at), takes, gaps: q.sums.reduce((n, s) => n + miss(s), 0), times: 1, notes: [], spot: (row) => ({ handles: [], pts: (q.sums.find((s) => s.coat.id === row)?.rows ?? []).flatMap((r) => r.room.r.ring) }) });
  }
  // --- 포장과 경계석 ------------------------------------------------------------------------
  if (knownPave(st)) {
    const q = paveFor(app, st);
    const sums = q.sums().filter((s) => s.kind.role === 'pave');
    const site = { trade: 'site' as const, named: true };
    const plots = (kind: string): Piece[] => q.pave.plots.filter((p) => p.kind === kind).flatMap((p): Piece[] => {
      // 둘러싼 포장에 넣기로 한 안쪽 도형은 그 자리의 몫이다
      const isles = q.pave.plots.filter((o) => o.kind === KEEP && o !== p && p.loops.slice(1).some((l) => inLoop(l, o.at)));
      const kept = isles.reduce((n, o) => n + o.area, 0);
      return [{ k: 'area', id: `plot ${p.i}`, v: Math.max(0, p.area - kept), loops: p.loops.map((l) => l.map(q.back)) }, ...isles.map((o): Piece => ({ k: 'area', id: `plot ${o.i}`, v: o.area, loops: o.loops.map((l) => l.map(q.back)) }))];
    });
    const kerbs = (id: string): Piece[] => q.pairs().filter((p) => q.matchOf(p.a, p.b)?.kerb === id).flatMap((p, n) => ((long) => p.lines.map((l, i): Piece => ({ k: 'line', id: `kerb ${id} ${n} ${i}`, v: ((p.straight + p.curve) * lengthOf(l)) / long, pts: l.map(q.back) })))(p.lines.reduce((m, l) => m + lengthOf(l), 0) || 1));
    const takes: Part['takes'] = [
      // 장수로 시키는 자재는 장수로만: 넓이와 함께 올리면 두 번 산다
      ...sums.flatMap((s): Part['takes'] => {
        const { kind } = s;
        const own = { ...site, row: kind.id, label: q.nameOf(kind.id, uiText), name: q.nameOf(kind.id, uiText), least: s.least, on: () => plots(kind.id) };
        const sized = kind.w !== null || kind.h !== null;
        return [
          sized ? { ...own, spec: `${kind.w ?? '?'}\u00d7${kind.h ?? '?'}`, unit: '장', qty: s.count, rough: true, ...(kind.waste ? { had: kind.waste } : {}) } : { ...own, spec: '', unit: 'm²', qty: s.area },
          ...s.beds.map((b, i): Part['takes'][number] => ({ ...own, label: `${own.name} \u00b7 ${b.name || uiFill('켜 {0}', String(i + 1))}`, name: b.name || uiFill('켜 {0}', String(i + 1)), spec: uiText('다지기 전'), unit: 'm³', qty: b.volume })),
        ];
      }),
      ...q.kerbSums().flatMap(({ kerb, sum, stones }): Part['takes'] => {
        const own = { ...site, row: kerb.id, label: q.kerbName(kerb, uiText), name: q.kerbName(kerb, uiText), least: q.shortKerb, on: () => kerbs(kerb.id), ...(stones ? { rough: true } : {}) };
        if (!stones) return [{ ...own, spec: '', unit: 'm', qty: sum.blind ? null : Math.round((sum.straight + sum.curve) / 10) / 100 }];
        const had = kerb.waste ? { had: kerb.waste } : {};
        return [...(stones.long ? [{ ...own, spec: `L=${kerb.long}`, unit: '개' as const, qty: stones.long, ...had }] : []), ...(stones.short ? [{ ...own, spec: `L=${kerb.short}`, unit: '개' as const, qty: stones.short, ...had }] : []), ...(stones.corner ? [{ ...own, spec: uiText('모서리석'), unit: '개' as const, qty: stones.corner }] : [])];
      }),
    ];
    if (takes.length)
      out.push({ src: 'pave', doc, dark: [...q.unknown.map((p) => q.back(p.at)), ...q.net.gaps.map((g) => q.back(g.a))], takes, gaps: q.unknown.length + q.net.gaps.length + q.pave.dark.length, times: 1, notes: [], spot: (row) => ({ handles: [], pts: [...q.pave.plots.filter((p) => p.kind === row).flatMap((p) => p.loops[0]!), ...q.pairs().filter((p) => q.matchOf(p.a, p.b)?.kerb === row).flatMap((p) => p.lines.flat())].map(q.back) }) });
  }
  // --- 타일 -----------------------------------------------------------------------------
  if (knownTiles(st)) {
    const t = tilesOf(app, st);
    // 여유는 이미 더한 장수다. 깊이를 모르는 옆면은 세지 못했다
    const blind = t.done.reduce((n, d) => n + d.side.blind, 0);
    /** 면 하나의 장수: 바닥과 벽은 그 방의 것, 고른 도형은 그 자리의 것 */
    const tilePiece = (d: (typeof t.done)[number]): Piece => {
      const v = d.got.full + d.got.cut - (d.from?.one ?? 0);
      const { side } = d;
      if (side.group === 'shape') return { k: 'area', id: `tile ${side.key}`, v, loops: side.face.parts.flat().map((l) => l.map((p) => t.at(side, p))) };
      const r = t.elevs.rooms.find((x) => `#${x.no}` === side.room);
      if (!r) return { k: 'lost', id: `tile ${side.key}`, v };
      const line = side.group === 'wall' && side.wall ? r.walls[side.wall.i]?.line : undefined;
      return roomPiece('tile', r, v, side.group === 'wall', line);
    };
    if (t.sums.length)
      out.push({
        src: 'tile', doc, gaps: blind, times: 1, notes: [],
        takes: t.sums.map((s) => ((spec) => ({ row: s.group, label: `${uiText(GROUP[s.group])} ${spec}`, trade: 'finish' as const, name: GROUP[s.group], spec, unit: '장' as const, qty: s.order, least: s.list.some((d) => d.side.blind > 0), rough: true, on: () => s.list.map(tilePiece), ...(t.cfg.spare ? { had: t.cfg.spare } : {}) }))(sizeOf(s.list[0]!.tile))),
        spot: (row) => ({ handles: [], pts: t.sums.find((s) => s.group === row)?.list.flatMap((d) => d.side.face.parts.flat(2).map((p) => t.at(d.side, p))) ?? [] }),
      });
  }
  // --- 천장 -----------------------------------------------------------------------------
  if (knownCeils(st)) {
    const q = await ceilsOf(app, st);
    const takes: Part['takes'] = q.sums.filter((s) => s.rooms.length).flatMap((s) => {
      const { kind: c } = s;
      const name = q.nameOf(c, uiText);
      const gone = s.lost + s.loose.length > 0;
      /** 방마다의 양 */
      const on = (of: (r: (typeof s.rooms)[number]) => number, rim = false) => (): Piece[] => s.rooms.flatMap((r) => ((v) => (v > 0 ? [{ ...roomPiece('ceil', r.room.r, v, rim), ...(rim ? { bars: r.room.faces.loops.flatMap((l) => l.edges.flatMap((e): Bar[] => (c.gates || e.hole?.kind !== 'open' ? [{ pts: [e.a, e.b].map((p) => toDrawing(q.plan.walls!.read!.frame, p)), v: e.long }] : []))) } : {}) }] : []))(of(r)));
      return [
        ...(s.rooms.some((r) => r.done) ? [{ row: c.id, label: name, trade: 'finish' as const, name, named: true, spec: sizeOf({ w: c.w!, h: c.h! }), unit: '장' as const, qty: s.order, least: s.least, rough: true, on: on((r) => (r.done ? r.done.got.full + r.done.got.cut - (c.less ? r.done.held : 0) : 0)), ...(c.waste ? { had: c.waste } : {}) }] : []),
        ...(c.mold ? [{ row: `${c.id} mold`, label: uiFill('{0} 몰딩', name), trade: 'finish' as const, name: uiFill('{0} 몰딩', name), named: true, spec: '', unit: 'm' as const, qty: s.moldOrder, least: gone, on: on(({ room: { mold: m } }) => m.wall + m.post + (c.gates ? m.open : 0), true), ...(c.spare ? { had: c.spare } : {}) }] : []),
        // 틀과 행거 볼트(831차): 값을 넣은 천장재만. 시킬 가락 수이고, 한 가락이 비었으면 수를 모른다
        ...(s.bars && s.rooms.some((r) => r.done) ? ((b) => {
          const bar = (k: string, what: string, x: BarSum | null, size: number | null): Part['takes'] => (x ? [{ row: `${c.id} ${k}`, label: uiFill(what, name), trade: 'finish' as const, name: uiFill(what, name), named: true, spec: size === null ? '' : `L=${mmText(size)}`, unit: '개' as const, qty: b.lacks.length ? null : x.order, least: s.least, rough: true, on: on((r) => (r.done?.bars?.[k as 'main'] ?? []).reduce((n, z) => n + z.b - z.a, 0)), ...(c.bars.spare ? { had: c.bars.spare } : {}) }] : []);
          return [...bar('main', '{0} 매다는 틀', b.main, c.bars.stick), ...bar('sub', b.tie ? '{0} 잇는 틀(매다는 틀 사이)' : '{0} 잇는 틀', b.sub, b.tie ? c.bars.main : c.bars.subStick), ...bar('tie', '{0} 잇는 틀(잇는 틀 사이)', b.tie, (c.bars.cross ? c.h! : c.w!) + c.g!), { row: `${c.id} bolt`, label: uiFill('{0} 행거 볼트', name), trade: 'finish' as const, name: uiFill('{0} 행거 볼트', name), named: true, spec: '', unit: '개' as const, qty: b.lacks.length ? null : b.bolts, least: s.least, on: on((r) => r.done?.bars?.bolts.length ?? 0) }];
        })(s.bars) : []),
      ];
    });
    const twice = out.some((p) => p.src === 'room' && p.doc === doc && p.takes.some((t) => t.spec === PLACE.ceiling));
    if (takes.length) out.push({ src: 'ceil', doc, dark: q.strays.map((s) => s.at), takes, gaps: q.sums.reduce((n, s) => n + s.lost + s.loose.length + s.rooms.filter((r) => !r.done).length, 0), times: 1, notes: [...(q.sums.some((s) => s.rooms.length && !s.bars) ? ['틀의 값을 넣지 않은 천장재는 틀과 행거 볼트를 셈하지 않았습니다. 내역서에도 없습니다.'] : []), ...(twice ? ['마감재마다 더하기에도 천장의 마감이 있습니다. 천장 나누기와 같은 것이면 하나를 끄십시오.'] : [])], spot: (row) => ({ handles: [], pts: q.sums.find((s) => s.kind.id === row.split(' ')[0])?.rooms.flatMap((r) => r.room.r.ring) ?? [] }) });
  }
  // --- 전기 기구 ---------------------------------------------------------------------------
  if (knownCircuits(st)) {
    const c = await circuitsOf(app, st);
    const list = c.kinds.filter((k) => k.role === 'load' || k.role === 'pass' || k.role === 'panel');
    if (list.length)
      out.push({
        src: 'load', doc, gaps: 0, times: 1, notes: [],
        takes: [...list.map((k) => ({ row: k.key, label: k.name, trade: 'pipe' as const, name: k.name, spec: k.role === 'load' && k.size !== null ? `${k.size} ${k.unit}` : '', named: true, unit: '개' as const, qty: k.n, on: () => c.placedOf(k.key).map((d, i): Piece => ({ k: 'spot', id: `load ${k.key} ${i}`, v: 1, at: c.back(d.at) })) })), ...((n) => (n ? [{ row: 'boxes', label: uiText('분전반'), trade: 'pipe' as const, name: '분전반', spec: '', unit: '개' as const, qty: n, on: () => c.panels.filter((p) => p.key.startsWith('p:')).map((d, i): Piece => ({ k: 'spot', id: `panel ${i}`, v: 1, at: c.back(d.at) })) }] : []))(c.panels.filter((p) => p.key.startsWith('p:')).length)],
        spot: (row) => ((l) => ({ handles: l.flatMap((d) => d.tops), pts: l.map((d) => c.back(d.at)) }))(row === 'boxes' ? c.panels.filter((p) => p.key.startsWith('p:')) : c.placedOf(row)),
      });
  }
  // --- 배관과 배선 ------------------------------------------------------------------------
  if (knownRuns(st)) {
    const r = runsOf(app, st);
    if (r.rows.length) {
      const twin = r.rows.some((x) => x.twin > 0.005);
      out.push({
        src: 'run', doc, gaps: 0, times: 1,
        takes: r.rows.map((x) => {
          const lone = x.kind === 'fit' || x.kind === 'symbol';
          return { row: x.key, label: [x.zone, x.sys, itemOf(x, uiText), x.size].filter(Boolean).join(' '), trade: 'pipe', name: [x.sys, itemOf(x, uiText)].filter(Boolean).join(' '), spec: x.size, named: true, unit: lone ? '개' : 'm', qty: lone ? x.sum : Math.round(x.sum * 100) / 100, on: () => (x.bits ?? []).map((b, i): Piece => (b.pts ? { k: 'line', id: `run ${[...x.on].join()} ${i}`, v: b.v, pts: b.pts } : { k: 'spot', id: `run ${x.key} ${i}`, v: b.v, at: b.at! })) };
        }),
        notes: twin ? ['배관 · 배선 수량에 두 배로 셌을 수 있는 것이 있습니다. 거기서 확인하십시오.'] : [],
        spot: (row) => ((x) => (x ? { handles: [...x.on].map(topOf), pts: [...x.lines.flatMap((l) => l.pts), ...x.spots] } : NONE))(r.rows.find((x) => x.key === row)),
      });
    }
  }
  // --- 토공 -----------------------------------------------------------------------------
  if (knownTerrain(st)) {
    const t = terrainOf(app, st);
    if (t.cfg.plan !== 'none' && !t.lack && t.sums.cut + t.sums.fill > 0.05) {
      const own = { row: 'ground', label: uiText('지반'), trade: 'earth' as const, spec: '', unit: 'm³' as const };
      const v = (n: number): number => Math.round(n * 10) / 10;
      out.push({ src: 'ground', doc, gaps: 0, takes: [...(t.sums.cut > 0.05 ? [{ ...own, name: '깎기(자연 상태)', qty: v(t.sums.cut) }] : []), ...(t.sums.fill > 0.05 ? [{ ...own, name: '쌓기(다진 상태)', qty: v(t.sums.fill) }] : [])], notes: [], spot: () => ({ handles: [], pts: (t.rings.floor ?? t.rings.edge ?? []).map(t.back) }) });
    }
  }
  return out;
}

/** 그 기능을 이 창에서 센 적이 있는지. 없으면 물량이 0인 것이 아니라 모르는 것이다 */
const asked = (app: App, st: DocState, src: Source): boolean => (src === 'wall' ? knownWalls(st) : src === 'steel' ? knownSteel(st) : src === 'roof' ? knownRoof(st) : src === 'coat' ? knownCoat(st) : src === 'pave' ? knownPave(st) : src === 'tile' ? knownTiles(st) : src === 'ceil' ? knownCeils(st) : src === 'load' ? knownCircuits(st) : src === 'run' ? knownRuns(st) : src === 'ground' ? knownTerrain(st) : src !== 'room' || askedRooms(app, st));

export class BillQty {
  cfg: BillCfg;
  parts: Part[] = [];
  /** 모은 도면들: 첫째가 이 도면 */
  docs: DocState[] = [];
  takes: Take[] = [];
  bill: Bill | null = null;
  /** 넣지 않은 까닭을 물어야 하는 자리 */
  asks: { steel: boolean; board: boolean; tile: boolean } = { steel: false, board: false, tile: false };
  /** 두 도면의 물량이 꼭 같은 기능들 */
  same: { src: Source; a: number; b: number }[] = [];
  /** 겹친 두께를 슬래브가 갖기로 했는데 그 슬래브를 넣지 않은 도면들 */
  lost: number[] = [];
  /** 같은 층의 수가 기능마다 다른 도면들 */
  floors: { doc: number; list: { src: Source; n: number }[] }[] = [];
  /** 그 도면에 넣은 다른 물량표가 옛것이라는 말들 */
  olds: { doc: number; text: string }[] = [];
  /** 견줄 앞의 내역서와 그 이름 */
  was: { name: string; list: Old[] } | null = null;
  /** 구역마다 나눈 것(832차). 나누지 않으면 null */
  zoned: Zoned | null = null;
  /** 도면마다의 구역 */
  zones: ZoneRead[] = [];
  /** 구역의 선에 걸친 것의 수 */
  crossed: Record<'room' | 'wall' | 'line' | 'area' | 'spot', number> = { room: 0, wall: 0, line: 0, area: 0, spot: 0 };
  /** 두 구역이 겹친 데: 이름과 넓이(m²) */
  overlaps: { a: string; b: string; area: number }[] = [];
  private shares = new Map<unknown, ReturnType<Splitter['sums']>>();
  private gens: number[] = [];
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st);
    const own = this.placed();
    this.cfg = kept ? cfgOf(kept) : (own && readTableMark(own)) || firstCfg();
    const book = pricesOf(prefJson(BOOK));
    // 넣은 표에는 쓴 단가만 있다: 이 브라우저의 단가표가 있으면 그것이 먼저다. 간직한 고르기에는 단가가 없다
    this.cfg.prices = book.length ? book : ((own && readTableMark(own)?.prices) ?? []);
  }
  /** 이 도면에 넣은 내역서에 적힌 것 */
  get wrote(): BillCfg | null {
    return readTableMark(this.placed());
  }
  private placed(): Entity | undefined {
    const t = this.table ? this.st.doc.entityIndex.get(this.table) : undefined;
    if (t) return t;
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.xdata && readTableMark(e)) return ((this.table = e.handle), e);
    return undefined;
  }
  get late(): boolean {
    return this.docs.length !== this.gens.length || !this.docs.length || this.docs.some((d, i) => d.gen !== this.gens[i] || !this.app.docs.includes(d));
  }
  /** 함께 모으기로 한 도면 가운데 열려 있지 않은 것 */
  get shut(): string[] {
    return this.cfg.docs.filter((n) => !this.app.docs.some((d) => d !== this.st && d.saveName === n));
  }
  names(): string[] {
    return this.docs.map((d) => d.saveName);
  }
  /** 넣은 표가 길어 단가를 다 적지 못했고, 이 브라우저에도 간직한 것이 없다: 맞추면 금액을 잃는다 */
  get cut(): boolean {
    return fileGet(KEY, this.st) === undefined && !!readTableMark(this.placed())?.cut;
  }
  private tag = (src: Source, doc: number): string => src + (doc ? `@${this.docs[doc]!.saveName}` : '');
  /** 넣은 표나 간직한 고르기에는 있던 물량인데 이 창에서 아직 세지 않은 것들. 말없이 빼면 합계가 준다 */
  get gone(): { src: Source; doc: number }[] {
    const had = new Set([...this.cfg.had, ...(readTableMark(this.placed())?.had ?? [])]);
    const lacks = (src: Source, doc: number): boolean => ((p) => !p?.takes.length && (!!p?.blind || !asked(this.app, this.docs[doc]!, src)))(this.parts.find((p) => p.src === src && p.doc === doc));
    return this.docs.flatMap((_, doc) => (Object.keys(SOURCES) as Source[]).filter((src) => had.has(this.tag(src, doc)) && !this.cfg.off.includes(src) && lacks(src, doc)).map((src) => ({ src, doc })));
  }
  /** 지금 든 물량들과, 있었는데 아직 세지 않은 것들 */
  private haves(): string[] {
    const open = this.names().slice(1);
    const far = this.cfg.had.filter((x) => ((i) => i >= 0 && this.cfg.docs.includes(x.slice(i + 1)) && !open.includes(x.slice(i + 1)))(x.indexOf('@')));
    return this.docs.length ? [...new Set([...far, ...[...this.parts.filter((p) => p.takes.length && !this.cfg.off.includes(p.src)), ...this.gone].map((p) => this.tag(p.src, p.doc))])] : this.cfg.had;
  }
  set(to: Partial<BillCfg>): void {
    Object.assign(this.cfg, to);
    this.cfg.had = this.haves();
    const { prices, ...rest } = this.cfg;
    filePut(KEY, this.st, rest);
    if (to.zones) this.zone();
    if (to.prices) prefSet(BOOK, prices.length ? JSON.stringify(prices) : null);
    this.count();
  }
  /** 품목 하나를 고친다. 한 품목에 이름표가 여럿이면 모두에 */
  own(x: Item, to: BillCfg['own'][string]): void {
    this.set({ own: { ...this.cfg.own, ...Object.fromEntries(x.ids.map((id) => [id, { ...this.cfg.own[id], ...to }])) } });
  }

  /** 도면마다 다시 받는다. 받는 사이 도면이 닫히거나 바뀌었으면 거짓 */
  async load(): Promise<boolean> {
    const { app, st } = this;
    const docs = [st, ...app.docs.filter((d) => d !== st && this.cfg.docs.includes(d.saveName))];
    const parts: Part[] = [];
    const olds: BillQty['olds'] = [];
    const gens: number[] = [];
    for (const [i, d] of docs.entries()) {
      await app.ensureScene(d, MODEL_SPACE);
      parts.push(...(await partsOf(app, d, i)));
      for (const ask of lateLists) if (ask !== mine) olds.push(...(await ask(app, d)).map((t) => ({ doc: i, text: t.text })));
      gens.push(d.gen);
    }
    if (docs.some((d) => !app.docs.includes(d))) return false;
    [this.docs, this.parts, this.olds, this.gens] = [docs, parts, olds, gens];
    this.zone();
    this.count();
    return true;
  }
  /** 구역의 둘레를 읽는다. 함께 모은 도면은 그 도면의 내역서에서 정한 구역으로, 이름이 같으면 한 구역이다 */
  private zone(): void {
    const { cfg, app, docs } = this;
    this.shares.clear();
    this.zones = cfg.zones.on ? docs.map((d, i) => readZones(d, i ? billFor(app, d).cfg.zones : cfg.zones)) : [];
    this.overlaps = this.zones.flatMap((z) => {
      const cut = new Splitter(z.zones, z.names.length, { ...cfg.zones, over: 'first' }, z.k);
      const by = new Map<string, number>();
      for (const own of z.zones) cut.raws(own.loops).forEach((v, j) => v > 0 && j > own.of && by.set(`${own.of} ${j}`, (by.get(`${own.of} ${j}`) ?? 0) + v));
      return [...by].map(([key, v]) => ((l) => ({ a: z.names[l[0]!]!.name, b: z.names[l[1]!]!.name, area: (v * z.k * z.k) / 1e6 }))(key.split(' ').map(Number))).filter((x) => x.area >= 0.005);
    });
  }
  private split(word: (ko: string) => string): Zoned | null {
    const { cfg, zones, docs } = this;
    this.crossed = { room: 0, wall: 0, line: 0, area: 0, spot: 0 };
    if (!this.bill || !zones.some((z) => z.names.length)) return null;
    // 이름이 없는 구역은 도면이 다르면 다른 구역이다
    const names: string[] = [];
    const homes = zones.map((z, doc) => z.names.map((n) => ((name) => ((i) => (i < 0 ? names.push(name) - 1 : i))(names.indexOf(name)))(n.nameless && doc ? `${docs[doc]!.saveName} ${n.name}` : n.name)));
    const cuts = zones.map((z) => (z.names.length ? new Splitter(z.zones, z.names.length, cfg.zones, z.k) : null));
    const seen = new Map<string, Set<string>>();
    const share = (t: Take): number[] | null => {
      const cut = cuts[t.doc];
      if (!t.on || !cut) return null;
      let got = this.shares.get(t.on);
      if (!got) this.shares.set(t.on, (got = cut.sums(t.on())));
      for (const [k, ids] of got.crossed) ((key) => ((s) => ids.forEach((id) => s.add(id)))(seen.get(key) ?? (seen.set(key, new Set()), seen.get(key)!)))(`${k} ${t.doc} ${t.src}`);
      const out = Array.from({ length: names.length + 3 }, () => 0);
      const own = homes[t.doc]!;
      got.by.forEach((v, i) => (out[i < own.length ? own[i]! : names.length + i - own.length]! += v));
      return out;
    };
    const zoned = zoneBill(this.bill, cfg, { names, share, rough: (t) => !!t.rough, rest: cfg.zones.rest }, word);
    // 방은 여러 물량이 함께 쓴다: 도면마다 가장 많이 센 것
    for (const k of ['room', 'wall', 'line', 'area', 'spot'] as const) {
      const by = [...seen].filter(([key]) => key.startsWith(`${k} `)).map(([key, s]) => ({ doc: key.split(' ')[1]!, n: s.size }));
      this.crossed[k] = k === 'room' ? [...new Set(by.map((x) => x.doc))].reduce((n, d) => n + by.reduce((m, x) => (x.doc === d ? Math.max(m, x.n) : m), 0), 0) : by.reduce((n, x) => n + x.n, 0);
    }
    return zoned;
  }
  count(word: (ko: string) => string = uiText): void {
    const { cfg } = this;
    const live = this.parts.filter((p) => !cfg.off.includes(p.src));
    // 배관 · 배선 수량이 이름마다 센 블록과 기호는 전기 회로에서 다시 넣지 않는다(822차)
    const ran = new Set(live.flatMap((p) => (p.src === 'run' ? p.takes.flatMap((t) => (t.unit === '개' ? [`${p.doc} ${t.name}`] : [])) : [])));
    const all = live.flatMap((p) => p.takes.map((t): Take => ({ ...t, doc: p.doc, src: p.src }))).filter((t) => t.src !== 'load' || !ran.has(`${t.doc} ${t.name}`));
    const bars = (src: string): boolean => all.some((t) => t.name === '철근' && t.src === src && t.qty !== 0);
    const boards = (src: Source): boolean => all.some((t) => t.src === src && (src === 'wall' ? t.name === '석고보드' : t.spec === PLACE.wall && isBoard(t.name)));
    this.asks = { steel: bars('rebar') && (bars('frame') || bars('slab')), board: boards('wall') && boards('room'), tile: all.some((t) => t.src === 'tile') && all.some((t) => t.src === 'room' && isTile(t.name)) };
    const [steel, board, tile] = [cfg.steel ?? 'calc', cfg.board ?? 'wall', cfg.tile ?? 'count'];
    this.takes = all
      .filter((t) => !(this.asks.steel && t.name === '철근' && ((steel === 'calc' && t.src === 'rebar') || (steel === 'drawn' && t.src !== 'rebar'))))
      .filter((t) => !(this.asks.board && ((board === 'wall' && t.src === 'room' && t.spec === PLACE.wall && isBoard(t.name)) || (board === 'room' && t.src === 'wall' && t.name === '석고보드'))))
      .filter((t) => !(this.asks.tile && ((tile === 'count' && t.src === 'room' && isTile(t.name)) || (tile === 'room' && t.src === 'tile'))))
      .map((t) => (cfg.parts || t.src === 'room' || t.src === 'wall' || !['콘크리트', '거푸집'].includes(t.name) ? t : { ...t, spec: '' }));
    this.lost = live.flatMap((p) => (p.src === 'frame' && p.over && !live.some((q) => q.src === 'slab' && q.doc === p.doc && q.over) ? [p.doc] : []));
    this.floors = this.docs.flatMap((_, doc) => ((list) => (new Set(list.map((x) => x.n)).size > 1 ? [{ doc, list }] : []))(live.flatMap((p) => (p.doc === doc && p.times && p.takes.length ? [{ src: p.src, n: p.times }] : []))));
    this.same = live.flatMap((p, i) => live.slice(i + 1).flatMap((q) => (p.src === q.src && p.doc !== q.doc && p.takes.length > 1 && sig(p) === sig(q) ? [{ src: p.src, a: p.doc, b: q.doc }] : [])));
    this.bill = billOf(this.takes, Math.max(1, this.docs.length), cfg.prices, cfg, word);
    for (const g of this.bill.groups) g.items.sort((a, b) => rankOf(a) - rankOf(b) || nameOrder(a.name, b.name) || nameOrder(a.spec, b.spec) || nameOrder(a.unit, b.unit));
    this.zoned = this.split(word);
  }
  /** 그 품목에서 세지 못한 것: 기능마다의 수. brief = 도면에 넣는 표의 좁은 칸에 수만 */
  gapsOf(x: Item, word: (ko: string) => string = uiText, brief = false): string {
    if (!x.least) return '';
    const by = this.parts.filter((p) => x.takes.some((t) => t.doc === p.doc && t.src === p.src && (t.least || t.qty === null)));
    const of = (p: Part): number => x.takes.reduce((m, t) => (t.doc === p.doc && t.src === p.src ? Math.max(m, t.miss ?? p.gaps) : m), 0);
    if (brief) return `${word('세지 못한 것이 있음')} ${by.reduce((n, p) => n + of(p), 0) || ''}`.trim();
    return `${word('세지 못한 것이 있음')}: ${by.map((p) => [...(this.docs.length > 1 ? [this.docs[p.doc]!.saveName] : []), word(SOURCES[p.src]), ...((n) => (n ? [String(n)] : []))(of(p))].join(' ')).join(', ')}`;
  }

  // --- 표와 파일 ----------------------------------------------------------------------

  private more(x: Item, word: (ko: string) => string, brief = false): string {
    return [this.gapsOf(x, word, brief), x.had ? `${word('물량에 이미 든 할증')} ${x.had}%` : '', x.lack ? word(LACKS[x.lack]) : '', this.cfg.split && x.price?.one ? `${word('단가')} ${grouped(x.price.one)}` : '', this.zoneOf(x)?.rough ? word(ROUGH) : ''].filter((s) => s).join(' / ');
  }
  /** 물량을 나눠 보이는 칸들: 구역마다 나누면 구역들, 아니면 모은 도면들(하나면 없다) */
  private leads = (): string[] => this.zoned?.cols.map((c) => c.name) ?? (this.docs.length > 1 ? this.names() : []);
  /** 그 품목의 나눈 것 */
  zoneOf = (x: Item): ZoneItem | undefined => this.zoned?.items.find((z) => z.item === x);
  heads(word: (ko: string) => string): string[] {
    const { split, money } = this.cfg;
    const won = money ? `(${money})` : '';
    const lead = this.leads();
    const many = lead.length > 0;
    return [word('공종'), word('품명'), word('규격'), word('단위'), ...lead, word(many ? '물량의 합' : '물량'), word('할증(%)'), word('수량'), ...(split ? COSTS.flatMap((c) => [`${word(c)} ${word('단가')}${won}`, `${word(c)} ${word('금액')}${won}`]) : [`${word('단가')}${won}`]), `${word('금액')}${won}`, word('비고')];
  }
  /** 줄들. show = 돈의 글을 어떻게 보일지. 엑셀은 식을 끼우므로 칸을 따로 짓는다 */
  sheet(word: (ko: string) => string, show: (s: string) => string = grouped, brief = false): string[][] {
    const { bill, cfg } = this;
    if (!bill) return [];
    const { split } = cfg;
    const money = (v: string | null): string => (v === null ? '' : show(v));
    const { zoned } = this;
    const n = this.leads().length;
    const blank = (k: number): string[] => Array.from({ length: k }, () => '');
    const open = (k: number): string => (k ? `${word('금액이 없는 줄')} ${k}` : '');
    const sums = (name: string, x: Pick<Group, 'cost' | 'all' | 'open'>): string[] => [name, ...blank(6 + n), ...(split ? x.cost.flatMap((c) => ['', Number(c) ? money(c) : '']) : ['']), money(x.all), open(x.open)];
    return [
      this.heads(word),
      ...bill.groups.flatMap((g) => [
        ...g.items.map((x) => [
          g.name, x.name, x.spec, unitText(x.unit, word), ...(n ? (this.zoneOf(x) ?? x).by.map((v) => v ?? '') : []), (x.least && x.sum !== null ? '\u2265 ' : '') + (x.sum ?? '?'), x.waste === '0' ? '' : x.waste, x.qty ?? '?',
          ...(split ? [0, 1, 2].flatMap((i) => [money(x.price?.one === null ? x.price.p[i]! : null), money(x.cost[i]!)]) : [money(unitPrice(x.price))]),
          money(x.all), this.more(x, word, brief),
        ]),
        sums(`${g.name} ${word('소계')}`, g),
      ]),
      sums(word('합계'), bill),
      // 구역마다의 금액: 더하면 위의 합계다
      ...(zoned ? zoned.cols.map((c, i) => [word('구역마다의 금액'), c.name, ...blank(5 + n), ...(split ? zoned.cost[i]!.flatMap((v) => ['', Number(v) ? money(v) : '']) : ['']), money(zoned.all[i]!), open(zoned.open[i]!)]) : []),
    ];
  }
  csv(word: (ko: string) => string): ExtractResult {
    const [columns, ...rows] = this.sheet(word, (s) => s) as [string[], ...string[][]];
    return { columns, rows };
  }
  /** 엑셀의 칸들: 수량 = 물량 × 할증, 금액 = 수량 × 단가, 소계와 합계의 식이 살아 있다. 끝맺는 법도 식에 있다 */
  cells(word: (ko: string) => string): XCell[][] {
    const { bill, cfg } = this;
    if (!bill) return [];
    const n = this.leads().length;
    const rows: XCell[][] = [this.heads(word)];
    const at = (c: number): string => `${column(c)}${rows.length + 1}`;
    const [sum, waste, qty, cash] = [4 + n, 5 + n, 6 + n, 7 + n];
    const last = cash + (cfg.split ? 6 : 1);
    const step = dec(cfg.step)!;
    const fn = { near: 'ROUND', down: 'ROUNDDOWN', up: 'ROUNDUP' }[cfg.tail];
    const digits = step.p || 1 - cfg.step.length;
    const num = (v: string | null, places = v?.split('.')[1]?.length ?? 0, f?: string): XCell => (v === null ? '' : { v, places, ...(f ? { f } : {}) });
    // 7자리에서 한 번 끝맺는다: 스프레드시트의 이진 소수가 꼭 반인 값을 놓치지 않게
    const amount = (price: number, all: string | null): XCell => num(all, step.p, `${fn}(ROUND(${at(qty)}*${at(price)},7),${digits})`);
    const totals: number[] = [];
    const total = (name: string, x: Pick<Group, 'cost' | 'all' | 'open'>, f: (c: number) => string): XCell[] => [name, ...Array.from({ length: cash - 1 }, () => ''), ...(cfg.split ? [0, 1, 2].flatMap((i): XCell[] => ['', num(x.cost[i]!, step.p, f(cash + 2 * i + 1))]) : ['']), num(x.all, step.p, f(last)), x.open ? `${word('금액이 없는 줄')} ${x.open}` : ''];
    for (const g of bill.groups) {
      const from = rows.length + 1;
      for (const x of g.items) {
        const one = x.price?.one ?? null;
        rows.push([
          g.name, x.name, x.spec, unitText(x.unit, word), ...(n ? (this.zoneOf(x) ?? x).by.map((v) => num(v)) : []),
          num(x.sum, undefined, n ? `SUM(${column(4)}${rows.length + 1}:${column(3 + n)}${rows.length + 1})` : undefined), num(x.waste),
          num(x.qty, cfg.places, `ROUND(ROUND(${at(sum)}*(100+${at(waste)})/100,9),${cfg.places})`),
          ...(cfg.split ? [0, 1, 2].flatMap((i): XCell[] => [num(one === null ? (x.price?.p[i] ?? null) : null), x.cost[i] === null ? '' : amount(cash + 2 * i, x.cost[i]!)]) : [num(unitPrice(x.price))]),
          x.all === null ? '' : !cfg.split ? amount(cash, x.all) : num(x.all, step.p, one === null ? `SUM(${[1, 3, 5].map((k) => at(cash + k)).join(',')})` : `${fn}(ROUND(${at(qty)}*${one},7),${digits})`),
          this.more(x, word),
        ]);
      }
      totals.push(rows.length + 1);
      rows.push(total(`${g.name} ${word('소계')}`, g, (c) => `SUM(${column(c)}${from}:${column(c)}${rows.length})`));
    }
    rows.push(total(word('합계'), bill, (c) => totals.map((r) => `${column(c)}${r}`).join('+')));
    return rows;
  }
  /**
   * 구역마다 한 장과, 그것을 모두 더한 첫 장(832차). 구역의 장은 물량이 수이고 수량과 금액은 식이다. 구역마다 끝맺으면 온 합과 끝자리가 어긋나는 만큼은 식의 끝에 적혀 있다.
   * 첫 장의 물량 · 수량 · 금액은 모두 구역의 장들을 더하는 식이다
   */
  book(word: (ko: string) => string): XSheet[] {
    const { bill, cfg, zoned } = this;
    if (!bill || !zoned) return [];
    const { split, places } = cfg;
    const won = cfg.money ? `(${cfg.money})` : '';
    const step = dec(cfg.step)!;
    const fn = { near: 'ROUND', down: 'ROUNDDOWN', up: 'ROUNDUP' }[cfg.tail];
    const digits = step.p || 1 - cfg.step.length;
    const names = sheetNames([word('모두'), ...zoned.cols.map((c) => c.name)]);
    const head = [word('공종'), word('품명'), word('규격'), word('단위'), word('물량'), word('할증(%)'), word('수량'), ...(split ? COSTS.flatMap((c) => [`${word(c)} ${word('단가')}${won}`, `${word(c)} ${word('금액')}${won}`]) : [`${word('단가')}${won}`]), `${word('금액')}${won}`, word('비고')];
    const last = split ? 13 : 8;
    const widths = head.map((_, i) => (i === 1 ? 26 : i < 3 ? 18 : i === head.length - 1 ? 40 : 13));
    const num = (v: string | null, p = v?.split('.')[1]?.length ?? 0, f?: string): XCell => (v === null ? '' : { v, places: p, ...(f ? { f } : {}) });
    const cash = (q: string, price: string): string => plainText(cashOf(dec(q)!.n, price, cfg), step.p);
    /** 품목의 줄이 저마다의 장에서 몇째 줄인지 */
    const at = zoned.cols.map(() => new Map<ZoneItem, number>());
    const byItem = new Map(zoned.items.map((z) => [z.item, z]));
    /** 품목의 줄들과 소계와 합계 */
    const lay = (row: (z: ZoneItem, r: number) => XCell[] | null, sums: (items: ZoneItem[]) => { cost: string[]; all: string; open: number }): XCell[][] => {
      const rows: XCell[][] = [head];
      const totals: number[] = [];
      const total = (name: string, list: ZoneItem[], f: (c: string) => string): XCell[] => ((s) => [name, '', '', '', '', '', '', ...(split ? [0, 1, 2].flatMap((i): XCell[] => ['', num(s.cost[i]!, step.p, f(column(8 + 2 * i)))]) : ['']), num(s.all, step.p, f(column(last))), s.open ? `${word('금액이 없는 줄')} ${s.open}` : ''])(sums(list));
      const every: ZoneItem[] = [];
      for (const g of bill.groups) {
        const from = rows.length + 1;
        const own = g.items.flatMap((x) => ((z) => ((r) => (r ? (rows.push([g.name, x.name, x.spec, unitText(x.unit, word), ...r]), [z]) : []))(row(z, rows.length + 1)))(byItem.get(x)!));
        if (!own.length) continue;
        every.push(...own);
        totals.push(rows.length + 1);
        rows.push(total(`${g.name} ${word('소계')}`, own, (c) => `SUM(${c}${from}:${c}${rows.length})`));
      }
      rows.push(total(word('합계'), every, (c) => totals.map((r) => `${c}${r}`).join('+') || '0'));
      return rows;
    };
    const add = (l: readonly (string | null)[]): string => plainText(l.reduce((n, v) => n + (v === null ? 0n : dec(v)!.n), 0n), step.p);
    const priced = (x: Item): XCell[] => (split ? [0, 1, 2].map((i) => num(x.price?.one == null ? (x.price?.p[i] ?? null) : null)) : [num(unitPrice(x.price))]);
    const more = (z: ZoneItem): string => this.more(z.item, word);
    const sheets = zoned.cols.map((_, j) => lay((z, r) => {
      const { item: x } = z;
      // 물량을 모르는 품목은 나누지 않은 것의 장에 말과 함께 남긴다
      if (x.sum === null && zoned.cols[j]!.kind === 'none') return ['', num(x.waste), '?', ...(split ? [0, 1, 2].flatMap((i): XCell[] => [priced(x)[i]!, '']) : priced(x)), '', more(z)];
      if (z.by[j] === null) return null;
      at[j]!.set(z, r);
      const [by, qty] = [z.by[j]!, z.qty[j]!];
      const mine = plainText(orderOf(dec(by)!.n, by.split('.')[1]?.length ?? 0, x.waste, places), places);
      const one = x.price?.one ?? null;
      const price = priced(x);
      const money = (want: string | null, p: string | null, cell: string): XCell => (want === null || p === null ? '' : num(want, step.p, `${fn}(ROUND(G${r}*${cell},7),${digits})${offText(want, cash(qty, p))}`));
      return [
        num(by), num(x.waste), num(qty, places, `ROUND(ROUND(E${r}*(100+F${r})/100,9),${places})${offText(qty, mine)}`),
        ...(split ? [0, 1, 2].flatMap((i): XCell[] => [price[i]!, money(z.cost[j]![i]!, one === null ? (x.price?.p[i] ?? null) : null, `${column(7 + 2 * i)}${r}`)]) : price),
        z.all[j] === null ? '' : !split ? money(z.all[j]!, unitPrice(x.price), `H${r}`) : one === null ? num(z.all[j]!, step.p, `SUM(I${r},K${r},M${r})`) : money(z.all[j]!, one, one),
        more(z),
      ];
    }, (list) => ({ cost: [0, 1, 2].map((c) => add(list.map((z) => z.cost[j]![c]!))), all: add(list.map((z) => z.all[j]!)), open: list.filter((z) => z.all[j] === null).length })));
    const from = (z: ZoneItem, c: string): string => at.flatMap((m, j) => ((r) => (r ? [`'${names[j + 1]!.replace(/'/g, "''")}'!${c}${r}`] : []))(m.get(z))).join('+');
    const all = lay((z) => {
      const { item: x } = z;
      const price = priced(x);
      const sum = (v: string | null, c: string, p?: number): XCell => (v === null ? '' : ((f) => num(v, p, f || undefined))(from(z, c)));
      return [
        sum(x.sum, 'E', x.unit === 't' ? 6 : 3), num(x.waste), sum(x.qty, 'G', places),
        ...(split ? [0, 1, 2].flatMap((i): XCell[] => [price[i]!, sum(x.cost[i]!, column(8 + 2 * i), step.p)]) : price),
        sum(x.all, column(last), step.p), more(z),
      ];
    }, (list) => ({ cost: [0, 1, 2].map((c) => add(list.map((z) => z.item.cost[c]!))), all: add(list.map((z) => z.item.all)), open: list.filter((z) => z.item.all === null).length }));
    // 구역마다의 금액
    zoned.cols.forEach((c, j) => all.push([word('구역마다의 금액'), c.name, '', '', '', '', '', ...(split ? [0, 1, 2].flatMap((i): XCell[] => ['', num(zoned.cost[j]![i]!, step.p, `'${names[j + 1]!.replace(/'/g, "''")}'!${column(8 + 2 * i)}${sheets[j]!.length}`)]) : ['']), num(zoned.all[j]!, step.p, `'${names[j + 1]!.replace(/'/g, "''")}'!${column(last)}${sheets[j]!.length}`), zoned.open[j] ? `${word('금액이 없는 줄')} ${zoned.open[j]}` : '']));
    return [all, ...sheets].map((rows, i) => ({ name: names[i]!, rows, widths }));
  }
  private words = (): Promise<(ko: string) => string> => sheetWord(this.app, (w) => void (TABLE_WORDS.forEach(w), this.count(w), this.sheet(w), this.count()));
  private texts(word: (ko: string) => string): string[][] {
    this.count(word);
    const s = this.sheet(word, grouped, true);
    this.count();
    return [s[0]!.map((_, i) => (i ? '' : word('물량 내역서'))), ...s];
  }
  /** 넣은 표에 적어 둘 것: 쓴 단가와, 지금 있는 품목에서 고친 것만 */
  private marked(): BillCfg {
    const { bill, cfg } = this;
    const items = bill?.groups.flatMap((g) => g.items) ?? [];
    const used = new Set(items.flatMap((x) => (x.price ? [x.price] : [])));
    const ids = new Set(items.flatMap((x) => x.ids));
    return { ...cfg, docs: this.names().slice(1), had: this.haves(), prices: cfg.prices.filter((p) => used.has(p)), own: Object.fromEntries(Object.entries(cfg.own).filter(([id]) => ids.has(id)).map(([id, v]) => [id, v.p?.some((w) => w !== null) ? v : { ...v, p: undefined }])) };
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || 2.5;
    const xdata = [tableMark(this.marked())];
    const handle = await placeTable(app, st, ctx, 'BILLQTY', h, async (picked) => {
      if (picked && this.late) await this.load();
      return app.active === st && !ctx.signal?.aborted && this.bill?.groups.length ? this.texts(word) : null;
    }, { xdata });
    if (handle) [this.table, this.gens[0]] = [handle, st.gen];
    return !!handle;
  }
  get tabled(): boolean {
    return !!placedTable(this.st.doc, this.placed()?.handle);
  }
  /** 넣은 표가 지금과 다른지. 함께 모은 도면이 닫혀 있거나 아직 세지 않은 물량이 있으면 알 수 없어 거짓 */
  async tableLate(): Promise<boolean> {
    const t = placedTable(this.st.doc, this.placed()?.handle);
    if (!t || this.shut.length || this.gone.length || this.cut || !this.bill) return false;
    const word = await this.words();
    return tableDiffers(this.st.doc, t, () => this.texts(word));
  }
  async refit(ctx: CommandContext): Promise<boolean> {
    const { app, st } = this;
    if (this.late) await this.load();
    const word = await this.words();
    const t = placedTable(st.doc, this.placed()?.handle);
    const ops = t && app.active === st && !ctx.signal?.aborted && this.bill && !this.shut.length && !this.gone.length && !this.cut ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'BILLQTY', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== BILL_APP), tableMark(this.marked())] } } : o)), group: ctx.group });
    this.gens[0] = st.gen;
    return ops.length > 0;
  }
}
/** 처음 값: 돈의 이름과 끝수는 화면의 언어로 짐작한다. 고칠 수 있다 */
function firstCfg(): BillCfg {
  const lang = currentLanguage(typeof location === 'undefined' ? '/' : location.href);
  return { ...cfgOf(null), ...(lang === 'ko' ? { money: '원' } : lang === 'ja' ? { money: '円' } : { step: '0.01' }) };
}
const sig = (p: Part): string => p.takes.map((t) => [t.label, t.name, t.spec, t.qty].join()).join(';');
const column = (i: number): string => (i >= 26 ? column(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
/** 단위의 글. 낱개는 한국어에서만 「장」과 「개」를 가려 적는다: 벽돌의 「장」을 종이의 낱말로 옮기지 않으려고 */
export const unitText = (u: string, word: (ko: string) => string): string => (u === '개' ? word(u) : u === '장' ? ((w) => (w === '개' ? u : w))(word('개')) : u);
const ORDER = ['깎기(자연 상태)', '쌓기(다진 상태)', '잡석', '버림콘크리트', '콘크리트', '거푸집', '철근', '석고보드', '스터드', '러너'];
/** 골조는 정한 차례로, 마감은 바닥 · 걸레받이 · 벽 · 천장의 차례로 */
const rankOf = ({ takes: [t] }: Item): number => (t!.src === 'room' ? Object.values(PLACE).indexOf(t!.spec) : ORDER.indexOf(t!.name));
export const COSTS = ['재료비', '노무비', '경비'] as const;
export const LACKS = { price: '단가 없음', twice: '단가표에 값이 다른 줄이 둘', unit: '단가의 단위가 다름', qty: '물량을 모름' } as const;
/** 온 합에서만 뜻이 있는 장수를 나눈 것 */
export const ROUGH = '온 합을 몫으로 나눈 어림';
const TABLE_WORDS = ['구역마다의 금액', '구역 밖', '구역이 겹친 데', '구역으로 나누지 않음', ROUGH, '물량 내역서', '공종', '품명', '규격', '단위', '물량', '물량의 합', '할증(%)', '수량', '단가', '금액', '비고', '소계', '합계', '금액이 없는 줄', '세지 못한 것이 있음', '물량에 이미 든 할증', '장', '개', ...COSTS, ...Object.values(LACKS), ...Object.values(SOURCES)];

/** 붙여 넣은 글이나 CSV의 칸들 */
export const rowsOf = (text: string): string[][] => parseCsv(text).map((r) => r.map((s) => s.trim())).filter((r) => r.some((s) => s));
/** 앞에 저장한 내역서(CSV나 엑셀의 줄들)에서 품목들. 머리글은 화면의 언어나 한국어. 내역서가 아니면 null */
export function oldOf(rows: readonly (readonly string[])[]): Old[] | null {
  const find = (r: readonly string[], ko: string): number => r.findIndex((s) => [ko, uiText(ko)].some((w) => s === w || (ko === '금액' && s.startsWith(`${w}(`))));
  const i = rows.findIndex((r) => ['품명', '규격', '단위', '수량', '금액'].every((w) => find(r, w) >= 0));
  if (i < 0) return null;
  const [name, spec, unit, qty, all] = ['품명', '규격', '단위', '수량', '금액'].map((w) => find(rows[i]!, w)) as [number, number, number, number, number];
  return rows.slice(i + 1).flatMap((r) => (r[name] ? [{ name: r[name], spec: r[spec] ?? '', unit: r[unit] ?? '', qty: r[qty] === '?' ? '' : (r[qty] ?? ''), all: r[all] ?? '' }] : []));
}

const sets = new WeakMap<DocState, BillQty>();
export function billFor(app: App, st: DocState): BillQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new BillQty(app, st)));
  return s;
}
const mine = async (_: App, st: DocState): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s?.tabled || s.shut.length) return [];
  if (s.late && !(await s.load())) return [];
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 물량 내역서'), fix: (ctx) => s.refit(ctx) }] : [];
};
lateLists.add(mine);
