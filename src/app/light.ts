/**
 * 조도 계산(ROOMLIGHT — 823차)의 차례: 방과 등을 읽어 방마다 드는 개수(광속법)와 점마다의 밝기를 내고, 개수를 늘어놓아 도면에 넣고, 표를 넣고 맞춘다. 셈은 edit/light, 판은 light-ui.ts
 * 이미 있는 셈을 부른다: 방은 방 면적표나 벽 물량의 읽기(lightrooms.ts), 등은 전기 회로와 같은 기구 읽기(devices.ts — 블록과 기호 세기에서 두른 기호). AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다
 *  - 바라는 밝기 · 광속 · 조명률 · 보수율 · 높이는 사람이 넣은 것만 쓴다. 비었으면 그 값을 내지 않고 무엇이 비었는지 말한다. 어느 기준에 맞는지는 말하지 않는다
 *  - 등은 제가 든 방만 비춘다. 벽 속에 걸친 등은 둘레가 가장 많이 든 방의 것이고, 같은 자리에 겹친 같은 등은 하나로 본다
 *  - 도면은 등이나 표를 넣거나 맞출 때만 바뀐다. 늘어놓아 넣은 등은 여느 블록이라 전기 회로가 이어서 읽는다
 */
import { type BlockDef, type Entity, type InsertEntity, type Layer, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { lwHasBulge, lwPoints, packLw, packLwPoints } from '../core/lwpoly';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { CIRCUIT_KEEP } from '../edit/circuit/mark';
import { isCoverMark } from '../edit/cover/mark';
import { missingAppOps } from '../edit/editcmds2/appid';
import { boundsOf } from '../edit/geom/query';
import { isBeamName } from '../edit/hatch/doorways';
import { legendsIn } from '../edit/legend';
import { type Lit, type Seen, type Shape, type Spread, type Table, areaOf, boxOf, cellsIn, frameOf, indexOf, inRing, inside, lightUp, needOf, pointsIn, readTable, utilAt } from '../edit/light/calc';
import type { Ies } from '../edit/light/ies';
import { type IsoLine, isoOf } from '../edit/light/iso';
import { type Laid, arrange, bandsOf } from '../edit/light/lay';
import { LIGHT_APP, type Lamp, type LightCfg, NO_LAMP, type RoomSet, cfgOf, isIsoMark, isLampMark, isoMark, lampMark, readTableMark, tableMark } from '../edit/light/mark';
import type { Ink } from '../edit/plandim/axes';
import { fixed } from '../edit/points/frame';
import { isRebarOwn } from '../edit/rebar/mark';
import { toSeg } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import { type Device, type Devices, LIGHT, centreOf, devicesIn, kindsIn, openUp } from './devices';
import type { DocState } from './docstate';
import type { LateThing } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { textStyleOf } from './figblock';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { iesNamed } from './iesstore';
import { unlockedOnly } from './layers';
import { labelSpots, upright } from './linelabel';
import { type RoomAt, type RoomsRead, middleOf, pulled, readBy, roomsFor, seatIn } from './lightrooms';
import { nameOrder } from './nameorder';
import { inkOf } from './planink';
import { openedRooms } from './roomcmd';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { symbolsOf } from './symbolcount';
import { currentUcs } from './ucs';

const KEY = 'opencad.roomlight.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
type Word = (ko: string) => string;
/** 점의 수가 이보다 많아지면 간격을 넓힌다(간격을 비웠을 때) */
const MANY = 2000;

/** 등으로 쓰는 기구 한 종류 */
export interface Kind {
  key: string;
  name: string;
  /** 도면에 놓인 수 */
  n: number;
  lamp: Lamp;
  on: boolean;
  /** 제 x축과 y축으로 잰 크기(mm) */
  size: [number, number];
  /** 고른 배광 파일. 이름은 있는데 내용이 없으면 null */
  ies: Ies | null;
  table: Table | { bad: 'head' | 'rows' | 'cell'; line: number } | null;
  /** 도면에 넣을 수 있는 블록 */
  block: string | null;
}
/** 도면에 놓인 등 하나 */
export interface Light {
  d: Device;
  kind: Kind;
  at: Vec2;
}
/** 비어 있거나 맞지 않아 셈하지 못하는 까닭 */
export type Lack = 'lux' | 'lamp' | 'flux' | 'eff' | 'u' | 'table' | 'col' | 'small' | 'keep' | 'plane' | 'hang' | 'low' | 'ies' | 'none';
export interface Need {
  /** 등에서 작업면까지(m) */
  h: number;
  /** 실지수나 방 공간 비 */
  index: number;
  how: 'k' | 'rcr';
  u: number;
  /** 표보다 넓은 방이라 끝 줄의 값을 썼다 */
  end: boolean;
  keep: number;
  /** 조명률에 곱하는 광속(lm) */
  flux: number;
  raw: number;
  n: number;
  /** 그 개수의 평균 밝기 */
  avg: number;
}
export interface RoomLight {
  room: RoomAt;
  set: RoomSet | null;
  off: boolean;
  lux: number | null;
  plane: number | null;
  lamp: Kind | null;
  /** 사람이 이 방에 정한 등과 칸 */
  need: Need | null;
  lacks: Lack[];
  lights: Light[];
  /** 놓인 등으로 낸 광속법의 평균(lx) */
  now: number | null;
  nowLacks: Lack[];
  seen: Seen | null;
  seenLacks: Lack[];
  /** 점마다의 밝기에 쓴 등들 */
  lit: Lit[];
  /** 점의 간격(mm) */
  step: number;
  watt: number;
  /** 용량을 모르는 등의 수 */
  dark: number;
  /** 고치기 앞의 값 */
  was: Was | null;
}
export interface Was {
  need: number | null;
  n: number;
  now: number | null;
  avg: number | null;
  min: number | null;
}

export class RoomLights {
  cfg: LightCfg;
  /** 도면 단위 하나의 mm. 모르면 null */
  mm: number | null = null;
  read: RoomsRead = { rooms: [], from: 'wall', bad: {}, lone: [], loose: [], ways: [] };
  kinds: Kind[] = [];
  rooms: RoomLight[] = [];
  /** 어느 방에도 들지 않은 등과, 같은 자리에 겹쳐 하나로 본 등 */
  outside: Light[] = [];
  twins: Light[] = [];
  /** 속에 든 등을 하나씩 센 블록들의 이름 */
  opened: string[] = [];
  /** 선이 있는 도면층과, 피할 것인지 */
  layers: { key: string; on: boolean }[] = [];
  kept = { locked: 0, nested: 0, full: 0, short: 0 };
  private found: Devices = { list: [], nest: new Map(), names: new Map(), own: () => false };
  private ink: Ink | null = null;
  private o: Vec2 = { x: 0, y: 0 };
  private gen = -1;
  private readonly memo = new Map<string, { key: string; seen: Seen | null }>();
  private readonly now = new Map<string, Was>();
  private readonly old = new Map<string, Was>();
  private laid = new Map<string, { key: string; got: Laid | null }>();
  private avoid: { lines: [Vec2, Vec2][]; blocks: Vec2[][] } = { lines: [], blocks: [] };

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : (this.placed().map((t) => t.cfg).find((c) => c) ?? cfgOf(null));
  }
  get late(): boolean {
    return this.gen !== this.st.gen || this.listed !== this.stamp();
  }
  /** 연 방 면적표의 방들: 거기서 방을 더하거나 고치면 다시 읽는다 */
  private listed = '';
  /** 읽을 때 따른 벽 물량과 기호 세기의 값 */
  by = '';
  private stamp = (): string => (this.cfg.picks.length ? '' : (openedRooms(this.app, this.st)?.list.rooms.map((r) => `${r.uid} ${r.state} ${r.a} ${r.name}`).join('\n') ?? ''));
  /** 넣은 표와 같은 밝기의 선들 */
  private placed(): { e: Entity; iso: boolean; cfg: LightCfg | null }[] {
    return [...this.st.doc.blocks].flatMap(([k, b]) => (/^\*(MODEL|PAPER)_SPACE/i.test(k) ? b.entities.flatMap((e) => ((m) => (m ? [{ e, ...m }] : []))(e.xdata ? readTableMark(e) : null)) : []));
  }
  private tables = (): { e: Entity }[] => this.placed().filter((x) => !x.iso);
  layerName = (key: string): string => this.st.layers.get(tableKey(key))?.name ?? this.st.doc.layers.get(tableKey(key))?.name ?? key;
  /** mm의 자리를 도면으로 */
  back = (p: Vec2): Vec2 => ({ x: p.x / this.k + this.o.x, y: p.y / this.k + this.o.y });
  private to = (p: Vec2): Vec2 => ({ x: (p.x - this.o.x) * this.k, y: (p.y - this.o.y) * this.k });
  get k(): number {
    return this.mm ?? 1;
  }

  // --- 고르기 -----------------------------------------------------------------------------

  set(to: Partial<LightCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    this.count();
  }
  /** 등으로 보거나 보지 않는다. 등의 그림은 기둥이 아니므로 방을 다시 읽는다 */
  async light(key: string, on: boolean): Promise<void> {
    this.lamp(key, { on });
    await this.load();
  }
  lamp(key: string, to: Partial<Lamp>): void {
    this.set({ lamps: { ...this.cfg.lamps, [key]: { ...(this.cfg.lamps[key] ?? NO_LAMP), ...to } } });
  }
  /** 그 방만의 값 */
  room(r: RoomLight, to: Partial<RoomSet>): void {
    const next: RoomSet = { ...(r.set ?? { name: r.room.name, lux: null, plane: null, hang: null, lamp: '', col: '', off: false }), ...((p) => ({ x: p.x, y: p.y }))(this.back(r.room.at)), ...to };
    const rest = this.cfg.rooms.filter((x) => x !== r.set);
    const plain = next.lux === null && next.plane === null && next.hang === null && !next.lamp && !next.col && !next.off;
    this.set({ rooms: plain ? rest : [...rest, next] });
  }
  /** 이름이 같은 방들에도 이 방의 값을 준다. 준 방의 수 */
  spread(r: RoomLight): number {
    const same = this.rooms.filter((x) => x !== r && x.room.name && x.room.name === r.room.name);
    const own = r.set;
    this.set({ rooms: [...this.cfg.rooms.filter((s) => !same.some((x) => x.set === s)), ...(own ? same.map((x) => ({ ...own, ...((p) => ({ x: p.x, y: p.y }))(this.back(x.room.at)) })) : [])] });
    return same.length;
  }
  /** 고른 객체들을 방의 둘레로 더한다. 방이 된 것의 수 */
  async pick(handles: readonly string[]): Promise<number> {
    const had = this.cfg.picks.length ? this.read.rooms.length : 0;
    const was = this.cfg.picks;
    this.set({ picks: [...was, [...handles]] });
    await this.load();
    const n = this.read.rooms.length - had;
    if (n <= 0) {
      this.set({ picks: was });
      const { bad } = this.read;
      await this.load();
      this.read.bad = bad;
    }
    return Math.max(0, n);
  }

  // --- 읽기 -------------------------------------------------------------------------------

  /** 도면을 읽고 셈한다. 모형의 그림이 없으면 거짓 */
  async load(): Promise<boolean> {
    const { app, st } = this;
    const sym = symbolsOf(app, st);
    const symbols = sym.used().length > 0;
    if (symbols) await sym.run();
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    const { doc, gen } = st;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (this.cfg.mm || null);
    const tops = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
    const legend = legendsIn(doc, tops, true);
    const out = new Set(tops.filter((e) => legend.has(e)).map((e) => e.handle));
    const ink = (this.ink = inkOf(doc, picker, EVERY, this.k, (e) => out.has(e.handle) || e.type === 'ACAD_TABLE' || isRebarOwn(e) || isCoverMark(e) || isIsoMark(e), true));
    this.o = { ...(ink.strokes[0]?.a ?? ink.bends[0]?.c ?? { x: 0, y: 0 }) };
    this.found = devicesIn(st, picker, ink, out, symbols ? sym : null, this.to);
    // 등의 그림은 기둥이 아니다: 가운데가 같고 그 겉만 하거나 조금 작은 것
    const lamps = this.lights().map((l) => ({ at: middleOf(l.d.hull), area: areaOf(l.d.hull) }));
    const read = roomsFor(app, st, ink, this.cfg.picks, this.mm, this.to, (ring) => ((area, c) => lamps.some((l) => area > 0.4 * l.area && area < 1.05 * l.area && Math.hypot(l.at.x - c.x, l.at.y - c.y) < 0.05 * Math.sqrt(area)))(areaOf(ring), middleOf(ring)));
    if (!read) return false;
    [this.read, this.gen, this.listed, this.by] = [read, gen, this.stamp(), readBy(st)];
    this.memo.clear();
    this.laid.clear();
    this.count();
    return true;
  }
  /** 전기 회로에서 정한 것: 전등인지와 W로 넣은 용량 */
  private wired(): (key: string) => { light: boolean | null; watt: number | null } {
    const all = (fileGet(CIRCUIT_KEEP, this.st) as { kinds?: Record<string, { role?: string; cls?: string; size?: number; unit?: string } | undefined> } | undefined)?.kinds ?? {};
    return (key) => ((v) => ({ light: v?.cls === 'light' ? v.role !== 'off' : null, watt: v?.unit === 'W' && typeof v.size === 'number' ? v.size : null }))(all[key]);
  }
  private lights(): Light[] {
    const { cfg, found, st } = this;
    const nameOf = (k: string): string => found.names.get(k) ?? k.slice(2);
    const wired = this.wired();
    const bright = (k: string): boolean => cfg.lamps[k]?.on ?? wired(k).light ?? LIGHT.test(nameOf(k));
    const out = new Set(found.list.map((d) => d.kind));
    // 등을 담은 블록(천장 모듈): 그 등이 따로도 놓였거나 사람이 등이라고 했으면 속의 것을 센다. 전기 회로와 같다
    const { list, outer } = openUp(found, (d) => !bright(d.kind) && cfg.lamps[d.kind]?.on !== false && [...kindsIn(found, d)].some((k) => cfg.lamps[k]?.on === true || k.startsWith('s:') || (out.has(k) && bright(k))));
    this.opened = [...new Set(outer.map((o) => nameOf(o.d.kind)))].sort(nameOrder);
    const by = new Map<string, Device[]>();
    for (const d of list) ((l) => (l ? void l.push(d) : void by.set(d.kind, [d])))(by.get(d.kind));
    const make = (key: string, own: readonly Device[]): Kind => {
      const lamp = { ...(cfg.lamps[key] ?? NO_LAMP) };
      const ies = iesNamed(lamp.ies);
      lamp.watt ??= wired(key).watt ?? ies?.watt ?? null;
      const block = key.startsWith('b:') && st.doc.blocks.has(tableKey(key.slice(2))) ? key.slice(2) : null;
      const size = own.map(spanOf).find(([w, d]) => w > 0 && d > 0) ?? (block ? this.blockSize(block).map((v) => v * this.k) as [number, number] : [0, 0]);
      return { key, name: nameOf(key), n: own.length, lamp, on: bright(key), size, ies, table: lamp.table ? readTable(cellsIn(lamp.table)) : null, block };
    };
    const spare = [...new Set([...Object.keys(cfg.lamps).filter((k) => k.startsWith('b:') && cfg.lamps[k]!.on !== false), ...[...st.doc.blocks.values()].filter((b) => !b.name.startsWith('*') && !(b.flags & 12) && LIGHT.test(b.name)).map((b) => `b:${b.name}`)])].filter((k) => !by.has(k) && st.doc.blocks.has(tableKey(k.slice(2))));
    this.kinds = [...[...by].map(([k, own]) => make(k, own)), ...spare.map((k) => make(k, []))].sort((a, b) => Number(b.on) - Number(a.on) || nameOrder(a.name, b.name));
    const kind = new Map(this.kinds.map((k) => [k.key, k]));
    return list.flatMap((d) => ((k) => (k.on ? [{ d, kind: k, at: centreOf(d) }] : []))(kind.get(d.kind)!));
  }
  /** 블록의 그림의 크기(블록의 단위) */
  private blockSize(name: string): [number, number] {
    const def = this.st.doc.blocks.get(tableKey(name));
    const b = def && boundsOf(def.entities.filter((e) => e.type !== 'ATTDEF'), this.st.doc);
    return b ? [b.maxX - b.minX, b.maxY - b.minY] : [0, 0];
  }

  // --- 셈 ---------------------------------------------------------------------------------

  count(): void {
    const { ink, cfg } = this;
    if (!ink) return;
    const { own, outside, twins } = seatIn(this.read.rooms, this.lights());
    [this.outside, this.twins] = [outside, twins];
    const rooms = this.read.rooms;
    this.layers = [...new Set(ink.strokes.map((s) => s.layer))].map((key) => ({ key, on: cfg.avoid ? cfg.avoid.includes(key) : isBeamName(this.layerName(key)) })).sort((a, b) => Number(b.on) - Number(a.on) || nameOrder(this.layerName(a.key), this.layerName(b.key)));
    const off = new Set(this.layers.filter((l) => l.on).map((l) => l.key));
    const lines = ink.strokes.flatMap((s): [Vec2, Vec2][] => (off.has(s.layer) ? [[this.to(s.a), this.to(s.b)]] : []));
    this.avoid = { lines, blocks: bandsOf(lines) };
    const sets = new Map<RoomSet, RoomAt>();
    for (const s of cfg.rooms) {
      const p = this.to(s);
      const here = rooms.find((r) => inRing(r.shape.ring, p) && (!s.name || !r.name || r.name === s.name));
      const named = here ? [] : rooms.filter((r) => s.name && r.name === s.name);
      const r = here ?? (named.length === 1 ? named[0] : undefined);
      if (r && ![...sets.values()].includes(r)) sets.set(s, r);
    }
    const setOf = new Map([...sets].map(([s, r]) => [r, s]));
    this.rooms = rooms.map((r) => this.roomOf(r, setOf.get(r) ?? null, own.get(r)!));
  }
  /** 두 광속(램프의 것과 기구에서 나오는 것). 넣지 않았으면 배광 파일에 적힌 것 */
  fluxes({ lamp, ies }: Pick<Kind, 'lamp' | 'ies'>): { lamp: number | null; out: number | null; eff: number | null } {
    const eff = lamp.eff !== null ? lamp.eff / 100 : ies?.lamp ? ies.out / ies.lamp : null;
    if (lamp.flux === null) return { lamp: ies?.lamp ?? null, out: ies?.out ?? null, eff };
    return lamp.base === 'lamp' ? { lamp: lamp.flux, out: eff === null ? null : lamp.flux * eff, eff } : { lamp: eff === null ? null : lamp.flux / eff, out: lamp.flux, eff };
  }
  /** 광속법에 쓰는 것들 */
  private method(k: Kind, room: RoomAt, col: string, plane: number | null, hang: number | null): { lacks: Lack[]; got: Omit<Need, 'raw' | 'n' | 'avg'> | null } {
    const lacks: Lack[] = [];
    const { lamp } = k;
    const up = lamp.hang ?? hang;
    const keep = lamp.keep ?? this.cfg.keep;
    const flux = this.fluxes(k)[lamp.ufBase];
    if (plane === null) lacks.push('plane');
    if (up === null) lacks.push('hang');
    const h = plane === null || up === null ? null : up - plane;
    if (h !== null && h <= 1e-9) lacks.push('low');
    if (lamp.ies && !k.ies) lacks.push('ies');
    if (flux === null) lacks.push(this.fluxes(k)[lamp.ufBase === 'lamp' ? 'out' : 'lamp'] === null ? 'flux' : 'eff');
    if (keep === null) lacks.push('keep');
    const index = h !== null && h > 1e-9 ? indexOf(room, h)[lamp.index] : null;
    let u: { u: number; end: boolean } | null = null;
    if (k.table && 'bad' in k.table) lacks.push('table');
    else if (k.table) {
      const at = k.table.cols.length === 1 ? 0 : k.table.cols.indexOf(col);
      if (at < 0) lacks.push('col');
      else if (index !== null) (u = utilAt(k.table, at, index, lamp.index)) || lacks.push('small');
    } else if (lamp.u !== null) u = { u: lamp.u, end: false };
    else lacks.push('u');
    return { lacks, got: lacks.length || h === null || index === null || !u || keep === null || flux === null ? null : { h, index, how: lamp.index, ...u, keep, flux } };
  }
  /** 점마다의 밝기에 쓰는 배광 */
  private spreadOf(k: Kind): Spread | Lack {
    const { lamp, ies } = k;
    if (lamp.ies && !ies) return 'ies';
    const f = this.fluxes(k);
    if (f.out === null) return f.lamp === null ? 'flux' : 'eff';
    return ies ? { k: 'ies', ies, out: f.out } : lamp.beam !== null ? { k: 'cone', beam: lamp.beam, out: f.out } : { k: 'soft', out: f.out };
  }
  /** 배광의 0°가 도면에서 가리키는 쪽: 파일에 적힌 길이의 쪽(기구의 긴 쪽)과 나란하고, 네모꼴이면 블록의 x축 */
  private zeroOf(k: Kind, x: Vec2): number {
    const [w, d] = k.size;
    const across = k.ies && k.ies.wide > 1.1 * k.ies.long;
    const tall = d > 1.1 * w ? !across : w > 1.1 * d ? !!across : false;
    return Math.atan2(x.y, x.x) + (tall ? Math.PI / 2 : 0) + (k.lamp.turn * Math.PI) / 180;
  }
  /** 그 자리에 그 등을 단 것 */
  private litOf(k: Kind, room: RoomAt, at: Vec2, axes: [Vec2, Vec2] | undefined, plane: number | null, hang: number | null): Lit | Lack {
    const keep = k.lamp.keep ?? this.cfg.keep;
    const up = k.lamp.hang ?? hang;
    if (plane === null) return 'plane';
    if (up === null) return 'hang';
    if (up - plane <= 1e-9) return 'low';
    const spread = this.spreadOf(k);
    if (typeof spread === 'string') return spread;
    if (keep === null) return 'keep';
    const [x, y] = axes ?? [{ x: 1, y: 0 }, { x: 0, y: 1 }];
    const flip = x.x * y.y - x.y * y.x < 0;
    // 거울로 놓였으면 x축에서 재는 각도 거꾸로 간다
    const zero = this.zeroOf(k, x);
    const lean = Math.atan2(x.y, x.x);
    return { at: pulled(room, at), turn: flip ? 2 * lean - zero : zero, flip, h: (up - plane) * 1000, spread, keep };
  }
  private roomOf(room: RoomAt, set: RoomSet | null, lights: Light[]): RoomLight {
    const { cfg } = this;
    const [lux, plane, hang, col] = [set?.lux ?? cfg.lux, set?.plane ?? cfg.plane, set?.hang ?? cfg.hang, set?.col || cfg.col];
    const on = this.kinds.filter((k) => k.on);
    const here = [...new Set(lights.map((l) => l.kind))];
    const named = (key: string | undefined): Kind | undefined => (key ? on.find((k) => k.key === key) : undefined);
    // 이 방에 정한 것, 함께 쓰는 것, 이 방에 놓인 하나뿐인 종류, 도면에 하나뿐인 종류
    const lamp = named(set?.lamp) ?? named(cfg.lamp) ?? (here.length === 1 ? here[0]! : on.length === 1 ? on[0]! : null);
    const out: RoomLight = { room, set, off: !!set?.off, lux, plane, lamp, need: null, lacks: [], lights, now: null, nowLacks: [], seen: null, seenLacks: [], lit: [], step: 0, watt: 0, dark: 0, was: null };
    const uniq = (l: readonly Lack[]): Lack[] => [...new Set(l)];
    if (out.off) return out;
    // --- 드는 개수 ------------------------------------------------------------------------
    const m = lamp && this.method(lamp, room, col, plane, hang);
    out.lacks = uniq([...(lux === null ? ['lux' as const] : []), ...(m ? m.lacks : ['lamp' as const])]);
    if (m?.got && lux !== null) {
      const { raw, n } = needOf(lux, room.area, m.got.flux, m.got.u, m.got.keep);
      out.need = { ...m.got, raw, n, avg: (n * m.got.flux * m.got.u * m.got.keep) / room.area };
    }
    // --- 놓인 등 --------------------------------------------------------------------------
    for (const l of lights) ((w) => (w === null ? void out.dark++ : void (out.watt += w)))(l.kind.lamp.watt);
    if (!lights.length) out.nowLacks = out.seenLacks = ['none'];
    else {
      const by = new Map(here.map((k) => [k, this.method(k, room, col, plane, hang)]));
      out.nowLacks = uniq([...by.values()].flatMap((x) => x.lacks));
      if (!out.nowLacks.length) out.now = lights.reduce((n, l) => ((g) => n + g.flux * g.u * g.keep)(by.get(l.kind)!.got!), 0) / room.area;
      const lit = lights.map((l) => this.litOf(l.kind, room, l.at, l.d.axes, plane, hang));
      out.seenLacks = uniq(lit.flatMap((x) => (typeof x === 'string' ? [x] : [])));
      if (!out.seenLacks.length) out.seen = this.shine(room, (out.lit = lit as Lit[]), `now ${room.no}`);
    }
    out.step = this.stepOf(room);
    const key = `${Math.round(room.at.x)} ${Math.round(room.at.y)}`;
    const next: Was = { need: out.need?.n ?? null, n: lights.length, now: out.now, avg: out.seen?.avg ?? null, min: out.seen?.min ?? null };
    const had = this.now.get(key);
    if (had && JSON.stringify(had) !== JSON.stringify(next)) this.old.set(key, had);
    this.now.set(key, next);
    out.was = this.old.get(key) ?? null;
    return out;
  }
  /** 점의 간격(mm). 비웠으면 0.5 m이고, 넓은 방은 점이 2,000개를 넘지 않게 넓힌다 */
  private stepOf = (r: RoomAt): number => (this.cfg.step ? this.cfg.step * 1000 : Math.max(500, Math.ceil(Math.sqrt((r.area * 1e6) / MANY) / 100) * 100));
  private shine(room: RoomAt, lit: readonly Lit[], as: string): Seen | null {
    const step = this.stepOf(room);
    const key = JSON.stringify([step, this.cfg.rim, lit.map((l) => [l.at.x, l.at.y, l.turn, l.flip, l.h, l.keep, l.spread.k, l.spread.out, l.spread.k === 'cone' ? l.spread.beam : 0]), ...new Set(lit.flatMap((l) => (l.spread.k === 'ies' ? [l.spread.ies.cd] : [])))]);
    const had = this.memo.get(as);
    if (had?.key === key) return had.seen;
    const seen = lightUp(room.shape, lit, pointsIn(room.shape, room.turn, step, this.cfg.rim * 1000));
    this.memo.set(as, { key, seen });
    return seen;
  }

  // --- 늘어놓기 ---------------------------------------------------------------------------

  /** 방의 방향으로 잰 기구의 크기와 블록을 돌릴 각. 기구의 긴 쪽을 방의 긴 쪽에 맞춘다 */
  private posed(r: RoomLight, k: Kind): { w: number; d: number; turn: number } {
    const [x0, y0, x1, y1] = boxOf(r.room.shape.ring.map(frameOf(r.room.turn).to));
    const [w, d] = k.size;
    const across = (y1 - y0 > x1 - x0 + 1) !== (d > w + 1);
    const quarter = (Math.abs(w - d) > 1 ? across : false) !== (this.cfg.flip && Math.abs(w - d) > 1);
    return quarter ? { w: d, d: w, turn: r.room.turn + Math.PI / 2 } : { w, d, turn: r.room.turn };
  }
  /** 드는 개수를 늘어놓은 자리. 셈하지 못했거나 놓을 데가 없으면 null */
  layout(r: RoomLight): Laid | null {
    const { need, lamp } = r;
    if (!need || !lamp) return null;
    const { cfg } = this;
    const { w, d } = this.posed(r, lamp);
    const key = JSON.stringify([need.n, w, d, cfg.wall, cfg.most, cfg.avoid]);
    const had = this.laid.get(String(r.room.no));
    if (had?.key === key) return had.got;
    const got = arrange(r.room.shape, r.room.turn, { n: need.n, w, d, wall: cfg.wall === null ? null : cfg.wall * 1000, most: cfg.most === null ? null : cfg.most * 1000, ...this.avoid });
    this.laid.set(String(r.room.no), { key, got });
    return got;
  }
  /** 늘어놓은 대로 달았을 때의 점마다의 밝기 */
  foresee(r: RoomLight): Seen | null {
    const [got, k] = [this.layout(r), r.lamp];
    if (!got || !k) return null;
    const { turn } = this.posed(r, k);
    const axes: [Vec2, Vec2] = [{ x: Math.cos(turn), y: Math.sin(turn) }, { x: -Math.sin(turn), y: Math.cos(turn) }];
    const lit = got.pts.map((p) => this.litOf(k, r.room, p, axes, r.plane, r.set?.hang ?? this.cfg.hang));
    return lit.some((x) => typeof x === 'string') ? null : this.shine(r.room, lit as Lit[], `lay ${r.room.no}`);
  }
  /** 늘어놓은 자리에 그릴 기구의 네 귀(mm) */
  outlines(r: RoomLight): Vec2[][] {
    const got = this.layout(r);
    if (!got) return [];
    const { w, d } = this.posed(r, r.lamp!);
    const f = frameOf(r.room.turn);
    return got.pts.map((p) => ((q) => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => f.back({ x: q.x + x! / 2, y: q.y + y! / 2 })))(f.to(p)));
  }
  /** 그 방의 등 가운데 앱이 늘어놓은 것이 아닌 것 */
  others = (r: RoomLight): Light[] => r.lights.filter((l) => !isLampMark(this.st.doc.entityIndex.get(l.d.key)));

  /** 늘어놓은 등을 도면에 넣는다. 앞에 늘어놓은 것은 걷고, all이면 그 방의 다른 등도 걷는다. 넣은 수 */
  place(ctx: CommandContext, list: readonly RoomLight[], all = false): number {
    const { app, st } = this;
    const { doc, session } = st;
    this.kept = { locked: 0, nested: 0, full: 0, short: 0 };
    const space = doc.blocks.get(MODEL_SPACE)!;
    const ops: EditOp[] = [...missingAppOps(doc, [LIGHT_APP], () => session.newHandle())];
    const gone = new Set<Entity>();
    let n = 0;
    for (const r of list) {
      const got = this.layout(r);
      const k = r.lamp;
      if (!got || !k?.block || r.off) continue;
      const others = this.others(r);
      if (others.length && !all) {
        this.kept.full++;
        continue;
      }
      const old = r.lights.map((l) => ({ l, e: doc.entityIndex.get(l.d.key) }));
      const nested = old.filter((x) => !x.e || x.e.type !== 'INSERT').length;
      const free = new Set(unlockedOnly(app, old.flatMap((x) => (x.e ? [x.e.handle] : []))));
      const locked = old.filter((x) => x.e && !free.has(x.e.handle)).length;
      // 걷지 못하는 등이 있는 방에 또 넣으면 두 벌이 된다
      if (nested || locked) {
        this.kept.nested += nested;
        this.kept.locked += locked;
        continue;
      }
      for (const { e } of old) gone.add(e!);
      if (got.short) this.kept.short++;
      const like = [...old.map((x) => x.e), ...this.kindDevices(k).map((d) => doc.entityIndex.get(d.key))].find((e): e is InsertEntity => e?.type === 'INSERT' && tableKey(e.block) === tableKey(k.block!));
      const scale = like?.scale ?? { x: 1, y: 1, z: 1 };
      const { turn } = this.posed(r, k);
      const def = doc.blocks.get(tableKey(k.block))!;
      const b = boundsOf(def.entities.filter((e) => e.type !== 'ATTDEF'), doc);
      const mid = b ? { x: ((b.minX + b.maxX) / 2 - def.basePoint.x) * scale.x, y: ((b.minY + b.maxY) / 2 - def.basePoint.y) * scale.y } : { x: 0, y: 0 };
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const layer = like?.layer ?? this.layerFor(ops);
      for (const p of got.pts) {
        const at = this.back(p);
        ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), handle: session.newHandle(), owner: space.recordHandle, layer, type: 'INSERT', block: def.name, insert: { x: at.x - mid.x * c + mid.y * s, y: at.y - mid.x * s - mid.y * c, z: like?.insert.z ?? 0 }, scale: { ...scale }, rotation: turn, extrusion: { x: 0, y: 0, z: 1 }, attribs: [], columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, xdata: [lampMark(r.room.label)] } as never });
        n++;
      }
    }
    if (!n) return 0;
    for (let index = space.entities.length - 1; index >= 0; index--) if (gone.has(space.entities[index]!)) ops.push({ kind: 'remove', block: MODEL_SPACE, entity: space.entities[index]!, index });
    session.commit({ label: 'ROOMLIGHT', ops, group: ctx.group });
    return n;
  }
  private kindDevices = (k: Kind): Device[] => this.found.list.filter((d) => d.kind === k.key);
  private layerFor(ops: EditOp[], ko = '전기-전등', aci = 2): string {
    const { doc, session } = this.st;
    const name = uiText(ko);
    const had = doc.layers.get(tableKey(name));
    if (!had && !ops.some((o) => o.kind === 'layer' && o.key === tableKey(name))) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
    return had?.name ?? name;
  }
  /** 등의 블록을 새로 만든다(mm). 길이를 비우면 지름이 w인 동그라미. 이미 있으면 그것. 종류의 이름표 */
  make(ctx: CommandContext, w: number, d: number | null): string {
    const { doc, session } = this.st;
    const name = uiFill('등-{0}', d === null ? `D${fixed(w, 0)}` : `${fixed(w, 0)}x${fixed(d, 0)}`);
    const key = tableKey(name);
    if (!doc.blocks.has(key)) {
      const recordHandle = session.newHandle();
      const base = (): object => ({ ...entityDefaults(), handle: session.newHandle(), owner: recordHandle, layer: '0' });
      const [x, y] = [w / 2 / this.k, (d ?? w) / 2 / this.k];
      const line = (a: number, b: number, p: number, q: number): Entity => ({ ...base(), type: 'LINE', start: { x: a, y: b, z: 0 }, end: { x: p, y: q, z: 0 } }) as Entity;
      const entities = d === null ? [{ ...base(), type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: x } as Entity, line(-x, 0, x, 0), line(0, -x, 0, x)] : [{ ...base(), type: 'LWPOLYLINE', ...packLw([[-x, -y], [x, -y], [x, y], [-x, y]].map(([p, q]) => ({ x: p!, y: q!, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: true, constantWidth: 0, elevation: 0 } as Entity, line(-x, -y, x, y), line(-x, y, x, -y)];
      const def: BlockDef = { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities, endHandle: session.newHandle() };
      session.commit({ label: 'ROOMLIGHT', group: ctx.group, ops: [{ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } } as EditOp, { kind: 'blockDef', key, before: null, after: def }] });
      this.gen = this.st.gen;
    }
    this.lamp(`b:${name}`, { on: true });
    return `b:${name}`;
  }

  // --- 같은 밝기의 선(826차) ----------------------------------------------------------------

  private isos = { key: '', got: [] as (IsoLine & { shape: Shape })[] };
  /** 점마다의 밝기를 낸 방마다의 선들(mm) */
  isoLines(): (IsoLine & { shape: Shape })[] {
    const list = this.used.filter((r) => r.seen);
    const key = JSON.stringify([this.gen, this.cfg.iso, list.map((r) => [r.room.no, r.lit.map((l) => [l.at.x, l.at.y, l.turn, l.flip, l.h, l.keep, l.spread.k, l.spread.out, l.spread.k === 'cone' ? l.spread.beam : 0])])]);
    if (this.isos.key !== key) this.isos = { key, got: list.flatMap((r) => isoOf(r.room.shape, r.room.turn, r.lit, this.cfg.iso).map((l) => ({ ...l, shape: r.room.shape }))) };
    return this.isos.got;
  }
  private drawn = (): Entity[] => this.placed().flatMap((x) => (x.iso ? [x.e] : []));
  get hasIso(): boolean {
    return this.drawn().length > 0;
  }
  /** 등이 있는데 빈 값(다른 기기라 배광 파일이 없는 것도)이 있어 선을 낼 수 없는 방의 수: 있으면 넣은 선이 옛것인지 말하지 못한다 */
  get isoHeld(): number {
    return this.used.filter((r) => r.seenLacks.some((l) => l !== 'none')).length;
  }
  /** 넣은 선이 지금과 다른지. 글은 옮겨도 된다 */
  isoLate(): boolean {
    const had = this.drawn().filter((e) => e.type !== 'MTEXT');
    if (!this.hasIso || this.isoHeld) return false;
    const want = this.isoLines();
    const left = [...had];
    return want.length !== had.length || want.some((w) => {
      const pts = w.pts.map(this.back);
      const i = left.findIndex((e) => e.type === 'LWPOLYLINE' && !!e.closed === w.closed && !lwHasBulge(e) && ((l) => l.length === pts.length && l.every((p, j) => Math.hypot(p.x - pts[j]!.x, p.y - pts[j]!.y) * this.k < 2))(lwPoints(e)));
      return i < 0 || (left.splice(i, 1), false);
    });
  }
  /** 선과 밝기의 글을 제 도면층에 넣는다. 앞에 넣은 것은 걷는다. bare = 걷기만. 넣은 선의 수 */
  drawIso(ctx: CommandContext, bare = false): number {
    const { app, st } = this;
    const { doc, session } = st;
    const had = this.drawn();
    const free = new Set(unlockedOnly(app, had.map((e) => e.handle)));
    this.kept = { locked: had.filter((e) => !free.has(e.handle)).length, nested: 0, full: 0, short: 0 };
    if (this.kept.locked) return 0;
    const lines = bare ? [] : this.isoLines();
    if (!lines.length && !had.length) return 0;
    const space = doc.blocks.get(MODEL_SPACE)!;
    const ops: EditOp[] = lines.length ? [...missingAppOps(doc, [LIGHT_APP], () => session.newHandle())] : [];
    const layer = lines.length ? this.layerFor(ops, '조명-같은 밝기', 30) : '';
    let first = true;
    const add = (e: object): void => {
      ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), handle: session.newHandle(), owner: space.recordHandle, layer, ...e, xdata: [isoMark(first ? this.cfg : null)] } as Entity });
      first = false;
    };
    for (const { pts, closed } of lines) add({ type: 'LWPOLYLINE', ...packLwPoints(pts.map(this.back)), closed, plinegen: true, constantWidth: 0, elevation: 0 });
    // 밝기의 글(mm로 놓는다). 글을 얹기에 짧은 선은 그 곁에, 방 안에 더 드는 쪽으로
    const h = (middleTextHeight(space.entities) || 250 / this.k) * this.k;
    const text = (v: number): string => `${isoText(v)} lx`;
    const { angle } = currentUcs(st);
    const style = textStyleOf(doc);
    const spots = labelSpots(lines.map((l) => ({ ...l, z: l.v })), h, (v) => 0.75 * h * text(v).length, 80 * h);
    const onLine = new Set(spots.map((s) => lines.findIndex((l) => l.v === s.z && near(l, s.at) < 1)));
    for (const [i, l] of lines.entries()) {
      if (onLine.has(i)) continue;
      const m = Math.floor((l.pts.length - 1) / 2);
      const [a, b] = [l.pts[m]!, l.pts[m + 1] ?? l.pts[0]!];
      const t = Math.atan2(b.y - a.y, b.x - a.x);
      const [wide, tall] = [0.375 * h * text(l.v).length, h / 2];
      const [u, v] = [{ x: Math.cos(angle), y: Math.sin(angle) }, { x: -Math.sin(angle), y: Math.cos(angle) }];
      const off = Math.abs(Math.sin(t - angle)) * wide + Math.abs(Math.cos(t - angle)) * tall + 0.3 * h;
      const both = [1, -1].map((k) => {
        const c = { x: (a.x + b.x) / 2 - k * off * Math.sin(t), y: (a.y + b.y) / 2 + k * off * Math.cos(t) };
        return { c, n: [[1, 1], [1, -1], [-1, 1], [-1, -1]].filter(([p, q]) => inside(l.shape, { x: c.x + u.x * wide * p! + v.x * tall * q!, y: c.y + u.y * wide * p! + v.y * tall * q! })).length };
      });
      spots.push({ at: both[1]!.n > both[0]!.n ? both[1]!.c : both[0]!.c, turn: angle, z: l.v });
    }
    for (const s of spots) add({ type: 'MTEXT', insert: { ...this.back(s.at), z: 0 }, height: h / this.k, width: 0, attachment: 5, drawingDirection: 1, text: text(s.z), style, rotation: upright(s.turn, angle), lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 2, backgroundScale: 1.2 });
    const gone = new Set<Entity>(had);
    for (const [key, b] of doc.blocks) for (let index = b.entities.length - 1; index >= 0 && gone.size; index--) if (gone.has(b.entities[index]!)) ops.push({ kind: 'remove', block: key, entity: b.entities[index]!, index });
    session.commit({ label: 'ROOMLIGHT', ops, group: ctx.group });
    return lines.length;
  }

  // --- 표와 파일 ----------------------------------------------------------------------------

  /** 셈하지 않는 방을 뺀 것 */
  get used(): RoomLight[] {
    return this.rooms.filter((r) => !r.off);
  }
  /** 그 방의 등들: 「다운라이트 4, 등-600x600 2」 */
  itemsText = (r: RoomLight): string => [...new Set(r.lights.map((l) => l.kind))].sort((a, b) => nameOrder(a.name, b.name)).map((k) => `${k.name} ${r.lights.filter((l) => l.kind === k).length}`).join(', ');
  remarks(r: RoomLight, word: Word): string[] {
    const blank = r.lacks.filter((l) => l !== 'lux' && l !== 'lamp');
    return [...(blank.length ? [`${word('빈 값')}: ${blank.map((l) => word(LACKS[l])).join(', ')}`] : []), ...(r.need?.end ? [word('조명률은 표의 끝 줄의 값')] : []), ...(r.dark ? [`${word('용량을 모르는 등')} ${r.dark}`] : [])];
  }
  /** 표의 줄들. 첫 줄이 머리글. 모든 방에서 빈 칸은 뺀다 */
  sheet(word: Word): string[][] {
    const list = this.used;
    const n = (v: number | null | undefined, places: number): string => (v === null || v === undefined ? '' : fixed(v, places));
    const rcr = list.some((r) => r.need?.how === 'rcr');
    const head = [word('방'), `${word('넓이')}(m\u00b2)`, `${word('바라는 밝기')}(lx)`, word('넣을 등'), `${word('등에서 작업면까지')}(m)`, rcr ? word('방 공간 비') : word('실지수'), word('조명률'), word('보수율'), word('드는 개수'), word('놓은 개수'), `${word('광속법의 평균')}(lx)`, `${word('점마다의 평균')}(lx)`, `${word('가장 어두운 점')}(lx)`, word('최소 ÷ 평균'), `${word('용량')}(W)`, 'W/m\u00b2', word('비고')];
    const rows = list.map((r) => [r.room.label, fixed(r.room.area, 2), n(r.lux, r.lux! % 1 ? 1 : 0), r.need ? r.lamp!.name : '', n(r.need?.h, 2), n(r.need?.index, 2), n(r.need?.u, 3), n(r.need?.keep, 2), n(r.need?.n, 0), String(r.lights.length), n(r.now, 0), n(r.seen?.avg, 0), n(r.seen?.min, 0), r.seen && r.seen.avg > 0 ? fixed(r.seen.min / r.seen.avg, 2) : '', r.lights.length ? (r.dark ? '\u2265 ' : '') + watts(r.watt) : '', r.lights.length ? (r.dark ? '\u2265 ' : '') + fixed(r.watt / r.room.area, 2) : '', this.remarks(r, word).join(' / ')]);
    const sum = (f: (r: RoomLight) => number): number => list.reduce((m, r) => m + f(r), 0);
    const dark = sum((r) => r.dark) > 0 ? '\u2265 ' : '';
    const area = sum((r) => r.room.area);
    const total = [word('합계'), fixed(area, 2), '', '', '', '', '', '', list.every((r) => r.need) ? String(sum((r) => r.need!.n)) : '', String(sum((r) => r.lights.length)), '', '', '', '', dark + watts(sum((r) => r.watt)), area > 0 ? dark + fixed(sum((r) => r.watt) / area, 2) : '', ''];
    const keep = head.map((_, i) => i < 2 || i === 9 || rows.some((r) => r[i]));
    return [head, ...rows, ...(rows.length > 1 ? [total] : [])].map((r) => r.filter((_, i) => keep[i]));
  }
  words = (): Promise<Word> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.sheet(w)));
  private texts(word: Word): string[][] {
    const l = this.sheet(word);
    return [l[0]!.map((_, i) => (i ? '' : word('조도 계산'))), ...l];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'ROOMLIGHT', h, async (picked) => {
      if (picked && this.late) await this.load();
      return app.active === st && !ctx.signal?.aborted && this.used.length ? this.texts(word) : null;
    }, { wide: 40, xdata: [tableMark(this.cfg)] });
    if (handle) this.gen = st.gen;
    return !!handle;
  }
  /** 넣은 표나 같은 밝기의 선이 있는지 */
  get putAny(): boolean {
    return this.placed().length > 0;
  }
  /** 넣은 표 가운데 지금과 다른 것의 수 */
  async tablesLate(): Promise<number> {
    const word = await this.words();
    return this.tables().filter(({ e }) => tableDiffers(this.st.doc, placedTable(this.st.doc, e.handle), () => this.texts(word))).length;
  }
  /** 넣은 표와 선을 지금에 맞춘다. 바꾼 것의 수 */
  async refit(ctx: CommandContext): Promise<number> {
    const { app, st } = this;
    if (this.late) await this.load();
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted) return 0;
    let done = 0;
    this.kept = { locked: 0, nested: 0, full: 0, short: 0 };
    if (this.isoLate() && (this.drawIso(ctx) || !this.kept.locked)) done++;
    for (const { e } of this.tables()) {
      const t = placedTable(st.doc, e.handle);
      if (!t || !tableDiffers(st.doc, t, () => this.texts(word))) continue;
      const ops = refitOps(app, st, t, this.texts(word), 40);
      if (!ops.length) continue;
      done++;
      st.session.commit({ label: 'ROOMLIGHT', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== LIGHT_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    }
    this.gen = st.gen;
    return done;
  }
}
/** 선에서 그 점까지(mm) */
const near = (l: IsoLine, p: Vec2): number => l.pts.reduce((m, a, i) => ((b) => (b ? Math.min(m, toSeg(p, a, b).d) : m))(l.pts[i + 1] ?? (l.closed ? l.pts[0] : undefined)), Infinity);
/** 밝기의 글. 끝의 0은 뺀다 */
export const isoText = (v: number): string => String(Math.round(v * 100) / 100);
/** 제 축으로 잰 크기 */
function spanOf(d: Device): [number, number] {
  if (d.hull.length < 2) return [0, 0];
  const x = d.axes?.[0] ?? { x: 1, y: 0 };
  const [x0, y0, x1, y1] = boxOf(d.hull.map(frameOf(Math.atan2(x.y, x.x)).to));
  return [x1 - x0, y1 - y0];
}
/** W의 글. 끝의 0은 뺀다 */
export const watts = (v: number): string => ((r) => fixed(r, r % 1 ? 1 : 0))(Math.round(v * 10) / 10);
/** 비었거나 맞지 않는 것의 이름 */
export const LACKS: Record<Lack, string> = { lux: '바라는 밝기', lamp: '넣을 등', flux: '광속', eff: '기구의 효율', u: '조명률', table: '읽지 못한 조명률 표', col: '조명률 표의 칸', small: '조명률 표보다 좁은 방', keep: '보수율', plane: '작업면의 높이', hang: '등을 다는 높이', low: '등이 작업면보다 낮음', ies: '배광 파일', none: '놓인 등' };
const WORDS = ['조도 계산', '방', '넓이', '바라는 밝기', '넣을 등', '등에서 작업면까지', '실지수', '방 공간 비', '조명률', '보수율', '드는 개수', '놓은 개수', '광속법의 평균', '점마다의 평균', '가장 어두운 점', '최소 ÷ 평균', '용량', '비고', '합계', '빈 값', '조명률은 표의 끝 줄의 값', '용량을 모르는 등', ...Object.values(LACKS)];

const sets = new WeakMap<DocState, RoomLights>();
export async function lightsOf(app: App, st: DocState): Promise<RoomLights> {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new RoomLights(app, st)));
  if (s.late || s.by !== readBy(st)) await s.load();
  return s;
}
/** 인쇄하기 전에: 넣은 표와 선이 지금의 방과 등과 다른지 */
export async function lateLights(app: App, st: DocState): Promise<LateThing[]> {
  const s = await lightsOf(app, st);
  if (!s.putAny) return [];
  const n = await s.tablesLate();
  const fix = (ctx: CommandContext): unknown => s.refit(ctx);
  return [...(n ? [{ text: uiFill('지금과 다른 조도 계산의 표 {0}개', String(n)), fix }] : []), ...(s.isoLate() ? [{ text: uiText('지금과 다른 같은 밝기의 선'), fix }] : [])];
}
