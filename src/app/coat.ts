/**
 * 방수 · 단열 · 미장의 물량(COATQTY — 829차)의 차례: 평면에서 방과 벽과 문과 창을 읽고, 바르는 것마다 어느 이름의 방의 어디에 얼마나 높이 바르는지를 사람이 정하면 넓이와 구석의 길이와 시키는 양을 표와 파일로 낸다. 셈은 edit/coat, 판은 coat-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 방 면적표의 마감 물량은 벽을 천장까지 한 번만 재고, 타일 나누기는 넣은 전개도의 벽마다 장수를 센다. 벽의 일부 높이 · 켜의 수 · 구석과 드레인의 덧바름 · 바깥에 닿는 벽을 셈하는 데가 없었다
 * 방과 벽과 문과 창의 높이는 방의 전개도(elev.ts)와 같은 읽기다. AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다
 *  - 켜의 수 · 두께 · 1 m²에 드는 양 · 버리는 몫 · 높이 · 덧바르는 폭은 사람이 넣는다. 비었으면 셈하지 않고 무엇이 비었는지 말한다
 *  - 방은 이름의 말로 묶는다: 「화장실 1」과 「화장실(남)」은 화장실이다
 *  - 높이를 모르는 문과 창, 바깥인지 모르는 벽, 드레인의 수를 모르는 방, 둘레를 읽지 못한 방은 합에 넣지 않고 「≥」와 수로 말한다. 새지 않는지, 어느 기준에 맞는지는 말하지 않는다
 *  - 도면은 표를 넣을 때만 바뀐다. 넣은 값은 표에 적어 둔다
 */
import { type Entity, MODEL_SPACE, type Vec2, tableKey } from '../core/model';
import { type Back, type Coat, type Faces, type Gap, type Got, type Put, type RoomLack, type Sum, type WallSet, backsOf, coatRoom, facesOf, lacksOf, lapOf, sided, sumOf, unitOf, upTo, walled } from '../edit/coat/calc';
import { BLANK, COAT_APP, type CoatCfg, cfgOf, newId, readTableMark, tableMark } from '../edit/coat/mark';
import type { ElevCfg } from '../edit/elev/mark';
import type { ExtractResult } from '../edit/extract';
import type { Ink } from '../edit/plandim/axes';
import { fixed } from '../edit/points/frame';
import { far, toSeg } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import type { Hole } from '../edit/wallqty/read';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import { type ElevRoom, Elevs, type Placed } from './elev';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { inRing } from './plandim';
import { roomTexts } from './planrooms';
import { gather } from './pointgather';
import { isRoomName } from './rooms';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

export const KEY = 'opencad.coat.v1';
type Say = (ko: string) => string;
const DRAIN = /드레인|육가|바닥\s?배수|배수구|DRAIN|(?:^|[^A-Z])[FR]\.?D\.?(?![A-Z])|ドレン|目皿|排水口|地漏/;
/** 드레인이라고 적은 글: 그것만 적힌 것 */
const DRAIN_TEXT = /^(?:[FR]\.?D\.?|(?:FLOOR|ROOF) ?DRAIN|(?:바닥|루프|지붕|옥상)? ?드레인|육가|バルコニードレン|(?:ルーフ|床)?ドレン|地漏)(?: ?[\d\u00d8\u03c6\u03a6].*)?$/;
/** 바깥일 수 있는 방 */
const OPEN_AIR = /발코니|베란다|테라스|옥상|중정|마당|데크|외부|포치|필로티|BALCON|VERANDA|TERRA[CS]|DECK|PORCH|PATIO|COURTYARD|OUTDOOR|ROOF|バルコニー|ベランダ|テラス|屋上|中庭|ポーチ|阳台|露台|屋面|庭院|LOGGIA|HOF/;
/** 방의 이름이 아니라 도면의 제목인 글 */
export const TITLE = /도$|PLAN|SCALE|축척|범례|LEGEND|NOTE|図$|图$|GRUNDRISS|SCHNITT/;
export const upper = (s: string): string => s.normalize('NFKC').toUpperCase();

/** 이름의 말: 괄호 안의 글과 뒤의 번호를 뺀다 */
export function wordOf(name: string): string {
  const t = name.normalize('NFKC').replace(/\([^()]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const cut = t.replace(/[\s_.#-]*\d+ ?[A-Z]?$/i, '').replace(/([^\x00-\x7f]|[ _.#-])[A-Z]$/i, '$1').replace(/[\s_.#-]+$/, '');
  return cut || t;
}
export const keyOf = (name: string): string => upper(wordOf(name)).replace(/\s+/g, '');
/** 방을 뜻하는 말로 끝나는 이름. 냉방과 난방은 방이 아니다 */
export const ROOM_WORD = /(?:실|^방|[^냉난]방|홀|복도|현관|창고|로비|베란다|발코니|테라스|계단|ROOM|HALL|BATH|TOILET|WC|OFFICE|KITCHEN|LOBBY|CORRIDOR|STORAGE|BALCONY|ENTRANCE|LOUNGE|PANTRY|LAUNDRY|RAUM|ZIMMER|BAD|KÜCHE|FLUR|DIELE|LAGER|室|廊下|玄関|倉庫|ホール|トイレ|キッチン|厅|走廊|仓库|厨房|卫生间|阳台)$/;
/** 방으로 읽지 못한 이름: 어느 방에도 들지 않았거나, 다른 이름의 방과 한 방으로 읽혔다(831차 — 사이가 넓게 트였거나 사이의 벽을 읽지 못함) */
export interface Stray {
  name: string;
  key: string;
  at: Vec2;
}
export function straysIn(labels: Ink['labels'], rooms: readonly ElevRoom[]): Stray[] {
  const names = roomTexts(labels).flatMap((t) => ((name) => (name && !TITLE.test(upper(name)) ? [{ name, key: keyOf(name), at: t.c, h: t.h, home: rooms.find((r) => inRing(r.ring, t.c)) }] : []))(t.lines.find(isRoomName)));
  const known = new Set(rooms.map((r) => keyOf(r.name)));
  /** 그 방의 이름을 적은 글들. 거기에 붙여 적은 글은 같은 이름의 다른 말이다(「거실」 밑의 「LIVING ROOM」) */
  const own = (t: (typeof names)[number]): typeof names => names.filter((o) => o !== t && o.home === t.home && o.key === keyOf(t.home!.name));
  return names.flatMap((t): Stray[] => {
    const got = { name: t.name, key: t.key, at: t.at };
    if (!t.home) return [got];
    // 방 안의 글은 드레인이나 마감이나 가구의 이름일 때가 많다: 방을 뜻하는 말이거나 이 평면의 다른 방과 이름의 말이 같고, 이 방의 이름만큼 크게 적은 것만 잃은 방의 이름으로 본다
    if (keyOf(t.home.name) === t.key || DRAIN_TEXT.test(upper(t.name).trim()) || !(known.has(t.key) || ROOM_WORD.test(upper(t.key)))) return [];
    const near = own(t);
    return near.length && near.every((o) => Math.abs(o.h - t.h) < 0.2 * o.h && far(o.at, t.at) >= 4 * Math.max(o.h, t.h)) ? [got] : [];
  });
}

/** 전개도와 같은 읽기를 제 값으로. 넣은 전개도와 견주지 않는다. 천장 나누기(830차)도 이것으로 읽는다 */
export class Plan extends Elevs {
  onSet: (() => void) | null = null;
  protected override marks(): Placed[] {
    return [];
  }
  override set(to: Partial<ElevCfg>): void {
    Object.assign(this.cfg, to);
    this.onSet?.();
  }
}
export interface RoomIn {
  r: ElevRoom;
  /** 방의 이름. 「FD」만 적힌 방은 이름이 없는 것이다 */
  name: string;
  label: string;
  /** 이름의 말. 사람이 다른 말의 방으로 보게 했으면 그것 */
  key: string;
  /** 사람이 정한 말 */
  as: string | null;
  faces: Faces;
  off: boolean;
  /** 평면에서 찾은 드레인의 자리와, 사람이 넣은 수 */
  found: Vec2[];
  typed: number | null;
}
export interface RoomGroup {
  key: string;
  /** 처음 나온 이름의 말. 이름이 없는 방들이면 빈 글 */
  say: string;
  rooms: RoomIn[];
}
export interface Row {
  room: RoomIn;
  put: Put;
  got: Got | null;
  lacks: RoomLack[];
}
export interface CoatSum {
  coat: Coat;
  rows: Row[];
  sum: Sum;
  /** 더 들 수 있다 */
  least: boolean;
  /** 그 말의 이름이 적혔지만 방으로 읽지 못한 자리의 수 */
  lost: number;
  /** 바르는 방과 트인 데로 이어졌는데 이름이 없어 넣지 않은 방들: 칸막이 너머의 샤워 자리가 이렇게 나뉜다 */
  loose: RoomIn[];
}

export class CoatQty {
  cfg: CoatCfg;
  plan: Plan;
  rooms: RoomIn[] = [];
  sums: CoatSum[] = [];
  /** 방으로 읽지 못한 이름들 */
  strays: Stray[] = [];
  private gen = -1;
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const own = this.placed();
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : ((own && readTableMark(own)) ?? cfgOf({ plan: JSON.parse(JSON.stringify(new Elevs(app, st).cfg)) as unknown }));
    this.plan = new Plan(app, st);
    this.plan.cfg = this.cfg.plan;
    this.plan.onSet = () => this.set({});
  }
  private placed(): Entity | undefined {
    const t = this.table ? this.st.doc.entityIndex.get(this.table) : undefined;
    if (t) return t;
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.xdata && readTableMark(e)) return ((this.table = e.handle), e);
    return undefined;
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  get k(): number {
    return this.plan.k;
  }
  get mm(): number | null {
    return this.plan.mm;
  }
  /** 바르는 법만 바뀌면 도면을 다시 읽지 않는다 */
  set(to: Partial<CoatCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if (this.late || !Object.keys(to).length || 'plan' in to) this.load();
    else this.count();
  }

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { st, plan } = this;
    if (!plan.load()) return false;
    this.gen = st.gen;
    const read = plan.walls?.read;
    // 벽의 너머: 건물의 겉, 다른 방의 둘레, 방으로 읽지 않은 빈 데
    const ringOf = (l: readonly Vec2[], as: Back['as'], room = -1): Back[] => l.map((a, i) => ({ a, b: l[(i + 1) % l.length]!, as, room }));
    const backs = backsOf(read ? [
      ...read.hull.flatMap((l) => ringOf(l, 'out')),
      ...read.voids.flatMap((l) => ringOf(l, '?')),
      ...plan.rooms.flatMap((r, i) => ringOf(r.raw.rim.map((e) => e.a), OPEN_AIR.test(upper(r.name)) ? '?' : 'in', i)),
    ] : []);
    const drains = this.drainsIn();
    this.rooms = plan.rooms.map((r, i): RoomIn => {
      const faces = facesOf(r.raw);
      walled(faces.loops[0]!, r.walls.map((w) => w.wall));
      faces.loops = faces.loops.map((l) => sided(l, backs, i));
      const own = this.cfg.rooms.find((o) => inRing(r.ring, o) && (!o.name || !r.name || o.name === r.name));
      // 1 m 안의 글은 그 드레인의 이름이다
      const found = drains.texts.filter((p) => inRing(r.ring, p)).reduce((l, p) => (l.some((q) => far(p, q) * this.k < 1000) ? l : [...l, p]), drains.blocks.filter((p) => inRing(r.ring, p)));
      const name = DRAIN_TEXT.test(upper(r.name).trim()) ? '' : r.name;
      return { r, name, label: name || uiFill('방 {0}', String(r.no)), key: own?.as ?? keyOf(name), as: own?.as ?? null, faces, off: !!own?.off, found, typed: own?.drains ?? null };
    });
    this.strays = straysIn(plan.walls?.labels ?? [], plan.rooms);
    this.count();
    return true;
  }
  /** 드레인의 자리들(도면 좌표): 이름이 드레인인 블록과 「FD」라고만 적은 글 */
  private drainsIn(): { blocks: Vec2[]; texts: Vec2[] } {
    const { app, st } = this;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return { blocks: [], texts: [] };
    const blocks = gather(st, picker, st.doc.blocks.get(MODEL_SPACE)?.entities ?? [], { kinds: new Set(['block'] as const), inner: true }).filter((f) => !f.block.startsWith('*') && DRAIN.test(upper(f.block)) && !((st.doc.blocks.get(tableKey(f.block))?.flags ?? 0) & 12));
    const path = (src: string): string => src.replace(/#\d+$/, '');
    const tops = blocks.filter((f) => !blocks.some((o) => o !== f && path(f.src).startsWith(`${path(o.src)}/`)));
    return { blocks: tops.map(({ x, y }) => ({ x, y })), texts: (this.plan.walls?.labels ?? []).flatMap((l) => (DRAIN_TEXT.test(upper(l.text).trim()) ? [{ x: l.c.x, y: l.c.y }] : [])) };
  }
  private gapOf(room: RoomIn): (h: Hole) => Gap {
    const by = new Map(room.r.walls.flatMap((w) => w.opens.map((o) => [o.hole, o] as const)));
    return (h) => ((o) => ({ low: !!o && (o.kind === 'door' || o.kind === 'open'), z0: o?.z0 ?? null, z1: o?.z1 ?? null }))(by.get(h));
  }
  /** 그 방의 벽마다 사람이 정한 것 */
  wallSetOf(room: RoomIn, coat: string): (wall: number) => WallSet | null {
    const own = this.cfg.walls.filter((w) => w.coat === coat);
    if (!own.length) return () => null;
    const on = (p: Vec2, l: readonly Vec2[]): boolean => l.slice(1).some((q, i) => toSeg(p, l[i]!, q).d * this.k < 20);
    return (i) => own.find((w) => room.r.walls[i] && on(w, room.r.walls[i]!.line))?.as ?? null;
  }
  private count(): void {
    const { cfg } = this;
    this.sums = cfg.coats.map((coat): CoatSum => {
      const puts = cfg.puts.filter((p) => p.coat === coat.id);
      const rows = this.rooms.flatMap((room): Row[] => {
        const put = puts.find((p) => p.key === room.key) ?? { ...NOWHERE, coat: coat.id, key: room.key };
        const set = this.wallSetOf(room, coat.id);
        if (room.off || !(put.floor || put.ceil || put.wall || room.r.walls.some((_, i) => typeof set(i) === 'number'))) return [];
        const drains = coat.laps && coat.drain && put.floor ? (room.typed ?? (room.found.length || null)) : 0;
        const got = coatRoom(room.faces, room.r.tall, coat, put, this.gapOf(room), drains, set);
        return [Array.isArray(got) ? { room, put, got: null, lacks: got } : { room, put, got, lacks: [] }];
      });
      const lost = this.strays.filter((s) => puts.some((p) => p.key === s.key && (p.floor || p.ceil || p.wall))).length;
      const gots = rows.flatMap((r) => r.got ?? []);
      const near = new Set(rows.flatMap((r) => opensOf(r.room)));
      const loose = this.rooms.filter((r) => !r.name && r.as === null && !r.off && !rows.some((x) => x.room === r) && opensOf(r).some((h) => near.has(h)));
      return { coat, rows, sum: sumOf(coat, gots), lost, loose, least: lost + loose.length > 0 || rows.some((r) => !r.got || r.got.dark.holes.length > 0 || r.got.unsure.walls.length > 0 || r.got.drains === null) };
    });
  }

  // --- 사람이 정하는 것 ---------------------------------------------------------------------

  /** 이름의 말이 같은 방들. 바르는 데가 있는 것, 그다음은 도면의 차례 */
  groups(): RoomGroup[] {
    const out = new Map<string, RoomGroup>();
    for (const room of this.rooms) ((g) => (g ? void g.rooms.push(room) : void out.set(room.key, { key: room.key, say: room.as ?? (room.name ? wordOf(room.name) : ''), rooms: [room] })))(out.get(room.key));
    return [...out.values()];
  }
  putOf = (coat: string, key: string): Put => this.cfg.puts.find((p) => p.coat === coat && p.key === key) ?? { ...NOWHERE, coat, key };
  setPut(coat: string, key: string, to: Partial<Put>): void {
    this.set({ puts: [...this.cfg.puts.filter((p) => p.coat !== coat || p.key !== key), { ...this.putOf(coat, key), ...to }] });
  }
  add(name: string, to: Partial<Coat> = {}): Coat {
    const coat: Coat = { ...BLANK, id: newId(this.cfg.coats), name, ...to };
    this.set({ coats: [...this.cfg.coats, coat] });
    return coat;
  }
  edit(id: string, to: Partial<Coat>): void {
    this.set({ coats: this.cfg.coats.map((c) => (c.id === id ? { ...c, ...to } : c)) });
  }
  drop(id: string): void {
    const { coats, puts, walls } = this.cfg;
    this.set({ coats: coats.filter((c) => c.id !== id), puts: puts.filter((p) => p.coat !== id), walls: walls.filter((w) => w.coat !== id) });
  }
  setRoom(room: RoomIn, to: { off?: boolean; drains?: number | null; as?: string | null }): void {
    const had = this.cfg.rooms.find((o) => inRing(room.r.ring, o));
    const next = { x: room.r.at.x, y: room.r.at.y, name: room.r.name, off: room.off, drains: room.typed, as: room.as, ...to };
    this.cfg.rooms = [...this.cfg.rooms.filter((o) => o !== had), ...(next.off || next.drains !== null || next.as !== null ? [next] : [])];
    this.set({});
  }
  /** 벽 하나에만. null이면 방의 것을 따른다 */
  setWall(room: RoomIn, i: number, coat: string, as: WallSet | null): void {
    const line = room.r.walls[i]!.line;
    const rest = this.cfg.walls.filter((w) => w.coat !== coat || !line.slice(1).some((q, n) => toSeg(w, line[n]!, q).d * this.k < 20));
    // 둘레를 따라 절반 되는 점: 끝의 가까운 데는 옆벽의 선에서도 가깝다
    let left = line.slice(1).reduce((n, q, k) => n + far(line[k]!, q), 0) / 2;
    const k = line.slice(1).findIndex((q, n) => (left -= far(line[n]!, q)) <= 0);
    const [p, q] = [line[k]!, line[k + 1]!];
    const t = 1 + left / (far(p, q) || 1);
    this.set({ walls: as === null ? rest : [...rest, { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, coat, as }] });
  }
  nameOf = (c: Coat, word: Say): string => c.name || word('바르는 것 {0}').replace('{0}', String(this.cfg.coats.indexOf(c) + 1));

  // --- 표와 파일 ----------------------------------------------------------------------------

  sheet(word: Say): string[][] {
    const m2 = (v: number): string => fixed(v / 1e6, 2);
    const ge = (on: boolean): string => (on ? '\u2265 ' : '');
    const jamb = this.cfg.coats.some((c) => c.jamb);
    return [
      ['바르는 것', '방', '바닥(m²)', '벽(m²)', '천장(m²)', ...(jamb ? ['문과 창의 안쪽(m²)'] : []), '구석(m)', '덧바르는 것(m²)', '시키는 양'].map(word),
      ...this.sums.filter((s) => s.rows.length).flatMap((s) => {
        const name = this.nameOf(s.coat, word);
        const gots = s.rows.flatMap((r) => r.got ?? []);
        const line = (title: string, l: readonly Got[], least: boolean, qty: string): string[] => {
          const of = (f: (g: Got) => number): string => ge(least) + m2(l.reduce((n, g) => n + f(g), 0));
          return [name, title, m2(l.reduce((n, g) => n + g.floor, 0)), of((g) => g.wall), m2(l.reduce((n, g) => n + g.ceil, 0)), ...(jamb ? [of((g) => g.jamb)] : []), ge(least) + fixed(l.reduce((n, g) => n + cornerOf(g), 0) / 1000, 2), s.coat.laps ? ge(least) + m2(l.reduce((n, g) => n + lapOf(s.coat, g), 0)) : '', qty];
        };
        const blank = (title: string): string[] => [name, title, ...Array.from({ length: jamb ? 7 : 6 }, () => '?')];
        return [
          ...s.rows.map((r) => (r.got ? line(r.room.label, [r.got], loose(r.got), '') : blank(r.room.label))),
          line(word('합계'), gots, s.least, s.sum.qty === null ? '?' : `${ge(s.least)}${fixed(upTo(s.sum.qty), 2)} ${unitOf(s.coat)}`),
        ];
      }),
    ];
  }
  /** 방마다의 줄과, 더하지 못한 것들 */
  csv(word: Say): ExtractResult {
    const m2 = (v: number): string => fixed(v / 1e6, 3);
    const m = (v: number): string => fixed(v / 1000, 3);
    const ge = (on: boolean): string => (on ? '\u2265 ' : '');
    const columns = ['바르는 것', '방', '바닥(m²)', '벽(m²)', '천장(m²)', '문과 창의 안쪽(m²)', '바닥과 벽의 구석(m)', '안으로 꺾인 구석(m)', '튀어나온 모서리(m)', '천장과 벽의 구석(m)', '드레인', '덧바르는 것(m²)', '시키는 양', '단위', '비고'];
    const cells = (c: Coat, title: string, l: readonly Got[], least: boolean, qty: string, unit: string, note: string): string[] => {
      const of = (f: (g: Got) => number): number => l.reduce((n, g) => n + f(g), 0);
      return [this.nameOf(c, word), title, m2(of((g) => g.floor)), ge(least) + m2(of((g) => g.wall)), m2(of((g) => g.ceil)), m2(of((g) => g.jamb)), m(of((g) => g.foot)), m(of((g) => g.inner)), m(of((g) => g.outer)), m(of((g) => g.head)), l.some((g) => g.drains === null) ? '?' : String(of((g) => g.drains!)), c.laps ? m2(of((g) => lapOf(c, g))) : '', qty, unit, note];
    };
    return {
      columns: columns.map(word),
      rows: this.sums.flatMap((s) => {
        const c = s.coat;
        const lacks = lacksOf(c);
        return [
          ...s.rows.map(({ room, got, lacks: no }) => (got ? cells(c, room.label, [got], loose(got), '', '', notesOf(got, room, word).join(' / ')) : [this.nameOf(c, word), room.label, ...Array.from({ length: 10 }, () => '?'), '', '', `${word('넣지 않은 것')}: ${no.map((x) => word(ROOM_LACKS[x])).join(', ')}`])),
          ...(s.rows.length ? [cells(c, word('합계'), s.rows.flatMap((r) => r.got ?? []), s.least, s.sum.qty === null ? '?' : ge(s.least) + fixed(upTo(s.sum.qty), 2), unitOf(c), lacks.length ? `${word('넣지 않은 것')}: ${lacks.map((x) => word(LACKS[x])).join(', ')}` : [uiFillIn(word('{0}켜'), String(c.plies)), ...(c.t === null ? [] : [`${c.t} mm`]), ...(c.how === 'per' ? [`${c.per} ${c.unit}/m²`] : []), `+${c.waste}%`].join(' \u00b7 '))] : []),
          ...(s.lost ? [[this.nameOf(c, word), word('방으로 읽지 못한 이름'), ...Array.from({ length: 10 }, () => ''), '', '', this.strays.filter((x) => this.cfg.puts.some((p) => p.coat === c.id && p.key === x.key)).map((x) => x.name).join(', ')]] : []),
        ];
      }),
    };
  }
  private words = (): Promise<Say> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.sheet(w)));
  private texts(word: Say): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('방수 \u00b7 단열 \u00b7 미장 물량표'))), ...s];
  }
  get ready(): boolean {
    return this.sums.some((s) => s.rows.some((r) => r.got));
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'COATQTY', h, async (picked) => {
      if (picked && this.late) this.load();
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
  async refit(ctx: CommandContext): Promise<boolean> {
    const { app, st } = this;
    const word = await this.words();
    if (this.late) this.load();
    const t = placedTable(st.doc, this.placed()?.handle);
    const ops = t && app.active === st ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'COATQTY', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== COAT_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}
/** 그 방의 트인 데들: 문이 아니라 벽이 끊긴 자리 */
const opensOf = (r: RoomIn): Hole[] => r.faces.loops[0]!.edges.flatMap((e) => (e.hole?.kind === 'open' ? [e.hole] : []));
const NOWHERE: Omit<Put, 'coat' | 'key'> = { floor: false, ceil: false, wall: '', h: null, out: false, sill: null };
export const cornerOf = (g: Got): number => g.foot + g.inner + g.outer + g.head;
/** 더 들 수 있는 방인지 */
export const loose = (g: Got): boolean => g.dark.holes.length > 0 || g.unsure.walls.length > 0 || g.drains === null;
export const LACKS: Record<ReturnType<typeof lacksOf>[number], string> = { plies: '켜의 수', t: '켜 하나의 두께', per: '한 켜가 1 m²에 드는 양', unit: '양의 단위', waste: '버리는 몫', lap: '구석에 덧바르는 폭', drain: '드레인에 덧바르는 한 변', more: '덧바르는 켜의 수', deep: '안쪽 면의 깊이' };
export const ROOM_LACKS: Record<RoomLack, string> = { h: '벽에 바르는 높이', tall: '천장 높이', sill: '문턱의 높이' };
/** 그 방에서 모르는 것 */
export const notesOf = (g: Got, room: RoomIn, word: Say): string[] => [
  ...(g.dark.holes.length ? [`${word('높이를 모르는 문과 창')} ${g.dark.holes.length} (+${fixed(g.dark.most / 1e6, 2)} m²)`] : []),
  ...(g.unsure.walls.length ? [`${word('바깥인지 모르는 벽')} ${g.unsure.walls.map((i) => room.r.walls[i]?.letter ?? '?').join(', ')}`] : []),
  ...(g.drains === null ? [word('드레인의 수를 모름')] : []),
];
const uiFillIn = (t: string, v: string): string => t.replace('{0}', v);
const WORDS = ['방수 \u00b7 단열 \u00b7 미장 물량표', '바르는 것', '방', '바닥(m²)', '벽(m²)', '천장(m²)', '문과 창의 안쪽(m²)', '구석(m)', '덧바르는 것(m²)', '시키는 양', '합계', '바르는 것 {0}'];

const sets = new WeakMap<DocState, CoatQty>();
/** 이 창에서 연 적이 있거나 그 도면에 표를 넣었는지: 내역서가 묻는다 */
export const knownCoat = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined || [...st.doc.blocks].some(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.some((e) => !!e.xdata && !!readTableMark(e)));
export function coatFor(app: App, st: DocState): CoatQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new CoatQty(app, st)));
  if (s.late) s.load();
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s?.tabled) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 방수 \u00b7 단열 \u00b7 미장 물량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
