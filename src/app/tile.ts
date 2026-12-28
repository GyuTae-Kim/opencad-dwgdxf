/**
 * 타일 나누기(TILELAYOUT — 820차)의 차례: 넣은 전개도의 벽과 방의 바닥과 고른 닫힌 도형에 줄눈을 긋고, 온 장 · 자른 장 · 드는 장수를 낸다. 자르기와 셈은 edit/tile, 판은 tile-ui.ts
 * 이미 있는 셈을 부른다: 벽의 폭과 문 · 창은 넣은 전개도(elev.ts)에 적힌 것, 바닥은 전개도가 읽은 방의 둘레, 닫힌 도형은 면적 명령과 같은 고리. AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다
 *  - 타일의 규격은 앱이 정하지 않는다: 넣지 않은 면은 세지 않는다. 높이를 모르는 문과 창은 벽으로 보고 세고, 그렇다고 말한다(모자라지 않게)
 *  - 그림 하나가 블록 하나이고 면의 지문이 적혀 있다: 전개도나 평면이 바뀌면 옛것이라고 말하고 맞춘다. 사람이 블록 안을 고친 그림은 묻지 않고 바꾸지 않는다
 */
import { type BlockDef, type Entity, type InsertEntity, type Layer, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { missingAppOps } from '../edit/editcmds2/appid';
import { drawable } from '../edit/elev/draw';
import { TILE_APP } from '../edit/elev/name';
import type { ExtractResult } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { cross, far } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import { type Box, axisOf, floorFace, inset, printOf, samePrint, wallFace } from '../edit/tile/faces';
import { type Face, type Kind, type Laid, type Lay, type Shift, type Tile, anchorOf, betterShift, gridOf, layFace, linesOf, outOf, phase, thinIn, turnLay, turned, withSpare } from '../edit/tile/lay';
import { type Group, type Own, type Spec, type TileCfg, type TileMark, GROUPS, cfgOf, readTableMark, readTileMark, sameLay, tableMark, tileMark } from '../edit/tile/mark';
import { type Bit, type Reuse, reuseOf } from '../edit/tile/reuse';
import type { App, CommandContext } from './app';
import { entityRings } from './commands';
import type { DocState } from './docstate';
import { currentProps } from './draw';
import { type ElevRoom, type Elevs, elevsOf } from './elev';
import type { LateThing } from './drawnlate';
import { smallestOf, sumOf, upright } from './drawnblock';
import { sheetWord } from './drawntext';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { inRing } from './plandim';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

const KEY = 'opencad.tile.v1';
type Word = (ko: string) => string;

/** 타일을 나눌 수 있는 면 */
export interface Side {
  key: string;
  group: Group;
  /** 「욕실 A」 · 「욕실 바닥면」 */
  name: string;
  /** 같은 방의 것끼리 */
  room: string;
  letter: string;
  on: boolean;
  /** 면의 (0, 0)이 도면의 어디이고 얼마나 돌았는지, 도면 단위 하나의 mm */
  o: Vec2;
  turn: number;
  k: number;
  space: string;
  /** 글자 높이(mm) */
  th: number;
  face: Face;
  /** 높이를 몰라 벽으로 본 개구부, 깊이를 모르는 옆면의 수 */
  dark: number;
  blind: number;
  bent: boolean;
  /** 벽: 전개도의 묶음과 차례, 평면에서의 왼쪽 끝과 오른쪽으로 가는 쪽, 다음 벽과 안쪽 구석으로 만나는지 */
  wall?: { id: string; i: number; from: Vec2 | null; right: Vec2 | null; inner: boolean };
}
export interface Done {
  side: Side;
  tile: Tile;
  lay: Lay;
  got: Laid;
  /** 구석을 돌아 이어지는 벽이면 앞 벽과, 앞 벽에서 자르고 남은 것으로 채운 칸의 수(822차) */
  from?: { prev: Done; one: number };
}
export interface Sum {
  group: Group;
  spec: Spec;
  list: Done[];
  full: number;
  cut: number;
  /** 자른 장 가운데 한 장을 잘라 두 벽에 붙이는 것 */
  one: number;
  /** mm² */
  area: number;
  /** 조각을 다시 쓸 때. 톱날의 폭을 넣지 않았으면 null */
  again: Reuse | null;
  /** 드는 장수와 여유를 더한 것 */
  need: number;
  order: number;
  /** 높이를 모르는 개구부를 벽으로 본 면이 있다 */
  loose: number;
}
/** 줄눈이 만나는 자리 하나 */
export interface Meet {
  a: Side;
  b: Side;
  /** 어긋난 만큼(mm). 'size' = 타일의 걸음이 달라 맞지 않음, 'slip' = 줄마다 밀려 견줄 수 없음 */
  off: number | 'size' | 'slip';
  /** 구석의 두 조각의 폭 */
  ends?: [number, number];
  /** 구석을 돌아 이어졌다. true = 두 조각이 한 장에서 난다 */
  turn?: boolean;
  /** b의 시작을 이만큼 옮기면 맞는다 */
  fix?: number;
}
interface Drawn {
  e: InsertEntity;
  space: string;
  m: TileMark;
}

export class Tiles {
  cfg: TileCfg;
  sides: Side[] = [];
  done: Done[] = [];
  sums: Sum[] = [];
  drawn: Drawn[] = [];
  elevs: Elevs;
  kept = { hand: 0, locked: 0, gone: 0 };
  private gen = -1;
  private table: string | null = null;
  private shifts = new Map<string, Shift | null>();

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    this.elevs = elevsOf(app, st);
    this.drawn = this.marks();
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : (readTableMark(this.placed()) ?? this.drawn.map((d) => d.m.cfg).find((c) => c) ?? cfgOf(null));
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  private marks(): Drawn[] {
    const out: Drawn[] = [];
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.type === 'INSERT' && e.xdata) ((m) => m && out.push({ e, space, m }))(readTileMark(e));
    return out;
  }
  private placed(): Entity | undefined {
    const t = this.table ? this.st.doc.entityIndex.get(this.table) : undefined;
    if (t) return t;
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.xdata && readTableMark(e)) return ((this.table = e.handle), e);
    return undefined;
  }
  set(to: Partial<TileCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    this.load();
  }
  spec(g: Group, to: Partial<Spec>): void {
    this.set({ [g]: { ...this.cfg[g], ...to } });
  }
  /** 그 면만 다르게 */
  own(key: string, to: Partial<Own>): void {
    const had = this.cfg.own.find((o) => o.key === key);
    this.set({ own: [...this.cfg.own.filter((o) => o !== had), { ...had, ...to, key }] });
  }
  /** 그 면만의 값을 모두 버린다 */
  plain(key: string): void {
    this.set({ own: this.cfg.own.filter((o) => o.key !== key) });
  }
  pick(s: Side, on: boolean): void {
    const { cfg } = this;
    if (s.group === 'wall') this.set({ walls: [...cfg.walls.filter(([id, i]) => id !== s.wall!.id || i !== s.wall!.i), ...(on ? [[s.wall!.id, s.wall!.i] as [string, number]] : [])] });
    else if (s.group === 'shape') this.set({ shapes: on ? cfg.shapes : cfg.shapes.filter((h) => `s:${h}` !== s.key) });
    else {
      const r = this.roomOf(s)!;
      const rest = cfg.floors.filter((f) => this.floorRoom(f) !== r);
      this.set({ floors: on ? [...rest, { ...r.at, name: r.name }] : rest });
    }
  }

  // --- 면 ---------------------------------------------------------------------------------

  private roomOf = (s: Side): ElevRoom | undefined => this.elevs.rooms.find((r) => `f:${r.no}` === s.key);
  /** 고른 바닥이 지금의 어느 방인지: 그 자리의 방. 이름이 다르거나 없으면 이름이 같은 하나뿐인 방 */
  private floorRoom(f: TileCfg['floors'][number]): ElevRoom | undefined {
    const at = this.elevs.where(f);
    const here = this.elevs.rooms.find((r) => inRing(r.ring, at));
    if (here && (!f.name || !here.name || here.name === f.name)) return here;
    const same = f.name ? this.elevs.rooms.filter((r) => r.name === f.name) : [];
    return same.length === 1 ? same[0] : undefined;
  }
  /** 도면을 읽고 나눈다 */
  load(): void {
    const { st, app, cfg } = this;
    this.elevs = elevsOf(app, st);
    this.gen = st.gen;
    this.drawn = this.marks();
    this.shifts.clear();
    const floors = new Set(cfg.floors.flatMap((f) => this.floorRoom(f) ?? []));
    this.sides = [...this.walls(floors), ...this.floors(floors), ...this.shapes()];
    const list = this.sides.filter((side) => side.on && this.tileOf(side.group) && side.face.parts.length);
    const prevs = this.turns(list);
    const by = new Map<Side, Done>();
    const make = (side: Side): Done => {
      const had = by.get(side);
      if (had) return had;
      const tile = this.tileOf(side.group)!;
      const prev = prevs.has(side) ? make(prevs.get(side)!) : null;
      const saw = cfg.kerf ?? 0;
      const lay = prev ? turnLay(prev.side.face, tile, prev.lay, side.face, saw) : this.layOf(side);
      const d: Done = { side, tile, lay, got: layFace(side.face, tile, lay), ...(prev ? { from: { prev, one: cfg.kerf === null ? 0 : turned(prev.side.face, tile, prev.lay, side.face, lay, saw) } } : {}) };
      by.set(side, d);
      return d;
    };
    this.done = list.map(make);
    this.count();
  }
  /** 구석을 돌아 이어지는 벽 → 앞 벽(822차). 그 벽만의 값이 있는 벽과, 앞 벽에 붙이지 않는 벽에서 새로 시작한다. 한 바퀴가 다 이어지면 첫 벽에서 시작한다 */
  private turns(list: readonly Side[]): Map<Side, Side> {
    const out = new Map<Side, Side>();
    if (!this.cfg.wrap) return out;
    for (const id of new Set(list.flatMap((s) => (s.wall ? [s.wall.id] : [])))) {
      const own = list.filter((s) => s.wall?.id === id).sort((a, b) => a.wall!.i - b.wall!.i);
      const of = this.elevs.placed.find((p) => p.m.id === id)!.m.of;
      for (const s of own) ((prev) => prev && prev !== s && !this.ownOf(s) && out.set(s, prev))(own.find((q) => (q.wall!.i + 1) % of === s.wall!.i));
      if (own.length && own.every((s) => out.has(s))) out.delete(own[0]!);
    }
    return out;
  }
  /** 이어 붙인 벽들의 첫 벽 */
  headOf = (d: Done): Done => (d.from ? this.headOf(d.from.prev) : d);
  tileOf = (g: Group): Tile | null => ((s) => (s.w && s.h && s.g !== null ? { w: s.w, h: s.h, g: s.g } : null))(this.cfg[g]);
  /** 도면과 넣은 값에 적는 이름표: 바닥은 방의 이름과, 같은 이름 가운데 몇째인지. 평면을 옮겨도 같다 */
  private keyOf = (s: Side): string => (s.group === 'floor' ? ((r) => `f:${r.name}#${this.elevs.rooms.filter((x) => x.name === r.name).indexOf(r)}`)(this.roomOf(s)!) : s.key);
  ownOf = (s: Side): Own | undefined => this.cfg.own.find((o) => o.key === this.keyOf(s));
  setOwn = (s: Side, to: Partial<Own> | null): void => (to ? this.own(this.keyOf(s), to) : this.plain(this.keyOf(s)));
  private layOf(s: Side): Lay {
    const spec = this.cfg[s.group];
    const own = this.ownOf(s);
    return { bond: spec.bond, sx: own?.sx ?? spec.sx, sy: own?.sy ?? spec.sy, p: own?.p ?? { x: 0, y: 0 }, dx: own?.dx ?? 0, dy: own?.dy ?? 0 };
  }
  /** 넣은 전개도의 벽들. 한 벽을 두 번 넣었으면 하나만 */
  private walls(floors: ReadonlySet<ElevRoom>): Side[] {
    const { cfg, elevs } = this;
    const { k } = elevs;
    const seen = new Set<string>();
    const on = new Set(cfg.walls.map(([id, i]) => `w:${id}:${i}`));
    const all = elevs.placed.flatMap((p) => {
      if (p.m.view === 'sign') return [];
      const f = elevs.held.get(p.m.id);
      const live = elevs.lettersOf(p.m.id);
      let ox = 0;
      return p.m.spec!.walls.flatMap((w, n) => {
        const i = p.m.view === 'strip' ? n : p.m.i;
        const x = ox;
        ox += w.w;
        const key = `w:${p.m.id}:${i}`;
        const same = `${f && f.room >= 0 ? `#${f.room}` : `${p.m.spec!.name}|${p.m.id}`}|${w.letter}`;
        if (seen.has(same)) return [];
        seen.add(same);
        return [{ p, w, i, x, key, live: live?.[i] ?? null, next: live?.[(i + 1) % live.length] ?? null, of: p.m.of }];
      });
    });
    const has = (id: string, i: number): boolean => on.has(`w:${id}:${i}`);
    return all.map(({ p, w, i, x, key, live, next, of }): Side => {
      const s = p.m.spec!;
      const { e } = p;
      const t = cfg.wall.t ?? 0;
      /** 옆 벽의 타일이 먼저면 그 두께만큼 짧고, 바깥 모서리에서는 그만큼 길다 */
      const ahead = (j: number): boolean => (i % 2 === j % 2 ? i < j : cfg.lap === 'odd' ? i % 2 === 0 : i % 2 === 1);
      const inner = (a: ElevRoom['walls'][number] | null, b: ElevRoom['walls'][number] | null): boolean => !a || !b || cross(a.look, b.look) <= 0;
      const prev = elevs.lettersOf(p.m.id)?.[(i + of - 1) % of] ?? null;
      const trim = (j: number, inn: boolean): number => (cfg.lap === 'none' || !t || !has(p.m.id, j) || j === i || ahead(j) ? 0 : inn ? t : -t);
      const room = elevs.rooms[elevs.held.get(p.m.id)?.room ?? -1];
      const under = cfg.under === 'floor' && cfg.base === 0 && !!room && floors.has(room) ? (cfg.floor.t ?? 0) : 0;
      const opens = w.opens.map((o) => ({ o, z: drawable(o, s.tall) }));
      // 819차에 넣은 그림에는 옆면의 깊이가 없다: 지금의 평면에서 읽는다
      const steps = w.steps.map((q, n) => ({ x: q.x, k: q.k, d: q.d ?? ((v) => (v && v.steps.length === w.steps.length && Math.abs(v.steps[n]!.x - q.x) < 2 ? (v.steps[n]!.d ?? null) : null))(live) }));
      const wide = steps.filter((q, n) => q.k !== 'bend' && q.d === null && !steps.some((r, m) => m !== n && r.k === q.k && r.d === null && Math.abs(r.x - q.x) > 5 && Math.abs(r.x - q.x) < 650));
      const face = wallFace({ w: w.w, y0: cfg.base + under, y1: Math.min(s.tall, cfg.top ?? s.tall), cut: [trim((i + of - 1) % of, inner(prev, live)), trim((i + 1) % of, inner(live, next))], steps, opens: opens.flatMap(({ o, z }): Box[] => (z ? [[o.x0, z.z0, o.x1, z.z1]] : [])) });
      const r = e.rotation;
      return {
        key, group: 'wall', name: `${s.name} ${w.letter}`.trim(), room: room ? `#${room.no}` : p.m.id, letter: w.letter, on: on.has(key), face, turn: r, k, space: p.space,
        o: { x: e.insert.x + (Math.cos(r) * x * e.scale.x) / k, y: e.insert.y + (Math.sin(r) * x * e.scale.x) / k },
        th: 1.6 * s.scale, dark: opens.filter((q) => !q.z).length, blind: wide.length, bent: !!live?.wall.bent,
        wall: { id: p.m.id, i, from: live?.line[0] ?? null, right: live ? { x: live.look.y, y: -live.look.x } : null, inner: inner(live, next) },
      };
    });
  }
  private floors(on: ReadonlySet<ElevRoom>): Side[] {
    const { cfg, elevs, st } = this;
    const { k } = elevs;
    const th = 1.6 * (smallestOf(st.doc, k) || 100);
    return elevs.rooms.map((r): Side => {
      const t = cfg.under === 'wall' && cfg.base === 0 ? (cfg.wall.t ?? 0) : 0;
      // 벽의 타일을 먼저 붙이면 바닥이 그 두께만큼 좁다. 타일을 붙이는 벽만
      const tiled = t ? cfg.walls.flatMap(([id, i]) => (elevs.held.get(id)?.room === r.no - 1 ? (elevs.lettersOf(id)?.[i]?.line ?? []) : [])) : [];
      const by = r.ring.map((p, i) => (t && !r.gates[i] && [p, r.ring[(i + 1) % r.ring.length]!].every((q) => tiled.some((v) => far(v, q) * k < 6)) ? t / k : 0));
      const ring = by.some((v) => v) ? inset(r.ring, by) : r.ring;
      const turn = axisOf(r.ring);
      const { face, o } = floorFace([ring, ...r.inner], turn, k);
      return { key: `f:${r.no}`, group: 'floor', name: `${r.name || uiFill('방 {0}', String(r.no))} ${uiText('바닥면')}`, room: `#${r.no}`, letter: '', on: on.has(r), face, o, turn, k, space: MODEL_SPACE, th, dark: 0, blind: 0, bent: r.walls.some((w) => w.wall.bent) };
    });
  }
  /** 고른 닫힌 도형. 다른 것 안에 든 것은 그것의 구멍이다 */
  private shapes(): Side[] {
    const { cfg, st, elevs } = this;
    const { k } = elevs;
    const all = cfg.shapes.flatMap((h) => {
      const e = st.doc.entityIndex.get(h);
      const rings = e && entityRings(e)?.map((l) => Array.from({ length: l.length >> 1 }, (_, i) => ({ x: l[2 * i]!, y: l[2 * i + 1]! })));
      return e && rings?.length ? [{ h, rings }] : [];
    });
    const th = 1.6 * (smallestOf(st.doc, k) || 100);
    return all.flatMap(({ h, rings }, i): Side[] => {
      const inside = (p: readonly Vec2[], q: readonly Vec2[]): boolean => p.every((v) => inRing(q, v));
      if (all.some((o) => o.h !== h && inside(rings[0]!, o.rings[0]!))) return [];
      const holes = all.flatMap((o) => (o.h !== h && inside(o.rings[0]!, rings[0]!) ? o.rings : []));
      const turn = axisOf(rings[0]!);
      const { face, o } = floorFace([...rings, ...holes], turn, k);
      return [{ key: `s:${h}`, group: 'shape', name: uiFill('도형 {0}', String(i + 1)), room: 's', letter: '', on: true, face, o, turn, k, space: MODEL_SPACE, th, dark: 0, blind: 0, bent: false }];
    });
  }

  // --- 셈 ---------------------------------------------------------------------------------

  private count(): void {
    const { cfg } = this;
    this.sums = GROUPS.flatMap((group): Sum[] => {
      const list = this.done.filter((d) => d.side.group === group);
      if (!list.length) return [];
      const [full, cut, area] = [list.reduce((n, d) => n + d.got.full, 0), list.reduce((n, d) => n + d.got.cut, 0), list.reduce((n, d) => n + d.got.area, 0)];
      const one = list.reduce((n, d) => n + (d.from?.one ?? 0), 0);
      const { tile } = list[0]!;
      const bits = list.flatMap((d) => d.got.spots.map(({ piece }): Bit => ({ w: piece.w, h: piece.h, area: piece.area, ...(piece.notch ? { notch: piece.notch } : piece.kind === 'rect' ? {} : { notch: { w: 0, h: 0 } }) })));
      const again = cfg.kerf === null ? null : ((r) => ({ n: full + Math.min(r.n, cut - one), least: full + r.least }))(reuseOf(bits, tile.w, tile.h, cfg.kerf, cfg.turn));
      const need = cfg.reuse && again ? again.n : full + cut - one;
      return [{ group, spec: cfg[group], list, full, cut, one, area, again, need, order: withSpare(need, cfg.spare), loose: list.reduce((n, d) => n + d.side.dark + d.side.blind, 0) }];
    });
  }
  /** 좁은 조각들 */
  thin = (d: Done): Laid['spots'] => (this.cfg.least === null ? [] : thinIn(d.got, this.cfg.least));
  /** 시작을 얼마나 옮기면 좁은 조각이 없어지는지. 한 번 셈한 것은 기억한다 */
  better(of: Done): Shift | null {
    const { least, kerf } = this.cfg;
    if (least === null) return null;
    const d = this.headOf(of);
    // 구석을 돌아 이어진 벽들은 함께 옮겨진다
    const rest: Done[] = [];
    for (let x: Done | undefined = d; (x = this.done.find((y) => y.from?.prev === x)); ) rest.push(x);
    const row = (lay: Lay): { face: Face; lay: Lay }[] => rest.reduce((l, x) => ((p) => [...l, { face: x.side.face, lay: turnLay(p.face, d.tile, p.lay, x.side.face, kerf ?? 0) }])(l.at(-1)!), [{ face: d.side.face, lay }]);
    if (!this.shifts.has(d.side.key)) this.shifts.set(d.side.key, betterShift(d.side.face, d.tile, d.lay, least, row));
    return this.shifts.get(d.side.key)!;
  }
  /** 벽과 벽의 구석, 벽과 바닥에서 줄눈이 이어지는지 */
  meets(): Meet[] {
    const out: Meet[] = [];
    const walls = this.done.filter((d) => d.side.wall);
    /** 구석에 닿은 조각의 폭: 줄눈에 닿았으면 온 폭 */
    const endOf = (d: Done, right: boolean): number => {
      const g = gridOf(d.side.face, d.tile, d.lay);
      const xs = d.side.face.parts.flat(2).map((p) => p.x);
      const step = d.tile.w + d.tile.g;
      const v = ((((right ? Math.max(...xs) : Math.min(...xs)) - g.ox) % step) + step) % step;
      const w = right ? (v > d.tile.w || v < 0.5 ? d.tile.w : v) : v >= d.tile.w - 0.5 ? d.tile.w : d.tile.w - v;
      return Math.round(w * 10) / 10;
    };
    for (const a of walls) {
      const { id, i } = a.side.wall!;
      const mates = walls.filter((d) => d.side.wall!.id === id);
      const of = this.elevs.placed.find((p) => p.m.id === id)!.m.of;
      const b = mates.find((d) => d.side.wall!.i === (i + 1) % of);
      if (!b || b === a) continue;
      const [ga, gb] = [gridOf(a.side.face, a.tile, a.lay), gridOf(b.side.face, b.tile, b.lay)];
      const off = a.lay.bond === 'diag' ? ('slip' as const) : phase(ga.oy - gb.oy, a.tile.h + a.tile.g);
      out.push({ a: a.side, b: b.side, off, ...(a.lay.bond === 'stack' ? { ends: [endOf(a, true), endOf(b, false)] as [number, number] } : {}), ...(b.from?.prev === a ? { turn: b.from.one > 0 } : {}) });
    }
    for (const f of this.done.filter((d) => d.side.group === 'floor'))
      for (const w of walls) {
        const { from, right } = w.side.wall!;
        if (w.side.room !== f.side.room || !from || !right || w.side.bent || w.side.face.parts.length > 1) continue;
        const u = { x: Math.cos(f.side.turn), y: Math.sin(f.side.turn) };
        const [along, over] = [right.x * u.x + right.y * u.y, right.y * u.x - right.x * u.y];
        const flat = Math.abs(over) < 0.01;
        if (!flat && Math.abs(along) > 0.01) continue;
        const [gw, gf] = [gridOf(w.side.face, w.tile, w.lay), gridOf(f.side.face, f.tile, f.lay)];
        if (w.lay.bond !== 'stack' || f.lay.bond === 'diag' || (flat && f.lay.bond !== 'stack')) {
          out.push({ a: f.side, b: w.side, off: 'slip' });
          continue;
        }
        const [sw, sf] = [w.tile.w + w.tile.g, flat ? f.tile.w + f.tile.g : f.tile.h + f.tile.g];
        const [big, small] = [Math.max(sw, sf), Math.min(sw, sf)];
        if (Math.abs(big / small - Math.round(big / small)) * small > 0.05) {
          out.push({ a: f.side, b: w.side, off: 'size' });
          continue;
        }
        // 바닥의 줄눈의 가운데를 벽을 따라 잰 자리로
        const d = { x: (f.side.o.x - from.x) * w.side.k, y: (f.side.o.y - from.y) * w.side.k };
        const way = flat ? along : over;
        const joint = d.x * right.x + d.y * right.y + way * (flat ? gf.ox - f.tile.g / 2 : gf.oy - f.tile.g / 2);
        const off = phase(gw.ox - w.tile.g / 2 - joint, small);
        out.push({ a: f.side, b: w.side, off, ...(off ? { fix: -off } : {}) });
      }
    return out;
  }
  /** 면의 점을 도면으로 */
  at = (s: Side, p: Vec2): Vec2 => ((c, n) => ({ x: s.o.x + (c * p.x - n * p.y) / s.k, y: s.o.y + (n * p.x + c * p.y) / s.k }))(Math.cos(s.turn), Math.sin(s.turn));
  into = (s: Side, p: Vec2): Vec2 => ((c, n, x, y) => ({ x: c * x + n * y, y: c * y - n * x }))(Math.cos(s.turn), Math.sin(s.turn), (p.x - s.o.x) * s.k, (p.y - s.o.y) * s.k);
  /** 타일의 축의 점을 면의 자리로 */
  outOf = (d: Done, p: Vec2): Vec2 => outOf(d.lay.bond, p);
  lines = (d: Done): [Vec2, Vec2][] => linesOf(d.side.face, d.tile, d.lay);

  // --- 도면에 긋기 ------------------------------------------------------------------------

  /** 넣은 그림마다: 지금의 면과, 옛것인지. 면이 없어졌거나 고르지 않게 되었으면 done이 없다 */
  nexts(): (Drawn & { done: Done | null; late: boolean; copy: boolean })[] {
    const off = (x: Drawn, d: Done): number => far(x.e.insert, d.side.o) * d.side.k;
    return this.drawn.map((x) => {
      const done = this.done.find((d) => this.keyOf(d.side) === x.m.key) ?? null;
      if (!done) return { ...x, done, late: true, copy: false };
      const { side } = done;
      // 사람이 베껴 다른 데 놓은 것: 그 자리에 그대로 두고 줄눈만 견준다
      const copy = this.drawn.some((y) => y !== x && y.m.key === x.m.key && (off(y, done) < off(x, done) || (off(y, done) === off(x, done) && this.drawn.indexOf(y) < this.drawn.indexOf(x))));
      const moved = !copy && (off(x, done) > 1 || Math.abs(Math.sin(x.e.rotation - side.turn)) > 1e-4);
      return { ...x, done, copy, late: moved || !samePrint(x.m.print, printOf(side.face)) || !sameLay(x.m, { tile: done.tile, lay: done.lay, th: this.cfg.sizes ? side.th : 0 }) };
    });
  }
  private words = (): Promise<Word> => sheetWord(this.app, (w) => void WORDS.forEach(w));
  private layers(ops: EditOp[]): Record<Part, string> {
    const { doc, session } = this.st;
    return Object.fromEntries((Object.keys(LAYERS) as Part[]).map((part) => {
      const [ko, aci] = LAYERS[part];
      const name = uiText(ko);
      const had = doc.layers.get(tableKey(name));
      if (!had) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      return [part, had?.name ?? name];
    })) as Record<Part, string>;
  }
  private entities(d: Done, owner: string, layers: Record<Part, string>): Entity[] {
    const { side: s, lay } = d;
    const { doc, session } = this.st;
    const base = (on: Part): object => ({ ...entityDefaults(), handle: session.newHandle(), owner, layer: layers[on] });
    const at = (p: Vec2): { x: number; y: number; z: number } => ({ x: p.x / s.k, y: p.y / s.k, z: 0 });
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    const line = (a: Vec2, b: Vec2, on: Part): Entity => ({ ...base(on), type: 'LINE', start: at(a), end: at(b) }) as Entity;
    const a = anchorOf(s.face, lay);
    const r = 0.8 * s.th;
    return [
      ...this.lines(d).map(([p, q]) => line(p, q, 'joint')),
      ...(this.cfg.sizes ? labelsOf(d).map(({ text, p, h, turn }) => ({ ...base('size'), type: 'TEXT', text, insert: at(p), alignPoint: at(p), halign: 1, valign: 2, height: h / s.k, rotation: turn, widthFactor: 1, oblique: 0, style, generation: 0 }) as Entity) : []),
      // 시작한 자리. 앞 벽에서 이어진 벽에는 없다
      ...(d.from ? [] : [
        { ...base('start'), type: 'CIRCLE', center: at(a), radius: r / s.k } as Entity,
        line({ x: a.x - 1.6 * r, y: a.y }, { x: a.x + 1.6 * r, y: a.y }, 'start'),
        line({ x: a.x, y: a.y - 1.6 * r }, { x: a.x, y: a.y + 1.6 * r }, 'start'),
      ]),
    ];
  }
  /** 줄눈을 긋고, 넣어 둔 것은 지금의 것으로 바꾼다. force = 사람이 고친 것도, fit = 옛것만. 긋거나 바꾼 그림의 수 */
  draw(ctx: CommandContext, { force = false, fit = false } = {}): number {
    const { app, st, cfg } = this;
    if (this.late) this.load();
    this.kept = { hand: 0, locked: 0, gone: 0 };
    const { doc, session } = st;
    const all = this.nexts();
    const free = new Set(unlockedOnly(app, all.map((x) => x.e.handle)));
    const ops: EditOp[] = [...missingAppOps(doc, [TILE_APP], () => session.newHandle())];
    const layers = this.layers(ops);
    const names = new Set<string>();
    const markOf = (d: Done, sum: number): TileMark => ({ key: this.keyOf(d.side), print: printOf(d.side.face), tile: d.tile, lay: d.lay, th: cfg.sizes ? d.side.th : 0, sum, cfg });
    const define = (name: string, before: BlockDef | null, d: Done): number => {
      const recordHandle = before?.recordHandle ?? session.newHandle();
      const entities = this.entities(d, recordHandle, layers);
      const key = tableKey(name);
      if (!before) ops.push({ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } } as EditOp);
      ops.push({ kind: 'blockDef', key, before, after: before ? { ...before, entities } : { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities, endHandle: session.newHandle() } });
      return sumOf(entities);
    };
    let n = 0;
    const gone: Drawn[] = [];
    for (const x of all) {
      if (!x.late) continue;
      if (!free.has(x.e.handle)) {
        this.kept.locked++;
        continue;
      }
      const def = doc.blocks.get(tableKey(x.e.block));
      const by = def ? sumOf(def.entities) : 0;
      if (!def || (!force && Math.abs(by - x.m.sum) > 1e-6 * (1 + Math.abs(by)))) {
        this.kept.hand++;
        continue;
      }
      if (!x.done) {
        gone.push(x);
        continue;
      }
      const sum = define(def.name, def, x.done);
      const after = { ...x.e, ...(x.copy ? {} : { insert: { ...x.done.side.o, z: x.e.insert.z }, rotation: x.done.side.turn }), xdata: [...(x.e.xdata ?? []).filter((q) => q.app !== TILE_APP), tileMark(markOf(x.done, sum))] } as InsertEntity;
      delete (after as { dwgRaw?: unknown }).dwgRaw;
      ops.push({ kind: 'modify', block: x.space, before: x.e, after });
      n++;
    }
    const made: string[] = [];
    if (!fit)
      for (const d of this.done) {
        if (all.some((x) => x.done === d)) continue;
        let i = 1;
        while (doc.blocks.has(tableKey(`TILE_${i}`)) || doc.blockRecords.has(tableKey(`TILE_${i}`)) || names.has(`TILE_${i}`)) i++;
        const block = `TILE_${i}`;
        names.add(block);
        const sum = define(block, null, d);
        const handle = session.newHandle();
        ops.push({ kind: 'add', block: d.side.space, entity: { ...entityDefaults(), ...currentProps(app), type: 'INSERT', handle, owner: doc.blocks.get(d.side.space)!.recordHandle, block, insert: { ...d.side.o, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: d.side.turn, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], xdata: [tileMark(markOf(d, sum))] } as InsertEntity });
        made.push(handle);
      }
    for (const space of new Set(gone.map((x) => x.space))) {
      const list = doc.blocks.get(space)!.entities;
      const out = new Set<Entity>(gone.map((x) => x.e));
      for (let index = list.length - 1; index >= 0; index--) if (out.has(list[index]!)) ops.push({ kind: 'remove', block: space, entity: list[index]!, index });
    }
    this.kept.gone = gone.length;
    if (n + made.length + gone.length) {
      session.commit({ label: 'TILELAYOUT', ops, group: ctx.group });
      if (made.length) app.lastCreated = made;
    }
    this.load();
    return n + made.length;
  }

  // --- 표와 파일 ----------------------------------------------------------------------

  /** 면마다의 줄과 타일마다의 합계. 첫 줄이 머리글 */
  sheet(word: Word): string[][] {
    const { cfg } = this;
    const again = cfg.kerf !== null;
    const m2 = (v: number): string => fixed(v / 1e6, 2);
    return [
      [word('면'), word('타일(mm)'), word('붙이는 꼴'), word('넓이(m²)'), word('온 장'), word('자른 장'), word('다시 쓰지 않을 때(장)'), ...(again ? [word('조각을 다시 쓸 때(장)')] : []), word('여유(%)'), word('시킬 장수')],
      ...this.sums.flatMap((s) => {
        const size = sizeOf(s.list[0]!.tile);
        return [
          ...s.list.map((d) => [d.side.name, `${size} / ${mmText(d.tile.g)}`, word(BONDS[d.lay.bond]), m2(d.got.area), String(d.got.full), String(d.got.cut), String(d.got.full + d.got.cut - (d.from?.one ?? 0)), ...(again ? [''] : []), '', '']),
          [`${word(GROUP[s.group])} ${word('합계')}`, `${size} / ${mmText(s.spec.g!)}`, '', m2(s.area), String(s.full), String(s.cut), String(s.full + s.cut - s.one), ...(again ? [String(s.again!.n)] : []), String(cfg.spare), String(s.order)],
        ];
      }),
    ];
  }
  /** 표의 줄 뒤에 면마다의 조각 */
  csv(word: Word): ExtractResult {
    const [columns, ...rows] = this.sheet(word) as [string[], ...string[][]];
    const pad = (l: string[]): string[] => [...l, ...Array.from({ length: Math.max(0, columns.length - l.length) }, () => '')];
    return { columns, rows: [...rows, pad([]), pad([word('면'), word('조각(mm)'), word('꼴'), word('가장 좁은 데(mm)'), word('조각의 수')]), ...this.done.flatMap((d) => d.got.kinds.map((x) => pad([d.side.name, kindText(x), shapeText(x, word), mmText(x.thin), String(x.n)])))] };
  }
  private texts(word: Word): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('타일 나누기'))), ...s];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.elevs.mm ? 250 / this.elevs.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'TILELAYOUT', h, async (picked) => {
      if (picked && this.late) this.load();
      return app.active === st && !ctx.signal?.aborted && this.sums.length ? this.texts(word) : null;
    }, { xdata: [tableMark(this.cfg)] });
    if (handle) this.table = handle;
    if (handle) this.load();
    return !!handle;
  }
  get tabled(): boolean {
    return !!placedTable(this.st.doc, this.placed()?.handle);
  }
  async tableLate(): Promise<boolean> {
    const t = placedTable(this.st.doc, this.placed()?.handle);
    if (!t || !this.sums.length) return !!t;
    const word = await this.words();
    return tableDiffers(this.st.doc, t, () => this.texts(word));
  }
  /** 넣은 그림과 표를 지금의 면에 맞춘다. 바꾼 그림의 수 */
  async refit(ctx: CommandContext, force = false): Promise<number> {
    const { app, st } = this;
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted) return 0;
    const n = this.draw(ctx, { force, fit: true });
    const t = placedTable(st.doc, this.placed()?.handle);
    const ops = t && this.sums.length ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'TILELAYOUT', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== TILE_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.load();
    return n;
  }
}
type Part = 'joint' | 'size' | 'start';
const LAYERS: Record<Part, readonly [string, number]> = { joint: ['타일-줄눈', 8], size: ['타일-치수', 3], start: ['타일-시작', 1] };
export const GROUP: Record<Group, string> = { wall: '벽의 타일', floor: '바닥의 타일', shape: '닫힌 도형의 타일' };
export const BONDS: Record<Lay['bond'], string> = { stack: '통줄눈', half: '반 엇갈림', third: '1/3 엇갈림', diag: '45°' };
export const SHAPES: Record<Kind['kind'], string> = { rect: '네모', ell: 'ㄱ자', tri: '세모', other: '그 밖의 꼴' };
const WORDS = ['타일 나누기', '면', '타일(mm)', '붙이는 꼴', '넓이(m²)', '온 장', '자른 장', '다시 쓰지 않을 때(장)', '조각을 다시 쓸 때(장)', '여유(%)', '시킬 장수', '합계', ...Object.values(GROUP), ...Object.values(BONDS)];
const CORNERS = { lb: '왼쪽 아래', rb: '오른쪽 아래', lt: '왼쪽 위', rt: '오른쪽 위' } as const;
/** 조각의 꼴의 글. ㄱ자는 따낸 귀가 어디인지: 뒤집힌 것은 다른 조각이다 */
export const shapeText = (x: Pick<Kind, 'kind' | 'notch'>, word: Word): string => (x.notch ? uiFillIn(word('ㄱ자(따낸 귀: {0})'), word(CORNERS[x.notch.at])) : word(SHAPES[x.kind]));
const uiFillIn = (t: string, v: string): string => t.replace('{0}', v);
/** mm의 글: 0.1까지, 끝의 0은 뺀다 */
export const mmText = (v: number): string => String(Math.round(v * 10) / 10);
export const sizeOf = (t: Pick<Tile, 'w' | 'h'>): string => `${mmText(t.w)}\u00d7${mmText(t.h)}`;
/** 조각의 치수: 「120×600」, ㄱ자는 뒤에 따낸 귀 */
export const kindText = (x: Pick<Kind, 'w' | 'h' | 'notch'>): string => `${mmText(x.w)}\u00d7${mmText(x.h)}${x.notch ? ` \u2212 ${mmText(x.notch.w)}\u00d7${mmText(x.notch.h)}` : ''}`;

/** 조각의 치수의 글: 같은 꼴이 한 줄로 이어지면 첫 장에만. 잘린 쪽의 폭만 적는다. 빼기표는 옛 DWG의 글자표에 있는 붙임표로 */
function labelsOf(d: Done): { text: string; p: Vec2; h: number; turn: number }[] {
  const { tile, got, side, lay } = d;
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.5;
  const had = new Map<number, Vec2[]>();
  const turn = lay.bond === 'diag' ? Math.PI / 4 : 0;
  return got.spots.flatMap(({ at, kind, piece }) => {
    if (!at) return [];
    const mates = had.get(kind) ?? [];
    if (mates.some((q) => near(q.x, at.x) || near(q.y, at.y))) return [];
    had.set(kind, [...mates, at]);
    const { w, h } = piece;
    // ㄱ자는 두 줄로: 겉의 크기와 따낸 귀
    const lines = piece.kind === 'rect' && near(h, tile.h) ? [mmText(w)] : piece.kind === 'rect' && near(w, tile.w) ? [mmText(h)] : kindText(piece).split(' \u2212 ').map((t, i) => (i ? `-${t}` : t));
    const wide = 0.75 * lines.reduce((m, t) => Math.max(m, t.length), 0);
    // 좁은 조각에서는 세워 적는다
    const up = piece.kind === 'rect' && h > 1.5 * w && w < wide * side.th;
    const [a, b] = up ? [h, w] : [w, h];
    const [th, own] = [Math.max(0.15 * side.th, Math.min(side.th, (0.9 * a) / wide, (0.7 * b) / lines.length)), turn + (up ? Math.PI / 2 : 0)];
    // 도면에서 거꾸로 서지 않게: 바닥의 축은 도면과 다를 수 있다
    const way = upright(own + side.turn) - side.turn;
    return lines.map((text, i) => ((d) => ({ text, p: { x: at.x - Math.sin(way) * d, y: at.y + Math.cos(way) * d }, h: th, turn: way }))(1.4 * th * ((lines.length - 1) / 2 - i)));
  });
}
const sets = new WeakMap<DocState, Tiles>();
/** 이 도면에서 타일을 나눈 적이 있는지 */
export const knownTiles = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined;
export function tilesOf(app: App, st: DocState): Tiles {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new Tiles(app, st)));
  if (s.late) s.load();
  return s;
}
/** 인쇄하기 전에: 넣은 줄눈과 표가 지금의 면과 다른지 */
export async function lateTiles(app: App, st: DocState): Promise<LateThing[]> {
  const s = tilesOf(app, st);
  const late = s.nexts().filter((x) => x.late).length;
  const table = s.tabled && (await s.tableLate());
  const fix = (ctx: CommandContext): Promise<number> => s.refit(ctx);
  return [...(late ? [{ text: uiFill('면과 다른 타일의 줄눈 그림 {0}개', String(late)), fix }] : []), ...(table ? [{ text: uiText('면과 다른 타일 나누기 표'), ...(late ? {} : { fix }) }] : [])];
}
