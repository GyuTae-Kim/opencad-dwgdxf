/**
 * 방의 전개도(ROOMELEV — 819차)의 차례: 평면에서 방과 벽과 문 · 창을 읽어, 방 안에 서서 바라본 벽마다의 전개도와 평면의 방향 표시를 넣고, 평면이 바뀌면 맞춘다. 나누기와 그림은 edit/elev, 판은 elev-ui.ts
 * 이미 있는 셈을 부른다: 벽과 개구부와 방의 둘레는 벽 물량(wallqty.ts), 방의 이름은 방 면적표와 같은 규칙(planrooms.ts), 높이는 창호표(openread.ts), 마감은 실내재료마감표(roomstuff-ui.ts). AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이다
 *  - 모르는 높이는 짐작하지 않는다: 천장 높이가 없는 방은 그리지 않고, 높이를 모르는 문과 창은 「?」로 적고 말한다
 *  - 그림 하나가 블록 하나다. 그릴 때의 값이 블록 참조에 적혀 있어, 저장하고 다시 연 도면에서도 지금의 평면과 견준다
 *  - 평면을 통째로 옮기거나 돌려도 벽들의 꼴이 그대로면 같은 방이다(820차 — edit/elev/follow.ts). 같은 꼴의 방이 둘 이상이면 짐작하지 않고 묻는다
 *  - 맞출 때 블록의 자리는 옮기지 않는다. 그 위에 사람이 덧그린 것은 도면에 그대로 있고, 사람이 블록 안을 고친 그림은 묻지 않고 바꾸지 않는다
 */
import { type BlockDef, type DimensionEntity, type Entity, type InsertEntity, type Layer, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { packLw } from '../core/lwpoly';
import { applyOverrides } from '../edit/annot/override';
import { dimensionBlockOps } from '../edit/dim/blockops';
import { createLinearDimension } from '../edit/dim/create';
import { rawDimVars } from '../edit/dim/vars';
import { missingAppOps } from '../edit/editcmds2/appid';
import { type ElevSpec, type OpenSpec, type Part, type Picture, type SignSpec, type WallSpec, ROUND, drawElev, drawSigns, drawable, textTall, wideOf } from '../edit/elev/draw';
import { type ElevCfg, type ElevMark, type Own, FIRST, cfgOf, elevMark, readElevMark, sameSigns, sameSpec } from '../edit/elev/mark';
import { type Found, type Motion, type Pose, follow, moved, undone } from '../edit/elev/follow';
import { ELEV_APP, isElevMark } from '../edit/elev/name';
import { type Wall, letterOf, wallsIn } from '../edit/elev/walls';
import { type FinishRow, sumStuff } from '../edit/finish/schedule';
import { spreadTexts } from '../edit/plandim/texts';
import { type Frame, toDrawing } from '../edit/plandim/walls';
import { far, mid, sub } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import { widest } from '../edit/wallqty/faces';
import type { Hole, RoomRead } from '../edit/wallqty/read';
import type { App, CommandContext } from './app';
import { withStyleOverrides } from './dimcmds';
import type { DocState } from './docstate';
import { currentProps } from './draw';
import type { LateThing } from './drawnlate';
import { dimLookOf, smallestOf, styleTallOf, sumOf } from './drawnblock';
import { sheetWord } from './drawntext';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { inRing } from './plandim';
import { nameIn, roomTexts } from './planrooms';
import { newUid } from './roomkeep';
import { finishesIn } from './roomstuff-ui';
import { openingsIn } from './openread';
import { WallQty } from './wallqty';

export const KEY = 'opencad.elev.v1';
type Word = (ko: string) => string;
/** 전개도 사이를 띄우는 폭: 글자 높이의 배 */
const GAP = 12;

/** 개구부 하나와, 어디서 온 높이인지 */
export interface OpenAt extends OpenSpec {
  hole: Hole;
  from: 'own' | 'table' | 'typed' | null;
  /** 천장보다 높다 */
  over: boolean;
}
export interface ElevWall extends Omit<WallSpec, 'opens'> {
  wall: Wall;
  opens: OpenAt[];
  /** 도면 좌표의 선과 바라보는 쪽 */
  line: Vec2[];
  look: Vec2;
}
export interface ElevRoom {
  no: number;
  name: string;
  /** 깊은 안쪽의 한 점과 둘레(도면 좌표) */
  at: Vec2;
  ring: Vec2[];
  /** 둘레의 변마다 문이나 트인 데를 막은 것인지와, 안에 선 벽과 기둥의 둘레들(820차) */
  gates: boolean[];
  inner: Vec2[][];
  walls: ElevWall[];
  /** 천장 높이. 넣지 않았으면 null */
  tall: number | null;
  /** 이 방만의 것인지 */
  own: boolean;
  isles: number;
  stuff: ElevSpec['stuff'];
  signs: SignSpec[];
  /** 읽은 둘레 그대로(바르는 것의 물량 829차) */
  raw: RoomRead;
}
export interface Placed {
  e: InsertEntity;
  space: string;
  m: ElevMark;
}
interface Next extends Placed {
  room: ElevRoom | null;
  /** 넣을 때의 차례로 놓은 그 방의 벽들 */
  walls: ElevWall[];
  /** 지금 그리면 이렇게 된다. 벽이 없어졌으면 null */
  spec: ElevSpec | null;
  signs: SignSpec[];
  late: boolean;
}

export class Elevs {
  cfg: ElevCfg;
  mm: number | null = null;
  rooms: ElevRoom[] = [];
  /** 벽 물량과 같은 읽기 */
  walls: WallQty | null = null;
  placed: Placed[] = [];
  /** 창호표에서 읽은 부호의 수와, 마감표에서 읽은 방의 수 */
  sched = 0;
  finishes = 0;
  /** 맞출 때 그대로 둔 그림의 수. still = 새 자리만 적은 것 */
  kept = { hand: 0, locked: 0, still: 0 };
  /** 묶음마다 지금의 어느 방인지와, 평면이 함께 옮겨진 만큼(820차) */
  held = new Map<string, Found>();
  private motion: Motion | null = null;
  /** 사람이 고른 방 */
  private picks = new Map<string, Vec2>();
  private gen = -1;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    this.placed = this.marks();
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : fromMarks(this.placed);
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  get k(): number {
    return this.mm ?? 1;
  }
  set(to: Partial<ElevCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    this.load();
  }
  /** 이 방만의 천장 높이. null이면 함께 쓰는 높이를 따른다 */
  setTall(r: ElevRoom, tall: number | null): void {
    const had = this.tallIn(r.ring);
    const rest = this.cfg.rooms.filter((x) => x !== had);
    this.set({ rooms: tall === null ? rest : [...rest, { ...this.old(r.at), tall }] });
  }
  /** 개구부 하나의 높이와 창대 */
  setHigh(o: OpenAt, to: { h?: number | null; sill?: number | null }): void {
    const at = this.old(o.hole.at);
    const had = this.highOf(o.hole);
    const next = { x: at.x, y: at.y, w: o.x1 - o.x0, h: had?.h ?? null, sill: had?.sill ?? null, ...to };
    const rest = this.cfg.highs.filter((x) => x !== had && far(x, at) * this.k > 20);
    this.set({ highs: next.h === null && next.sill === null ? rest : [...rest, next] });
  }
  /** 문인지 창인지 정한다. null이면 다시 모름으로 */
  settle(spot: Vec2, as: Own | null): void {
    const at = this.old(spot);
    const rest = this.cfg.own.filter((o) => far(o, at) * this.k > 20);
    this.set({ own: as ? [...rest, { x: at.x, y: at.y, as }] : rest });
  }

  /** 넣은 높이들의 자리는 넣은 전개도와 같은 때의 것이다: 평면이 옮겨졌으면 그만큼 옮겨서 본다 */
  private old = (p: Vec2): Vec2 => (this.motion ? moved(undone(this.motion), p) : { x: p.x, y: p.y });
  private now = <T extends Vec2>(p: T): T => (this.motion ? { ...p, ...moved(this.motion, p) } : p);
  private tallIn = (ring: readonly Vec2[], all: readonly Pick<ElevRoom, 'ring'>[] = this.rooms): ElevCfg['rooms'][number] | undefined => this.cfg.rooms.find((o) => inRing(ring, this.now(o))) ?? (this.motion ? this.cfg.rooms.find((o) => inRing(ring, o) && !all.some((r) => inRing(r.ring, this.now(o)))) : undefined);
  /** 넣은 때의 자리가 지금의 어디인지 */
  where = (p: Vec2): Vec2 => this.now({ x: p.x, y: p.y });
  /** 그 묶음의 차례로 놓은 지금의 벽들. 방을 찾지 못했으면 null(타일 나누기 820차) */
  lettersOf(id: string): ElevWall[] | null {
    const f = this.held.get(id);
    const r = this.rooms[f?.room ?? -1];
    return f && r ? lettered(r.walls, f.turn) : null;
  }
  /** 어느 방의 것인지 사람이 고른다 */
  choose(id: string, r: ElevRoom): void {
    this.picks.set(id, r.at);
    this.load();
  }

  // --- 읽기 -----------------------------------------------------------------------------

  protected marks(): Placed[] {
    const out: Placed[] = [];
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (isElevMark(e)) ((m) => m && out.push({ e, space, m }))(readElevMark(e));
    return out;
  }
  /** 도면을 읽는다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    this.motion = null;
    if (!this.once()) return false;
    // 평면이 옮겨졌으면 자리로 적은 것(방만의 높이 · 정한 문과 창)도 옮겨서 다시 읽는다
    if (this.motion && this.cfg.own.length + this.cfg.rooms.length + this.cfg.highs.length + (this.walls?.cfg.own.length ?? 0)) this.once();
    return true;
  }
  /** 벽을 읽기 전에 더 정할 것(834차) */
  protected tune(_q: WallQty): void {}
  private once(): boolean {
    const { app, st, cfg } = this;
    // 벽 물량에서 고른 벽의 도면층과 정한 문 · 창을 따르고, 여기서 고른 것이 먼저다
    const q = new WallQty(app, st);
    q.cfg = { ...q.cfg, cut: true, sched: true, mm: cfg.mm || q.cfg.mm, area: cfg.area, walls: cfg.walls ?? q.cfg.walls, own: [...cfg.own, ...q.cfg.own].flatMap((o) => (this.motion ? [this.now(o), o] : [o])), given: cfg.given.length ? cfg.given.map(([m, w, h]) => [m, w, h]) : q.cfg.given };
    this.tune(q);
    if (!q.load()) return false;
    [this.gen, this.mm, this.walls, this.sched] = [st.gen, q.mm, q, q.sched.n];
    this.placed = this.marks();
    const { read } = q;
    this.rooms = [];
    if (!read) return true;
    const texts = roomTexts(q.labels);
    const { frame } = read;
    const up = { x: frame.s, y: frame.c };
    const back = (p: Vec2): Vec2 => toDrawing(frame, p);
    const list = read.rooms.flatMap((r) => {
      const walls = wallsIn(r, up, cfg.deep);
      if (walls.length < 2) return [];
      const rim = r.rim.map((e) => e.a);
      const deep = widest([{ xs: rim.map((p) => p.x), ys: rim.map((p) => p.y) }]);
      const ring = rim.map(back);
      return [{ r, walls, rim, deep, at: back(deep), ring, ...nameIn(texts, ring, r.inner.map((l) => l.map(back))) }];
    });
    // 위에서 아래로, 왼쪽에서 오른쪽으로
    list.sort((a, b) => (Math.abs(a.at.y - b.at.y) * this.k > 600 ? b.at.y - a.at.y : a.at.x - b.at.x));
    const stuff = this.stuffOf(list);
    this.rooms = list.map((x, i): ElevRoom => {
      const own = this.tallIn(x.ring, list);
      const tall = own?.tall ?? cfg.tall;
      return {
        no: i + 1, name: x.name, at: x.at, ring: x.ring, gates: x.r.rim.map((e) => !!e.hole && e.hole.kind !== 'window'), inner: x.r.inner.map((l) => l.map(back)), tall, own: !!own, isles: x.r.isles, stuff: stuff[i]!, raw: x.r,
        walls: x.walls.map((w, n): ElevWall => ({ wall: w, letter: letterOf(n), w: w.w, steps: w.steps, line: w.line.map(back), look: turnBy(frame, w.look), opens: w.opens.map((o) => this.openOf(o.hole, o.x0, o.x1, tall)) })),
        // 글자 높이는 배치에서 평면을 보이는 축척에서 2.5 mm, 배치가 없으면 1/100
        signs: signsOf(x.walls, x.rim, x.deep, frame, 2.5 * (smallestOf(st.doc, this.k) || 100)),
      };
    });
    this.find();
    return true;
  }
  /** 넣은 묶음마다 지금의 어느 방인지. 돌린 평면에서는 방의 글자도 넣은 것을 따른다 */
  private find(): void {
    const ids = [...new Set(this.placed.map((p) => p.m.id))];
    const helds = ids.map((id) => {
      const own = this.placed.filter((p) => p.m.id === id);
      const walls = new Map(own.flatMap(({ m }): [number, WallSpec][] => (m.view === 'strip' ? m.spec!.walls.map((w, i): [number, WallSpec] => [i, w]) : m.view === 'wall' ? [[m.i, m.spec!.walls[0]!]] : [])));
      const [first, sign] = [own.find((p) => p.m.spec) ?? own[0]!, own.find((p) => p.m.view === 'sign')];
      const name = first.m.spec?.name ?? '';
      return { id, name: this.auto(name) ? '' : name, of: first.m.of, walls, at: first.m.at, pose: first.m.pose, sign: sign ? { x: sign.e.insert.x, y: sign.e.insert.y } : null };
    });
    const { found, motion } = follow(helds, this.rooms.map((r) => ({ name: r.name, at: r.at, has: (p) => inRing(r.ring, p), walls: r.walls.map((w) => ({ spec: w, pose: poseOf(w) })) })), this.k, this.picks);
    this.motion = motion;
    this.held = new Map(found.map((f, i) => [ids[i]!, f]));
    const turned = new Map<number, number>();
    for (const f of found) {
      const r = this.rooms[f.room];
      if (!r) continue;
      const by = turned.get(f.room);
      if (by === undefined) {
        turned.set(f.room, f.turn);
        [r.walls, r.signs] = [lettered(r.walls, f.turn), lettered(r.signs, f.turn)];
      }
      const n = r.walls.length;
      f.turn = by === undefined ? 0 : (f.turn - by + n) % n;
    }
  }
  /** 이름이 없는 방에 붙인 이름: 차례는 평면을 옮기면 바뀐다 */
  private auto = (name: string): boolean => ((like) => name.startsWith(like[0]!) && name.endsWith(like[1]!) && /^\d+$/.test(name.slice(like[0]!.length, name.length - like[1]!.length)))(uiFill('방 {0}', '\n').split('\n'));
  /** 사람이 그 자리에 넣은 높이. 자리가 옮겨졌으면 폭이 같은 하나뿐인 것을 따라간다 */
  private highOf(hole: Hole): ElevCfg['highs'][number] | undefined {
    const { highs } = this.cfg;
    const on = (x: Vec2, h: Hole): boolean => far(this.now(x), h.at) * this.k <= 20;
    const near = highs.find((x) => on(x, hole)) ?? (this.motion ? highs.find((x) => far(x, hole.at) * this.k <= 20 && !this.holes().some((h) => on(x, h))) : undefined);
    if (near || !highs.length) return near;
    const all = this.holes();
    const free = highs.filter((x) => Math.abs(x.w - (hole.u1 - hole.u0)) < 2 && !all.some((h) => on(x, h)));
    return free.length === 1 && all.filter((h) => Math.abs(h.u1 - h.u0 - free[0]!.w) < 2 && !highs.some((x) => on(x, h))).length === 1 ? free[0] : undefined;
  }
  private holes = (): Hole[] => [...new Set(this.walls?.read?.rooms.flatMap((r) => [...r.rim, ...r.spots].flatMap((e) => e.hole ?? [])) ?? [])];
  private sillOf(mark: string): number | undefined {
    const here = openingsIn(this.st).sizes;
    return here.size ? here.get(mark)?.sill : this.cfg.given.find((g) => g[0] === mark)?.[3];
  }
  /** 그 자리의 높이: 그 자리만의 것, 창호표, 함께 쓰는 것의 차례. 모르면 null(834차) */
  heightOf = (hole: Hole): number | null => ((typed) => this.highOf(hole)?.h ?? hole.told?.h ?? typed)(hole.kind === 'door' ? this.cfg.door : hole.kind === 'window' ? this.cfg.window : hole.kind === 'open' ? this.cfg.open : null);
  openOf(hole: Hole, x0: number, x1: number, tall: number | null): OpenAt {
    const { cfg } = this;
    const { kind, told } = hole;
    const own = this.highOf(hole);
    const typed = kind === 'door' ? cfg.door : kind === 'window' ? cfg.window : kind === 'open' ? cfg.open : null;
    const h = kind === 'unsure' ? null : (own?.h ?? told?.h ?? typed);
    const z0 = kind === 'unsure' ? null : kind === 'window' ? (own?.sill ?? (told && this.sillOf(told.mark)) ?? cfg.sill) : 0;
    const z1 = h === null || z0 === null ? null : z0 + h;
    return { hole, x0, x1, kind, z0, z1, mark: told?.mark ?? '', from: h === null ? null : own?.h != null ? 'own' : told ? 'table' : 'typed', over: z1 !== null && tall !== null && z1 > tall + 0.5 };
  }
  /** 방마다 마감표에서 찾은 재료의 이름. 이 도면에 없으면 열린 다른 도면의 것 */
  private stuffOf(list: readonly { name: string; words: string[] }[]): ElevSpec['stuff'][] {
    let table: FinishRow[] = [];
    if (this.cfg.words) for (const d of [this.st, ...this.app.docs.filter((x) => x !== this.st)]) if ((table = finishesIn(d)).length) break;
    this.finishes = table.length;
    const one = { floor: 1, base: 1, wall: 1, ceiling: 1 };
    const sums = table.length ? sumStuff(list.map((r, i) => ({ no: i + 1, name: r.name, words: r.words, of: one, loose: false })), table) : null;
    const of = (no: number, place: 'wall' | 'base' | 'ceiling'): string => sums?.rows.find((r) => r.place === place && r.rooms.includes(no))?.name ?? '';
    return list.map((_, i) => ({ wall: of(i + 1, 'wall'), base: of(i + 1, 'base'), ceiling: of(i + 1, 'ceiling') }));
  }

  /** 그릴 것 하나. 천장 높이를 모르면 null. like = 넣어 둔 그림: 그 축척과 고르기를 따른다 */
  specOf(r: ElevRoom, walls: readonly ElevWall[], like: ElevSpec | null = null): ElevSpec | null {
    const { cfg } = this;
    const tall = r.tall ?? like?.tall ?? null;
    if (tall === null || !walls.length) return null;
    const said = like?.said ?? cfg.words;
    return {
      name: r.name || uiFill('방 {0}', String(r.no)), tall, skirt: cfg.skirt ?? 0, mould: cfg.mould ?? 0, scale: like?.scale ?? cfg.scale, dims: like?.dims ?? cfg.dims, said, 
      // 마감표가 든 도면을 닫았으면 넣을 때의 것을 둔다
      stuff: !said ? { wall: '', base: '', ceiling: '' } : !this.finishes && like ? like.stuff : r.stuff,
      walls: walls.map(({ letter, w, steps, opens }) => ({ letter, w, steps, opens: opens.map(({ x0, x1, kind, z0, z1, mark }) => ({ x0, x1, kind, z0, z1, mark })) })),
    };
  }
  /** 그 방에서 높이를 몰라 그리지 못하는 개구부들 */
  blanks = (r: ElevRoom): { w: ElevWall; o: OpenAt }[] => r.walls.flatMap((w) => w.opens.flatMap((o) => (drawable(o, r.tall ?? Infinity) ? [] : [{ w, o }])));

  // --- 넣은 것과 견주기 --------------------------------------------------------------------

  /** 넣은 그림마다 지금의 평면에서 그릴 것 */
  nexts(): Next[] {
    return this.placed.map((p): Next => {
      const { m, e } = p;
      const f = this.held.get(m.id);
      const room = this.rooms[f?.room ?? -1] ?? null;
      if (!f || !room) return { ...p, room: null, walls: [], spec: null, signs: [], late: false };
      const all = lettered(room.walls, f.turn);
      if (m.view === 'sign') {
        const signs = lettered(room.signs, f.turn);
        // 평면과 함께 옮겨진 표시는 그 자리에서 견준다. 함께 돌린 블록은 글자가 누워 있다
        const at = f.far ? (this.along(p, room) ? this.base(m, room) : e.insert) : m.at;
        return { ...p, room, walls: all, spec: null, signs, late: (f.far && Math.abs(e.rotation) > 1e-6) || !sameSigns(m.signs, shifted(signs, room.at, at, this.k)) };
      }
      const walls = m.view === 'strip' ? all : all.slice(m.i, m.i + 1);
      const spec = this.specOf(room, walls, m.spec);
      return { ...p, room, walls: all, spec, signs: [], late: !spec || !sameSpec(m.spec!, spec) || (m.view === 'wall' && room.walls.length !== m.of) };
    });
  }
  /** 방향 표시가 평면과 함께 옮겨졌는지: 넣은 자리보다 지금 방의 자리에 가깝다 */
  private along = ({ e, m }: Placed, room: ElevRoom): boolean => far(e.insert, this.base(m, room)) < far(e.insert, m.at);
  /** 넣을 때의 방의 자리가 평면과 함께 옮겨진 데 */
  private base = (m: ElevMark, room: ElevRoom): Vec2 => (this.motion ? moved(this.motion, m.at) : room.at);
  /** 어느 방의 것인지 물어야 하는 묶음들(820차) */
  asks = (): { id: string; name: string; rooms: ElevRoom[] }[] => [...this.held].flatMap(([id, f]) => (f.ask.length > 1 ? [{ id, name: this.placed.find((p) => p.m.id === id && p.m.spec)?.m.spec?.name ?? '', rooms: f.ask.map((i) => this.rooms[i]!) }] : []));
  /** 평면과 함께 옮겨져 새 자리를 적어 둘 그림의 수 */
  get away(): number {
    return this.placed.filter((p) => ((f) => !!f && f.room >= 0 && f.far)(this.held.get(p.m.id))).length;
  }
  /** 방을 찾지 못하는 그림들. 평면이 없는 도면(전개도만 옮겨 온 것)이면 견줄 것이 없다. 물어야 하는 것은 asks가 말한다 */
  lost = (list = this.nexts()): Next[] => (this.rooms.length ? list.filter((x) => !x.room && !((this.held.get(x.m.id)?.ask.length ?? 0) > 1)) : []);

  // --- 도면에 넣기 ------------------------------------------------------------------------

  private words = (): Promise<Word> => sheetWord(this.app, (w) => void WORDS.forEach(w));
  /** 갈래마다의 도면층. 없으면 만든다 */
  private layers(ops: EditOp[]): Record<Part, string> {
    const { doc, session } = this.st;
    return Object.fromEntries((Object.keys(LAYERS) as Part[]).map((part) => {
      const [ko, aci] = LAYERS[part];
      const name = uiText(ko);
      const had = doc.layers.get(tableKey(name));
      if (!had && !ops.some((o) => o.kind === 'layer' && o.key === tableKey(name))) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      return [part, had?.name ?? name];
    })) as Record<Part, string>;
  }
  /** 그림을 블록 안의 객체로 */
  private entities(pic: Picture, spec: ElevSpec, owner: string, layers: Record<Part, string>, had: BlockDef | null, names: Set<string>): { list: Entity[]; ops: EditOp[] } {
    const { st, k } = this;
    const { doc, session } = st;
    const base = (on: Part): object => ({ ...entityDefaults(), handle: session.newHandle(), owner, layer: layers[on] });
    const at = (p: Vec2): { x: number; y: number; z: number } => ({ x: p.x / k, y: p.y / k, z: 0 });
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    const list: Entity[] = [
      ...pic.boxes.map((b) => ({ ...base(b.on), type: 'LWPOLYLINE', ...packLw([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => ({ ...at({ x: x!, y: y! }), bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: true, constantWidth: 0, elevation: 0 }) as Entity),
      ...pic.lines.map((l) => ({ ...base(l.on), type: 'LINE', start: at(l.a), end: at(l.b) }) as Entity),
      ...pic.words.map((w) => ({ ...base('text'), type: 'TEXT', text: w.text, insert: at(w.at), alignPoint: at(w.at), halign: w.mid ? 1 : 0, valign: 2, height: w.h / k, rotation: 0, widthFactor: 1, oblique: 0, style, generation: 0 }) as Entity),
    ];
    const ops: EditOp[] = [];
    const old = (had?.entities ?? []).filter((e): e is DimensionEntity => e.type === 'DIMENSION');
    const th = textTall(spec.scale);
    const { style: dimStyle } = dimLookOf(doc);
    const dim = (p: Vec2, q: Vec2, on: Vec2, turn: number): DimensionEntity => {
      let d = createLinearDimension(doc, at(p), at(q), at(on), { rotation: turn, ...(dimStyle ? { style: dimStyle } : {}), layer: layers.dim });
      withStyleOverrides(doc, d);
      const own = (Number(rawDimVars(doc, d).DIMTXT) || 2.5) * k;
      if (Math.abs(styleTallOf(doc, k) - th) > 0.01 * th) d = applyOverrides(d, { 40: th / own });
      return d;
    };
    const flats = pic.flats.map((r) => r.at.slice(1).map((x, i) => dim({ x: r.at[i]!, y: 0 }, { x, y: 0 }, { x, y: r.y }, 0)));
    const ups = pic.uprights.map((r) => r.at.slice(1).map((y, i) => dim({ x: 0, y: r.at[i]! }, { x: 0, y }, { x: r.x, y }, Math.PI / 2)));
    // 좁은 구간의 글이 옆의 것과 겹치지 않게(802차와 같은 법)
    spreadTexts(doc, flats, -1, null, []);
    spreadTexts(doc, ups, 1, null, []);
    for (const [i, d] of [...flats, ...ups].flat().entries()) {
      const was = old[i];
      Object.assign(d, { owner, handle: was?.handle ?? session.newHandle(), block: was?.block ?? '' });
      ops.push(...dimensionBlockOps(st, d, !!was, names));
      list.push(d);
    }
    // 줄어든 치수의 그림은 버린다
    for (const d of old.slice([...flats, ...ups].flat().length)) {
      const key = tableKey(d.block);
      const [def, rec] = [doc.blocks.get(key), doc.blockRecords.get(key)];
      if (/^\*D/i.test(d.block) && def) ops.push({ kind: 'blockDef', key, before: def, after: null }, ...(rec ? [{ kind: 'blockRecord', key, before: rec, after: null } as EditOp] : []));
    }
    return { list, ops };
  }
  private signEntities(signs: readonly SignSpec[], owner: string, layers: Record<Part, string>): Entity[] {
    const { k } = this;
    const { doc, session } = this.st;
    const pic = drawSigns(signs);
    const base = (): object => ({ ...entityDefaults(), handle: session.newHandle(), owner, layer: layers.text });
    const at = (p: Vec2): { x: number; y: number; z: number } => ({ x: p.x / k, y: p.y / k, z: 0 });
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    return [
      ...pic.rounds.map((c) => ({ ...base(), type: 'CIRCLE', center: at(c.c), radius: c.r / k }) as Entity),
      ...pic.heads.map((h) => ({ ...base(), type: 'SOLID', points: [at(h[0]), at(h[1]), at(h[2]), at(h[2])] }) as Entity),
      ...pic.words.map((w) => ({ ...base(), type: 'TEXT', text: w.text, insert: at(w.at), alignPoint: at(w.at), halign: 1, valign: 2, height: w.h / k, rotation: 0, widthFactor: 1, oblique: 0, style, generation: 0 }) as Entity),
    ];
  }
  /** 블록의 정의를 만들거나 바꾸는 일 */
  private define(name: string, before: BlockDef | null, of: { spec: ElevSpec } | { signs: readonly SignSpec[] }, layers: Record<Part, string>, word: Word, names: Set<string>): { ops: EditOp[]; sum: number } {
    const { doc, session } = this.st;
    const recordHandle = before?.recordHandle ?? session.newHandle();
    const { list, ops } = 'spec' in of ? this.entities(drawElev(of.spec, { base: word('걸레받이'), mould: word('몰딩'), ceiling: word('천장'), wall: word('벽') }), of.spec, recordHandle, layers, before, names) : { list: this.signEntities(of.signs, recordHandle, layers), ops: [] };
    const key = tableKey(name);
    const def: BlockDef = before ? { ...before, entities: list } : { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities: list, endHandle: session.newHandle() };
    return { sum: sumOf(list), ops: [...(before ? [] : [{ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } } as EditOp]), ...ops, { kind: 'blockDef', key, before, after: def }] };
  }
  private add(ops: EditOp[], stem: string, at: Vec2, of: { spec: ElevSpec } | { signs: readonly SignSpec[] }, m: Omit<ElevMark, 'sum' | 'spec' | 'signs'>, layers: Record<Part, string>, word: Word, names: Set<string>): string {
    const { doc, session } = this.st;
    let n = 1;
    const free = (x: string): boolean => !doc.blocks.has(tableKey(x)) && !doc.blockRecords.has(tableKey(x)) && !names.has(`block ${x}`);
    while (!free(`ELEV_${n}_${stem}`)) n++;
    const block = `ELEV_${n}_${stem}`;
    names.add(`block ${block}`);
    const made = this.define(block, null, of, layers, word, names);
    const handle = session.newHandle();
    const mark: ElevMark = { ...m, spec: 'spec' in of ? of.spec : null, signs: 'signs' in of ? [...of.signs] : [], sum: made.sum };
    ops.push(...made.ops, { kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), ...currentProps(this.app), type: 'INSERT', handle, owner: doc.blocks.get(MODEL_SPACE)!.recordHandle, block, insert: { ...at, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], xdata: [elevMark(mark)] } as InsertEntity });
    return handle;
  }
  /** 넣을 것들과 자리: 첫 벽의 왼쪽 끝 바닥이 (0, 0)인 도면 단위 */
  layout(r: ElevRoom): { spec: ElevSpec; x: number; i: number }[] {
    const all = this.cfg.mode === 'strip' ? [{ walls: r.walls, i: 0 }] : r.walls.map((w, i) => ({ walls: [w], i }));
    let x = 0;
    return all.flatMap(({ walls, i }) => {
      const spec = this.specOf(r, walls);
      if (!spec) return [];
      const out = { spec, x: x / this.k, i };
      // 좁은 벽에서는 제목과 마감의 글이 벽보다 길다
      const text = drawElev(spec, { base: uiText('걸레받이'), mould: uiText('몰딩'), ceiling: uiText('천장'), wall: uiText('벽') }).words.reduce((m, w) => (w.mid ? m : Math.max(m, wideOf(w.text, w.h))), 0);
      x += Math.max(walls.reduce((n, w) => n + w.w, 0) + GAP * textTall(spec.scale), text + 3 * textTall(spec.scale) + 6.4 * textTall(spec.scale));
      return [out];
    });
  }
  /** 방들의 전개도와 방향 표시를 한 번에 넣는다. 방마다 한 줄이고 아래로 이어진다. 넣은 전개도의 수 */
  async put(rooms: readonly ElevRoom[], at: Vec2, ctx: CommandContext): Promise<number> {
    const word = await this.words();
    const { app, st, cfg } = this;
    if (app.active !== st || ctx.signal?.aborted) return 0;
    // 묻는 동안 도면이 바뀌었을 수 있다
    if (this.late) this.load();
    const ops: EditOp[] = [...missingAppOps(st.doc, [ELEV_APP], () => st.session.newHandle())];
    const layers = this.layers(ops);
    const names = new Set<string>();
    const made: string[] = [];
    let y = at.y;
    for (const r of rooms) {
      const room = this.rooms.find((x) => inRing(x.ring, r.at));
      const list = room ? this.layout(room) : [];
      if (!room || !list.length) continue;
      const m = { id: newUid(), at: room.at, of: room.walls.length, pose: poseOf(room.walls[0]!) };
      // 아랫줄의 천장이 윗줄의 치수와 제목에 닿지 않게
      if (made.length) y -= (list[0]!.spec.tall + GAP * 2 * textTall(cfg.scale)) / this.k;
      made.push(...list.map(({ spec, x, i }, n) => this.add(ops, cfg.mode === 'strip' ? 'ALL' : spec.walls[0]!.letter, { x: at.x + x, y }, { spec }, { ...m, view: cfg.mode === 'strip' ? 'strip' : 'wall', i, ...(n ? {} : { cfg }) }, layers, word, names)));
      if (cfg.sign) this.add(ops, 'SIGN', room.at, { signs: room.signs }, { ...m, view: 'sign', i: 0 }, layers, word, names);
    }
    if (!made.length) return 0;
    st.session.commit({ label: 'ROOMELEV', ops, group: ctx.group });
    app.lastCreated = made;
    this.load();
    return made.length;
  }

  /** 넣은 그림을 지금의 평면에 맞춘다. force = 사람이 블록 안을 고친 것도. 바꾼 그림의 수 */
  async refit(ctx: CommandContext, force = false): Promise<number> {
    this.kept = { hand: 0, locked: 0, still: 0 };
    const word = await this.words();
    const { app, st } = this;
    if (app.active !== st || ctx.signal?.aborted) return 0;
    if (this.late) this.load();
    const { doc, session } = st;
    const all = this.nexts();
    const old = all.filter((x) => x.late || (x.room && this.held.get(x.m.id)!.far));
    if (!old.length) return 0;
    const free = new Set(unlockedOnly(app, old.map((x) => x.e.handle)));
    const ops: EditOp[] = [...missingAppOps(doc, [ELEV_APP], () => session.newHandle())];
    const layers = this.layers(ops);
    const names = new Set<string>();
    const made = new Map<string, number | null>();
    const gone: Next[] = [];
    let n = 0;
    /** 자리로 적은 높이들도 옮겨 적는다 */
    const holes = this.holes();
    const onHole = <T extends Vec2>(o: T): T => ((p) => (holes.some((h) => far(p, h.at) * this.k <= 20) ? p : o))(this.now(o));
    const kept: ElevCfg = this.motion ? { ...this.cfg, rooms: this.cfg.rooms.map((o) => ((p) => (this.rooms.some((r) => inRing(r.ring, p)) ? p : o))(this.now(o))), highs: this.cfg.highs.map(onHole), own: this.cfg.own.map((o) => (o.as === 'wall' ? this.now(o) : onHole(o))) } : this.cfg;
    for (const x of old) {
      const { e, m, room, space } = x;
      if (!free.has(e.handle)) {
        this.kept.locked++;
        continue;
      }
      const key = tableKey(e.block);
      const def = doc.blocks.get(key);
      const by = def ? sumOf(def.entities) : 0;
      // 블록 안을 사람이 고쳤으면 그대로 둔다. 파일로 오가며 흔들린 끝자리는 같은 것이다
      if (!def || (x.late && !force && Math.abs(by - m.sum) > 1e-6 * (1 + Math.abs(by)))) {
        this.kept.hand++;
        continue;
      }
      if (m.view !== 'sign' && !x.spec) {
        gone.push(x);
        n++;
        continue;
      }
      let sum = made.get(key) ?? (x.late ? undefined : m.sum);
      if (sum === undefined) {
        const got = this.define(def.name, def, m.view === 'sign' ? { signs: x.signs } : { spec: x.spec! }, layers, word, names);
        ops.push(...got.ops);
        made.set(key, (sum = got.sum));
      }
      const next: ElevMark = { ...m, at: room!.at, of: room!.walls.length, pose: poseOf(x.walls[0]!), spec: x.spec, signs: x.signs, sum: sum!, ...(m.cfg ? { cfg: kept } : {}) };
      // 방향 표시는 방의 자리에서 잰 그림이다: 그 자리가 옮겨진 만큼 따라간다
      const away = this.held.get(m.id)!.far;
      const by2 = m.view !== 'sign' ? { x: 0, y: 0 } : sub(room!.at, away && this.along(x, room!) ? this.base(m, room!) : m.at);
      const after = { ...e, insert: { x: e.insert.x + by2.x, y: e.insert.y + by2.y, z: e.insert.z }, ...(m.view === 'sign' && away ? { rotation: 0 } : {}), xdata: [...(e.xdata ?? []).filter((q) => q.app !== ELEV_APP), elevMark(next)] } as InsertEntity;
      delete (after as { dwgRaw?: unknown }).dwgRaw;
      ops.push({ kind: 'modify', block: space, before: e, after });
      if (!x.late) this.kept.still++;
      n++;
    }
    // 벽이 늘었으면 그 묶음의 오른쪽에 더한다
    for (const id of new Set(old.filter((x) => x.m.view === 'wall').map((x) => x.m.id))) {
      const mates = all.filter((x) => x.m.id === id && x.m.view === 'wall' && x.room);
      const room = mates[0]?.room;
      if (!room || !mates.some((x) => free.has(x.e.handle))) continue;
      const of = Math.max(...mates.map((x) => x.m.of));
      let x = mates.reduce((v, p) => Math.max(v, p.e.insert.x + (p.spec ?? p.m.spec)!.walls[0]!.w / this.k), -Infinity);
      for (const [i, w] of mates[0]!.walls.entries()) {
        const spec = i >= of ? this.specOf(room, [w], mates[0]!.m.spec) : null;
        if (!spec) continue;
        x += (GAP * textTall(spec.scale)) / this.k;
        this.add(ops, spec.walls[0]!.letter, { x, y: mates[0]!.e.insert.y }, { spec }, { id, view: 'wall', at: room.at, pose: poseOf(mates[0]!.walls[0]!), i, of: room.walls.length }, layers, word, names);
        x += w.w / this.k;
        n++;
      }
    }
    // 없어진 벽의 그림은 뒤의 것부터 뺀다. 그 위에 덧그린 것은 남는다
    for (const space of new Set(gone.map((x) => x.space))) {
      const own = doc.blocks.get(space)!.entities;
      const out = new Set(gone.map((x) => x.e));
      for (let index = own.length - 1; index >= 0; index--) if (out.has(own[index] as InsertEntity)) ops.push({ kind: 'remove', block: space, entity: own[index]!, index });
    }
    if (n) {
      session.commit({ label: 'ROOMELEV', ops, group: ctx.group });
      this.picks.clear();
      if (kept !== this.cfg) filePut(KEY, st, (this.cfg = kept));
    }
    this.load();
    return n - this.kept.still;
  }
}
/** 그 벽의 왼쪽 끝과 바라보는 쪽(도면 좌표) */
const poseOf = ({ line, look }: ElevWall): Pose => ({ p: line[0]!, look });
const turnBy = (frame: Frame, p: Vec2): Vec2 => ({ x: p.x * frame.c - p.y * frame.s, y: p.x * frame.s + p.y * frame.c });
/** turn째의 것이 A가 되게 */
const lettered = <T extends { letter: string }>(l: readonly T[], turn: number): T[] => (turn ? l.map((_, i) => ({ ...l[(i + turn) % l.length]!, letter: letterOf(i) })) : [...l]);

/** 벽마다의 방향 표시: 벽의 가운데에서 방 안으로 들어온 자리. 작은 방에서는 글자를 줄이고, 두 벽의 동그라미가 겹치면 벽 쪽으로 물린다 */
function signsOf(walls: readonly Wall[], rim: readonly Vec2[], deep: Vec2, frame: Frame, tall: number): SignSpec[] {
  const turn = (p: Vec2): Vec2 => turnBy(frame, p);
  /** 벽마다의 가운데와, 거기서 건너편까지 */
  const list = walls.map((w) => {
    const p = mid(w.from, w.to);
    const back = { x: -w.look.x, y: -w.look.y };
    const room = rim.reduce((m, a, k) => {
      const b = rim[(k + 1) % rim.length]!;
      const [s, t] = [sub(a, p), sub(b, p)].map((q) => ({ u: q.x * back.x + q.y * back.y, v: q.x * back.y - q.y * back.x })) as [{ u: number; v: number }, { u: number; v: number }];
      if (s.v > 0 === t.v > 0) return m;
      const u = s.u + ((t.u - s.u) * s.v) / (s.v - t.v);
      return u > 1 && u < m ? u : m;
    }, Infinity);
    return { w, p, back, room };
  });
  const h = Math.min(tall, 0.09 * list.reduce((m, x) => Math.min(m, x.room), Infinity));
  const d = list.map((x) => Math.min(5 * h, 0.27 * x.room));
  const at = (i: number): Vec2 => ({ x: list[i]!.p.x + list[i]!.back.x * d[i]!, y: list[i]!.p.y + list[i]!.back.y * d[i]! });
  for (let n = 0; n < 6; n++) list.forEach((_, i) => list.forEach((_q, k) => k > i && far(at(i), at(k)) < 2.4 * ROUND * h && [i, k].forEach((q) => (d[q] = Math.max(1.6 * ROUND * h, 0.85 * d[q]!)))));
  return list.map(({ w }, i) => ({ letter: letterOf(i), at: turn(sub(at(i), deep)), look: turn(w.look), h }));
}
/** 옛 자리에서 잰 방향 표시로 */
const shifted = (signs: readonly SignSpec[], now: Vec2, was: Vec2, k: number): SignSpec[] => signs.map((s) => ({ ...s, at: { x: s.at.x + (now.x - was.x) * k, y: s.at.y + (now.y - was.y) * k } }));
/** 이 브라우저에 간직한 값이 없으면 도면의 그림에 적힌 값. 방과 개구부마다의 높이는 모든 그림의 것을 모은다 */
function fromMarks(list: readonly Placed[]): ElevCfg {
  const all = list.flatMap((p) => p.m.cfg ?? []);
  const last = all.at(-1);
  return last ? { ...last, rooms: all.flatMap((c) => c.rooms), highs: all.flatMap((c) => c.highs), own: all.flatMap((c) => c.own) } : cfgOf({ ...FIRST });
}
const WORDS = ['걸레받이', '몰딩', '천장', '벽'];
const LAYERS: Record<Part, readonly [string, number]> = { wall: ['전개-벽', 7], edge: ['전개-모서리', 8], door: ['전개-문', 3], window: ['전개-창', 4], base: ['전개-걸레받이', 6], text: ['전개-글', 7], dim: ['전개-치수', 1] };

const sets = new WeakMap<DocState, Elevs>();
export function elevsOf(app: App, st: DocState): Elevs {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new Elevs(app, st)));
  if (s.late) s.load();
  return s;
}
/** 인쇄하기 전에: 넣은 전개도가 지금의 평면과 다른지. 그릴 때의 값이 도면에 적혀 있어 어느 도면에서나 견준다 */
export function lateElevs(app: App, st: DocState): LateThing[] {
  const s = elevsOf(app, st);
  const list = s.nexts();
  const [late, lost, asks] = [list.filter((x) => x.late).length, s.lost(list).length, s.asks().length];
  return [...(asks ? [{ text: uiFill('같은 꼴의 방이 둘 이상이라 어느 방인지 골라야 하는 전개도 {0}벌', String(asks)) }] : []), ...(late ? [{ text: uiFill('평면과 다른 전개도 {0}개', String(late)), fix: (ctx: CommandContext) => s.refit(ctx) }] : []), ...(lost ? [{ text: uiFill('그 방을 찾지 못하는 전개도 {0}개', String(lost)) }] : [])];
}
