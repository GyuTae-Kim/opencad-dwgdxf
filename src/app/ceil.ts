/**
 * 천장 나누기(CEILLAYOUT — 830차)의 차례: 방의 이름마다 천장재를 정하면 줄눈을 긋고, 온 장과 자른 장 · 가장자리의 좁은 조각 · 등과 디퓨저가 줄에 맞는지 · 몰딩의 길이를 낸다. 셈은 edit/ceil과 edit/tile, 판은 ceil-ui.ts
 * 이미 있는 셈을 부른다: 방과 기둥은 방의 전개도(elev.ts), 둘레의 길이는 바르는 것의 물량(edit/coat), 판을 자르는 것은 타일 나누기(edit/tile), 기구는 전기 회로와 덮는 범위가 쓰는 것(devices.ts). AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다
 *  - 판의 크기 · 줄눈 · 놓는 쪽 · 시작하는 데 · 가장 좁은 조각 · 버리는 몫은 사람이 넣는다. 비었으면 거기 딸린 것을 셈하지 않고 무엇이 비었는지 말한다
 *  - 방으로 읽지 못한 이름, 이름 없이 트인 데로 이어진 방, 크기를 모르는 기구는 합에 넣지 않고 수를 말한다
 *  - 틀(T바 · M바)과 행거 볼트는 간격과 한 가락의 길이를 넣을 때만 셈한다(831차). 넣지 않았으면 화면과 표가 셈하지 않았다고 말한다. 매다는 힘 · 내진 · 불연은 말하지 않는다
 *  - 도면은 그리기와 표 넣기를 누를 때만 바뀐다
 */
import { type Entity, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { type BarLack, type Framing, barLacks, framingOf, moldRuns, sticksOf } from '../edit/ceil/bars';
import { type Fit, type Fixture, type Mold, WAVY, fitOf, heldBy, levelled, moldOf, orderM, trued } from '../edit/ceil/calc';
import { type Along, type CeilCfg, type CeilMark, type FixSet, type Kind, type RoomSet, BLANK, ceilMark, cfgOf, newId, readCeilMark, readTableMark, tableMark } from '../edit/ceil/mark';
import { type Faces, facesOf } from '../edit/coat/calc';
import { legendsIn } from '../edit/legend';
import { CEIL_APP } from '../edit/elev/name';
import type { ExtractResult } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import { far } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import { areaOf } from '../edit/tile/cut';
import { axisOf, floorFace, printOf, samePrint } from '../edit/tile/faces';
import { type Face, type Laid, type Lay, type Shift, type Tile, anchorOf, betterShift, gridOf, layFace, linesOf, thinIn, withSpare } from '../edit/tile/lay';
import { sameLay } from '../edit/tile/mark';
import { type Bit, type Reuse, reuseOf } from '../edit/tile/reuse';
import type { App, CommandContext } from './app';
import { Plan, type Stray, keyOf, straysIn, wordOf } from './coat';
import { type Device, type Devices, LIGHT, centreOf, devicesIn, kindsIn, openUp } from './devices';
import type { DocState } from './docstate';
import { smallestOf } from './drawnblock';
import type { LateThing } from './drawnlate';
import { sheetWord } from './drawntext';
import { type ElevRoom, Elevs } from './elev';
import { type Next, type Placed, drawFaces } from './facedraw';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { inRing } from './plandim';
import type { Rect } from './endless';
import { inkOf } from './planink';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { symbolsKept, symbolsOf } from './symbolcount';
import { kindText, labelsOf, mmText, shapeText, sizeOf } from './tile';

export const KEY = 'opencad.ceil.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
type Word = (ko: string) => string;
/** 천장에 다는 것일 이름 */
const LIKELY = /디퓨저|디퓨져|DIFF|급기|배기|환기|FAN|점검구|ACCESS|HATCH|감지기|DETECT|스프링|헤드|HEAD|SPR|스피커|SPK|SPEAKER|에어컨|시스템|CASSETTE|FCU|GRILL|그릴|制気口|吹出|点検口|感知器|风口|检修口|喷头|DOWNLIGHT|KASSETTE|MELDER/i;

/** 나눌 면: 방 하나의 천장. 면의 (0, 0)이 도면의 어디이고 얼마나 돌았는지 */
export interface Side {
  key: string;
  face: Face;
  /** 판의 가로가 도면의 위를 본다: 면의 x가 위, y가 왼쪽이다. 아니면 x가 오른쪽, y가 위 */
  up: boolean;
  o: Vec2;
  turn: number;
  k: number;
  space: string;
  /** 글자 높이(mm) */
  th: number;
}
export type Lack = 'w' | 'h' | 'g' | 'along' | 'sx' | 'sy';
/** 놓인 기구 하나. fit이 없으면 크기를 모른다 */
export interface Put {
  d: Device;
  name: string;
  /** 도면의 자리와, 제자리 */
  at: Vec2;
  to: Vec2 | null;
  f: Fixture | null;
  fit: Fit | null;
  /** 제자리까지 오른쪽으로, 위로(mm) */
  go: Vec2 | null;
}
export interface Done {
  room: RoomIn;
  side: Side;
  tile: Tile;
  lay: Lay;
  got: Laid;
  puts: Put[];
  /** 기구가 통째로 차지한 온 장의 수 */
  held: number;
  /** 틀과 행거 볼트. 값이 모자라면 null */
  bars: Framing | null;
}
/** 틀이나 몰딩 한 가지의 합: 길이(mm), 토막의 수, 가락 수와 더한 몫까지 시킬 가락 수(한 가락이나 더할 몫이 비었으면 null) */
export interface BarSum {
  long: number;
  n: number;
  sticks: number | null;
  order: number | null;
}
export interface RoomIn {
  r: ElevRoom;
  name: string;
  label: string;
  key: string;
  own: RoomSet | undefined;
  kind: Kind | null;
  faces: Faces;
  mold: Mold;
}
export interface RoomGroup {
  key: string;
  say: string;
  rooms: RoomIn[];
}
export interface KindSum {
  kind: Kind;
  rooms: { room: RoomIn; done: Done | null; lacks: Lack[] }[];
  full: number;
  cut: number;
  held: number;
  area: number;
  again: Reuse | null;
  /** 드는 장수와, 버리는 몫을 더한 것. 셈한 방이 없거나 버리는 몫이 비었으면 null */
  need: number;
  order: number | null;
  /** 두른 길이(mm)와 시킬 길이(m) */
  mold: number;
  moldOrder: number | null;
  /** 몰딩의 가락 */
  moldSticks: BarSum | null;
  /** 틀: 매다는 틀, 잇는 틀, 줄눈을 따라 놓을 때 잇는 틀 사이의 것. 셈하지 않으면 null */
  bars: { main: BarSum; sub: BarSum; tie: BarSum | null; bolts: number; lacks: BarLack[] } | null;
  /** 더 들 수 있다: 셈하지 못한 방 · 읽지 못한 이름 · 이름 없이 이어진 방 */
  least: boolean;
  lost: number;
  loose: RoomIn[];
}
export interface FixKind {
  key: string;
  name: string;
  n: number;
  likely: boolean;
  on: boolean;
  set: FixSet | undefined;
  /** 도면의 그림의 긴 변과 짧은 변(처음 것) */
  drawn: [number, number] | null;
}

export class Ceils {
  cfg: CeilCfg;
  plan: Plan;
  rooms: RoomIn[] = [];
  done: Done[] = [];
  sums: KindSum[] = [];
  fixes: FixKind[] = [];
  strays: Stray[] = [];
  kept = { hand: 0, locked: 0, gone: 0 };
  private found: Devices = { list: [], nest: new Map(), names: new Map(), own: () => false };
  private o: Vec2 = { x: 0, y: 0 };
  private gen = -1;
  private by = '';
  private table: string | null = null;
  private readonly shifts = new Map<string, Shift | null>();

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const own = this.placed();
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : ((own && readTableMark(own)) ?? cfgOf({ plan: JSON.parse(JSON.stringify(new Elevs(app, st).cfg)) as unknown }));
    this.plan = new Plan(app, st);
    this.plan.cfg = this.cfg.plan;
  }
  private placed(): Entity | undefined {
    const t = this.table ? this.st.doc.entityIndex.get(this.table) : undefined;
    if (t) return t;
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.xdata && readTableMark(e)) return ((this.table = e.handle), e);
    return undefined;
  }
  get late(): boolean {
    return this.gen !== this.st.gen || this.by !== symbolsKept(this.st);
  }
  get k(): number {
    return this.plan.k;
  }
  get mm(): number | null {
    return this.plan.mm;
  }
  /** 놓는 법만 바뀌면 도면을 다시 읽지 않는다 */
  set(to: Partial<CeilCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    this.count();
  }

  // --- 읽기 -------------------------------------------------------------------------------

  /** 도면을 읽고 나눈다. 모형의 그림이 없으면 거짓. 읽는 사이에 또 부르면 하나만 돈다 */
  load(): Promise<boolean> {
    this.busy ??= this.read().finally(() => (this.busy = null));
    return this.busy;
  }
  private busy: Promise<boolean> | null = null;
  /** 지금 도면의 것이 될 때까지: 기호를 세는 사이에 도면이 바뀌었으면 다시 읽는다 */
  async fresh(): Promise<void> {
    for (let i = 0; i < 3 && this.late; i++) if (!(await this.load())) return;
  }
  private async read(): Promise<boolean> {
    const { app, st } = this;
    const sym = symbolsOf(app, st);
    const symbols = sym.used().length > 0;
    if (symbols) await sym.run();
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker || !this.plan.load()) return false;
    const { doc } = st;
    const tops = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
    const legend = legendsIn(doc, tops, true);
    const out = new Set(tops.filter((e) => legend.has(e)).map((e) => e.handle));
    const ink = inkOf(doc, picker, EVERY, this.k, (e) => out.has(e.handle) || e.type === 'ACAD_TABLE', true);
    this.o = { ...(ink.strokes[0]?.a ?? ink.bends[0]?.c ?? { x: 0, y: 0 }) };
    this.found = devicesIn(st, picker, ink, out, symbols ? sym : null, (p) => ({ x: (p.x - this.o.x) * this.k, y: (p.y - this.o.y) * this.k }));
    [this.gen, this.by] = [st.gen, symbolsKept(st)];
    this.strays = straysIn(this.plan.walls?.labels ?? [], this.plan.rooms);
    this.count();
    return true;
  }
  /** 벽을 읽는 값을 바꾼다 */
  async replan(change: () => void): Promise<void> {
    change();
    this.set({});
    await this.load();
  }
  private count(): void {
    const { cfg, plan } = this;
    this.shifts.clear();
    this.rooms = plan.rooms.map((r): RoomIn => {
      const own = cfg.rooms.find((o) => inRing(r.ring, o) && (!o.name || !r.name || o.name === r.name));
      const key = own?.as ?? keyOf(r.name);
      const faces = facesOf(r.raw);
      const put = own?.off ? undefined : cfg.puts.find((p) => p.key === key);
      return { r, name: r.name, label: r.name || uiFill('방 {0}', String(r.no)), key, own, kind: cfg.kinds.find((k) => k.id === put?.kind) ?? null, faces, mold: moldOf(faces) };
    });
    // --- 기구 ------------------------------------------------------------------------------
    const all = [...this.found.list, ...[...this.found.nest.values()].flat()];
    const by = new Map<string, Device[]>();
    for (const d of all) ((l) => (l ? void l.push(d) : void by.set(d.kind, [d])))(by.get(d.kind));
    const sets = new Map(cfg.fixes.map((f) => [f.key, f]));
    this.fixes = [...by].map(([key, l]): FixKind => {
      const name = this.found.names.get(key) ?? key.slice(2);
      return { key, name, n: l.length, likely: key.startsWith('s:') || LIGHT.test(name) || LIKELY.test(name), on: sets.has(key), set: sets.get(key), drawn: l.map((d) => this.drawnOf(d, 0)).find((x) => x) ?? null };
    }).sort((a, b) => Number(b.on) - Number(a.on) || Number(b.likely) - Number(a.likely) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    const uses = (k: string): boolean => sets.has(k);
    // 같은 자리에 겹친 같은 것은 하나다
    const devices = openUp(this.found, (d) => !uses(d.kind) && [...kindsIn(this.found, d)].some(uses)).list.filter((d) => uses(d.kind)).reduce<{ d: Device; c: Vec2; at: Vec2 }[]>((l, d) => ((c) => (l.some((x) => x.d.kind === d.kind && far(x.c, c) < 5) ? l : [...l, { d, c, at: { x: c.x / this.k + this.o.x, y: c.y / this.k + this.o.y } }]))(centreOf(d)), []);
    // --- 나누기 ----------------------------------------------------------------------------
    const th = 1.6 * (smallestOf(this.st.doc, this.k) || 100);
    this.done = [];
    this.sums = cfg.kinds.map((kind): KindSum => {
      const rooms = this.rooms.filter((r) => r.kind === kind).map((room) => {
        const side = this.sideOf(room, kind, th);
        const lay = this.layOf(room, kind, side);
        const lacks: Lack[] = [...(['w', 'h', 'g'] as const).filter((x) => kind[x] === null), ...(side ? [] : ['along' as const]), ...(['sx', 'sy'] as const).filter((x) => (room.own?.[x] ?? kind[x]) === null)];
        if (lacks.length || !side || !lay) return { room, done: null, lacks };
        const tile: Tile = { w: kind.w!, h: kind.h!, g: kind.g!, slack: WAVY };
        const grid = gridOf(side.face, tile, lay);
        const puts = devices.filter((x) => inRing(room.r.ring, x.at) && !room.r.inner.some((l) => inRing(l, x.at))).map(({ d, at }): Put => {
          const f = this.fixtureOf(d, this.into(side, at), side.turn, sets.get(d.kind)!);
          const fit = f && fitOf(grid, f);
          return { d, name: this.found.names.get(d.kind) ?? d.kind.slice(2), at, f, fit, go: fit && outward(side, { x: fit.dx, y: fit.dy }), to: fit && f ? this.at(side, { x: f.c.x + fit.dx, y: f.c.y + fit.dy }) : null };
        });
        const loops = side.face.parts.flat();
        const done: Done = { room, side, tile, lay, got: layFace(side.face, tile, lay), puts, held: new Set(puts.flatMap((p) => (p.f ? heldBy(grid, p.f, loops) : []))).size, bars: framingOf(loops, kind.bars, grid, side.up) };
        this.done.push(done);
        return { room, done, lacks };
      });
      const list = rooms.flatMap((r) => r.done ?? []);
      const sum = (of: (d: Done) => number): number => list.reduce((n, d) => n + of(d), 0);
      const [full, cut, held] = [sum((d) => d.got.full), sum((d) => d.got.cut), sum((d) => d.held)];
      const bits = list.flatMap((d) => d.got.spots.map(({ piece }): Bit => ({ w: piece.w, h: piece.h, area: piece.area, ...(piece.notch ? { notch: piece.notch } : piece.kind === 'rect' ? {} : { notch: { w: 0, h: 0 } }) })));
      const again = kind.kerf === null || !list.length ? null : ((r) => ({ n: full + Math.min(r.n, cut), least: full + r.least }))(reuseOf(bits, kind.w!, kind.h!, kind.kerf, kind.turn));
      const need = (kind.reuse && again ? again.n : full + cut) - (kind.less ? held : 0);
      const mold = kind.mold ? rooms.reduce((n, { room: { mold: m } }) => n + m.wall + m.post + (kind.gates ? m.open : 0), 0) : 0;
      const runs = kind.mold ? rooms.flatMap(({ room }) => moldRuns(room.faces.loops, kind.gates)) : [];
      const barSum = (spans: readonly number[], stick: number | null, each = false): BarSum => ((sticks) => ({ long: spans.reduce((n, s) => n + s, 0), n: spans.length, sticks, order: sticks === null || kind.bars.spare === null ? null : withSpare(sticks, kind.bars.spare) + 0 }))(each ? spans.length : stick === null ? null : sticksOf(spans, stick, kind.again, kind.kerf ?? 0));
      const spansOf = (of: 'main' | 'sub' | 'tie'): number[] => list.flatMap((d) => (d.bars?.[of] ?? []).map((b) => b.b - b.a));
      const joint = kind.bars.how === 'joint';
      const bars: KindSum['bars'] = kind.bars.how === 'none' ? null : { main: barSum(spansOf('main'), kind.bars.stick), sub: barSum(spansOf('sub'), kind.bars.subStick, joint), tie: joint ? barSum(spansOf('tie'), null, true) : null, bolts: list.reduce((n, d) => n + (d.bars?.bolts.length ?? 0), 0), lacks: barLacks(kind.bars, kind.w !== null && kind.h !== null && kind.g !== null ? { w: kind.w, h: kind.h, g: kind.g, slip: kind.bond === 'half' ? [0, 1] : [0] } : null) };
      const moldSticks = kind.mold && rooms.length && kind.stick !== null ? ((m) => ({ ...m, order: kind.spare === null ? null : withSpare(m.sticks!, kind.spare) }))(barSum(runs, kind.stick)) : null;
      const lost = this.strays.filter((s) => cfg.puts.some((p) => p.kind === kind.id && p.key === s.key)).length;
      const near = new Set(rooms.flatMap((r) => opensOf(r.room)));
      const loose = this.rooms.filter((r) => !r.name && !r.own?.as && !r.own?.off && !r.kind && opensOf(r).some((h) => near.has(h)));
      return { kind, rooms, full, cut, held, area: sum((d) => d.got.area), again, need, order: list.length && kind.waste !== null ? withSpare(need, kind.waste) : null, mold, moldOrder: kind.mold && rooms.length && kind.spare !== null ? orderM(mold, kind.spare) : null, moldSticks, bars, lost, loose, least: lost + loose.length > 0 || rooms.some((r) => !r.done) };
    });
  }
  /** 방의 천장을 놓는 쪽으로 돌린 면. 놓는 쪽을 정하지 않았으면 null. 축은 늘 도면의 오른쪽과 위에 가까운 쪽을 본다: 벽이 조금 비틀려도 왼쪽과 오른쪽이 바뀌지 않는다 */
  private sideOf(room: RoomIn, kind: Kind, th: number): Side | null {
    const along: Along | null = room.own?.along ?? kind.along;
    if (!along) return null;
    const { k } = this;
    const { r } = room;
    const quarter = Math.PI / 2;
    const base = levelled(r.ring, along === 'long' || along === 'short' ? axisOf(r.ring) : (this.plan.walls?.read?.frame.angle ?? 0)) + (along === 'short' || along === 'cross' ? quarter : 0);
    // -45° ~ 45°로 접는다. -45°에서 0.1°까지는 45°로 본다: 꼭 45°로 돌아간 방에서 끝자리에 따라 갈리지 않게
    const turns = Math.ceil((base - quarter / 2 - 0.002) / quarter);
    const up = turns % 2 !== 0;
    const turn = base - turns * quarter + (up ? quarter : 0);
    // 50 × 50 mm보다 작은 것은 기둥이 아니라 읽은 선의 부스러기다(edit/coat와 같다)
    const { face, o } = floorFace(trued([{ pts: r.ring, straight: (i) => !r.raw.rim[i]?.bad }, ...r.inner.filter((l) => Math.abs(areaOf([l])) * k * k >= 2500).map((pts) => ({ pts, straight: () => true }))], turn, k), turn, k);
    const same = this.plan.rooms.filter((x) => x.name === r.name);
    return { key: `c:${r.name}#${same.indexOf(r)}`, face, up, o, turn, k, space: MODEL_SPACE, th };
  }
  /** 사람이 넣은 좌우와 위아래를 면의 축으로 */
  private layOf({ own }: RoomIn, kind: Kind, side: Side | null): Lay | null {
    const [sx, sy] = [own?.sx ?? kind.sx, own?.sy ?? kind.sy];
    if (!side || !sx || !sy) return null;
    const p = own?.p ? this.into(side, own.p) : { x: 0, y: 0 };
    const [dx, dy] = [own?.dx ?? 0, own?.dy ?? 0];
    if (!side.up) return { bond: kind.bond, sx, sy, p, dx, dy };
    // 면의 y가 왼쪽을 보므로, 판의 왼쪽 아래 귀는 그 축의 위 끝이다
    return { bond: kind.bond, sx: sy, sy: sx === 'lo' ? 'hi' : sx === 'hi' ? 'lo' : sx, p: { x: p.x, y: p.y - (kind.h ?? 0) }, dx: dy, dy: -dx };
  }
  /** 면의 점 ↔ 도면의 점 */
  at = (s: Side, p: Vec2): Vec2 => ((c, n) => ({ x: s.o.x + (c * p.x - n * p.y) / s.k, y: s.o.y + (n * p.x + c * p.y) / s.k }))(Math.cos(s.turn), Math.sin(s.turn));
  into = (s: Side, p: Vec2): Vec2 => ((c, n, x, y) => ({ x: c * x + n * y, y: c * y - n * x }))(Math.cos(s.turn), Math.sin(s.turn), (p.x - s.o.x) * s.k, (p.y - s.o.y) * s.k);
  /** 그림에서 잰 가로와 세로(제 축으로). 점뿐이면 null */
  private sizeIn(d: Device, flat: number): { w: number; h: number; a: number } | null {
    const a = d.axes && !d.turned ? Math.atan2(d.axes[0].y, d.axes[0].x) : flat;
    if (d.hull.length < 2) return null;
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const [xs, ys] = [d.hull.map((p) => p.x * c + p.y * n), d.hull.map((p) => p.y * c - p.x * n)];
    const wide = (l: readonly number[]): number => l.reduce((m, v) => Math.max(m, v), -Infinity) - l.reduce((m, v) => Math.min(m, v), Infinity);
    const [w, h] = [wide(xs), wide(ys)];
    return Math.max(w, h) < 10 ? null : { w, h, a };
  }
  private drawnOf = (d: Device, flat: number): [number, number] | null => ((s) => (s ? [Math.max(s.w, s.h), Math.min(s.w, s.h)] : null))(this.sizeIn(d, flat));
  /** 실제의 크기를 넣었으면 그것, 아니면 그림의 크기. 그림이 반듯한 네모인데 넣은 크기가 길쭉하면 긴 쪽을 모른다 */
  private fixtureOf(d: Device, c: Vec2, turn: number, set: FixSet): Fixture | null {
    const s = this.sizeIn(d, turn);
    const a = (s?.a ?? (d.axes && !d.turned ? Math.atan2(d.axes[0].y, d.axes[0].x) : turn)) - turn;
    if (set.l === null && set.s === null) return s && Math.min(s.w, s.h) >= 10 ? { c, w: s.w, h: s.h, turn: a } : null;
    const [l, q] = ((x) => [Math.max(...x), Math.min(...x)] as [number, number])([set.l ?? set.s!, set.s ?? set.l!]);
    if (l - q < 1) return { c, w: l, h: l, turn: a };
    if (!s || Math.abs(s.w - s.h) < 0.05 * Math.max(s.w, s.h)) return null;
    return s.w > s.h ? { c, w: l, h: q, turn: a } : { c, w: q, h: l, turn: a };
  }
  lines = (d: Done): [Vec2, Vec2][] => linesOf(d.side.face, d.tile, d.lay);
  /** 넣은 가장 좁은 폭보다 좁은 조각들. 넣지 않았으면 null */
  thin = (d: Done): Laid['spots'] | null => (d.room.kind!.least === null ? null : thinIn(d.got, d.room.kind!.least));
  /** 시작을 오른쪽과 위로 얼마나 옮기면 좁은 조각이 가장 적은지. 한 번 셈한 것은 기억한다 */
  better(d: Done): Shift | null {
    const { least } = d.room.kind!;
    if (least === null) return null;
    if (!this.shifts.has(d.side.key)) this.shifts.set(d.side.key, ((s) => s && ((v) => ({ dx: v.x, dy: v.y, left: s.left }))(outward(d.side, { x: s.dx, y: s.dy })))(betterShift(d.side.face, d.tile, d.lay, least)));
    return this.shifts.get(d.side.key)!;
  }
  /** 줄을 오른쪽과 위로 얼마나 옮기면 제자리에 오는 기구가 가장 많은지(기구마다 어긋난 만큼 가운데 흔한 것 열둘씩을 대어 본다). 지금보다 많아지지 않으면 null */
  settle({ puts, side, tile, lay }: Done): { x: number; y: number; n: number; of: number } | null {
    const known = puts.flatMap((p) => (p.f && p.fit ? [{ f: p.f, fit: p.fit }] : []));
    const count = (dx: number, dy: number): number => ((grid) => known.filter(({ f }) => fitOf(grid, f).state === 'ok').length)(gridOf(side.face, tile, { ...lay, dx: lay.dx + dx, dy: lay.dy + dy }));
    const often = (of: (f: Fit) => number): number[] => {
      const rows: { v: number; n: number }[] = [{ v: 0, n: Infinity }];
      for (const { fit } of known) ((v) => ((had) => (had ? void had.n++ : void rows.push({ v, n: 1 })))(rows.find((r) => Math.abs(r.v - v) < 0.1)))(-of(fit) || 0);
      return rows.sort((a, b) => b.n - a.n || Math.abs(a.v) - Math.abs(b.v)).slice(0, 12).map((r) => r.v);
    };
    let best = { dx: 0, dy: 0, n: count(0, 0) };
    for (const dx of often((f) => f.dx)) for (const dy of often((f) => f.dy)) ((n) => (n > best.n || (n === best.n && Math.hypot(dx, dy) < Math.hypot(best.dx, best.dy) - 1e-9)) && (best = { dx, dy, n }))(count(dx, dy));
    const { x, y } = outward(side, { x: round(best.dx), y: round(best.dy) });
    return x || y ? { x, y, n: best.n, of: known.length } : null;
  }
  /** 그 방의 시작을 지금 자리에서 더 옮긴다 */
  shift = (room: RoomIn, { x, y }: Vec2): void => this.setRoom(room, { dx: round((room.own?.dx ?? 0) + x), dy: round((room.own?.dy ?? 0) + y) });

  // --- 사람이 정하는 것 ---------------------------------------------------------------------

  groups(): RoomGroup[] {
    const out = new Map<string, RoomGroup>();
    for (const room of this.rooms) ((g) => (g ? void g.rooms.push(room) : void out.set(room.key, { key: room.key, say: room.own?.as ?? (room.name ? wordOf(room.name) : ''), rooms: [room] })))(out.get(room.key));
    return [...out.values()];
  }
  setPut(key: string, kind: string | null): void {
    this.set({ puts: [...this.cfg.puts.filter((p) => p.key !== key), ...(kind ? [{ key, kind }] : [])] });
  }
  add(name: string, to: Partial<Kind> = {}): Kind {
    const kind: Kind = { ...BLANK, id: newId(this.cfg.kinds), name, ...to };
    this.set({ kinds: [...this.cfg.kinds, kind] });
    return kind;
  }
  edit(id: string, to: Partial<Kind>): void {
    this.set({ kinds: this.cfg.kinds.map((c) => (c.id === id ? { ...c, ...to } : c)) });
  }
  drop(id: string): void {
    this.set({ kinds: this.cfg.kinds.filter((c) => c.id !== id), puts: this.cfg.puts.filter((p) => p.kind !== id) });
  }
  setRoom(room: RoomIn, to: Partial<RoomSet>): void {
    const had = this.cfg.rooms.find((o) => inRing(room.r.ring, o));
    const next: RoomSet = { off: false, as: null, along: null, sx: null, sy: null, p: null, dx: 0, dy: 0, ...had, x: room.r.at.x, y: room.r.at.y, name: room.r.name, ...to };
    const plain = !next.off && next.as === null && !next.along && !next.sx && !next.sy && !next.p && !next.dx && !next.dy;
    this.set({ rooms: [...this.cfg.rooms.filter((o) => o !== had), ...(plain ? [] : [next])] });
  }
  /** 도면에 찍은 점이 판의 왼쪽 아래 귀가 되게 */
  startAt = (room: RoomIn, p: Vec2): void => this.setRoom(room, { sx: 'point', sy: 'point', p: { x: p.x, y: p.y }, dx: 0, dy: 0 });
  /** 이 기구가 제자리에 오도록 줄을 옮긴다 */
  meet(d: Done, { go }: Put): void {
    if (go) this.shift(d.room, { x: -go.x, y: -go.y });
  }
  setFix(key: string, to: Partial<FixSet> | null): void {
    const had = this.cfg.fixes.find((f) => f.key === key);
    this.set({ fixes: [...this.cfg.fixes.filter((f) => f !== had), ...(to ? [{ l: null, s: null, ...had, key, ...to }] : [])] });
  }
  nameOf = (k: Kind, word: Word): string => k.name || word('천장재 {0}').replace('{0}', String(this.cfg.kinds.indexOf(k) + 1));

  // --- 도면에 그리기 -------------------------------------------------------------------------

  /** 넣을 때와 견주는 지문: 면의 꼴과, 어긋난 기구들의 자리를 더한 것 */
  private printOf(d: Done): number[][] {
    const off = d.puts.filter((p) => p.fit && p.fit.state !== 'ok');
    const sum = (of: (p: Put) => number): number => Math.round(off.reduce((n, p) => n + of(p), 0) * 10) / 10;
    const bars = d.bars && [d.bars.main, d.bars.sub, d.bars.tie].flatMap((l) => [l.length, Math.round(l.reduce((n, b) => n + b.v + 3 * (b.b - b.a), 0))]);
    return [...printOf(d.side.face), ...(bars ? [[...bars, d.bars!.bolts.length]] : []), [off.length, sum((p) => p.f!.c.x), sum((p) => p.f!.c.y), sum((p) => p.fit!.dx), sum((p) => p.fit!.dy)]];
  }
  private drawn(): Placed<CeilMark>[] {
    const out: Placed<CeilMark>[] = [];
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.type === 'INSERT' && e.xdata) ((m) => m && out.push({ e, space, m }))(readCeilMark(e));
    return out;
  }
  /** 넣은 그림마다 지금의 면과, 옛것인지 */
  nexts(): Next<CeilMark, Done>[] {
    const drawn = this.drawn();
    const off = (x: Placed<CeilMark>, d: Done): number => far(x.e.insert, d.side.o) * d.side.k;
    return drawn.map((x) => {
      const done = this.done.find((d) => d.side.key === x.m.key) ?? null;
      if (!done) return { ...x, done, late: true, copy: false };
      const copy = drawn.some((y) => y !== x && y.m.key === x.m.key && (off(y, done) < off(x, done) || (off(y, done) === off(x, done) && drawn.indexOf(y) < drawn.indexOf(x))));
      const moved = !copy && (off(x, done) > 1 || Math.abs(Math.sin(x.e.rotation - done.side.turn)) > 1e-4);
      return { ...x, done, copy, late: moved || !samePrint(x.m.print, this.printOf(done)) || !sameLay({ ...x.m, key: '', print: [] }, { tile: done.tile, lay: done.lay, th: this.cfg.sizes ? done.side.th : 0 }) };
    });
  }
  private entities(d: Done, owner: string, layers: Record<Part, string>): Entity[] {
    const { side: s, lay } = d;
    const { doc, session } = this.st;
    const base = (on: Part): object => ({ ...entityDefaults(), handle: session.newHandle(), owner, layer: layers[on] });
    const at = (p: Vec2): { x: number; y: number; z: number } => ({ x: p.x / s.k, y: p.y / s.k, z: 0 });
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    const line = (a: Vec2, b: Vec2, on: Part): Entity => ({ ...base(on), type: 'LINE', start: at(a), end: at(b) }) as Entity;
    const cross = (p: Vec2, r: number, on: Part): Entity[] => [line({ x: p.x - r, y: p.y }, { x: p.x + r, y: p.y }, on), line({ x: p.x, y: p.y - r }, { x: p.x, y: p.y + r }, on)];
    const a = anchorOf(s.face, lay);
    const r = 0.8 * s.th;
    return [
      ...this.lines(d).map(([p, q]) => line(p, q, 'joint')),
      ...(d.room.kind!.mold ? s.face.parts.flat().flatMap((l) => l.map((p, i) => line(p, l[(i + 1) % l.length]!, 'mold'))) : []),
      ...[...(d.bars ? [...d.bars.main, ...d.bars.sub, ...d.bars.tie] : [])].map((b, i) => line(b.x ? { x: b.a, y: b.v } : { x: b.v, y: b.a }, b.x ? { x: b.b, y: b.v } : { x: b.v, y: b.b }, i < d.bars!.main.length ? 'main' : 'bar')),
      ...(d.bars?.bolts ?? []).map((p) => ({ ...base('bolt'), type: 'CIRCLE', center: at(p), radius: 0.3 * r / s.k }) as Entity),
      ...(this.cfg.sizes ? labelsOf(d).map(({ text, p, h, turn }) => ({ ...base('size'), type: 'TEXT', text, insert: at(p), alignPoint: at(p), halign: 1, valign: 2, height: h / s.k, rotation: turn, widthFactor: 1, oblique: 0, style, generation: 0 }) as Entity) : []),
      { ...base('start'), type: 'CIRCLE', center: at(a), radius: r / s.k } as Entity,
      ...cross(a, 1.6 * r, 'start'),
      // 비킨 기구: 지금 자리에서 제자리까지의 줄과, 제자리의 네거리
      ...d.puts.flatMap(({ f, fit }) => (f && fit && fit.state !== 'ok' ? ((to) => [line(f.c, to, 'fix'), ...cross(to, r, 'fix')])({ x: f.c.x + fit.dx, y: f.c.y + fit.dy }) : [])),
    ];
  }
  /** 줄눈을 긋고, 넣어 둔 것은 지금의 것으로 바꾼다. 긋거나 바꾼 그림의 수 */
  async draw(ctx: CommandContext, fit = false): Promise<number> {
    await this.fresh();
    if (this.app.active !== this.st || ctx.signal?.aborted) return 0;
    const { n, kept } = drawFaces(this.app, this.st, ctx, {
      label: 'CEILLAYOUT', mark: CEIL_APP, prefix: 'CEIL', layers: LAYERS, force: false, fit, all: this.nexts(), done: this.done,
      placeOf: (d) => d.side,
      entities: (d, owner, layers) => this.entities(d, owner, layers),
      markOf: (d, sum) => ceilMark({ key: d.side.key, print: this.printOf(d), tile: d.tile, lay: d.lay, th: this.cfg.sizes ? d.side.th : 0, sum }),
    });
    this.kept = kept;
    await this.fresh();
    return n;
  }

  // --- 표와 파일 ----------------------------------------------------------------------------

  get ready(): boolean {
    return this.sums.some((s) => s.rooms.length);
  }
  /** 방마다의 줄과 천장재마다의 합계. 첫 줄이 머리글이고 끝줄은 셈하지 않은 것이다 */
  sheet(word: Word): string[][] {
    const m2 = (v: number): string => fixed(v / 1e6, 2);
    const ge = (on: boolean): string => (on ? '\u2265 ' : '');
    const head = ['천장재', '방', '넓이(m²)', '온 판', '자른 판', '드는 판', '시킬 판', '몰딩(m)', '시킬 몰딩(m)', '맞지 않는 기구'].map(word);
    const rows = this.sums.filter((s) => s.rooms.length).flatMap((s) => {
      const { kind } = s;
      const name = [this.nameOf(kind, word), ...(kind.w && kind.h ? [sizeOf({ w: kind.w, h: kind.h })] : [])].join(' ');
      const misfit = (l: readonly Done[]): string => ((p) => `${p.filter((x) => x.fit && x.fit.state !== 'ok').length}/${p.length}${p.some((x) => !x.fit) ? ` (? ${p.filter((x) => !x.fit).length})` : ''}`)(l.flatMap((d) => d.puts));
      const moldOf = ({ mold: m }: RoomIn): string => (kind.mold ? fixed((m.wall + m.post + (kind.gates ? m.open : 0)) / 1000, 2) : '');
      const done = s.rooms.flatMap((r) => r.done ?? []);
      return [
        ...s.rooms.map(({ room, done: d }) => (d ? [name, room.label, m2(d.got.area), String(d.got.full), String(d.got.cut), String(d.got.full + d.got.cut - (kind.less ? d.held : 0)), '', moldOf(room), '', d.puts.length ? misfit([d]) : ''] : [name, room.label, '?', '?', '?', '?', '', moldOf(room), '', ''])),
        [name, word('합계'), ...(done.length ? [m2(s.area), String(s.full), String(s.cut), String(s.need)].map((t) => ge(s.least) + t) : ['?', '?', '?', '?']), s.order === null ? '?' : ge(s.least) + String(s.order), kind.mold ? ge(s.lost + s.loose.length > 0) + fixed(s.mold / 1000, 2) : '', kind.mold ? (s.moldOrder === null ? '?' : ge(s.lost + s.loose.length > 0) + fixed(s.moldOrder, 1)) : '', done.some((d) => d.puts.length) ? misfit(done) : ''],
      ];
    });
    const wide = (l: readonly string[]): string[] => head.map((_, i) => l[i] ?? '');
    const on = this.sums.filter((s) => s.rooms.length);
    const bars = on.flatMap((s) => {
      const name = this.nameOf(s.kind, word);
      const least = ge(s.least);
      const line = (what: string, b: BarSum | null, lack: boolean): string[][] => (b ? [wide([name, word(what), ...(lack ? ['?', '?', '?', '?'] : [least + fixed(b.long / 1000, 2), least + String(b.n), b.sticks === null ? '?' : least + String(b.sticks), b.order === null ? '?' : least + String(b.order)])])] : []);
      const lack = !!s.bars?.lacks.length || !s.rooms.some((r) => r.done);
      return [...(s.bars ? [...line('매다는 틀', s.bars.main, lack), ...line(s.bars.tie ? '잇는 틀(매다는 틀 사이)' : '잇는 틀', s.bars.sub, lack), ...line('잇는 틀(잇는 틀 사이)', s.bars.tie, lack), wide([name, word('행거 볼트'), '', lack ? '?' : least + String(s.bars.bolts)])] : []), ...line('몰딩', s.moldSticks, false)];
    });
    const none = on.filter((s) => !s.bars);
    return [head, ...rows, ...(bars.length ? [wide(['천장재', '틀', '길이(m)', '토막', '가락', '시킬 가락'].map(word)), ...bars] : []), ...(none.length ? [wide([none.length === on.length ? word(NO_BARS) : `${word(NO_BARS)} ${none.map((s) => this.nameOf(s.kind, word)).join(', ')}`])] : [])];
  }
  /** 표의 줄 뒤에 방마다의 조각과 기구 */
  csv(word: Word): ExtractResult {
    const [columns, ...rows] = this.sheet(word) as [string[], ...string[][]];
    const pad = (l: string[]): string[] => [...l, ...Array.from({ length: Math.max(0, columns.length - l.length) }, () => '')];
    const way = (v: number): string => mmText(Math.abs(v) < 0.05 ? 0 : v);
    const puts = this.done.flatMap((d) => d.puts.map((p) => ({ d, p })));
    return {
      columns,
      rows: [
        ...rows,
        pad([]), pad(['방', '조각(mm)', '꼴', '가장 좁은 데(mm)', '조각의 수'].map(word)),
        ...this.done.flatMap((d) => d.got.kinds.map((x) => pad([d.room.label, kindText(x), shapeText(x, word), mmText(x.thin), String(x.n)]))),
        ...(puts.length ? [pad([]), pad(['방', '기구', '크기(mm)', '맞는지', '오른쪽으로 옮길 거리(mm)', '위로 옮길 거리(mm)', '끊는 틀의 줄'].map(word)), ...puts.map(({ d, p }) => pad([d.room.label, p.name, p.f ? sizeOf(p.f) : '?', word(p.fit ? STATES[p.fit.state] : '크기를 모름'), p.go ? way(p.go.x) : '?', p.go ? way(p.go.y) : '?', p.fit ? String(p.fit.cuts) : '?']))] : []),
      ],
    };
  }
  private words = (): Promise<Word> => sheetWord(this.app, (w) => void WORDS.forEach(w));
  private texts(word: Word): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('천장 나누기'))), ...s];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'CEILLAYOUT', h, async (picked) => {
      if (picked) await this.fresh();
      return app.active === st && !ctx.signal?.aborted && this.ready ? this.texts(word) : null;
    }, { xdata: [tableMark(this.cfg)] });
    if (handle) [this.table, this.gen] = [handle, st.gen];
    return !!handle;
  }
  get tabled(): boolean {
    return !!placedTable(this.st.doc, this.placed()?.handle);
  }
  async tableLate(): Promise<boolean> {
    const t = placedTable(this.st.doc, this.placed()?.handle);
    if (!t) return false;
    const word = await this.words();
    return tableDiffers(this.st.doc, t, () => this.texts(word));
  }
  /** 넣은 그림과 표를 지금의 것으로 */
  async refit(ctx: CommandContext): Promise<number> {
    const { app, st } = this;
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted) return 0;
    const n = await this.draw(ctx, true);
    const t = placedTable(st.doc, this.placed()?.handle);
    const ops = t && app.active === st ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'CEILLAYOUT', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== CEIL_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.gen = st.gen;
    return n + Number(ops.length > 0);
  }
}
const round = (v: number): number => Math.round(v * 1000) / 1000;
/** 면의 축으로 잰 것을 도면의 오른쪽과 위로 */
const outward = ({ up }: Pick<Side, 'up'>, { x, y }: Vec2): Vec2 => (up ? { x: -y || 0, y: x } : { x, y });
/** 그 방의 트인 데들 */
const opensOf = (r: RoomIn): unknown[] => r.faces.loops[0]!.edges.flatMap((e) => (e.hole?.kind === 'open' ? [e.hole] : []));
type Part = 'joint' | 'mold' | 'size' | 'start' | 'fix' | 'main' | 'bar' | 'bolt';
const LAYERS: Record<Part, readonly [string, number]> = { joint: ['천장-줄눈', 8], mold: ['천장-몰딩', 4], size: ['천장-치수', 3], start: ['천장-시작', 1], fix: ['천장-기구', 6], main: ['천장-매다는틀', 5], bar: ['천장-잇는틀', 9], bolt: ['천장-행거볼트', 1] };
export const NO_BARS = '틀(T바 \u00b7 M바)과 행거 볼트는 셈하지 않았습니다.';
export const STATES: Record<Fit['state'], string> = { ok: '칸에 맞음', off: '칸의 가운데에서 비킴', cut: '틀에 걸림' };
export const LACKS: Record<Lack, string> = { w: '판의 가로', h: '판의 세로', g: '줄눈의 폭', along: '놓는 쪽', sx: '좌우로 시작하는 데', sy: '위아래로 시작하는 데' };
export const BAR_LACKS: Record<BarLack, string> = { main: '매다는 틀의 간격', edge: '벽에서 매다는 틀까지', sub: '잇는 틀의 간격', subEdge: '벽에서 잇는 틀까지', bolt: '행거 볼트의 간격', boltEdge: '틀의 끝에서 볼트까지', half: '엇갈리지 않은 줄눈', step: '줄눈의 간격으로 나누어지는 매다는 틀의 간격' };
const WORDS = ['매다는 틀', '잇는 틀', '잇는 틀(매다는 틀 사이)', '잇는 틀(잇는 틀 사이)', '행거 볼트', '몰딩', '틀', '길이(m)', '토막', '가락', '시킬 가락', '천장 나누기', '천장재', '방', '넓이(m²)', '온 판', '자른 판', '드는 판', '시킬 판', '몰딩(m)', '시킬 몰딩(m)', '맞지 않는 기구', '합계', '천장재 {0}', NO_BARS];

const sets = new WeakMap<DocState, Ceils>();
/** 이 창에서 연 적이 있거나 그 도면에 표를 넣었는지: 내역서가 묻는다 */
export const knownCeils = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined || [...st.doc.blocks].some(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.some((e) => !!e.xdata && !!readTableMark(e)));
export async function ceilsOf(app: App, st: DocState): Promise<Ceils> {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new Ceils(app, st)));
  await s.fresh();
  return s;
}
/** 인쇄하기 전에: 넣은 줄눈과 표가 지금의 방과 다른지 */
export async function lateCeils(app: App, st: DocState): Promise<LateThing[]> {
  const s = await ceilsOf(app, st);
  const late = s.nexts().filter((x) => x.late).length;
  const fix = (ctx: CommandContext): Promise<number> => s.refit(ctx);
  return [...(late ? [{ text: uiFill('지금과 다른 천장의 줄눈 그림 {0}개', String(late)), fix }] : []), ...((await s.tableLate()) ? [{ text: uiText('지금과 다른 천장 나누기 표'), ...(late ? {} : { fix }) }] : [])];
}
