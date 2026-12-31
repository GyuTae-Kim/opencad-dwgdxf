/**
 * 전등과 콘센트의 회로와 분전반 부하표(CIRCUITS — 822차)의 차례: 배선을 따라가 분전반마다 회로를 가르고, 넣은 용량으로 부하와 전류와 전압 강하를 내고, 번호와 화살표와 부하표를 도면에 넣고 맞춘다. 셈은 edit/circuit, 판은 circuit-ui.ts
 * 이미 있는 셈을 부른다: 선을 길로 읽는 것은 배관 · 배선 수량(edit/runs/net.ts), 블록이 아닌 기호는 기호 세기(symbolcount.ts), 방은 기호 세기의 구역. AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다
 *  - 용량 · 전압 · 저항 · 수용률은 사람이 넣은 것만 쓴다. 어느 규정의 값이라고 말하지 않는다
 *  - 배선이 분전반까지 이어지지 않은 기구, 두 분전반에 이어진 묶음, 용량을 모르는 기구를 늘어놓고 합 앞에 「≥」를 단다
 *  - 도면은 번호와 화살표나 표를 넣거나 맞출 때만 바뀐다. 넣은 번호가 도면에 남아, 기구를 더해도 다른 회로의 번호는 그대로다
 */
import { type Entity, type Layer, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { type Cls, type Drop, type Kind, type Load, CLASSES, PHASES, ampsOf, classOf, dropOf, groupsOf, loadOf, numbersFor, phaseSums, phasesFor, phasesUp, splitRooms, tenthsOf, treeOf, unevenOf } from '../edit/circuit/calc';
import { CIRCUIT_KEEP as KEY, type CircuitCfg, cfgOf, noteMark, readNote, readNoteCfg, readTableMark, sameArrow, tableMark } from '../edit/circuit/mark';
import { type Line, type Thing, type Way, gapTo, hullOf, middle, readNet, touched } from '../edit/circuit/net';
import { missingAppOps } from '../edit/editcmds2/appid';
import { CIRCUIT_APP } from '../edit/elev/name';
import { legendsIn } from '../edit/legend';
import type { Ink } from '../edit/plandim/axes';
import { fixed } from '../edit/points/frame';
import { isRebarOwn } from '../edit/rebar/mark';
import { readRuns, sizedLayers } from '../edit/runs/net';
import { Grid, far, meets } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import { type Device, type Devices, HUGE, LIGHT, devicesIn, kindsIn, openUp } from './devices';
import type { DocState } from './docstate';
import { smallestOf, upright } from './drawnblock';
import type { LateThing } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { nameOrder } from './nameorder';
import { inkOf } from './planink';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { symbolsOf } from './symbolcount';

const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
type Word = (ko: string) => string;
/** 칠한 점으로 볼 가장 큰 반지름(mm) */
const DOT = 150;

export interface KindRow extends Kind {
  key: string;
  name: string;
  n: number;
  /** 배선에 닿은 것이 있다 */
  wired: boolean;
  /** 사람이 정한 갈래가 있다 */
  set: boolean;
}
export interface Panel {
  key: string;
  name: string;
  at: Vec2;
  hull: Vec2[];
  tops: string[];
}
export interface Circuit {
  panel: string;
  no: string;
  cls: Cls;
  devices: Device[];
  /** 배선의 토막들(lines의 차례) */
  lines: number[];
  load: Load;
  /** 사람이 묶은 회로면 그 차례 */
  hand: number;
  ph: number;
  /** 기구가 모두 모든 상을 쓴다 */
  every: boolean;
  amps: number | null;
  /** 가장 먼 기구까지(m)와, 길을 모르는 기구의 수 */
  far: number | null;
  lost: number;
  drop: Drop | null;
  /** 분전반에 닿은 자리와 선 */
  feed: { p: Vec2; line: number }[];
  /** 분전반에 두 선으로 이어졌을 때 사이에 낀 기구 */
  links: Device[];
  /** 살필 것 */
  over: boolean;
  mixed: boolean;
}
/** 회로가 되지 못한 묶음 */
export interface Loose {
  /** none = 분전반까지 이어지지 않음, two = 두 분전반에 이어짐 */
  why: 'none' | 'two';
  devices: Device[];
  lines: number[];
  panels: string[];
}
/** 위 분전반에 한 줄로 더한 아래 분전반(823차) */
export interface SubSum {
  s: PanelSum;
  /** 단상 2선이라 위의 한 상에 놓였으면 그 상 */
  ph: number | null;
  /** 0.1 VA: 위 분전반의 상마다의 몫 */
  phases: number[];
  used: number[];
}
export interface PanelSum {
  panel: Panel;
  list: Circuit[];
  /** 이 분전반의 상의 이름과 상 전압 */
  names: readonly string[];
  volt: number | null;
  subs: SubSum[];
  /** 상이 달라 더하지 않은 아래 분전반들 */
  odd: Panel[];
  up: Panel | null;
  n: number;
  /** 0.1 VA. 기구의 수와 부하는 아래 분전반의 것까지 */
  sum: number;
  least: boolean;
  phases: number[];
  /** 수용률을 곱한 것. 넣지 않았으면 null */
  used: number | null;
  usedPhases: number[];
  /** 가장 많이 흐르는 상의 전류 */
  amps: number | null;
}

/** 이름에서 짐작하는 갈래 */
const PANEL = /분전|배전|PANEL|^L?DB\b|分電|配电|VERTEILER/i;
/** 배선에 닿지 않아도 분전반인 이름 */
const SURE = /분전|배전|分電|配电|VERTEILER|PANEL ?BOARD|^[LPM]?DB\b/i;
const PASS = /스위치|SWITCH|(?:^|[^A-Z])SW(?:$|[^A-Z])|정션|JUNCTION|J.?BOX|접속|スイッチ|开关|SCHALTER/i;
const OUTLET = /콘센트|전열|OUTLET|RECEPT|CONCENT|CONSENT|SOCKET|PLUG|コンセント|插座|STECKDOSE/i;
/** 이름만으로 속에 든 기구라고 보는 것과, 이름이 기구라 속을 열지 않는 것(823차) */
const HOLDS = (name: string): boolean => [SURE, PASS, OUTLET].some((x) => x.test(name));
const DEVICE = (name: string): boolean => [PANEL, PASS, OUTLET, LIGHT].some((x) => x.test(name));
const WIRE = /배선|전선|회로|WIRE|WIRING|CABLE|CIRCUIT|配線|回路|线路|KABEL|STROMKREIS/i;
/** 간선으로 이어진 것 가운데 맨 위라고 말하는 이름(823차) */
const MAIN = /주\s?분전|주\s?배전|메인|수배전|배전반|\bMAIN\b|^(?:MDB|MDP|MSB|LV)\b|主(?:分電|配電)|受配電|总配电|HAUPTVERT/i;
const guess = (name: string): Pick<Kind, 'role' | 'cls'> => ({ role: PANEL.test(name) ? 'panel' : PASS.test(name) ? 'pass' : 'load', cls: OUTLET.test(name) ? 'outlet' : LIGHT.test(name) ? 'light' : 'other' });

export class Circuits {
  cfg: CircuitCfg;
  /** 도면 단위 하나의 mm. 모르면 null */
  mm: number | null = null;
  kinds: KindRow[] = [];
  panels: Panel[] = [];
  /** 도면층마다의 선의 길이(m)와 배선으로 보는지 */
  layers: { key: string; long: number; on: boolean }[] = [];
  lines: Line[] = [];
  circuits: Circuit[] = [];
  sums: PanelSum[] = [];
  loose: Loose[] = [];
  /** 어느 선도 닿지 않은 기구 */
  lone: { d: Device; near: boolean }[] = [];
  /** 남의 선이 한가운데를 지나는 기구 */
  crossed: Device[] = [];
  /** 이어질 듯한데 떨어진 끝(mm) */
  ends: Vec2[] = [];
  /** 끝에 기구가 없는, 분전반에서 나간 선 */
  stubs: Vec2[] = [];
  /** 방으로 나누려는데 방을 찾지 못했다 */
  roomless = false;
  /** 앱이 넣은 글과 화살표 */
  notes: Entity[] = [];
  kept = { locked: 0, gone: 0 };
  /** 속에 든 기구를 하나씩 센 블록들(823차)과, 속에 전등이 들었으나 하나로 센 블록들 */
  opened: { d: Device; holds: Device[] }[] = [];
  lit: { name: string; n: number; of: string }[] = [];
  /** 간선으로 이어졌으나 더하지 않은 분전반들: 고리로 이어짐 · 어느 것이 맨 위인지 모름(823차) */
  stuck: { why: 'ring' | 'top'; of: Panel[] }[] = [];
  /** 간선으로 이어진 분전반들의 무리 */
  fed: Panel[][] = [];
  private devices: Device[] = [];
  private all: Device[] = [];
  private found: Devices = { list: [], nest: new Map(), names: new Map(), own: () => false };
  private ink: Ink | null = null;
  private o: Vec2 = { x: 0, y: 0 };
  private gen = -1;
  private rooms: { has: (p: Vec2) => boolean }[] = [];

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : (this.tables().map((t) => t.cfg).find((c) => c) ?? (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).map(readNoteCfg).find((c) => c) ?? cfgOf(null));
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  /** 넣은 부하표들 */
  private tables(): { e: Entity; panel: string; cfg: CircuitCfg | null }[] {
    return [...this.st.doc.blocks].flatMap(([k, b]) => (/^\*(MODEL|PAPER)_SPACE/i.test(k) ? b.entities.flatMap((e) => ((m) => (m ? [{ e, ...m }] : []))(e.xdata ? readTableMark(e) : null)) : []));
  }
  layerName = (key: string): string => this.st.layers.get(tableKey(key))?.name ?? this.st.doc.layers.get(tableKey(key))?.name ?? key;
  /** mm의 자리를 도면으로 */
  back = (p: Vec2): Vec2 => ({ x: p.x / this.k + this.o.x, y: p.y / this.k + this.o.y });
  private to = (p: Vec2): Vec2 => ({ x: (p.x - this.o.x) * this.k, y: (p.y - this.o.y) * this.k });
  get k(): number {
    return this.mm ?? 1;
  }

  // --- 고르기 -----------------------------------------------------------------------------

  /** 바꾸고 간직한다. 도면을 다시 읽어야 하면 load를 부른다 */
  set(to: Partial<CircuitCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    this.count();
  }
  kind(key: string, to: Partial<Kind>): void {
    const next = { ...this.cfg.kinds[key], ...to };
    this.set({ kinds: { ...this.cfg.kinds, [key]: next } });
  }
  /** 회로에 번호나 상을 매어 둔다. 비우면 푼다 */
  pin(c: Circuit, to: { no?: string | undefined; ph?: number | undefined }): boolean {
    if (to.no && this.circuits.some((x) => x !== c && x.panel === c.panel && x.no === to.no)) return false;
    const pins = { ...this.cfg.pins };
    const had = Object.assign({}, ...c.devices.map((d) => pins[d.key] ?? {})) as { no?: string; ph?: number };
    for (const d of c.devices) delete pins[d.key];
    const next = Object.fromEntries(Object.entries({ ...had, ...to }).filter(([, v]) => v !== undefined && v !== ''));
    if (Object.keys(next).length) pins[c.devices[0]!.key] = next;
    this.set({ pins });
    return true;
  }
  /** 고른 객체에 든 기구들을 한 회로로 묶는다. 묶은 수 */
  group(handles: readonly string[], panel: string): number {
    const own = new Set(handles);
    const keys = this.devices.filter((d) => d.tops.some((h) => own.has(h))).map((d) => d.key);
    if (!keys.length) return 0;
    this.set({ hand: [...this.freed(keys), { panel, keys }] });
    return keys.length;
  }
  /** 그 기구들을 묶음에서 뺀 묶음들 */
  private freed(keys: readonly string[]): CircuitCfg['hand'] {
    const gone = new Set(keys);
    return this.cfg.hand.map((h) => ({ ...h, keys: h.keys.filter((k) => !gone.has(k)) })).filter((h) => h.keys.length);
  }
  free(c: Circuit): void {
    this.set({ hand: this.freed(c.devices.map((d) => d.key)) });
  }
  /** 고른 객체들을 분전반 하나로. 기구로 세던 블록이면 그것이다 */
  addPanel(handles: readonly string[]): string | null {
    const own = handles.filter((h) => this.st.doc.entityIndex.has(h));
    if (!own.length) return null;
    const id = `p:${own[0]!}`;
    this.set({ boxes: [...this.cfg.boxes.filter((b) => b.id !== id), { id, of: [...own] }] });
    return this.panels.some((p) => p.key === id) ? id : null;
  }
  dropPanel(key: string): void {
    this.set({ boxes: this.cfg.boxes.filter((b) => b.id !== key) });
  }
  /** 번호를 처음부터 다시 매긴다 */
  renumber(): void {
    this.set({ anew: true, pins: Object.fromEntries(Object.entries(this.cfg.pins).flatMap(([k, p]) => (p.ph === undefined ? [] : [[k, { ph: p.ph }]]))) });
  }

  // --- 읽기 -------------------------------------------------------------------------------

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  async load(): Promise<boolean> {
    const { app, st } = this;
    const sym = symbolsOf(app, st);
    const symbols = sym.used().length > 0;
    if (symbols || this.cfg.how === 'room') await sym.run();
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    const { doc } = st;
    const { gen } = st;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (this.cfg.mm || null);
    this.rooms = this.cfg.how === 'room' ? sym.zones() : [];
    const tops = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
    const legend = legendsIn(doc, tops, true);
    const out = new Set(tops.filter((e) => legend.has(e)).map((e) => e.handle));
    const ink = (this.ink = inkOf(doc, picker, EVERY, this.k, (e) => out.has(e.handle) || e.type === 'ACAD_TABLE' || isRebarOwn(e), true));
    this.o = { ...(ink.strokes[0]?.a ?? ink.bends[0]?.c ?? { x: 0, y: 0 }) };
    this.notes = tops.filter((e) => !!e.xdata && !!readNote(e));
    const got = (this.found = devicesIn(st, picker, ink, out, symbols ? sym : null, this.to));
    this.names = got.names;
    this.donuts = new Map(tops.flatMap((e) => {
      if (e.type !== 'LWPOLYLINE' || !e.closed || e.verts.length !== 6 || !(e.constantWidth > 0) || !e.verts[2] || !e.verts[5]) return [];
      const [a, b] = [this.to({ x: e.verts[0]!, y: e.verts[1]! }), this.to({ x: e.verts[3]!, y: e.verts[4]! })];
      return [[e.handle, { c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, r: (far(a, b) + e.constantWidth * this.k) / 2 }] as const];
    }));
    this.own = (on) => !!on && (this.donuts.has(on[0]!) || got.own(on));
    this.gen = gen;
    this.count();
    return true;
  }
  private names: ReadonlyMap<string, string> = new Map();
  /** 두 호를 두껍게 이은 도넛: 칠한 점이다 */
  private donuts = new Map<string, { c: Vec2; r: number }>();
  /** 그 선이 기호나 점의 것인지: 배선이 아니다 */
  private own: (on: readonly string[] | null | undefined) => boolean = () => false;

  /** 배선으로 볼 도면층. 이름이나 굵기의 글로, 없으면 선의 끝이 블록과 기호에 닿는 몫으로 */
  private wires(ink: Ink): Set<string> {
    const free = ink.strokes.filter((s) => !this.own(s.on));
    const bent = ink.bends.filter((b) => !b.full && !this.own(b.on));
    const long = new Map<string, number>();
    for (const s of [...free.map((x) => ({ l: x.layer, d: far(x.a, x.b) })), ...bent.map((x) => ({ l: x.layer, d: x.long ?? 0 }))]) long.set(s.l, (long.get(s.l) ?? 0) + (s.d * this.k) / 1000);
    const chosen = ((): Set<string> => {
      if (this.cfg.layers) return new Set(this.cfg.layers);
      const named = [...long.keys()].filter((l) => WIRE.test(this.layerName(l)));
      const sized = [...sizedLayers(ink).on].filter((l) => long.has(l) && ink.labels.some((t) => /SQ|MM2|㎟/i.test(t.text)));
      if (named.length + sized.length) return new Set([...named, ...sized]);
      const small = this.all.filter((d) => d.hull.length > 1);
      const by = new Map<string, { n: number; hit: Set<number> }>();
      for (const s of [...free, ...bent] as { a: Vec2; b: Vec2; layer: string }[]) {
        const v = by.get(s.layer) ?? { n: 0, hit: new Set<number>() };
        by.set(s.layer, v);
        for (const p of [s.a, s.b].map(this.to)) ((i) => (v.n++, i >= 0 && v.hit.add(i)))(this.nearest(small, p));
      }
      return new Set([...by].filter(([, v]) => v.hit.size > 1 && v.hit.size >= 0.2 * v.n).map(([l]) => l));
    })();
    this.layers = [...long].map(([key, l]) => ({ key, long: l, on: chosen.has(key) })).sort((a, b) => b.long - a.long);
    return chosen;
  }
  /** 마지막에 선을 읽은 법과, 이어질 듯한데 떨어진 끝 */
  private how: { ink: Ink; key: string; loose: Vec2[] } | null = null;
  private grid: { of: readonly Device[]; g: Grid<number> } | null = null;
  private nearest(list: readonly Device[], p: Vec2): number {
    if (this.grid?.of !== list) {
      const g = new Grid<number>(HUGE);
      list.forEach((d, i) => ((c) => g.put(i, c, c))(middle(d.hull)));
      this.grid = { of: list, g };
    }
    for (const i of this.grid.g.near(p, p)) if (gapTo(list[i]!.hull, p) <= this.cfg.reach) return i;
    return -1;
  }

  // --- 세기 -------------------------------------------------------------------------------

  count(): void {
    const { ink, cfg } = this;
    if (!ink) return;
    // 용량이나 번호만 바꿨으면 선을 다시 읽지 않는다
    const key = JSON.stringify([cfg.layers, cfg.gap, cfg.layers ? 0 : cfg.reach]);
    if (this.how?.ink !== ink || this.how.key !== key) {
      this.all = this.found.list;
      const on = this.wires(ink);
      const read = readRuns(ink, ({ layer, on: path }) => (on.has(layer) && !this.own(path) ? 'w' : null), { gap: cfg.gap, fold: 'no', leads: 'auto' });
      this.lines = read.edges.map((e) => ({ ends: e.ends, pts: e.pts.map(this.to), len: e.len, size: e.size?.key ?? '', bridge: e.bridge }));
      this.how = { ink, key, loose: read.loose.map(this.to) };
    }
    this.sort();
    this.boxes();
    // --- 기구와 분전반 --------------------------------------------------------------------
    const role = new Map(this.kinds.map((x) => [x.key, x]));
    this.devices = this.all.filter((d) => role.get(d.kind)!.role === 'load');
    const passes = this.all.filter((d) => role.get(d.kind)!.role === 'pass');
    const [passAt, panelAt] = [this.devices.length, this.devices.length + passes.length];
    const things: Thing[] = [...this.devices, ...passes, ...this.panels].map((d, i) => ({ at: d.at, hull: d.hull, panel: i >= panelAt }));
    // 속을 연 블록(823차): 겉에 닿은 배선은 속의 것들에 닿은 것이다
    const order = new Map([...this.devices, ...passes, ...this.panels].map((d, i) => [d.key, i]));
    for (const { d, holds } of this.opened) ((own) => own.length && things.push({ at: d.at, hull: d.hull, panel: false, holds: own }))(holds.flatMap((x) => order.get(x.key) ?? []));
    const net = readNet(things, this.lines, { reach: cfg.reach, dots: this.dots(ink) });
    this.lone = net.lone.flatMap(({ i, near }) => (i < passAt ? [{ d: this.devices[i]!, near }] : []));
    this.crossed = net.crossed.flatMap((i) => (i < passAt ? [this.devices[i]!] : []));
    // --- 회로 ---------------------------------------------------------------------------
    const at = new Map(this.devices.map((d, i) => [d.key, i]));
    const hand = cfg.hand.map((h) => ({ panel: h.panel, list: h.keys.flatMap((k) => at.get(k) ?? []) }));
    const taken = new Set(hand.flatMap((h) => h.list));
    const bunchOf = new Map(net.bunches.flatMap((b) => b.things.map((i) => [i, b] as const)));
    const panel = (key: string): number => this.panels.findIndex((p) => p.key === key);
    const wayOf = (i: number, p: number): Way | null => bunchOf.get(i)?.ways.get(panelAt + p)?.get(i) ?? null;
    const drafts: { p: number; list: number[]; lines: number[]; feed: { p: Vec2; line: number }[]; links: number[]; hand: number }[] = [];
    this.loose = [];
    if (cfg.how === 'wire') {
      for (const b of net.bunches) {
        const list = b.things.filter((i) => i < passAt && !taken.has(i));
        if (!list.length) continue;
        if (b.panels.length === 1) drafts.push({ p: b.panels[0]!.panel - panelAt, list, lines: b.lines, feed: b.panels[0]!.at, links: b.links.filter((i) => i < passAt), hand: -1 });
        else this.loose.push({ why: b.panels.length ? 'two' : 'none', devices: list.map((i) => this.devices[i]!), lines: b.lines, panels: b.panels.map((x) => this.panels[x.panel - panelAt]!.key) });
      }
      const alone = net.lone.flatMap(({ i }) => (i < passAt && !taken.has(i) ? [i] : []));
      this.lone = this.lone.filter(({ d }) => alone.includes(at.get(d.key)!));
    } else {
      this.lone = [];
      const rest = this.devices.map((_, i) => i).filter((i) => !taken.has(i));
      const centres = this.panels.map((p) => middle(p.hull));
      const by = new Map<number, number[]>();
      for (const i of rest) ((p) => ((l) => (l ? void l.push(i) : void by.set(p, [i])))(by.get(p)))(centres.reduce((m, c, k) => (m < 0 || far(c, this.devices[i]!.at) < far(centres[m]!, this.devices[i]!.at) ? k : m), -1));
      for (const [p, own] of by) {
        if (p < 0) {
          this.loose.push({ why: 'none', devices: own.map((i) => this.devices[i]!), lines: [], panels: [] });
          continue;
        }
        const list = own.map((i) => ((d) => ({ at: d.at, cls: role.get(d.kind)!.cls, each: tenthsOf(role.get(d.kind)!), room: ((q) => this.rooms.findIndex((r) => r.has(q)))(this.back(middle(d.hull))) }))(this.devices[i]!));
        for (const g of splitRooms(list, centres[p]!, cfg.rules)) drafts.push({ p, list: g.map((i) => own[i]!), lines: [], feed: [], links: [], hand: -1 });
      }
    }
    this.roomless = cfg.how === 'room' && !this.rooms.length;
    hand.forEach((h, i) => {
      const p = panel(h.panel);
      if (!h.list.length) return;
      if (p < 0) this.loose.push({ why: 'none', devices: h.list.map((x) => this.devices[x]!), lines: [], panels: [] });
      else drafts.push({ p, list: h.list, lines: [], feed: [], links: [], hand: i });
    });
    // --- 번호와 셈 ------------------------------------------------------------------------
    const table = Object.fromEntries(this.kinds.map((x) => [x.key, x])) as Record<string, Kind>;
    const said = new Map<string, string>();
    if (!cfg.anew) for (const e of this.notes) ((m) => m?.kind === 'no' && e.type === 'TEXT' && said.set(m.key, e.text.trim()))(readNote(e));
    this.circuits = this.panels.flatMap((pn, p) => {
      const { sys, volt } = this.feedOf(pn.key);
      const phases = PHASES[sys].length;
      const own = drafts.filter((d) => d.p === p).map((d) => {
        const devices = d.list.map((i) => this.devices[i]!);
        const load = loadOf(table, devices.map((x) => x.kind));
        // 도면의 글 가운데 가장 많은 것. 사람이 적은 번호가 먼저다
        const votes = new Map<string, number>();
        for (const x of devices) ((v) => v && votes.set(v, (votes.get(v) ?? 0) + 1))(said.get(x.key));
        const pins = devices.flatMap((x) => cfg.pins[x.key] ?? []);
        const was = pins.find((x) => x.no)?.no ?? [...votes].reduce<[string, number]>((m, x) => (x[1] > m[1] ? x : m), ['', 0])[0];
        const c = devices.reduce((s, x) => ({ x: s.x + x.at.x / devices.length, y: s.y + x.at.y / devices.length }), { x: 0, y: 0 });
        return { d, devices, load, cls: classOf(table, load), was, votes: votes.get(was) ?? Infinity, own: pins.find((x) => x.ph !== undefined)?.ph ?? null, c };
      }).sort((a, b) => CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls) || b.c.y - a.c.y || a.c.x - b.c.x);
      // 두 회로가 같은 번호를 받았으면 그 글이 많은 쪽이 갖는다
      const holder = new Map<string, (typeof own)[number]>();
      for (const x of [...own].sort((a, b) => b.votes - a.votes)) if (x.was && !holder.has(x.was)) holder.set(x.was, x);
      const no = new Map(numbersFor(own.map((x) => ({ cls: x.cls, was: holder.get(x.was) === x ? x.was : '' })), cfg.rules, cfg.each).map((v, i) => [own[i]!, v]));
      own.sort((a, b) => CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls) || nameOrder(no.get(a)!, no.get(b)!));
      const ph = phasesFor(own.map((x) => ({ load: x.load, own: x.own })), phases, cfg.turn);
      return own.map(({ d, devices, load, cls }, i): Circuit => {
        const every = phases > 1 && load.items.every((x) => table[x.kind]!.every);
        const amps = volt && (load.sum || !load.dark) ? ampsOf(load, phases, volt) : null;
        const up = this.rise(pn);
        const ways = d.list.map((j) => ((w) => (w ? { w, up: up + (table[this.devices[j]!.kind]!.rise || 0) } : null))(wayOf(j, p)));
        const known = ways.flatMap((w) => (w ? [w] : []));
        const drops = amps === null || load.dark || !Object.keys(cfg.ohm).length ? [] : known.map((w) => dropOf(w.w, w.up, amps, volt!, every, cfg.ohm));
        const { n, va } = cfg.rules[cls];
        return {
          panel: pn.key, no: no.get(own[i]!)!, cls, devices, lines: d.lines, load, hand: d.hand, ph: ph[i]!, every, amps,
          far: known.length ? known.reduce((m, w) => Math.max(m, w.w.len / 1000 + w.up), 0) : null, lost: ways.length - known.length,
          // 저항을 모르는 굵기가 길에 있는 것이 먼저다: 가장 큰 것이 어느 것인지 모른다
          drop: drops.length ? drops.reduce((m, x) => (m.v === null || (x.v !== null && x.v <= m.v) ? m : x)) : null,
          feed: d.feed, links: d.links.map((x) => this.devices[x]!),
          over: (n !== null && load.n > n) || (va !== null && load.sum > va * 10), mixed: new Set(load.items.map((x) => table[x.kind]!.cls)).size > 1 || (phases > 1 && !every && load.every > 0),
        };
      });
    });
    const astray = this.lone.length > 0 || this.loose.length > 0;
    // --- 분전반의 합: 아래 분전반부터(823차) ---------------------------------------------------
    const links = net.bunches.flatMap((b) => (b.panels.length > 1 && !b.things.some((i) => i < passAt) ? [b.panels.map((x) => x.panel - panelAt)] : []));
    const tree = treeOf(this.panels.length, links, new Set(this.panels.flatMap((x, i) => (cfg.tops.includes(x.key) ? [i] : []))), new Set(this.panels.flatMap((x, i) => (MAIN.test(x.name) ? [i] : []))));
    this.stuck = tree.stuck.map(({ why, of }) => ({ why, of: of.map((i) => this.panels[i]!) }));
    this.fed = groupsOf(this.panels.length, links).map((g) => g.map((i) => this.panels[i]!));
    const use = CLASSES.some((c) => cfg.rules[c].use !== null);
    const rated = (v: readonly { cls: Cls; sum: number }[]): number => v.reduce((n, x) => n + (x.sum * (cfg.rules[x.cls].use ?? 100)) / 100, 0);
    // 수용률은 기구의 갈래마다: 한 회로에 섞였어도 저마다의 것을 곱한다
    const parts = (c: Circuit): { cls: Cls; sum: number; every: number }[] => c.load.items.map((x) => ({ cls: table[x.kind]!.cls, sum: x.n * (x.each ?? 0), every: table[x.kind]!.every ? x.n * (x.each ?? 0) : 0 }));
    const total = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0);
    const done: PanelSum[] = [];
    for (const i of tree.order) {
      const pn = this.panels[i]!;
      const { sys, volt } = this.feedOf(pn.key);
      const names = PHASES[sys];
      const phases = names.length;
      const list = this.circuits.filter((c) => c.panel === pn.key);
      const sums = phaseSums(list, phases);
      const ofPhase = use ? sums.map((_, k) => list.reduce((n, c) => n + rated(parts(c).map((x) => ({ cls: x.cls, sum: x.every / phases + (c.ph === k ? x.sum - x.every : 0) }))), 0)) : [...sums];
      // 단상 2선인 아래 분전반은 회로처럼 위의 한 상에 놓인다: 회로들 뒤에 이어서 차례를 받는다
      const kids = tree.kids[i]!.map((k) => done[k]!).sort((a, b) => nameOrder(a.panel.name, b.panel.name));
      const single = kids.filter((k) => k.phases.length < phases && k.phases.length === 1);
      const at = phasesFor([...list.map((c) => ({ load: c.load, own: c.ph })), ...single.map((k) => ({ load: { sum: k.sum, every: 0 }, own: cfg.pins[`p ${k.panel.key}`]?.ph ?? null }))], phases, cfg.turn).slice(list.length);
      const subs: SubSum[] = [];
      const odd: Panel[] = [];
      for (const k of kids) {
        const ph = single.includes(k) ? at[single.indexOf(k)]! : null;
        const [own, used] = [phasesUp(k.phases, phases, ph ?? 0), phasesUp(k.usedPhases, phases, ph ?? 0)];
        k.up = pn;
        if (own && used) subs.push({ s: k, ph, phases: own, used });
        else odd.push(k.panel);
      }
      const all = sums.map((v, k) => v + total(subs.map((x) => x.phases[k]!)));
      const usedPhases = ofPhase.map((v, k) => v + total(subs.map((x) => x.used[k]!)));
      done[i] = {
        panel: pn, list, names, volt, subs, odd, up: null, n: list.reduce((n, c) => n + c.load.n, 0) + total(subs.map((x) => x.s.n)), sum: total(list.map((c) => c.load.sum)) + total(subs.map((x) => x.s.sum)),
        least: astray || odd.length > 0 || list.some((c) => c.load.dark > 0) || subs.some((x) => x.s.least) || tree.stuck.some((x) => x.of.includes(i)),
        phases: all, used: use ? rated(list.flatMap(parts)) + total(subs.map((x) => x.s.used ?? 0)) : null, usedPhases, amps: volt ? usedPhases.reduce((m, v) => Math.max(m, v), 0) / 10 / volt : null,
      };
    }
    this.sums = done;
    this.ends = this.how.loose.filter((p) => !things.some((t) => gapTo(t.hull, p) <= cfg.reach));
    this.stubs = net.bunches.flatMap((b) => (b.panels.length === 1 && !b.things.some((i) => i < passAt) ? b.panels.flatMap((x) => x.at.map((v) => v.p)) : []));
  }
  /** 그 분전반의 상과 상 전압: 제 것이 있으면 그것(823차) */
  feedOf = (key: string): { sys: CircuitCfg['sys']; volt: number | null } => this.cfg.feeds[key] ?? this.cfg;
  /** 이 분전반만의 상과 전압. null이면 함께 쓰는 것을 따른다 */
  feed(key: string, to: Partial<CircuitCfg['feeds'][string]> | null): void {
    const rest = Object.fromEntries(Object.entries(this.cfg.feeds).filter(([k]) => k !== key));
    const { sys, volt } = this.feedOf(key);
    this.set({ feeds: to ? { ...rest, [key]: { sys, volt, ...to } } : rest });
  }
  /** 간선으로 이어진 무리의 맨 위. 빈 글이면 이름에서 */
  top(group: readonly Panel[], key: string): void {
    this.set({ tops: [...this.cfg.tops.filter((k) => !group.some((p) => p.key === k)), ...(key ? [key] : [])] });
  }
  /** 아래 분전반이 위의 어느 상을 쓰는지 */
  pinSub(key: string, ph: number | null): void {
    const { [`p ${key}`]: _, ...pins } = this.cfg.pins;
    this.set({ pins: ph === null ? pins : { ...pins, [`p ${key}`]: { ph } } });
  }
  /** 분전반의 오르내리는 길이(m) */
  private rise = (p: Panel): number => ((d) => (d ? (this.cfg.kinds[d.kind]?.rise ?? 0) : (this.cfg.kinds[p.key]?.rise ?? 0)))(this.all.find((x) => x.key === p.key));
  /**
   * 종류마다의 갈래. 처음에는 블록마다 하나로 보고, 아는 기구를 담은 것만 속을 연다(823차): 콘센트 둘을 넣은 책상은 콘센트 둘이다.
   * 아는 기구 = 사람이 정한 것, 블록 밖에도 놓인 기구, 두른 기호, 이름이 콘센트 · 스위치 · 분전반인 것. 이름만 전등인 것은 등 기구 속의 램프일 수 있어 열지 않고 말한다
   */
  private sort(): void {
    const { cfg, found } = this;
    const role = (k: string): Kind['role'] | undefined => cfg.kinds[k]?.role;
    const first = new Map(this.classify(found.list, []).map((k) => [k.key, k.role]));
    const known = (k: string): boolean => (role(k) ? role(k) !== 'off' && role(k) !== 'open' : k.startsWith('s:') || (first.has(k) && first.get(k) !== 'off') || HOLDS(found.names.get(k) ?? ''));
    const plain = (d: Device): boolean => !role(d.kind) && cfg.kinds[d.kind]?.size === undefined && !DEVICE(found.names.get(d.kind) ?? '');
    const memo = new Map<string, boolean>();
    const opens = (d: Device): boolean => role(d.kind) === 'open' || (plain(d) && (memo.get(d.kind) ?? (memo.set(d.kind, [...kindsIn(found, d)].some(known)), memo.get(d.kind)!)));
    const { list, outer } = openUp(found, opens);
    [this.all, this.opened] = [list, outer];
    const lit = new Map<string, { name: string; n: number; of: string }>();
    for (const d of found.list) if (plain(d) && !outer.some((o) => o.d === d)) ((k) => k && (lit.get(d.kind) ?? (lit.set(d.kind, { name: found.names.get(d.kind)!, n: 0, of: found.names.get(k)! }), lit.get(d.kind)!)).n++)([...kindsIn(found, d)].find((x) => LIGHT.test(found.names.get(x) ?? '')));
    this.lit = [...lit.values()].filter((x) => first.get(`b:${x.name}`) !== 'off');
    this.kinds = [...this.classify(list, outer), ...[...new Set(outer.map((o) => o.d.kind))].map((key): KindRow => ({ size: null, unit: 'VA', pf: null, every: false, rise: 0, cls: 'other', role: 'open', key, name: found.names.get(key) ?? key, n: outer.filter((o) => o.d.kind === key).length, wired: false, set: role(key) !== undefined }))];
  }
  /** 그 종류의 블록 안에 다른 블록이나 기호가 들었는지: 속을 열 수 있다 */
  holdsAny = (kind: string): boolean => this.found.list.some((d) => d.kind === kind && this.found.nest.has(d.key));
  /** 정한 것이 없으면 배선에 닿은 블록과, 그 블록들과 같은 도면층에 놓인 블록을 기구로 본다 */
  private classify(all: readonly Device[], outer: readonly { d: Device; holds: Device[] }[]): KindRow[] {
    const { cfg } = this;
    const at = new Map(all.map((d, i) => [d, i]));
    const hit = touched([...all.map((d): Thing => ({ at: d.at, hull: d.hull, panel: false })), ...outer.map(({ d, holds }): Thing => ({ at: d.at, hull: d.hull, panel: false, holds: holds.map((x) => at.get(x)!) }))], this.lines, cfg.reach);
    const wired = new Set([...hit].flatMap((i) => all[i]?.kind ?? []));
    const layers = new Set(all.filter((d) => !d.inside && wired.has(d.kind) && cfg.kinds[d.kind]?.role !== 'off').map((d) => tableKey(d.layer)));
    layers.delete('0');
    const by = new Map<string, KindRow>();
    for (const d of all) {
      const had = by.get(d.kind);
      const near = d.kind.startsWith('s:') || wired.has(d.kind) || (!d.inside && layers.has(tableKey(d.layer)));
      if (had) {
        had.n++;
        if (near && !had.set && had.role === 'off') had.role = guess(had.name).role;
        continue;
      }
      const name = this.names.get(d.kind) ?? d.kind;
      const own = cfg.kinds[d.kind];
      const first = guess(name);
      by.set(d.kind, { size: null, unit: 'VA', pf: null, every: false, rise: 0, cls: first.cls, ...own, role: own?.role ?? (near || SURE.test(name) ? first.role : 'off'), key: d.kind, name, n: 1, wired: wired.has(d.kind), set: own?.role !== undefined });
    }
    return [...by.values()].sort((a, b) => Number(a.role === 'off') - Number(b.role === 'off') || nameOrder(a.name, b.name));
  }
  /** 분전반들: 분전반으로 정한 기호와, 고른 객체 */
  private boxes(): void {
    const { cfg, st, ink } = this;
    const role = new Map(this.kinds.map((x) => [x.key, x.role]));
    const own = this.all.filter((d) => role.get(d.kind) === 'panel');
    const picked = cfg.boxes.flatMap((b): Panel[] => {
      const of = new Set(b.of);
      const pts = [...ink!.strokes.flatMap((s) => (s.on && of.has(s.on[0]!) ? [s.a, s.b] : [])), ...ink!.bends.flatMap((s) => (s.on && of.has(s.on[0]!) ? s.pts : []))].map(this.to);
      const hull = hullOf(pts);
      return hull.length > 1 ? [{ key: b.id, name: '', at: middle(hull), hull, tops: [...b.of] }] : [];
    });
    const held = new Set(picked.flatMap((p) => p.tops));
    const list = [...own.filter((d) => !d.tops.some((h) => held.has(h))).map((d): Panel => ({ key: d.key, name: '', at: d.at, hull: d.hull, tops: d.tops })), ...picked];
    const used = new Set<string>();
    this.panels = list.map((p, i) => {
      const e = st.doc.entityIndex.get(p.tops[0]!);
      const tag = e?.type === 'INSERT' ? e.attribs.map((a) => a.text.trim()).find(Boolean) : undefined;
      let name = cfg.names[p.key] ?? tag ?? this.nameNear(p) ?? uiFill('분전반 {0}', String(i + 1));
      for (let n = 2; used.has(name); n++) name = `${name.replace(/ \(\d+\)$/, '')} (${n})`;
      used.add(name);
      return { ...p, name };
    }).sort((a, b) => nameOrder(a.name, b.name));
  }
  /** 분전반의 곁에 적힌 이름 */
  private nameNear(p: Panel): string | undefined {
    let best: { d: number; text: string } | null = null;
    for (const l of this.ink!.labels) {
      if (!/^(?=.*[A-Z가-힣])[A-Z가-힣][\w가-힣 .#/-]{0,15}$/i.test(l.text) || !(PANEL.test(l.text) || MAIN.test(l.text) || /^[A-Z]{1,4}[-. ]?\d/i.test(l.text))) continue;
      const d = gapTo(p.hull, this.to(l.c));
      if (d < 600 && (!best || d < best.d)) best = { d, text: l.text };
    }
    return best?.text;
  }
  /** 칠한 점: 작은 해치와 도넛 */
  private dots(ink: Ink): { c: Vec2; r: number }[] {
    const fills = ink.fills.flatMap((f) => {
      if (this.own(f.on) || (f.pat ?? '').toUpperCase() !== 'SOLID') return [];
      const l = f.ring.map(this.to);
      const c = middle(l);
      return [{ c, r: l.reduce((m, p) => Math.max(m, far(p, c)), 0) }];
    });
    return [...fills, ...this.donuts.values()].filter(({ r }) => r > 0 && r <= DOT);
  }

  // --- 표와 파일 ----------------------------------------------------------------------------

  /** 회로에 적는 살필 것 */
  remarks(c: Circuit, word: Word = uiText): string[] {
    return [
      ...(c.load.dark ? [`${word('용량 모름')} ${c.load.dark}`] : []),
      ...(c.feed.length > 1 ? [word('분전반에 두 선으로 이어짐')] : []),
      ...(c.over ? [word('정한 한도를 넘음')] : []),
      ...(c.mixed ? [word('용도가 섞임')] : []),
      ...(c.lost && c.far !== null ? [`${word('길을 모르는 기구')} ${c.lost}`] : []),
    ];
  }
  /** 그 종류의 기구들 */
  placedOf = (kind: string): Device[] => this.all.filter((d) => d.kind === kind);
  kindOf = (key: string): KindRow => this.kinds.find((x) => x.key === key)!;
  nameOf = (key: string): string => this.names.get(key) ?? key;
  itemsText = (l: Load): string => l.items.map((x) => `${this.names.get(x.kind) ?? x.kind} ${x.n}`).join(', ');
  /** 상의 이름. 모든 상을 쓰면 모두 */
  phaseText = (c: Circuit): string => ((names) => (c.every ? names.join('') : names[c.ph]!))(PHASES[this.feedOf(c.panel).sys]);
  /** 상마다의 몫(0.1 VA) */
  private shares = (c: Circuit): number[] => phaseSums([c], PHASES[this.feedOf(c.panel).sys].length);
  /** 아래 분전반의 줄에 적는 전류: 가장 많이 흐르는 상의 것 */
  subAmps = (s: PanelSum, x: SubSum): number | null => (s.volt ? x.phases.reduce((m, v) => Math.max(m, v), 0) / 10 / s.volt : null);
  /** 부하표의 줄들. 첫 줄이 머리글 */
  sheet(s: PanelSum, word: Word): string[][] {
    const { cfg } = this;
    const { names } = s;
    const three = names.length > 1;
    const [amps, m, drop] = [s.volt !== null, s.list.some((c) => c.far !== null), s.list.some((c) => c.drop)];
    const least = s.least ? '≥ ' : '';
    const row = (no: string, cls: string, text: string, n: string, va: string, ph: string[], a = '', long = '', v = '', rate = '', note = ''): string[] => [no, cls, text, n, va, ...(three ? names.map((_, i) => ph[i] ?? '') : []), ...(amps ? [a] : []), ...(m ? [long] : []), ...(drop ? [v, rate] : []), note];
    const k = (c: Circuit): string => (c.load.dark ? '≥ ' : '');
    return [
      row(word('회로'), word('용도'), word('기구'), word('개수'), word('부하(VA)'), names.map((x) => `${x} (VA)`), word('전류(A)'), word('가장 먼 기구(m)'), word('전압 강하(V)'), word('전압 강하(%)'), word('비고')),
      ...s.list.map((c) => row(c.no, word(CLASS[c.cls]), this.itemsText(c.load), String(c.load.n), k(c) + va(c.load.sum), this.shares(c).map((x) => (x > 0 ? va(x) : '')), c.amps === null ? '' : k(c) + fixed(c.amps, 2), c.far === null ? '' : fixed(c.far, 1), c.drop?.v ? fixed(c.drop.v, 2) : '', c.drop?.rate ? fixed(c.drop.rate, 2) : '', this.remarks(c, word).join(', '))),
      ...s.subs.map((x) => row(x.s.panel.name, word('하위 분전반'), '', String(x.s.n), (x.s.least ? '≥ ' : '') + va(x.s.sum), x.phases.map((v) => (v > 0 ? va(v) : '')), ((a) => (a === null ? '' : (x.s.least ? '≥ ' : '') + fixed(a, 2)))(this.subAmps(s, x)))),
      ...s.odd.map((p) => row(p.name, word('하위 분전반'), '', '', '', [], '', '', '', '', word('상이 달라 더하지 않음'))),
      ...Array.from({ length: cfg.spare }, (_, i) => row(`${word('예비')} ${i + 1}`, word('예비'), '', '', '', [])),
      row(word('합계'), '', '', String(s.n), least + va(s.sum), s.phases.map((x) => least + va(x)), '', '', '', '', three && s.sum ? `${word('상마다의 치우친 몫')} ${fixed(unevenOf(s.phases), 1)}%` : ''),
      ...(s.used === null ? [] : [row(word('수용률을 곱한 부하'), '', CLASSES.filter((c) => cfg.rules[c].use !== null).map((c) => `${word(CLASS[c])} ${cfg.rules[c].use}%`).join(', '), '', least + va(s.used), [])]),
      ...(s.amps === null ? [] : [row(word('간선 전류'), '', `${word(three ? '가장 큰 상의 부하 ÷ 상 전압' : '부하 ÷ 전압')} (${s.volt} V)`, '', '', [], least + fixed(s.amps, 2))]),
    ];
  }
  /** 전압 강하의 식: 「2 × 8.18 A × 8.92 Ω/km × 34.5 m ÷ 1000」 */
  formula = (c: Circuit): string => {
    if (!c.drop || c.drop.v === null || c.amps === null) return '';
    const legs = c.drop.legs.filter((l) => l.m > 0.0005).map((l) => `${l.ohm} Ω/km × ${fixed(l.m, 1)} m`);
    return `${c.drop.k > 1 ? `${c.drop.k} × ` : ''}${fixed(c.amps, 2)} A × ${legs.length > 1 ? `(${legs.join(' + ')})` : (legs[0] ?? '0')} ÷ 1000`;
  };
  words = (): Promise<Word> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.sums.forEach((s) => this.sheet(s, w))));
  private texts(s: PanelSum, word: Word): string[][] {
    const l = this.sheet(s, word);
    return [l[0]!.map((_, i) => (i ? '' : `${s.panel.name} ${word('부하표')}`)), ...l];
  }
  async insertTable(ctx: CommandContext, panel: string): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'CIRCUITS', h, async (picked) => {
      if (picked && this.late) await this.load();
      const s = this.sums.find((x) => x.panel.key === panel);
      return app.active === st && !ctx.signal?.aborted && s && s.list.length + s.subs.length ? this.texts(s, word) : null;
    }, { wide: 44, xdata: [tableMark(panel, this.cfg)] });
    if (handle) this.gen = st.gen;
    return !!handle;
  }
  get tabled(): boolean {
    return this.tables().length > 0;
  }
  /** 넣은 표 가운데 지금과 다른 것의 수. 분전반이 없어진 표도 다르다 */
  async tablesLate(): Promise<number> {
    const word = await this.words();
    return this.tables().filter(({ e, panel }) => ((s) => !s || tableDiffers(this.st.doc, placedTable(this.st.doc, e.handle), () => this.texts(s, word)))(this.sums.find((x) => x.panel.key === panel))).length;
  }

  // --- 도면에 넣기 --------------------------------------------------------------------------

  /** 번호의 글자 높이(mm) */
  get tall(): number {
    return 2 * (smallestOf(this.st.doc, this.k) || 100);
  }
  /**
   * 넣을 화살표들: 분전반으로 들어가는 선 위에, 선이 없으면 분전반에 가장 가까운 기구에서 분전반 쪽으로.
   * 분전반에서는 여러 선이 붙어 나간다: 글이 앞의 화살표의 글이나 다른 선에 걸리지 않는 데까지 선을 따라 물러난다. 같은 도면에서는 늘 같은 자리다
   */
  private arrows(): { key: string; tip: Vec2; a: number; shaft: Vec2 | null; text: string; at: Vec2 }[] {
    const th = this.tall;
    const { hits, put } = this.crowd(false);
    return this.circuits.flatMap((c): ReturnType<Circuits['arrows']> => {
      const pn = this.panels.find((p) => p.key === c.panel)!;
      const own = { key: `${c.panel} ${c.no}`, text: c.feed.length ? c.no : `${pn.name} ${c.no}` };
      const f = c.feed[0];
      const pts = f && this.lines[f.line]?.pts;
      if (f && pts) {
        const way = far(pts[0]!, f.p) <= far(pts.at(-1)!, f.p) ? [...pts] : [...pts].reverse();
        const long = way.slice(1).reduce((n, q, i) => n + far(q, way[i]!), 0);
        const spot = (left: number): { tip: Vec2; a: number } | null => {
          for (let i = 1; i < way.length; i++) {
            const [p, q] = [way[i - 1]!, way[i]!];
            const l = far(p, q);
            if (left <= l && l > 0) return { tip: { x: p.x + ((q.x - p.x) * left) / l, y: p.y + ((q.y - p.y) * left) / l }, a: Math.atan2(p.y - q.y, p.x - q.x) };
            left -= l;
          }
          return null;
        };
        let best: { n: number; at: Vec2; tip: Vec2; a: number } | null = null;
        // 분전반에서 글자 높이의 세 배부터, 짧은 선이면 그 가운데
        for (let d = Math.min(3 * th, long / 2), i = 0; i < 12 && (!i || d < long - th); i++, d += 1.5 * th) {
          const s = spot(d);
          if (!s) break;
          const up = upright(s.a) + Math.PI / 2;
          for (const side of [1, -1]) {
            const [w, back] = [(0.4 * own.text.length + 0.35) * th, 0.5 * th];
            const off = side * (Math.abs(Math.cos(up)) * w + Math.abs(Math.sin(up)) * 0.9 * th);
            const at = { x: s.tip.x - Math.cos(s.a) * back + Math.cos(up) * off, y: s.tip.y - Math.sin(s.a) * back + Math.sin(up) * off };
            const n = hits(at, own.text);
            if (!best || n < best.n) best = { ...s, at, n };
          }
          if (!best!.n) break;
        }
        if (best) {
          put(best.at, own.text);
          return [{ ...own, tip: best.tip, a: best.a, shaft: null, at: best.at }];
        }
      }
      const to = middle(pn.hull);
      const d = c.devices.reduce((m, x) => (far(middle(x.hull), to) < far(middle(m.hull), to) ? x : m));
      const s = middle(d.hull);
      const a = Math.atan2(to.y - s.y, to.x - s.x);
      // 기구의 둘레를 벗어난 데부터
      const from = d.hull.reduce((m, p) => Math.max(m, (p.x - s.x) * Math.cos(a) + (p.y - s.y) * Math.sin(a)), 0) + 0.3 * th;
      const [p, q] = [from, from + 6 * th].map((r) => ({ x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r }));
      const up = upright(a) + Math.PI / 2;
      const at = { x: q!.x - Math.cos(a) * 3 * th + Math.cos(up) * (0.9 + 0.4 * own.text.length * Math.abs(Math.sin(a))) * th, y: q!.y - Math.sin(a) * 3 * th + Math.sin(up) * 0.9 * th };
      put(at, own.text);
      return [{ ...own, tip: q!, a, shaft: p!, at }];
    });
  }
  /** 넣은 글과 화살표를 지금과 견준다 */
  private compare(): { fix: { e: Entity; text: string; by: Vec2 }[]; add: Device[]; gone: Entity[]; arrows: boolean } {
    const no = new Map(this.circuits.flatMap((c) => c.devices.map((d) => [d.key, { text: c.no, d }] as const)));
    const seen = new Set<string>();
    const out: ReturnType<Circuits['compare']> = { fix: [], add: [], gone: [], arrows: false };
    const had: { key: string; at: number[] }[] = [];
    for (const e of this.notes) {
      const m = readNote(e)!;
      if (m.kind === 'arrow') {
        if (e.type === 'TEXT' && m.at.length === 3) had.push(m);
        continue;
      }
      const now = no.get(m.key);
      if (!now || e.type !== 'TEXT' || seen.has(m.key)) {
        out.gone.push(e);
        continue;
      }
      seen.add(m.key);
      const at = this.back(now.d.at);
      const by = { x: at.x - (m.at[0] ?? at.x), y: at.y - (m.at[1] ?? at.y) };
      const moved = Math.hypot(by.x, by.y) * this.k > 1;
      if (moved || e.text !== now.text) out.fix.push({ e, text: now.text, by: moved ? by : { x: 0, y: 0 } });
    }
    out.add = [...no.values()].filter(({ d }) => !seen.has(d.key)).map(({ d }) => d);
    const want = this.arrows();
    out.arrows = want.length !== had.length || want.some((w) => !had.some((h) => h.key === w.key && sameArrow(h.at, [...((p) => [p.x, p.y])(this.back(w.tip)), w.a], 1 / this.k)));
    return out;
  }
  /** 넣은 것 가운데 옛것의 수. 넣은 적이 없으면 0 */
  notesLate(): number {
    if (!this.notes.length) return 0;
    const c = this.compare();
    return c.fix.length + c.add.length + c.gone.length + (c.arrows ? 1 : 0);
  }
  /** 번호와 화살표를 넣거나 맞춘다. 번호를 단 기구의 수 */
  draw(ctx: CommandContext): number {
    const { app, st } = this;
    const { doc, session } = st;
    this.kept = { locked: 0, gone: 0 };
    const { fix, add, gone, arrows } = this.compare();
    const old = arrows ? this.notes.filter((e) => readNote(e)!.kind === 'arrow') : [];
    const free = new Set(unlockedOnly(app, [...fix.map((x) => x.e), ...gone, ...old].map((e) => e.handle)));
    const ops: EditOp[] = [...missingAppOps(doc, [CIRCUIT_APP], () => session.newHandle())];
    const layers = Object.fromEntries((Object.keys(LAYERS) as (keyof typeof LAYERS)[]).map((part) => {
      const name = uiText(LAYERS[part][0]);
      const had = doc.layers.get(tableKey(name));
      if (!had) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci: LAYERS[part][1] }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      return [part, had?.name ?? name];
    })) as Record<keyof typeof LAYERS, string>;
    const space = doc.blocks.get(MODEL_SPACE)!;
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    const base = (layer: string): object => ({ ...entityDefaults(), handle: session.newHandle(), owner: space.recordHandle, layer });
    const put = (e: object): void => void ops.push({ kind: 'add', block: MODEL_SPACE, entity: e as Entity });
    const v = (p: Vec2): { x: number; y: number; z: number } => ({ ...this.back(p), z: 0 });
    const text = (p: Vec2, t: string, layer: string, mark: object): void => put({ ...base(layer), type: 'TEXT', text: t, insert: v(p), alignPoint: v(p), halign: 1, valign: 2, height: this.tall / this.k, rotation: 0, widthFactor: 1, oblique: 0, style, generation: 0, xdata: [mark] });
    for (const { e, text: t, by } of fix) {
      if (e.type !== 'TEXT') continue;
      if (!free.has(e.handle)) {
        this.kept.locked++;
        continue;
      }
      const m = readNote(e)!;
      const shift = (p: { x: number; y: number; z: number }): { x: number; y: number; z: number } => ({ x: p.x + by.x, y: p.y + by.y, z: p.z });
      const after = { ...e, text: t, insert: shift(e.insert), ...(e.alignPoint ? { alignPoint: shift(e.alignPoint) } : {}), xdata: [...e.xdata!.filter((x) => x.app !== CIRCUIT_APP), noteMark({ ...m, at: [(m.at[0] ?? 0) + by.x, (m.at[1] ?? 0) + by.y] })] };
      delete (after as { dwgRaw?: unknown }).dwgRaw;
      ops.push({ kind: 'modify', block: MODEL_SPACE, before: e, after });
    }
    const no = new Map(this.circuits.flatMap((c) => c.devices.map((d) => [d.key, c.no] as const)));
    /** 도면에 적는 값: 번호는 이제 도면의 글이 말한다 */
    const own = cfgOf({ ...this.cfg, anew: false });
    const next = arrows && !old.some((e) => !free.has(e.handle)) ? this.arrows() : [];
    const room = this.room(next);
    for (const d of add) ((p) => text(p, no.get(d.key)!, layers.no, noteMark({ kind: 'no', key: d.key, at: ((q) => [q.x, q.y])(this.back(d.at)) })))(room(d, no.get(d.key)!));
    const stuck = old.some((e) => !free.has(e.handle));
    if (arrows && !stuck)
      for (const [i, { key, tip, a, shaft, text: t, at }] of next.entries()) {
        const th = this.tall;
        const mark = noteMark({ kind: 'arrow', key, at: ((q) => [q.x, q.y, a])(this.back(tip)) }, i ? undefined : own);
        const line = (p: Vec2, q: Vec2): void => put({ ...base(layers.arrow), type: 'LINE', start: v(p), end: v(q), xdata: [noteMark({ kind: 'arrow', key, at: [] })] });
        for (const s of [0.42, -0.42]) line(tip, { x: tip.x - Math.cos(a + s) * th, y: tip.y - Math.sin(a + s) * th });
        if (shaft) line(shaft, tip);
        text(at, t, layers.arrow, mark);
      }
    // 화살표가 그대로면 거기 적은 값만 바꾼다
    const holder = arrows ? undefined : this.notes.find((e) => readNoteCfg(e));
    if (holder && JSON.stringify(readNoteCfg(holder)) !== JSON.stringify(own) && unlockedOnly(app, [holder.handle]).length) {
      const after = { ...holder, xdata: [...holder.xdata!.filter((x) => x.app !== CIRCUIT_APP), noteMark(readNote(holder)!, own)] };
      delete (after as { dwgRaw?: unknown }).dwgRaw;
      ops.push({ kind: 'modify', block: MODEL_SPACE, before: holder, after });
    }
    if (stuck) this.kept.locked += old.length;
    const out = new Set<Entity>([...gone, ...(stuck ? [] : old)].filter((e) => free.has(e.handle)));
    for (let index = space.entities.length - 1; index >= 0; index--) if (out.has(space.entities[index]!)) ops.push({ kind: 'remove', block: MODEL_SPACE, entity: space.entities[index]!, index });
    this.kept.gone = gone.filter((e) => free.has(e.handle)).length;
    if (ops.some((o) => o.kind === 'add' || o.kind === 'modify' || o.kind === 'remove')) session.commit({ label: 'CIRCUITS', ops, group: ctx.group });
    // 넣은 것은 셀 것을 바꾸지 않는다
    this.gen = st.gen;
    this.notes = (doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => !!e.xdata && !!readNote(e));
    // 다시 매긴 번호가 이제 도면의 글이다
    if (this.cfg.anew) this.set({ anew: false });
    return add.length + fix.length - this.kept.locked;
  }
  /** 글을 놓으면 선과 기구와 다른 글에 얼마나 걸리는지, 그리고 놓은 글을 기억하기. words = 도면의 글도 본다 */
  private crowd(words: boolean): { hits: (at: Vec2, text: string) => number; put: (at: Vec2, text: string) => void } {
    const th = this.tall;
    const sizeOf = (text: string): [number, number] => [[...text].reduce((n, c) => n + (c.charCodeAt(0) > 0x2000 ? 1.1 : 0.8), 0) * th, th];
    const [lg, bg] = [new Grid<[Vec2, Vec2]>(1000), new Grid<[number, number, number, number]>(1000)];
    for (const l of this.lines) l.pts.slice(1).forEach((q, i) => lg.put([l.pts[i]!, q], l.pts[i]!, q));
    const boxOf = (l: readonly Vec2[]): [number, number, number, number] => l.reduce<[number, number, number, number]>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
    const put = (b: [number, number, number, number]): void => bg.put(b, { x: b[0], y: b[1] }, { x: b[2], y: b[3] });
    for (const d of [...this.all.filter((x) => this.kinds.some((q) => q.key === x.kind && q.role !== 'off')), ...this.panels]) put(boxOf(d.hull));
    if (words) for (const l of this.ink?.labels ?? []) if (l.corners.length > 2) put(boxOf(l.corners.map(this.to)));
    const around = (at: Vec2, text: string): [number, number, number, number] => (([w, h]) => [at.x - w / 2, at.y - h / 2, at.x + w / 2, at.y + h / 2] as [number, number, number, number])(sizeOf(text));
    return {
      hits: (at, text) => {
        const b = around(at, text);
        const c = [{ x: b[0], y: b[1] }, { x: b[2], y: b[1] }, { x: b[2], y: b[3] }, { x: b[0], y: b[3] }];
        const inside = (p: Vec2): boolean => p.x > b[0] && p.x < b[2] && p.y > b[1] && p.y < b[3];
        return [...lg.near(c[0]!, c[2]!)].filter(([p, q]) => inside(p) || inside(q) || c.some((v, k) => meets(p, q, v, c[(k + 1) % 4]!))).length + 3 * [...bg.near(c[0]!, c[2]!)].filter((o) => o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1]).length;
      },
      put: (at, text) => put(around(at, text)),
    };
  }
  /** 기구 곁의 빈 자리: 여덟 쪽 가운데 선과 글과 다른 기구에 가장 덜 걸리는 데 */
  private room(arrows: readonly { at: Vec2; text: string }[]): (d: Device, text: string) => Vec2 {
    const th = this.tall;
    const { hits, put } = this.crowd(true);
    for (const x of arrows) put(x.at, x.text);
    return (d, text) => {
      const [x0, y0, x1, y1] = d.hull.reduce<[number, number, number, number]>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
      const [w, h] = [[...text].reduce((n, c) => n + (c.charCodeAt(0) > 0x2000 ? 1.1 : 0.8), 0) * th, th];
      const g = 0.35 * th;
      const [xs, ys] = [[x0 - g - w / 2, (x0 + x1) / 2, x1 + g + w / 2], [y0 - g - h / 2, (y0 + y1) / 2, y1 + g + h / 2]];
      let best = { at: { x: xs[2]!, y: ys[2]! }, n: Infinity };
      for (const [i, j] of [[2, 2], [2, 0], [0, 2], [0, 0], [1, 2], [1, 0], [2, 1], [0, 1]] as const) {
        const at = { x: xs[i]!, y: ys[j]! };
        const n = hits(at, text);
        if (n < best.n) best = { at, n };
        if (!n) break;
      }
      put(best.at, text);
      return best.at;
    };
  }
  /** 넣은 번호와 화살표와 표를 지금에 맞춘다. 바꾼 것의 수 */
  async refit(ctx: CommandContext): Promise<number> {
    const { app, st } = this;
    if (this.late) await this.load();
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted) return 0;
    const n = this.notes.length ? this.draw(ctx) : 0;
    let done = 0;
    for (const { e, panel } of this.tables()) {
      const s = this.sums.find((x) => x.panel.key === panel);
      const t = placedTable(st.doc, e.handle);
      if (!s || !t || !tableDiffers(st.doc, t, () => this.texts(s, word))) continue;
      const ops = refitOps(app, st, t, this.texts(s, word), 44);
      if (ops.length) {
        done++;
        st.session.commit({ label: 'CIRCUITS', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== CIRCUIT_APP), tableMark(panel, this.cfg)] } } : o)), group: ctx.group });
      }
    }
    this.gen = st.gen;
    return n + done;
  }
}
/** 0.1 VA의 정수를 VA의 글로. 끝의 0은 뺀다 */
export const va = (tenths: number): string => ((v) => fixed(v / 10, v % 10 ? 1 : 0))(Math.round(tenths));
const LAYERS = { no: ['전기-회로번호', 3], arrow: ['전기-회로화살표', 1] } as const;
export const CLASS: Record<Cls, string> = { light: '전등', outlet: '전열', other: '그 밖' };
const WORDS = ['하위 분전반', '상이 달라 더하지 않음', '부하표', '회로', '용도', '기구', '개수', '부하(VA)', '전류(A)', '가장 먼 기구(m)', '전압 강하(V)', '전압 강하(%)', '비고', '예비', '합계', '상마다의 치우친 몫', '수용률을 곱한 부하', '간선 전류', '가장 큰 상의 부하 ÷ 상 전압', '부하 ÷ 전압', ...Object.values(CLASS)];

const sets = new WeakMap<DocState, Circuits>();
/** 이 도면에서 회로를 나눈 적이 있는지 */
export const knownCircuits = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined;
export async function circuitsOf(app: App, st: DocState): Promise<Circuits> {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new Circuits(app, st)));
  if (s.late) await s.load();
  return s;
}
/** 인쇄하기 전에: 넣은 번호와 화살표와 표가 지금의 기구와 배선과 다른지 */
export async function lateCircuits(app: App, st: DocState): Promise<LateThing[]> {
  const s = await circuitsOf(app, st);
  const [notes, tables] = [s.notesLate(), s.tabled ? await s.tablesLate() : 0];
  const fix = (ctx: CommandContext): Promise<number> => s.refit(ctx);
  return [...(notes ? [{ text: uiFill('기구나 배선과 다른 회로 번호와 화살표 {0}개', String(notes)), fix }] : []), ...(tables ? [{ text: uiFill('지금과 다른 분전반 부하표 {0}개', String(tables)), ...(notes ? {} : { fix }) }] : [])];
}
