/**
 * 기호가 덮는 범위와 빠진 데(COVERAGE — 824차)의 차례: 방과 기호를 읽어 방마다 덮이지 않은 데와 가장 먼 점을 내고, 그 둘레와 길과 표를 도면에 넣고 맞춘다. 셈은 edit/cover, 판은 cover-ui.ts
 * 이미 있는 셈을 부른다: 방과 문은 조도 계산과 같은 읽기(lightrooms.ts), 기호는 전기 회로와 같은 기구 읽기(devices.ts — 블록과 기호 세기에서 두른 기호). AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다
 *  - 덮는 거리와 넓이는 사람이 넣은 것만 쓴다. 비었거나 도면의 단위를 모르면 셈하지 않고 무엇이 비었는지 말한다. 어느 기준에 맞는지는 말하지 않는다
 *  - 곧게 잰 반경은 벽과 기둥에 막히고, 문은 닫힌 것으로 본다. 걸어가는 거리는 문과 트인 데로만 다음 방에 이어지고, 문인지 창인지 모르는 자리로는 지나지 않는다
 *  - 걸어서 이어진 방들에 닿는 기호가 없을 때, 문을 찾지 못했거나 읽지 못한 데로 나가는 자리가 있으면 빠진 것이 아니라 모르는 것이다. 둘레가 다른 방과 겹치거나 꼬인 방도 모르는 것이다
 *  - 카메라에 보이는 데(825차)는 coversee.ts와 edit/cover/sight.ts가 잰다. 문은 닫힌 것으로 보고, 방의 문과 트인 데와 고른 선이 얼마나 보이는지도 함께 낸다
 *  - 도면은 둘레나 표를 넣거나 맞출 때만 바뀐다
 */
import { type Entity, type Layer, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { lwHasBulge, lwPoints, packLwPoints } from '../core/lwpoly';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { type Cover, type Gap, coverOf, offLines } from '../edit/cover/calc';
import { COVER_APP, type CoverCfg, type Job, cfgOf, drawnMark, isCoverMark, jobOf, readMark, tableMark } from '../edit/cover/mark';
import { type Gaze, type Sight, gaze, sightOf } from '../edit/cover/sight';
import { type Reach, type Space, sourcesOf, spaceOf } from '../edit/cover/space';
import { missingAppOps } from '../edit/editcmds2/appid';
import { entityPath } from '../edit/geom/path';
import { legendsIn } from '../edit/legend';
import { areaOf, inRing } from '../edit/light/calc';
import { fixed } from '../edit/points/frame';
import { isRebarOwn } from '../edit/rebar/mark';
import { cross, far, sub, toSeg } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import { type EyeLack, type Watch, eyeLacks, eyeOf, eyeSet, inSpace, lookOf, partOf, watch } from './coversee';
import { type Device, type Devices, centreOf, devicesIn, kindsIn, openUp } from './devices';
import type { DocState } from './docstate';
import type { LateThing } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { type RoomAt, type RoomsRead, type Way, bentTo, middleOf, pulled, readBy, roomsFor, seatIn } from './lightrooms';
import { nameOrder } from './nameorder';
import { inkOf } from './planink';
import { openedRooms } from './roomcmd';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { symbolsOf } from './symbolcount';

const KEY = 'opencad.coverage.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
type Word = (ko: string) => string;
/** 이름이 덮는 기호로 보이는 것: 고르는 목록의 앞에 둘 뿐, 저절로 고르지 않는다 */
const LIKELY = /감지기|소화기|소화전|스프링|헤드|카메라|공유기|발신기|스피커|비상|유도등|DETECT|SMOKE|HEAT|EXTING|SPRINK|HEAD|CCTV|CAM|WI-?FI|(?:^|[^A-Z])AP(?:$|[^A-Z])|HYDRANT|SPEAK|EXIT/i;
/** 이보다 짧은 벽(기둥의 옆면, 꺾인 토막)은 벽에서의 먼 거리를 보지 않는다(mm) */
const WALL = 1000;
/** 카메라의 그림이 이보다 크면 가운데가 카메라가 아닐 수 있다(보는 부채꼴을 함께 그린 블록). 방에서 이보다 먼 자리에서는 보지 않는다(mm) */
const [LARGE, AWAY] = [1000, 500];

export interface Kind {
  key: string;
  name: string;
  /** 도면에 놓인 수. 블록 속의 것까지 */
  n: number;
  likely: boolean;
}
/** 덮는 기호 하나 */
export interface Sign {
  d: Device;
  kind: Kind;
  at: Vec2;
  /** 덮는 거리(m) */
  r: number;
  room: RoomAt | null;
  /** 카메라(825차): 보는 쪽(라디안, 모르면 null)과 보이는 데, 보는 넓이(m²) */
  dir: number | null;
  gaze: Gaze | null;
  sees: number;
}
export type Lack = 'mm' | 'kind' | 'r' | 'far' | EyeLack;
/** 문이나 고른 선 하나: 그 줄과 보이는 길이(mm) */
export interface Watched extends Watch {
  pts: Vec2[];
  tops: string[];
  /** 방 안에 들지 않았다 */
  out: boolean;
}
/** 거리 조건을 어긴 것: 벽에 가까운 기호, 기호가 먼 벽, 서로 가까운 기호, 홀로 먼 기호 */
export interface Fault {
  why: 'wallNear' | 'wallFar' | 'gapNear' | 'gapFar';
  pts: Vec2[];
  tops: string[];
  /** m */
  d: number;
}
/** ok = 모두 덮임, gap = 빠진 데가 있음, door = 걸어갈 문을 찾지 못함, beyond = 읽지 못한 데로 나가는 자리만 있음, odd = 둘레가 다른 방과 겹치거나 꼬임 */
export type State = 'ok' | 'gap' | 'door' | 'beyond' | 'odd';
export interface RoomCover {
  room: RoomAt;
  off: boolean;
  signs: Sign[];
  state: State | null;
  cover: Cover | null;
  /** 빠진 데의 넓이(m²). 모르면 null */
  lost: number | null;
  /** 가장 멀리 넘은 빠진 데와 그 거리(m). 가려서 닿는 것이 없는 데가 있으면 거리는 null */
  far: Gap | null;
  d: number | null;
  /** 넓이로 드는 개수 */
  need: number | null;
  faults: Fault[];
  /** 카메라에 보이는 데(825차)와, 이 방의 문과 트인 데마다 보이는 길이 */
  sight: Sight | null;
  doors: Watched[];
  /** 고치기 앞의 값 */
  was: Was | null;
}
export interface Was {
  lost: number | null;
  d: number | null;
  n: number;
}
export interface Result {
  job: Job;
  lacks: Lack[];
  rooms: RoomCover[];
  signs: Sign[];
  outside: Sign[];
  twins: Sign[];
  opened: string[];
  /** 보는 방들에 놓인 기호의 수와 넓이와 빠진 데(m²), 모르는 방의 수 */
  placed: number;
  area: number;
  lost: number;
  unknown: number;
  /** 모든 방을 합쳐 넓이로 드는 개수(걸어가는 거리와 벽을 넘기는 반경) */
  need: number | null;
  /** 걸어갈 때: 문인지 창인지 몰라 지나지 않은 자리와, 읽지 못한 데로 나가는 자리 */
  unsure: Way[];
  exits: Way[];
  /** 카메라(825차): 보는 쪽을 모르는 것, 아무 데도 보지 못하는 것, 그림이 커서 가운데가 카메라가 아닐 수 있는 것 */
  blind: Sign[];
  stuck: Sign[];
  large: Sign[];
  /** 보이는지 물은 선들과, 지워졌거나 선이 아닌 것의 수 */
  lines: Watched[];
  gone: number;
}
/** 그 방에서 둘 넘게 보는 넓이(m²) */
export const twiceOf = (r: RoomCover): number => r.sight?.twice.reduce((n, p) => n + p.area, 0) ?? 0;
const wide = (h: readonly Vec2[]): number => h.reduce((m, p, i) => h.slice(i + 1).reduce((n, q) => Math.max(n, far(p, q)), m), 0);
export const jobName = (cfg: CoverCfg, j: Job, word: Word = uiText): string => j.name || `${word('볼 것')} ${cfg.jobs.indexOf(j) + 1}`;

export class Covers {
  cfg: CoverCfg;
  /** 도면 단위 하나의 mm. 모르면 null */
  mm: number | null = null;
  read: RoomsRead = { rooms: [], from: 'wall', bad: {}, lone: [], loose: [], ways: [] };
  kinds: Kind[] = [];
  kept = { locked: 0 };
  private found: Devices = { list: [], nest: new Map(), names: new Map(), own: () => false };
  private o: Vec2 = { x: 0, y: 0 };
  private gen = -1;
  private readonly spaces = new Map<string, Space>();
  private readonly memo = new Map<string, { key: string; got: Result }>();
  private readonly nowAt = new Map<string, Was>();
  private readonly old = new Map<string, Was>();

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : (this.placed().map((t) => t.mark.cfg).filter((c) => !!c).sort((a, b) => b.jobs.length - a.jobs.length)[0] ?? cfgOf(null));
  }
  get late(): boolean {
    return this.gen !== this.st.gen || this.listed !== this.stamp();
  }
  /** 연 방 면적표의 방들: 거기서 방을 더하거나 고치면 다시 읽는다 */
  private listed = '';
  /** 읽을 때 따른 벽 물량과 기호 세기의 값 */
  by = '';
  private stamp = (): string => (this.cfg.picks.length ? '' : (openedRooms(this.app, this.st)?.list.rooms.map((r) => `${r.uid} ${r.state} ${r.a} ${r.name}`).join('\n') ?? ''));
  /** 도면에 넣은 것들 */
  private placed(): { e: Entity; mark: NonNullable<ReturnType<typeof readMark>> }[] {
    return [...this.st.doc.blocks].flatMap(([k, b]) => (/^\*(MODEL|PAPER)_SPACE/i.test(k) ? b.entities.flatMap((e) => ((mark) => (mark ? [{ e, mark }] : []))(e.xdata ? readMark(e) : null)) : []));
  }
  /** mm의 자리를 도면으로 */
  back = (p: Vec2): Vec2 => ({ x: p.x / this.k + this.o.x, y: p.y / this.k + this.o.y });
  private to = (p: Vec2): Vec2 => ({ x: (p.x - this.o.x) * this.k, y: (p.y - this.o.y) * this.k });
  get k(): number {
    return this.mm ?? 1;
  }
  get job(): Job {
    return this.cfg.jobs.find((j) => j.id === this.cfg.at) ?? this.cfg.jobs[0]!;
  }

  // --- 고르기 -----------------------------------------------------------------------------

  set(to: Partial<CoverCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
  }
  /** 지금 보는 것의 값 */
  put(to: Partial<Job>): void {
    const { job } = this;
    this.set({ jobs: this.cfg.jobs.map((j) => (j === job ? { ...j, ...to } : j)) });
  }
  /** 기호를 덮는 것으로 고르거나 뺀다. 등의 그림이 기둥이 아니듯 기호의 그림도 기둥이 아니므로 방을 다시 읽는다 */
  async kind(keys: readonly string[], on: boolean): Promise<void> {
    const { kinds } = this.job;
    this.put({ kinds: on ? { ...Object.fromEntries(keys.map((k) => [k, null])), ...kinds } : Object.fromEntries(Object.entries(kinds).filter(([k]) => !keys.includes(k))) });
    await this.load();
  }
  addJob(): void {
    const j = jobOf(null, this.cfg.jobs.map((x) => x.id));
    this.set({ jobs: [...this.cfg.jobs, j], at: j.id });
  }
  /** 지금 보는 것을 없앤다. 하나는 남긴다 */
  dropJob(): void {
    const jobs = this.cfg.jobs.filter((j) => j !== this.job);
    if (jobs.length) this.set({ jobs, at: jobs[0]!.id });
  }
  /** 그 방들을 보거나 보지 않는다 */
  rooms(list: readonly RoomAt[], off: boolean): void {
    const rest = this.cfg.off.filter((x) => !list.some((r) => this.offOf(r) === x));
    this.set({ off: off ? [...rest, ...list.map((r) => ({ ...((p) => ({ x: p.x, y: p.y }))(this.back(r.at)), name: r.name }))] : rest });
  }
  private offOf = (r: RoomAt): CoverCfg['off'][number] | undefined => this.cfg.off.find((x) => inRing(r.shape.ring, this.to(x)) && (!x.name || !r.name || x.name === r.name));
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
  /** 고른 객체가 든 기호들의 종류 */
  kindsAt(handles: readonly string[]): string[] {
    const has = new Set(handles);
    return [...new Set(this.found.list.filter((d) => d.tops.some((t) => has.has(t))).map((d) => d.kind))];
  }

  // --- 읽기 -------------------------------------------------------------------------------

  /** 도면을 읽는다. 모형의 그림이 없으면 거짓 */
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
    const ink = inkOf(doc, picker, EVERY, this.k, (e) => out.has(e.handle) || e.type === 'ACAD_TABLE' || isRebarOwn(e) || isCoverMark(e), true);
    this.o = { ...(ink.strokes[0]?.a ?? ink.bends[0]?.c ?? { x: 0, y: 0 }) };
    this.found = devicesIn(st, picker, ink, out, symbols ? sym : null, this.to);
    const all = [...this.found.list, ...[...this.found.nest.values()].flat()];
    const count = new Map<string, number>();
    for (const d of all) count.set(d.kind, (count.get(d.kind) ?? 0) + 1);
    this.kinds = [...count].map(([key, n]): Kind => ((name) => ({ key, name, n, likely: key.startsWith('s:') || LIKELY.test(name) }))(this.found.names.get(key) ?? key.slice(2))).sort((a, b) => Number(b.likely) - Number(a.likely) || nameOrder(a.name, b.name));
    // 덮는 기호의 그림은 기둥이 아니다: 가운데가 같고 그 겉만 하거나 조금 작은 것
    const used = new Set(this.cfg.jobs.flatMap((j) => Object.keys(j.kinds)));
    const signs = all.filter((d) => used.has(d.kind)).map((d) => ({ at: middleOf(d.hull), area: areaOf(d.hull) }));
    const read = roomsFor(app, st, ink, this.cfg.picks, this.mm, this.to, (ring) => ((area, c) => signs.some((l) => area > 0.4 * l.area && area < 1.05 * l.area && Math.hypot(l.at.x - c.x, l.at.y - c.y) < 0.05 * Math.sqrt(area)))(areaOf(ring), middleOf(ring)));
    if (!read) return false;
    [this.read, this.gen, this.listed, this.by] = [read, gen, this.stamp(), readBy(st)];
    this.spaces.clear();
    this.memo.clear();
    return true;
  }

  // --- 셈 ---------------------------------------------------------------------------------

  /** 지나갈 수 있는 자리: 걸어갈 때는 문과 트인 데, 곧게 볼 때는 고르면 트인 데 */
  private ways(j: Job): Way[] {
    return this.read.ways.filter((w) => (j.how === 'walk' ? w.kind === 'door' || w.kind === 'open' || w.lent : (j.how === 'line' || j.how === 'see') && j.open && w.kind === 'open'));
  }
  private space(j: Job): Space {
    const key = j.how === 'walk' ? 'walk' : j.how !== 'over' && j.open ? 'open' : '';
    const had = this.spaces.get(key);
    if (had) return had;
    const made = spaceOf(this.read.rooms.map((r) => r.shape), this.ways(j).flatMap((w) => (w.quad.length > 2 ? [w.quad] : [])));
    this.spaces.set(key, made);
    return made;
  }
  /** 그 볼 것의 답. 값이나 도면이 바뀌지 않았으면 셈해 둔 것 */
  run(j: Job = this.job): Result {
    const key = JSON.stringify([j, this.cfg.off, this.cfg.lines]);
    const had = this.memo.get(j.id);
    if (had?.key === key) return had.got;
    const got = this.count(j);
    this.memo.set(j.id, { key, got });
    return got;
  }
  private count(j: Job): Result {
    const { found, read } = this;
    const kind = new Map(this.kinds.map((k) => [k.key, k]));
    const uses = (k: string): boolean => k in j.kinds;
    // 덮는 기호를 담은 블록(천장 모듈)은 속의 것을 하나씩 본다
    const { list, outer } = openUp(found, (d) => !uses(d.kind) && [...kindsIn(found, d)].some(uses));
    const picked = list.filter((d) => uses(d.kind));
    const radius = (k: string): number | null => j.kinds[k] ?? j.r;
    const eye = j.how === 'see' ? j.see : null;
    const asked = [...new Set(picked.map((d) => d.kind))];
    /** 제 보는 쪽을 따로 정하지 않은 기호가 있는 종류만 그림에서 보는 쪽을 묻는다 */
    const faces = new Set(picked.flatMap((d) => (eye && !d.turned && d.axes && lookOf(eye, d) === null ? [d.kind] : [])));
    const eyeless = eye ? [...new Set((asked.length ? asked : ['']).flatMap((k) => eyeLacks(eye, k, !k || faces.has(k))))] : [];
    const lacks: Lack[] = [...(this.mm === null ? ['mm' as const] : []), ...(picked.length ? [] : ['kind' as const]), ...(Object.keys(j.kinds).some((k) => kind.has(k) && radius(k) === null) || (!picked.length && j.r === null) ? [eye ? ('far' as const) : ('r' as const)] : []), ...eyeless];
    const all = picked.map((d): Sign => ({ d, kind: kind.get(d.kind)!, at: eye?.from === 'base' ? d.at : centreOf(d), r: radius(d.kind) ?? 0, room: null, dir: eye && lookOf(eye, d), gaze: null, sees: 0 }));
    const { own, outside, twins } = seatIn(read.rooms, all);
    for (const [r, l] of own) for (const s of l) s.room = r;
    const signs = [...[...own.values()].flat(), ...outside];
    const offs = new Map(read.rooms.map((r) => [r, !!this.offOf(r)]));
    const out: Result = { job: j, lacks, rooms: [], signs, outside, twins, opened: [...new Set(outer.map((o) => found.names.get(o.d.kind) ?? o.d.kind.slice(2)))].sort(nameOrder), placed: 0, area: 0, lost: 0, unknown: 0, need: null, unsure: j.how === 'walk' ? read.ways.filter((w) => w.kind === 'unsure' && !w.lent) : [], exits: [], blind: eye ? signs.filter((s) => s.dir === null && !faces.has(s.d.kind)) : [], stuck: [], large: eye?.from === 'middle' ? signs.filter((s) => wide(s.d.hull) > LARGE) : [], lines: [], gone: 0 };
    const blank = (r: RoomAt): RoomCover => ({ room: r, off: offs.get(r)!, signs: own.get(r)!, state: null, cover: null, lost: null, far: null, d: null, need: null, faults: [], sight: null, doors: [], was: null });
    if (lacks.length) {
      out.rooms = read.rooms.map(blank);
      return out;
    }
    // --- 닿는 자리들 ----------------------------------------------------------------------
    const space = this.space(j);
    if (eye) {
      for (const s of signs) {
        const p = s.room && pulled(s.room, s.at);
        // 자리가 방에서 먼 것(삽입점이 그림과 떨어진 블록)은 어디에 단 것인지 모른다
        if (p && s.dir !== null && far(p, s.at) <= AWAY) s.gaze = gaze(space, eyeOf(eye, s.d.kind, p, s.dir, s.r));
      }
      const { list: lines, gone } = this.asked();
      const eyes = signs.map((s) => s.gaze);
      [out.lines, out.gone] = [lines.map(({ h, pts, segs }) => ({ ...watch(eyes, segs, space), pts, tops: [h], out: !inSpace(space, segs) })), gone];
    }
    const reach = j.how === 'see' ? [] : signs.flatMap((s, root): Reach[] => {
      if (j.how === 'over') return [{ p: s.at, off: 0, r: s.r * 1000, root }];
      if (!s.room) return [];
      const p = pulled(s.room, s.at);
      return [{ p, off: far(p, s.at), r: s.r * 1000, root }];
    });
    const sources = j.how === 'over' ? reach.map(({ p, r, root }) => ({ p, cost: -r, root, prev: null, view: { wedges: [], sees: new Map() } })) : sourcesOf(space, reach, j.how === 'walk');
    // --- 문으로 이어진 방들 ----------------------------------------------------------------
    const ways = this.ways(j);
    const lead = read.rooms.map((_, i) => i);
    const top = (i: number): number => (lead[i] === i ? i : (lead[i] = top(lead[i]!)));
    for (const w of ways) for (const i of w.rooms.slice(1)) lead[top(i)] = top(w.rooms[0]!);
    out.exits = j.how === 'walk' ? ways.filter((w) => w.quad.length < 3 && w.rooms.length > 0) : [];
    const leaves = new Set([...out.exits, ...out.unsure].flatMap((w) => w.rooms.map(top)));
    const linked = new Set(ways.flatMap((w) => w.rooms.map(top)));
    out.rooms = read.rooms.map((room, i) => {
      const r = blank(room);
      if (r.off) return r;
      if ((j.how === 'line' || eye) && j.most !== null) r.need = Math.max(1, Math.ceil((room.area / j.most) * (1 - 1e-9)));
      r.faults = this.faults(j, r);
      const eyes = signs.map((s) => s.gaze);
      const sight = eye ? sightOf(space, i, eyes) : null;
      const cover: Cover = sight ? { area: sight.area, met: sight.met, gaps: sight.gaps.map((g) => ({ ...g, over: null, path: [], root: -1 })) } : coverOf(space, i, sources, j.how === 'over');
      if (sight) {
        signs.forEach((s, k) => void (s.sees += sight.each[k]!));
        r.doors = read.ways.flatMap((w): Watched[] => {
          const on = w.sides.filter((x) => x.room === i);
          return on.length && (w.kind === 'door' || w.kind === 'open' || w.lent) ? [{ ...watch(eyes, on.map((x) => [x.a, x.b] as const)), pts: w.quad, tops: [], out: false }] : [];
        });
      }
      out.area += room.area;
      out.placed += r.signs.length;
      // 나눈 면들이 방을 다 채우지 못했으면 빠진 데를 놓칠 수 있다: 덮였다고 하지 않는다
      const odd = cover.area < 0.99 * room.area - 0.01;
      const lone = j.how === 'walk' && !cover.met && (leaves.has(top(i)) || !linked.has(top(i)));
      if (odd || lone) {
        r.state = odd ? 'odd' : leaves.has(top(i)) ? 'beyond' : 'door';
        out.unknown++;
      } else {
        r.cover = cover;
        r.sight = sight;
        r.lost = cover.gaps.reduce((n, g) => n + g.area, 0);
        r.state = cover.gaps.length ? 'gap' : 'ok';
        out.lost += r.lost;
        // 가려진 데가 있으면 그것이 먼저다
        if (!sight) r.far = cover.gaps.find((g) => g.over === null) ?? cover.gaps.reduce<Gap | null>((m, g) => (!m || g.over! > m.over! ? g : m), null);
        r.d = r.far && r.far.over !== null ? r.far.over / 1000 + signs[r.far.root]!.r : null;
      }
      const at = `${j.id} ${Math.round(room.at.x)} ${Math.round(room.at.y)}`;
      const next: Was = { lost: r.lost, d: r.d, n: r.signs.length };
      const had = this.nowAt.get(at);
      if (had && JSON.stringify(had) !== JSON.stringify(next)) this.old.set(at, had);
      this.nowAt.set(at, next);
      r.was = this.old.get(at) ?? null;
      return r;
    });
    if (eye) out.stuck = signs.filter((s) => s.room && !offs.get(s.room) && s.dir !== null && s.sees < 0.01);
    if (j.how !== 'line' && j.how !== 'see' && j.most !== null) out.need = Math.max(1, Math.ceil((out.area / j.most) * (1 - 1e-9)));
    return out;
  }
  /** 보이는지 물을 선들(mm)과, 지워졌거나 선이 아닌 것의 수 */
  private asked(): { list: { h: string; pts: Vec2[]; segs: [Vec2, Vec2][] }[]; gone: number } {
    const list = this.cfg.lines.flatMap((h) => {
      const e = this.st.doc.entityIndex.get(h);
      const path = e && entityPath(e);
      if (!path?.pieces.length) return [];
      const pts = bentTo(path.pieces, this.k, true).map(this.to);
      return [{ h, pts, segs: pts.slice(1).flatMap((b, i): [Vec2, Vec2][] => (far(pts[i]!, b) > 1e-6 ? [[pts[i]!, b]] : [])) }];
    });
    return { list, gone: this.cfg.lines.length - list.length };
  }
  /** 거리 조건을 어긴 것들 */
  private faults(j: Job, r: RoomCover): Fault[] {
    const { ring, inner } = r.room.shape;
    const out: Fault[] = [];
    const [[w0, w1], [g0, g1]] = [j.wall, j.gap];
    const { signs } = r;
    if (w0 !== null) for (const s of signs) ((d) => d < w0 * (1 - 1e-9) && out.push({ why: 'wallNear', pts: s.d.hull, tops: s.d.tops, d }))((inRing(ring, s.at) ? offLines([ring, ...inner], s.at) : 0) / 1000);
    if (w1 !== null && signs.length)
      for (const [a, b] of wallsOf(ring)) {
        if (far(a, b) < WALL) continue;
        const d = signs.reduce((m, s) => Math.min(m, toSeg(s.at, a, b).d), Infinity) / 1000;
        if (d > w1 * (1 + 1e-9)) out.push({ why: 'wallFar', pts: [a, b], tops: [], d });
      }
    if ((g0 !== null || g1 !== null) && signs.length > 1)
      for (const s of signs) {
        const d = signs.reduce((m, x) => (x === s ? m : Math.min(m, far(x.at, s.at))), Infinity) / 1000;
        if (g0 !== null && d < g0 * (1 - 1e-9)) out.push({ why: 'gapNear', pts: s.d.hull, tops: s.d.tops, d });
        if (g1 !== null && d > g1 * (1 + 1e-9)) out.push({ why: 'gapFar', pts: s.d.hull, tops: s.d.tops, d });
      }
    return out;
  }

  // --- 도면에 넣기 --------------------------------------------------------------------------

  /** 넣을 선들(도면 좌표): 빠진 데의 둘레와, 방마다 가장 먼 점에서 가는 길 */
  private strokes(got: Result): { what: 'gap' | 'path'; pts: Vec2[] }[] {
    return got.rooms.flatMap((r) => [...(r.cover?.gaps ?? []).flatMap((g) => g.loops.map((l) => ({ what: 'gap' as const, pts: l.map(this.back) }))), ...(r.far?.path.length ? [{ what: 'path' as const, pts: r.far.path.map(this.back) }] : [])]);
  }
  private drawn = (id: string): { e: Entity; what: string }[] => this.placed().flatMap(({ e, mark }) => (mark.job === id && (mark.what === 'gap' || mark.what === 'path') ? [{ e, what: mark.what }] : []));
  /** 그 볼 것의 넣은 선이 지금과 다른지. 넣지 않았으면 거짓 */
  drawnLate(j: Job): boolean {
    const had = this.drawn(j.id);
    if (!had.length) return false;
    const got = this.run(j);
    const want = got.lacks.length ? [] : this.strokes(got);
    const near = (e: Entity, what: string, w: (typeof want)[number]): boolean => {
      if (e.type !== 'LWPOLYLINE' || what !== w.what) return false;
      const points = lwPoints(e);
      return points.length === w.pts.length && !lwHasBulge(e) && points.every((p, i) => Math.hypot(p.x - w.pts[i]!.x, p.y - w.pts[i]!.y) * this.k < 2);
    };
    const left = [...had];
    return want.length !== had.length || want.some((w) => ((i) => i < 0 || (left.splice(i, 1), false))(left.findIndex((x) => near(x.e, x.what, w))));
  }
  get hasDrawn(): boolean {
    return this.drawn(this.job.id).length > 0;
  }
  /** 빠진 데의 둘레와 길을 저마다의 도면층에 넣는다. 앞에 넣은 것은 걷는다. 넣은 수 */
  draw(ctx: CommandContext, j: Job = this.job, bare = false): number {
    const { app, st } = this;
    const { doc, session } = st;
    const had = this.drawn(j.id).map((x) => x.e);
    const free = new Set(unlockedOnly(app, had.map((e) => e.handle)));
    this.kept.locked = had.filter((e) => !free.has(e.handle)).length;
    if (this.kept.locked) return 0;
    const got = this.run(j);
    const list = bare || got.lacks.length ? [] : this.strokes(got);
    if (!list.length && !had.length) return 0;
    const space = doc.blocks.get(MODEL_SPACE)!;
    const ops: EditOp[] = list.length ? [...missingAppOps(doc, [COVER_APP], () => session.newHandle())] : [];
    const layer = (what: 'gap' | 'path'): string => {
      const name = uiText(what === 'gap' ? '덮는범위-빠진데' : '덮는범위-먼길');
      const key = tableKey(name);
      const own = doc.layers.get(key);
      if (!own && !ops.some((o) => o.kind === 'layer' && o.key === key)) ops.push({ kind: 'layer', key, before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci: what === 'gap' ? 1 : 3 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      return own?.name ?? name;
    };
    list.forEach(({ what, pts }, i) => ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), handle: session.newHandle(), owner: space.recordHandle, layer: layer(what), type: 'LWPOLYLINE', ...packLwPoints(pts), closed: what === 'gap', plinegen: true, constantWidth: 0, elevation: 0, xdata: [drawnMark(what, j.id, i ? null : this.cfg)] } as Entity }));
    const gone = new Set<Entity>(had);
    for (const [key, b] of doc.blocks) for (let index = b.entities.length - 1; index >= 0 && gone.size; index--) if (gone.has(b.entities[index]!)) ops.push({ kind: 'remove', block: key, entity: b.entities[index]!, index });
    session.commit({ label: 'COVERAGE', ops, group: ctx.group });
    return list.length;
  }

  // --- 표와 파일 ----------------------------------------------------------------------------

  remarks(r: RoomCover, word: Word): string[] {
    const by = (why: Fault['why']): number => r.faults.filter((f) => f.why === why).length;
    return [
      ...(r.state && r.state in STATES ? [word(STATES[r.state as keyof typeof STATES])] : []),
      ...(r.far && r.far.over === null ? [word(r.signs.length ? '가려서 닿는 기호가 없는 데가 있음' : '닿는 기호가 없음')] : []),
      ...(Object.keys(FAULTS) as Fault['why'][]).flatMap((w) => ((n) => (n ? [`${word(FAULTS[w])} ${n}`] : []))(by(w))),
      ...(['none', 'part'] as const).flatMap((k) => ((n) => (n ? [`${word(DOORS[k])} ${n}`] : []))(r.doors.filter((d) => partOf(d) === k).length)),
    ];
  }
  /** 보지 않는 방을 뺀 것 */
  used = (got: Result): RoomCover[] => got.rooms.filter((r) => !r.off);
  /** 표의 줄들. 첫 줄이 머리글. 모든 방에서 빈 칸은 뺀다 */
  sheet(got: Result, word: Word): string[][] {
    const list = this.used(got);
    const n = (v: number | null, places: number): string => (v === null ? '' : fixed(v, places));
    const head = [word('방'), `${word('넓이')}(m\u00b2)`, word('놓인 기호'), word('넓이로 드는 개수'), `${word('빠진 데')}(m\u00b2)`, `${word('빠진 몫')}(%)`, `${word('가장 먼 점')}(m)`, `${word('넘은 거리')}(m)`, `${word('둘 넘게 보는 데')}(m\u00b2)`, word('다 보이는 문 \u00b7 트인 데'), word('비고')];
    const rows = list.map((r) => [r.room.label, fixed(r.room.area, 2), String(r.signs.length), n(r.need, 0), r.lost === null ? '?' : fixed(r.lost, 2), r.lost === null ? '?' : fixed((100 * r.lost) / r.room.area, 1), n(r.d, 2), r.far?.over == null ? '' : fixed(r.far.over / 1000, 2), r.sight ? fixed(twiceOf(r), 2) : '', r.doors.length ? `${r.doors.filter((d) => partOf(d) === 'all').length} / ${r.doors.length}` : '', this.remarks(r, word).join(' / ')]);
    const least = got.unknown ? '\u2265 ' : '';
    const area = list.reduce((m, r) => m + r.room.area, 0);
    const total = [word('합계'), fixed(area, 2), String(list.reduce((m, r) => m + r.signs.length, 0)), got.need !== null ? String(got.need) : list.length && list.every((r) => r.need !== null) ? String(list.reduce((m, r) => m + r.need!, 0)) : '', least + fixed(got.lost, 2), area > 0 ? least + fixed((100 * got.lost) / area, 1) : '', '', '', got.job.how === 'see' ? fixed(list.reduce((m, r) => m + twiceOf(r), 0), 2) : '', ((l) => (l.length ? `${l.filter((d) => partOf(d) === 'all').length} / ${l.length}` : ''))(list.flatMap((r) => r.doors)), ''];
    const keep = head.map((_, i) => i < 3 || i === 4 || i === 5 || rows.some((r) => r[i]) || (i === 3 && !!total[3]));
    return [head, ...rows, ...(rows.length > 1 ? [total] : [])].map((r) => r.filter((_, i) => keep[i]));
  }
  words = (): Promise<Word> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.sheet(this.run(), w)));
  /** 어떻게 잰 것인지까지: 「덮는 범위: 소화기 · 걸어가는 거리 20 m」 */
  title(got: Result, word: Word): string {
    const { job } = got;
    const rs = [...new Set(got.signs.map((s) => s.r))].sort((a, b) => a - b).map((r) => String(r)).join(', ');
    const fovs = job.how === 'see' ? [...new Set(got.signs.map((s) => eyeSet(job.see, s.d.kind).fov))].filter((f) => f !== null).sort((a, b) => a - b).join(', ') : '';
    return `${word('덮는 범위')}: ${jobName(this.cfg, job, word)} \u00b7 ${word(HOWS[job.how])}${fovs ? ` ${fovs}\u00b0` : ''}${rs ? ` ${rs} m` : ''}`;
  }
  private texts(got: Result, word: Word): string[][] {
    const l = this.sheet(got, word);
    return [l[0]!.map((_, i) => (i ? '' : this.title(got, word))), ...l];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'COVERAGE', h, async (picked) => {
      if (picked && this.late) await this.load();
      const got = this.run();
      return app.active === st && !ctx.signal?.aborted && this.used(got).length && !got.lacks.length ? this.texts(got, word) : null;
    }, { wide: 40, xdata: [tableMark(this.job.id, this.cfg)] });
    if (handle) this.gen = st.gen;
    return !!handle;
  }
  private tables = (): { e: Entity; job: Job }[] => this.placed().flatMap(({ e, mark }) => ((job) => (mark.what === 'table' && job ? [{ e, job }] : []))(this.cfg.jobs.find((j) => j.id === mark.job)));
  /** 넣은 표와 선 가운데 지금과 다른 것의 수 */
  async lateCount(): Promise<{ tables: number; lines: number }> {
    const word = await this.words();
    return { tables: this.tables().filter(({ e, job }) => tableDiffers(this.st.doc, placedTable(this.st.doc, e.handle), () => this.texts(this.run(job), word))).length, lines: this.cfg.jobs.filter((j) => this.drawnLate(j)).length };
  }
  get putAny(): boolean {
    return this.placed().length > 0;
  }
  /** 넣은 표와 선을 지금에 맞춘다. 바꾼 것의 수 */
  async refit(ctx: CommandContext): Promise<number> {
    const { app, st } = this;
    if (this.late) await this.load();
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted) return 0;
    let done = 0;
    let locked = 0;
    for (const j of this.cfg.jobs) {
      if (!this.drawnLate(j)) continue;
      const had = this.drawn(j.id).length;
      const n = this.draw(ctx, j);
      if (this.kept.locked) locked += this.kept.locked;
      else if (n || had) done++;
    }
    for (const { e, job } of this.tables()) {
      const t = placedTable(st.doc, e.handle);
      const got = this.run(job);
      if (!t || !tableDiffers(st.doc, t, () => this.texts(got, word))) continue;
      const ops = refitOps(app, st, t, this.texts(got, word), 40);
      if (!ops.length) continue;
      done++;
      st.session.commit({ label: 'COVERAGE', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== COVER_APP), tableMark(job.id, this.cfg)] } } : o)), group: ctx.group });
    }
    this.kept.locked = locked;
    // 넣은 것은 평면을 읽을 때 보지 않는다: 다시 읽지 않아도 된다
    this.gen = st.gen;
    return done;
  }
}
/** 한 줄에 이어진 변(문 자리로 나뉜 벽)을 하나로 */
function wallsOf(ring: readonly Vec2[]): [Vec2, Vec2][] {
  const n = ring.length;
  const bend = ring.map((p, i) => ((a, b) => Math.abs(cross(a, b)) > 1e-3 * Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y) || a.x * b.x + a.y * b.y < 0)(sub(p, ring[(i + n - 1) % n]!), sub(ring[(i + 1) % n]!, p)));
  const first = bend.indexOf(true);
  if (first < 0) return [];
  const at = bend.flatMap((b, i) => (b ? [i] : []));
  return at.map((i, k) => [ring[i]!, ring[at[(k + 1) % at.length]!]!]);
}
export const HOWS = { line: '곧게 잰 반경(벽을 넘지 않음)', over: '곧게 잰 반경(벽을 넘겨도 덮음)', walk: '걸어가는 거리', see: '카메라에 보이는 데' } as const;
export const LACKS: Record<Lack, string> = { mm: '도면의 단위', kind: '덮는 기호', r: '덮는 거리', far: '가장 먼 거리', face: '그림에서 보는 쪽', fov: '가로로 보는 각', near: '바로 밑의 못 보는 거리', up: '다는 높이', low: '보려는 높이', down: '가운데가 내려다보는 각', tall: '세로로 보는 각', high: '보려는 높이보다 높은 다는 높이', flat: '180\u00b0보다 작은 가로로 보는 각' };
export const DOORS = { none: '보이지 않는 문 \u00b7 트인 데', part: '일부만 보이는 문 \u00b7 트인 데' } as const;
export const STATES = { door: '걸어갈 문을 찾지 못해 모름', beyond: '문 너머를 읽지 못해 모름', odd: '둘레가 다른 방과 겹치거나 꼬여 모름' } as const;
export const FAULTS: Record<Fault['why'], string> = { wallNear: '벽에 너무 가까운 기호', wallFar: '기호가 너무 먼 벽', gapNear: '서로 너무 가까운 기호', gapFar: '다른 기호에서 너무 먼 기호' };
const WORDS = ['덮는 범위', '볼 것', '방', '넓이', '놓인 기호', '넓이로 드는 개수', '빠진 데', '빠진 몫', '가장 먼 점', '넘은 거리', '비고', '합계', '둘 넘게 보는 데', '다 보이는 문 \u00b7 트인 데', ...Object.values(DOORS), '가려서 닿는 기호가 없는 데가 있음', '닿는 기호가 없음', ...Object.values(HOWS), ...Object.values(STATES), ...Object.values(FAULTS)];

const sets = new WeakMap<DocState, Covers>();
export async function coversOf(app: App, st: DocState): Promise<Covers> {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new Covers(app, st)));
  if (s.late || s.by !== readBy(st)) await s.load();
  return s;
}
/** 인쇄하기 전에: 넣은 표와 선이 지금의 방과 기호와 다른지 */
export async function lateCovers(app: App, st: DocState): Promise<LateThing[]> {
  const s = await coversOf(app, st);
  const { tables, lines } = s.putAny ? await s.lateCount() : { tables: 0, lines: 0 };
  const fix = (ctx: CommandContext): unknown => s.refit(ctx);
  return [...(tables ? [{ text: uiFill('지금과 다른 덮는 범위의 표 {0}개', String(tables)), fix }] : []), ...(lines ? [{ text: uiFill('지금과 다른 빠진 데의 둘레 {0}벌', String(lines)), fix }] : [])];
}
