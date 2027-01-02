/**
 * 층을 쌓아 한 건물로 내기(IFCEXPORT — 835차): 층마다 도면(이 도면이나 열린 다른 도면)과 읽을 네모와 이름 · 바닥의 높이 · 맞출 점을 두고, 층마다 읽은 것(bim.ts)을 낮은 층부터 모아 IFC 하나로 낸다. 층끼리 견주는 셈은 edit/bim/stack.ts
 *  - 첫 층은 연 도면의 것이다. 층이 하나면 834차와 꼭 같은 글이 나온다
 *  - 층의 이름 · 바닥의 높이 · 맞출 점은 짐작하지 않는다. 비었거나 이름과 높이가 겹치면 내지 않고 무엇이 비었는지 말한다. 도면의 원점으로 맞추는 것도 사람이 고른다
 *  - 층고와 벽 높이와 바닥판이 맞지 않는 데, 위층의 벽이 아래층의 것 위에 서지 않는 데, 통심이 어긋난 데는 말하기만 한다
 *  - 다른 도면은 이름으로 기억한다. 닫혀 있으면 그 층을 빼고 내지 않고 열라고 한다
 */
import { MODEL_SPACE, type Vec2 } from '../core/model';
import { type Between, type NamedAxis, axesApart, betweenOf } from '../edit/bim/stack';
import { axesOf } from '../edit/plandim/axes';
import type { BimModel } from '../edit/bim/model';
import type { App } from './app';
import { type BimCfg, BimSet, KEY, type WallPlan, cfgOf } from './bim';
import type { DocState } from './docstate';
import { fileGet, filePut } from './filekeep';

/** 층 하나: doc = 도면의 이름(빈 글이면 연 도면) */
export interface Floor {
  doc: string;
  cfg: BimCfg;
  /** 읽은 것. 도면이 닫혀 있으면 null */
  set: BimSet | null;
}
/** 층을 쌓는 데에 모자란 것 */
export type Short = 'closed' | 'name' | 'same' | 'z' | 'level' | 'base';
/** 어느 층과 어느 층 사이의 것. 층은 floors의 차례다 */
export interface Joint extends Omit<Between, 'low' | 'high'> {
  low: number;
  high: number;
  axes: ReturnType<typeof axesApart>;
  /** 두 평면의 벽이 놓인 방향이 벌어진 각(도) */
  turn: number;
}

export class House {
  floors: Floor[];
  now = 0;
  joints: Joint[] = [];

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st) as { floors?: unknown } | undefined;
    const keep = (): void => this.keep();
    const first = new BimSet(app, st, kept ? cfgOf(kept) : null, keep);
    const more = Array.isArray(kept?.floors) ? kept.floors.flatMap((f: unknown): Floor[] => ((x) => (x && typeof x.doc === 'string' ? [{ doc: x.doc, cfg: cfgOf(x.cfg), set: null }] : []))(f as { doc?: unknown; cfg?: unknown } | null)) : [];
    this.floors = [{ doc: '', cfg: first.cfg, set: first }, ...more];
  }
  private keep(): void {
    const [first, ...more] = this.floors;
    filePut(KEY, this.st, { ...first!.cfg, ...(more.length ? { floors: more.map(({ doc, cfg }) => ({ doc, cfg })) } : {}) });
  }
  get first(): BimSet {
    return this.floors[0]!.set!;
  }
  /** 지금 보는 층. 도면이 닫혀 있으면 null */
  get set(): BimSet | null {
    return this.floors[this.now]?.set ?? null;
  }
  get many(): boolean {
    return this.floors.length > 1;
  }
  /** 그 층의 도면 */
  docOf(f: Floor): DocState | null {
    return f.doc ? (this.app.docs.find((d) => d !== this.st && d.saveName === f.doc) ?? null) : this.st;
  }
  /** 층을 더한다: 높이의 칸은 본뜬 층의 것에서 시작하고, 이름 · 바닥의 높이 · 층고 · 바닥판의 두께는 비워 둔다. 같은 도면이면 같은 평면과 같은 맞출 점이다 */
  add(st: DocState): number {
    const was = this.floors[this.now] ?? this.floors[0]!;
    const same = this.docOf(was) === st;
    const copy = JSON.parse(JSON.stringify(was.cfg)) as BimCfg;
    const blank = { name: '', z: null, storey: null, slab: null };
    const plan = same ? copy.plan : { ...copy.plan, walls: null, own: [], area: null, mm: 0, given: [], rooms: [], highs: [] };
    const cfg = cfgOf(same ? { ...copy, ...blank } : { ...copy, ...blank, plan, base: null, origin: false, rim: '', holes: [], cuts: [] });
    this.floors.push({ doc: st === this.st ? '' : st.saveName, cfg, set: null });
    this.now = this.floors.length - 1;
    this.keep();
    return this.now;
  }
  /** 그 도면의 층을 본다. 지금 층이 그 도면의 것이면 그대로 둔다. 그 도면의 층이 없으면 거짓 */
  follow(st: DocState): boolean {
    if (this.docOf(this.floors[this.now]!) === st) return true;
    const i = this.floors.findIndex((f) => this.docOf(f) === st);
    if (i >= 0) this.now = i;
    return i >= 0;
  }
  /** 층을 뺀다. 첫 층은 연 도면의 것이라 남는다 */
  drop(i: number): void {
    if (i < 1 || i >= this.floors.length) return;
    this.floors.splice(i, 1);
    this.now = Math.min(this.now, this.floors.length - 1);
    this.keep();
  }
  /** 바뀐 도면이 있거나 읽지 않은 층이 있다 */
  get late(): boolean {
    return this.floors.some((f) => ((d) => (d ? !f.set || f.set.st !== d || f.set.late : !!f.set))(this.docOf(f)));
  }
  /** 층마다의 도면을 읽는다. 다른 도면의 모형은 먼저 그려 두어야 한다 */
  async gather(): Promise<void> {
    for (const f of this.floors) {
      const d = this.docOf(f);
      if (d) await this.app.ensureScene(d, MODEL_SPACE);
    }
    this.load();
  }
  load(): void {
    const seen: WallPlan[] = [];
    for (const f of this.floors) {
      const d = this.docOf(f);
      if (!d) f.set = null;
      else if (!f.set || f.set.st !== d) f.set = new BimSet(this.app, d, f.cfg, () => this.keep());
      if (f.set?.late) f.set.load(seen);
      if (f.set) f.cfg = f.set.cfg;
    }
    this.join();
  }
  /** 낮은 층부터의 차례(floors의 번호). 높이를 모르는 층은 뺀다 */
  get order(): number[] {
    return this.floors.flatMap((f, i) => (f.set && f.cfg.z !== null ? [i] : [])).sort((a, b) => this.floors[a]!.cfg.z! - this.floors[b]!.cfg.z! || a - b);
  }
  /** 층을 쌓아 견준다. 층의 높이가 바뀌면 바닥을 뚫을 데도 다시 본다 */
  join(): void {
    const known = this.floors.every((f) => f.cfg.z !== null);
    const order = this.order;
    this.floors.forEach((f, i) => {
      const below = !this.many || !known ? null : order[0] !== i;
      if (f.set && f.set.below !== below) f.set.lay(below);
    });
    const list = order.flatMap((i) => ((m) => (m ? [{ i, t: m.storeys[0]!, set: this.floors[i]!.set! }] : []))(this.floors[i]!.set!.model));
    const named = list.map(({ set }) => this.axesIn(set));
    const placed = ({ i }: { i: number }): boolean => ((c) => c.base !== null || c.origin)(this.floors[i]!.cfg);
    this.joints = betweenOf(list.map((x) => x.t)).flatMap((b): Joint[] => {
      const [p, q] = [list[b.low]!, list[b.high]!];
      // 맞출 점을 모르거나 바닥의 높이가 같은 층은 견주지 않는다: 모자란 것으로 이미 말한다
      if (!placed(p) || !placed(q) || b.rise < 1) return [];
      const deg = (s: BimSet): number | null => ((f) => (f ? (f.angle * 180) / Math.PI : null))(s.plan.walls?.read?.frame);
      const [a, c] = [deg(p.set), deg(q.set)];
      const turn = a === null || c === null ? 0 : ((d) => d - 90 * Math.round(d / 90))(c - a);
      return [{ ...b, low: p.i, high: q.i, axes: axesApart(named[b.low]!, named[b.high]!), turn: Math.abs(turn) > 0.05 ? turn : 0 }];
    });
  }
  private axesIn(s: BimSet): NamedAxis[] {
    const ink = s.plan.walls?.ink;
    return ink ? axesOf(ink).filter((x) => x.name).map((x) => ({ name: x.name.normalize('NFKC').trim().toUpperCase(), a: s.toModel(x.a), b: s.toModel(x.b) })) : [];
  }
  /** 층마다 모자란 것. 층이 하나면 없다(그때는 바닥의 높이만 본다) */
  shorts(): { i: number; why: Short }[] {
    if (!this.many) return [];
    const key = (s: string): string => s.trim().normalize('NFKC');
    return this.floors.flatMap((f, i) => {
      const twin = (by: (x: Floor) => boolean): boolean => this.floors.some((x, k) => k !== i && by(x));
      const out: Short[] = [];
      if (!f.set) out.push('closed');
      if (!key(f.cfg.name)) out.push('name');
      else if (twin((x) => key(x.cfg.name) === key(f.cfg.name))) out.push('same');
      if (f.cfg.z === null) out.push('z');
      else if (twin((x) => x.cfg.z !== null && Math.abs(x.cfg.z - f.cfg.z!) < 1)) out.push('level');
      if (f.cfg.base === null && !f.cfg.origin) out.push('base');
      return out.map((why) => ({ i, why }));
    });
  }
  get ready(): boolean {
    return this.many ? !this.shorts().length && this.floors.every((f) => f.set!.lines.length > 0) : this.first.ready;
  }
  /** 층마다 만들지 못한 것이 있는지: 다른 층에서도 눈에 띄게 */
  lacksAt(i: number): number {
    const s = this.floors[i]!.set;
    return s ? s.lacks.size + (s.noSlab || s.cfg.slab === null ? 1 : 0) + s.unsure.length : 0;
  }
  /** 낮은 층부터 모은 것 */
  get model(): BimModel | null {
    const first = this.first.model;
    if (!this.many || !first) return first;
    return { ...first, storeys: this.order.flatMap((i) => this.floors[i]!.set!.model?.storeys ?? []) };
  }
  make(now = new Date()): { text: string } | { faults: string[] } {
    if (!this.many) return this.first.make(now);
    const { model } = this;
    return model && this.ready ? this.first.write(model, this.order.flatMap((i) => this.floors[i]!.set!.told), now) : { faults: [] };
  }
  /** 층의 좌표(mm)에서 그 층의 도면으로 */
  spot = (i: number, p: Vec2): Vec2 => this.floors[i]!.set!.fromModel(p);
}

const houses = new WeakMap<DocState, House>();
export function houseOf(app: App, st: DocState): House {
  let h = houses.get(st);
  if (!h) houses.set(st, (h = new House(app, st)));
  if (h.first.late) h.load();
  return h;
}
/** 그 도면의 첫 층 */
export const bimOf = (app: App, st: DocState): BimSet => houseOf(app, st).first;
