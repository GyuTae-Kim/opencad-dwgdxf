/**
 * 점 번호와 좌표표(POINTSET — 803차)의 차례: 점을 모으고, 번호를 매기고, 도면에 번호와 표를 넣고, 도면을 고친 뒤 다시 맞추고, 파일로 주고받는다. 판과 화면의 그림은 pointset-ui.ts, 셈은 edit/points.
 * AutoCAD에는 좌표를 하나씩 읽는 ID와, 고른 객체의 자리를 표로 뽑는 데이터 추출이 있다. 번호를 달고 측량 좌표로 바꾸고 잰 좌표와 견주는 것은 찾지 못했다: 규칙은 모두 정한 것이다.
 *  - 점과 번호는 모형에 있고 도면이 간직한다: 번호는 여러 줄 문자이고 표지를 단다(edit/points/mark.ts). 번호의 글을 도면에서 고치면 그것이 그 점의 번호다
 *  - 지시선은 옛 지시선(LEADER)이다: 다중 지시선은 2004 형식까지의 파일에 적을 수 없어, 저장하면 선과 글로 나뉘고 표지를 잃는다. 문자를 주석으로 이어 두어 글을 옮기면 끝이 따라간다
 *  - 도면을 고치면 점마다 제 객체의 그 점이 어디로 갔는지 본다. 저절로 바꾸지 않고, 달라진 것을 말하고 누를 때 한 번에 맞춘다
 *  - 좌표를 적는 법은 파일마다 기억하고, 넣은 표에도 적어 둔다
 */
import { leaderVertices, pack3 } from '../core/flat3';
import type { Entity, Layer, LeaderEntity, MTextEntity, Vec3, XData } from '../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { applyOverrides } from '../edit/annot/override';
import { missingAppOps } from '../edit/editcmds2/appid';
import { type Col, type Matched, type Row, type Twist, columnsOf, matched, twistOf, twisted } from '../edit/points/files';
import { type Pt, drawn, fixed } from '../edit/points/frame';
import { POINT_APP, isPointMark, pointMark, readPointMark, readShotMark, shotMark, tableMark } from '../edit/points/mark';
import { ORDERS, type Order, namer, nextNumber, ordered, plainName, spacing } from '../edit/points/names';
import { type Box, boxOf, placeNumbers } from '../edit/points/place';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { sheetWord } from './drawntext';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { unlockedOnly, validLayerName } from './layers';
import { nameOrder } from './nameorder';
import { type How, type Label, type Lot, Near, type Pin, PointBook, endsOf, far, num, oneOf, pathOf, plainHow, readHow, slack, text, written } from './pointbook';
import { type Found, type GatherFrom, POINT_KINDS, type PointKind, gather } from './pointgather';
import { textsIn } from './roomtext';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { cellText } from './tablefit';
import { currentUcs, isWorld, ucsFrame, ucsOrigin } from './ucs';

export { BASES, type Base, type How, type Lot, type Pin, UNITS } from './pointbook';

const KEY = 'opencad.pointset.v1';

export interface PointCfg {
  prefix: string;
  start: number;
  digits: number;
  order: Order;
  kinds: PointKind[];
  inner: boolean;
  /** 한자리로 볼 거리(도면 단위) */
  same: number;
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
  /** 번호의 글자 높이(도면 단위). 0이면 도면의 글에서 */
  height: number;
  layer: string;
  cols: string;
  head: boolean;
  /** 잰 좌표의 허용 차(적는 단위) */
  limit: number;
}

export interface Gaps extends Matched {
  name: string;
  rows: Row[];
  bad: number[];
  /** 읽는 법을 바꾼 것과, 바꾸면 맞을 것 */
  twist: Twist;
  hint: Twist | null;
}

/** 잰 점을 놓는 도면층(804차) */
const SHOTS = '잰점';

export class PointSet extends PointBook {
  cfg: PointCfg;
  gaps: Gaps | null = null;

  constructor(
    readonly app: App,
    override readonly st: DocState,
  ) {
    super(st);
    const kept = (fileGet(KEY, st) ?? {}) as { how?: unknown; cfg?: Record<string, unknown> };
    const u = currentUcs(st);
    const mm = INSUNITS_NAMES[unitSettings(st.doc).insunits]?.mm;
    const first: How = { ...plainHow(st.doc), base: isWorld(u) ? 'world' : 'ucs', ucs: { x: u.ox, y: u.oy, z: ucsOrigin(st).z, turn: u.angle } };
    // 다른 컴퓨터에서 연 도면이면 표에 적어 둔 법을 따른다. 첫 귀와 도는 방향은 경계표마다 제 것이 적혀 있다
    const hows = this.tables().flatMap((t) => (t.how ? [t.how as Partial<How>] : []));
    this.how = readHow(kept.how ?? (hows.length ? { ...hows[0], turns: Object.assign({}, ...hows.map((h) => h.turns)) as How['turns'] } : null), first);
    const c = kept.cfg ?? {};
    this.cfg = {
      prefix: text(c.prefix, 'P'),
      start: num(c.start, 1, (n) => Number.isInteger(n) && n >= 0),
      digits: num(c.digits, 2, (n) => Number.isInteger(n) && n >= 1 && n <= 8),
      order: oneOf(c.order, ORDERS, 'rows'),
      kinds: Array.isArray(c.kinds) ? POINT_KINDS.filter((k) => (c.kinds as unknown[]).includes(k)) : [...POINT_KINDS],
      inner: c.inner === true,
      same: num(c.same, mm ? 1 / mm : 0.001, (n) => n > 0),
      mm: num(c.mm, super.told ?? 0, (n) => n > 0),
      height: num(c.height, 0, (n) => n > 0),
      layer: text(c.layer, '') || uiText('점번호'),
      cols: columnsOf(text(c.cols, ''))?.join('') ?? 'PNEZD',
      head: c.head !== false,
      limit: num(c.limit, 0.01, (n) => n > 0),
    };
    this.load();
  }

  protected override picker(): GatherFrom | null {
    return this.app.pickerFor(this.st, MODEL_SPACE);
  }
  protected override get same(): number {
    return this.cfg.same;
  }
  protected override get told(): number | null {
    return this.cfg.mm || null;
  }

  /** 도면이 바뀌었는지 */
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  set(to: { how?: Partial<How>; cfg?: Partial<PointCfg> }): void {
    Object.assign(this.how, to.how);
    Object.assign(this.cfg, to.cfg);
    this.save();
    this.refresh();
  }
  private save = (): void => void filePut(KEY, this.st, { how: this.how, cfg: this.cfg });
  /** 지금의 UCS를 적는 좌표로 */
  takeUcs(): void {
    const u = currentUcs(this.st);
    this.set({ how: { base: 'ucs', ucs: { x: u.ox, y: u.oy, z: ucsOrigin(this.st).z, turn: u.angle } } });
  }

  /** 도면을 다시 읽거나 번호를 고친 뒤: 고른 첫 귀는 번호가 바뀌어도 그 점이다 */
  private firstsKept(run: () => void): void {
    const first = new Map(this.lots.flatMap((l) => (this.how.turns[l.key] ? [[l.key, l.pins[0]!.id] as const] : [])));
    run();
    let changed = false;
    for (const [key, id] of first) {
      const [t, x] = [this.how.turns[key]!, this.pins.find((q) => q.id === id)];
      if (!x || (t.no === x.no && t.src === x.src)) continue;
      Object.assign(t, { no: x.no, src: x.src });
      changed = true;
    }
    if (changed) this.save();
  }
  override load(): void {
    this.firstsKept(() => super.load());
  }
  /** 목록에서 나온 것들: 번호의 차례와, 경계와, 잰 좌표와의 차 */
  protected override refresh(): void {
    super.refresh();
    if (this.gaps) this.gaps = this.compare(this.gaps);
  }
  /** 경계의 첫 귀와 도는 방향(804차) */
  turn(l: Lot, to: { first?: Pin; cw?: boolean }): void {
    const x = to.first ?? l.pins[0]!;
    this.set({ how: { turns: { ...this.how.turns, [l.key]: { no: x.no, src: x.src, cw: to.cw ?? l.cw } } } });
  }
  /** 이 경계의 번호들을 첫 귀부터 도는 차례로 다시 단다(804차). 쓰던 번호를 그대로 쓴다 */
  renumberLot(l: Lot): void {
    const names = l.pins.map((x) => x.no).sort(nameOrder);
    this.firstsKept(() => {
      // 차례를 고르지 않은 경계도 지금 보이는 첫 귀에서 시작한다
      this.how.turns[l.key] ??= { no: l.pins[0]!.no, src: l.pins[0]!.src, cw: l.cw };
      l.pins.forEach((x, i) => this.rename(x, { no: names[i]! }));
    });
    this.save();
    this.refresh();
  }

  // --- 점과 번호 ---------------------------------------------------------------------------

  /** 모형에서 고르는 도면층과 블록마다의 점의 수 */
  choices(): { layers: [string, number][]; blocks: [string, number][] } {
    const [layers, blocks] = [new Map<string, number>(), new Map<string, number>()];
    for (const f of this.everything()) {
      layers.set(f.layer, (layers.get(f.layer) ?? 0) + 1);
      if (f.kind === 'block') blocks.set(f.block, (blocks.get(f.block) ?? 0) + 1);
    }
    const sorted = (m: Map<string, number>): [string, number][] => [...m].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
    return { layers: sorted(layers), blocks: sorted(blocks) };
  }
  private everything(): Found[] {
    return this.found(this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []);
  }
  private found(tops: readonly Entity[]): Found[] {
    const picker = this.app.pickerFor(this.st, MODEL_SPACE);
    return picker ? gather(this.st, picker, tops, { kinds: new Set(this.cfg.kinds), inner: this.cfg.inner }, isPointMark) : [];
  }
  addFrom(tops: readonly string[]): { added: number; same: number } {
    return this.add(this.found(tops.flatMap((h) => ((e) => (e ? [e] : []))(this.st.doc.entityIndex.get(h)))));
  }
  addBy(what: 'layer' | 'block', name: string): { added: number; same: number } {
    return this.add(this.everything().filter((f) => (what === 'layer' ? f.layer === name : f.kind === 'block' && f.block === name)));
  }
  /** 찍은 점. on = 스냅이 알린 객체의 길. 그 객체의 점이면 객체를 따라간다 */
  addPoint(p: Pt, z: number, on?: readonly string[]): { added: number; same: number } {
    const own = on?.length ? this.ends(new Set([on[0]!])).find((f) => far(f, p) <= 10 * slack(p) && pathOf(f.src).split('/').at(-1) === on.at(-1)) : undefined;
    return this.add([own ?? { x: p.x, y: p.y, z, kind: 'node', src: '', layer: '', block: '', of: 1 }], 'pick');
  }

  private add(found: readonly Found[], order = this.cfg.order): { added: number; same: number } {
    const near = new Near<{ p: Vec3 }>(this.cfg.same, this.alive());
    const fresh = ordered(found, order, currentUcs(this.st).angle).map((i) => found[i]!).filter((f) => {
      const p = { x: f.x, y: f.y, z: f.z };
      if (near.find(p, this.how.z)) return false;
      near.add({ p });
      return true;
    });
    const next = this.names();
    for (const f of fresh) this.pins.push({ id: ++this.serial, no: next(), note: f.block, p: { x: f.x, y: f.y, z: f.z }, src: f.src, of: f.of, label: null, state: 'new', edited: false });
    this.refresh();
    return { added: fresh.length, same: found.length - fresh.length };
  }
  private names(): () => string {
    const { prefix, start, digits } = this.cfg;
    const used = this.pins.map((x) => x.no);
    return namer(prefix, nextNumber(prefix, used, start), digits, new Set(used.map(plainName)));
  }
  /** 앞글자가 지금 고른 것과 다른 번호가 있는지 */
  get mixed(): boolean {
    const own = this.alive().filter((x) => this.mine(x)).length;
    return own > 0 && own < this.alive().length;
  }
  private mine = (x: Pin): boolean => ((n, head) => n.startsWith(head) && /^\d+$/.test(n.slice(head.length)))(plainName(x.no), plainName(this.cfg.prefix));
  /** 번호를 지금 규칙으로 다시 매긴다. all이 아니면 지금 앞글자의 것만. 도면에는 「넣기」를 눌러야 바뀐다 */
  renumber(all = true): void {
    const { prefix, start, digits, order } = this.cfg;
    const list = this.alive().filter((x) => all || this.mine(x));
    const going = new Set(list);
    const next = namer(prefix, start, digits, new Set(this.alive().flatMap((x) => (going.has(x) ? [] : [plainName(x.no)]))));
    const sorted = ordered(list.map((x) => x.p), order, currentUcs(this.st).angle).map((i) => list[i]!);
    this.firstsKept(() => sorted.forEach((x) => this.rename(x, { no: next() })));
    this.refresh();
  }
  private rename(x: Pin, to: { no?: string; note?: string }): void {
    Object.assign(x, to);
    const m = this.labelOf(x);
    x.edited = !!m && (written(m) !== x.no || readPointMark(m)?.note !== x.note);
  }
  edit(x: Pin, to: { no?: string; note?: string }): void {
    this.firstsKept(() => this.rename(x, to));
    this.refresh();
  }
  /** 두 번 쓴 번호들 */
  twice(): string[] {
    const n = new Map<string, number>();
    for (const x of this.alive()) n.set(plainName(x.no), (n.get(plainName(x.no)) ?? 0) + 1);
    return [...new Set(this.alive().flatMap((x) => (n.get(plainName(x.no))! > 1 ? [x.no] : [])))];
  }
  /** 목록에서 뺀다. 도면에 넣은 번호는 지운다. 잠긴 도면층의 것은 남는다 */
  remove(list: readonly Pin[]): number {
    const going = new Set(list);
    const free = new Set(unlockedOnly(this.app, list.flatMap((x) => (x.label ? [x.label] : []))));
    const ops = this.erasing(free);
    if (ops.length) this.st.session.commit({ label: 'POINTSET', ops });
    this.pins = this.pins.filter((x) => !going.has(x) || (x.label && !free.has(x.label)));
    this.load();
    return list.length - this.pins.filter((x) => going.has(x)).length;
  }
  /** 번호와 그 지시선 */
  private erasing(labels: ReadonlySet<string>): EditOp[] {
    const gone = new Set([...labels].flatMap((h) => [h, ...((l) => (l ? [l.handle] : []))(this.leaders.get(h))]));
    const own = this.st.doc.blocks.get(MODEL_SPACE)!.entities;
    const ops: EditOp[] = [];
    if (gone.size) for (let index = own.length - 1; index >= 0; index--) if (gone.has(own[index]!.handle)) ops.push({ kind: 'remove', block: MODEL_SPACE, entity: own[index]!, index });
    return ops;
  }

  // --- 도면에 넣기 --------------------------------------------------------------------------

  /** 번호의 글자 높이: 고른 것, 이미 넣은 것, 도면의 글, 점들의 사이의 차례로 */
  get height(): number {
    if (this.cfg.height) return this.cfg.height;
    const put = this.pins.map((x) => this.labelOf(x)?.height ?? 0).find((v) => v > 0);
    if (put) return put;
    const said = middleTextHeight(this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []);
    if (said) return said;
    const b = boxOf(this.pins.length ? this.pins.map((x) => x.p) : [{ x: 0, y: 0 }]);
    // 이웃한 점 사이에 번호가 들 만큼
    const near = spacing(this.pins.map((x) => x.p)) / 6 || Infinity;
    return Math.min(Math.max(b.x1 - b.x0, b.y1 - b.y0) / 60, near) || (this.mm ? 250 / this.mm : 2.5);
  }

  /** 도면에 할 일: 새로 넣기 · 옮기거나 고치기 · 없어진 점의 번호 지우기 */
  get pending(): { fresh: number; moved: number; edited: number; gone: number } {
    const n = (f: (x: Pin) => boolean): number => this.pins.filter(f).length;
    return { fresh: n((x) => x.state === 'new'), moved: n((x) => x.state === 'moved'), edited: n((x) => x.edited && x.state !== 'moved' && x.state !== 'gone'), gone: n((x) => x.state === 'gone') };
  }
  /** 넣은 표 가운데 지금과 다른 것의 수 */
  async lateTables(): Promise<number> {
    const word = await this.words();
    return this.tables().filter(({ e, key }) => ((t) => !!t && tableDiffers(this.st.doc, placedTable(this.st.doc, e.handle), () => t))(this.texts(key, word))).length;
  }

  /** 번호를 넣고, 달라진 번호와 표를 맞춘다. 한 번에 되돌려진다. fixOnly면 새 번호는 넣지 않는다: 배치를 보고 있어도 된다 */
  async put(ctx: CommandContext, fixOnly = false): Promise<{ fresh: number; fixed: number; gone: number; tables: number; held: number }> {
    const { app, st } = this;
    const none = { fresh: 0, fixed: 0, gone: 0, tables: 0, held: 0 };
    const word = await this.words();
    if (app.active !== st || (!fixOnly && st.space !== MODEL_SPACE)) return none;
    if (this.late) this.load();
    const { doc, session } = st;
    const h = this.height;
    const cfg = { ...this.cfg };
    // 귀를 더해 차례만 밀린 번호는 표지만 새로 적는다
    const slid = (x: Pin): boolean => x.state === 'put' && !x.edited && ((m) => !!m && (m.src !== x.src || m.of !== x.of))(((e) => e && readPointMark(e))(this.labelOf(x)));
    const changing = this.pins.filter((x) => x.label && (x.state !== 'put' || x.edited || slid(x)));
    const free = new Set(unlockedOnly(app, changing.map((x) => x.label!)));
    const ops: EditOp[] = [...missingAppOps(doc, [POINT_APP], () => session.newHandle())];
    const out = { ...none, held: changing.filter((x) => !free.has(x.label!) && !slid(x)).length };
    // 없어진 점의 번호
    const gone = new Set(changing.filter((x) => x.state === 'gone' && free.has(x.label!)).map((x) => x.label!));
    for (const o of this.erasing(gone)) ops.push(o);
    out.gone = gone.size;
    // 옮긴 점과 고친 번호: 글과 점 사이의 거리는 사람이 옮긴 그대로 둔다
    const now = new Map<Pin, Label>();
    for (const x of changing) {
      const e = this.labelOf(x);
      if (x.state === 'gone' || !free.has(x.label!) || !e) continue;
      const leader = this.leaders.get(e.handle);
      const after = this.refit(e, leader, x);
      now.set(x, after);
      ops.push({ kind: 'modify', block: MODEL_SPACE, before: e, after: after.text });
      if (leader && after.leader !== leader) ops.push({ kind: 'modify', block: MODEL_SPACE, before: leader, after: after.leader! });
      if (!slid(x)) out.fixed++;
    }
    const fresh = fixOnly ? [] : this.pins.filter((x) => x.state === 'new');
    if (fresh.length) {
      const layer = validLayerName(cfg.layer) === null ? cfg.layer.trim() : uiText('점번호');
      const had = doc.layers.get(tableKey(layer));
      if (!had) ops.push({ kind: 'layer', key: tableKey(layer), before: null, after: { name: layer, handle: session.newHandle(), flags: 0, color: { aci: 1 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
      const labels = this.pins.flatMap((x): Label[] => ((e) => (e && !gone.has(e.handle) ? [now.get(x) ?? { text: e, leader: this.leaders.get(e.handle) }] : []))(this.labelOf(x)));
      const owner = doc.blocks.get(MODEL_SPACE)!.recordHandle;
      for (const { text: t, leader } of this.drawnLabels(fresh, h, labels, had?.name ?? layer)) {
        [t.handle, leader!.handle] = [session.newHandle(), session.newHandle()];
        t.reactors = [leader!.handle];
        leader!.annotation = t.handle;
        for (const entity of [leader!, t]) ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entity, ...(owner ? { owner } : {}) } });
      }
      out.fresh = fresh.length;
    }
    if (ops.some((o) => o.kind !== 'layer' && o.kind !== 'appId')) session.commit({ label: 'POINTSET', ops, group: ctx.group });
    // 넣은 점들은 도면에서 다시 읽는다
    this.pins = this.pins.filter((x) => (x.label ? !gone.has(x.label) : fixOnly));
    this.load();
    const fits = this.tables().flatMap(({ e, key }): EditOp[] => {
      const [t, own] = [placedTable(doc, e.handle), this.texts(key, word)];
      if (!t || !own) return [];
      // 표를 적은 법도 함께 적는다: 그 법으로 다시 셈해 도면과 견준다(latePoints)
      const mark = this.markOf(key);
      const marked = <T extends Entity>(x: T): T => ({ ...x, xdata: [...(x.xdata ?? []).filter((d) => d.app !== POINT_APP), mark] });
      if (!tableDiffers(doc, t, () => own)) return key === 'gaps' || JSON.stringify(e.xdata?.find((d) => d.app === POINT_APP)) === JSON.stringify(mark) || !unlockedOnly(app, [e.handle]).length ? [] : [{ kind: 'modify', block: t.space, before: t.e, after: marked(t.e) }];
      const made = refitOps(app, st, t, own);
      if (made.length) out.tables++;
      else out.held++;
      return made.map((o): EditOp => (o.kind === 'modify' && o.before === t.e ? { ...o, after: marked(o.after) } : o));
    });
    if (fits.length) session.commit({ label: 'POINTSET', ops: fits, group: ctx.group });
    this.gen = st.gen;
    return out;
  }

  /** 넣은 번호를 점의 새 자리와 새 글로. 지시선이 없으면 넣을 때의 자리에서 옮긴 만큼 */
  private refit(e: MTextEntity, leader: LeaderEntity | undefined, x: Pin): Label {
    const at = readPointMark(e)!.at;
    const tip = endsOf(leader)?.[0] ?? { x: at[0], y: at[1] };
    const by = { x: x.p.x - tip.x, y: x.p.y - tip.y };
    const go = (v: Vec3): Vec3 => ({ ...v, x: v.x + by.x, y: v.y + by.y });
    const xdata = [...(e.xdata ?? []).filter((d) => d.app !== POINT_APP), pointMark({ no: x.no, note: x.note, src: x.src, at: [x.p.x, x.p.y, x.p.z], of: x.of })];
    const t: MTextEntity = { ...e, insert: go(e.insert), ...(written(e) === x.no ? {} : { text: cellText(x.no) }), xdata };
    // 지시선의 끝은 점 그대로다
    return { text: t, leader: leader && (by.x || by.y) ? { ...leader, verts: pack3(leaderVertices(leader).map((v, i) => (i ? go(v) : { ...v, x: x.p.x, y: x.p.y }))) } : leader };
  }

  /** 새 번호들. 글은 지금 UCS의 가로를 따르고, 지시선의 크기는 치수 스타일이 아니라 글자 높이를 따른다 */
  private drawnLabels(pins: readonly Pin[], h: number, had: readonly Label[], layer: string, mark: (x: Pin) => XData = (x) => pointMark({ no: x.no, note: x.note, src: x.src, at: [x.p.x, x.p.y, x.p.z], of: x.of })): Label[] {
    const { app, st } = this;
    const { doc } = st;
    const { angle } = currentUcs(st);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const flat = (p: Pt): Pt => ({ x: p.x * c + p.y * s, y: p.y * c - p.x * s });
    const back = (p: Pt): Pt => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    const width = (t: string): number => {
      try {
        const l = app.text.layoutMText({ text: cellText(t), height: h, width: 0, attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1, style: doc.textStyles.get(tableKey(style)) });
        if (l.maxX > l.minX) return l.maxX - l.minX;
      } catch {
        /* 글꼴을 아직 받지 못했다 */
      }
      return [...t].reduce((n, ch) => n + (ch > '\u2000' ? 1 : 0.75), 0) * h;
    };
    const taken = had.flatMap(({ text: t, leader }) => {
      const p = flat(t.insert);
      const w = width(written(t));
      const right = ![3, 6, 9].includes(t.attachment);
      const ends = endsOf(leader)?.map(flat) as [Pt, Pt] | undefined;
      return [{ box: { x0: right ? p.x : p.x - w, x1: right ? p.x + w : p.x, y0: p.y - 0.75 * h, y1: p.y + 0.75 * h } }, ...(ends ? [{ box: boxOf(ends), seg: ends }] : [])];
    });
    const b = boxOf(pins.map((x) => x.p));
    const pad = 20 * h;
    const picker = app.pickerFor(st, MODEL_SPACE);
    const own = new Set(had.map((l) => l.text.handle));
    const texts = picker ? textsIn(doc, picker, { minX: b.x0 - pad, minY: b.y0 - pad, maxX: b.x1 + pad, maxY: b.y1 + pad }).filter((t) => !own.has(t.top)).map((t): Box => boxOf(t.corners.map(flat))) : [];
    const spots = placeNumbers(pins.map((x) => ({ p: flat(x.p), w: width(x.no) })), h, this.alive().map((x) => flat(x.p)), taken, texts);
    const gap = 0.25 * h;
    const { dir } = ucsFrame(st, { x: 0, y: 0 });
    const dimStyle = String(doc.header.get('$DIMSTYLE') ?? '') || 'Standard';
    return pins.map((x, i): Label => {
      const { land, right } = spots[i]!;
      const v = (p: Pt): Vec3 => ({ ...back(p), z: x.p.z });
      const [end, at] = [v(land), v({ x: land.x + (right ? gap : -gap), y: land.y })];
      const text: MTextEntity = { ...entityDefaults(), type: 'MTEXT', layer, insert: at, height: h, width: 0, attachment: right ? 4 : 6, drawingDirection: 1, text: cellText(x.no), style, rotation: angle, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5, xdata: [mark(x)] };
      const leader: LeaderEntity = { ...entityDefaults(), type: 'LEADER', layer, dimStyle, verts: pack3([{ ...x.p }, end]), arrowHead: true, pathType: 0, creation: 0, hooklineDirection: right ? 0 : 1, hookline: false, textHeight: h, textWidth: 0, horizontalDirection: dir, normal: { x: 0, y: 0, z: 1 }, annotationOffset: { x: at.x - end.x, y: at.y - end.y, z: 0 } };
      return { text, leader: applyOverrides(leader, { 40: 1, 41: 0.5 * h, 147: gap }) };
    });
  }

  // --- 표 --------------------------------------------------------------------------------

  /** 표에 적어 둘 법: 경계표면 그 경계의 차례만, 단위를 적지 않은 도면이면 그 단위까지. loose = 번호를 도면에 넣지 않은 점의 수 */
  private markOf(key: string): XData {
    const lot = key.slice(4);
    const t = key.startsWith('lot:') ? this.how.turns[lot] : undefined;
    const loose = this.pins.filter((x) => x.state === 'new').length;
    return tableMark(key, { ...this.how, turns: t ? { [lot]: t } : {}, ...(this.cfg.mm ? { mm: this.cfg.mm } : {}), ...(loose ? { loose } : {}) });
  }
  /** 표의 말. 도면 글꼴로 그릴 수 없으면 모두 영어로 */
  private words = (): Promise<(ko: string) => string> =>
    sheetWord(this.app, (w) => {
      ['좌표표', '표준좌표(WCS)', '사용자 좌표(UCS)', '기준점에 맞춘 좌표', '두 점에 맞춘 좌표', '번호', '설명', '경계', '변', '거리', '방위각', '방위', '반지름', '호의 길이', '넓이', '둘레', '닫힘의 차', '잰 좌표와의 차', '한계를 넘음'].forEach(w);
    });
  override texts(key: string, word: (ko: string) => string): string[][] | null {
    if (key !== 'gaps') return super.texts(key, word);
    return this.gaps?.pairs.length ? ((s) => [s[0]!.map((_, i) => (i ? '' : word('잰 좌표와의 차'))), ...s])(this.gapRows(word)) : null;
  }
  /** 자리를 물어 표를 넣는다. 배치를 보고 있으면 배치에 */
  async insertTable(ctx: CommandContext, key: string): Promise<boolean> {
    const word = await this.words();
    if (!this.texts(key, word)) return false;
    const handle = await placeTable(this.app, this.st, ctx, 'POINTSET', this.height, async (picked) => {
      if (picked && this.late) this.load();
      return this.app.active === this.st && !ctx.signal?.aborted ? this.texts(key, word) : null;
    }, { xdata: [this.markOf(key)] });
    this.gen = this.st.gen;
    return !!handle;
  }

  // --- 잰 좌표 ----------------------------------------------------------------------------

  /** 파일의 줄들을 번호로 짝지어 견준다 */
  take(name: string, rows: Row[], bad: number[]): Gaps {
    return (this.gaps = this.compare({ name, rows, bad, twist: { swap: false, k: 1 } }));
  }
  private compare({ name, rows, bad, twist }: Pick<Gaps, 'name' | 'rows' | 'bad' | 'twist'>): Gaps {
    const own = this.given();
    const read = twist.swap || twist.k !== 1 ? twisted(rows, twist) : rows;
    const m = matched(own, read);
    const over = (p: Matched['pairs'][number]): number => +this.over(p);
    // 한계를 넘은 것부터, 큰 것부터
    m.pairs.sort((a, b) => over(b) - over(a) || Math.max(b.dist, Math.abs(b.dz ?? 0)) - Math.max(a.dist, Math.abs(a.dz ?? 0)) || a.i - b.i);
    return { ...m, name, rows, bad, twist, hint: twist.swap || twist.k !== 1 ? null : twistOf(own, rows) };
  }
  /** 측량기에 준 좌표: 표에 적은 자릿수까지다. 잰 것은 이것과 견준다 */
  private given(): Row[] {
    const { places } = this.how;
    const cut = (v: number): number => Number(fixed(v, places));
    return this.rows().map((r) => ({ ...r, p: { x: cut(r.p.x), y: cut(r.p.y) }, z: r.z === null ? null : cut(r.z) }));
  }
  /**
   * 잰 점들을 도면에 점 객체로 넣는다(804차). 도면에 없는 번호의 점에는 번호도 단다: 있는 번호의 점은 곁에 그 번호가 있다. 같은 파일에서 앞서 넣은 것은 바꾼다. 한 번에 되돌려진다.
   * 높이를 재지 않은 점은 짝의 높이에 놓는다. 점 모양이 처음 값이고 다른 점 객체가 없으면 보이는 모양(X)으로 바꾼다
   */
  putShots(ctx: CommandContext): { put: number; was: number; held: number; faint: boolean } {
    const { app, st, gaps } = this;
    const f = this.frame;
    const none = { put: 0, was: 0, held: 0, faint: false };
    if (!gaps || !f || app.active !== st) return none;
    const { doc, session } = st;
    const own = this.alive();
    const model = doc.blocks.get(MODEL_SPACE)!;
    const file = gaps.name.slice(0, 80);
    const at = (r: Row, z: number): Vec3 => ({ ...drawn(f, r.p), z: r.z === null ? z : (r.z - f.rise) / f.k });
    const shots = [...gaps.pairs.map((p) => ({ no: p.got.no, p: at(p.got, own[p.i]!.p.z), strange: false })), ...gaps.strange.map((r) => ({ no: r.no, p: at(r, 0), strange: true }))];
    const old = model.entities.filter((e) => readShotMark(e)?.file === file);
    const free = new Set(unlockedOnly(app, old.map((e) => e.handle)));
    if (free.size < old.length) return { ...none, held: old.length - free.size };
    // 번호의 지시선에는 표지가 없다: 문자가 가리킨다
    const gone = new Set([...free, ...[...this.leaders].flatMap(([t, l]) => (free.has(t) ? [l.handle] : []))]);
    const name = uiText(SHOTS);
    const had = doc.layers.get(tableKey(name));
    const layer = had?.name ?? name;
    const ops: EditOp[] = [...missingAppOps(doc, [POINT_APP], () => session.newHandle())];
    if (!had) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci: 3 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
    for (let index = model.entities.length - 1; index >= 0; index--) if (gone.has(model.entities[index]!.handle)) ops.push({ kind: 'remove', block: MODEL_SPACE, entity: model.entities[index]!, index });
    const owner = model.recordHandle ? { owner: model.recordHandle } : {};
    const add = (entity: Entity): void => void ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entity, ...owner } });
    for (const s of shots) add({ ...entityDefaults(), type: 'POINT', handle: session.newHandle(), layer, position: s.p, angle: 0, xdata: [shotMark(file, s.no)] } as Entity);
    const strange = shots.filter((s) => s.strange).map((s): Pin => ({ id: 0, no: s.no, note: '', p: s.p, src: '', of: 1, label: null, state: 'new', edited: false }));
    const labels = this.pins.flatMap((x): Label[] => ((e) => (e ? [{ text: e, leader: this.leaders.get(e.handle) }] : []))(this.labelOf(x)));
    if (strange.length)
      for (const { text: t, leader } of this.drawnLabels(strange, this.height, labels, layer, (x) => shotMark(file, x.no))) {
        [t.handle, leader!.handle] = [session.newHandle(), session.newHandle()];
        t.reactors = [leader!.handle];
        leader!.annotation = t.handle;
        add(leader!);
        add(t);
      }
    const mode = Number(doc.header.get('$PDMODE') ?? 0);
    const others = [...doc.blocks.values()].some((b) => b.entities.some((e) => e.type === 'POINT' && !readShotMark(e)));
    const faint = mode === 0 || mode === 1;
    if (faint && !others) ops.push({ kind: 'header', name: '$PDMODE', before: doc.header.get('$PDMODE'), after: 3 });
    session.commit({ label: 'POINTSET', ops, group: ctx.group });
    this.load();
    return { put: shots.length, was: old.filter((e) => e.type === 'POINT').length, held: 0, faint: faint && others };
  }
  /** 읽는 법을 바꾼다. null이면 파일 그대로 */
  retwist(to: Twist | null): void {
    if (this.gaps) this.gaps = this.compare({ ...this.gaps, twist: to ?? { swap: false, k: 1 } });
  }
  /** 한계를 넘었는지. 적는 자릿수까지 같으면 넘지 않은 것이다 */
  over = ({ dist, dz }: { dist: number; dz: number | null }): boolean => Math.max(dist, Math.abs(dz ?? 0)) > this.cfg.limit * (1 + 1e-9) + 1e-9;
  gapRows(word: (ko: string) => string): string[][] {
    const { gaps, how, unit } = this;
    const u = unit ? ` (${unit})` : '';
    const own = this.rows();
    const [a, b] = this.axes;
    const z = !!gaps?.pairs.some((p) => p.dz !== null);
    return [
      [word('번호'), `d${a}${u}`, `d${b}${u}`, word('거리') + u, ...(z ? [`dZ${u}`] : []), word('한계를 넘음')],
      ...(gaps?.pairs ?? []).map((p) => [own[p.i]!.no, ...this.pair(p.d), fixed(p.dist, how.places), ...(z ? [p.dz === null ? '' : fixed(p.dz, how.places)] : []), this.over(p) ? 'X' : '']),
    ];
  }
  /** 파일로 낼 견줌: 두 좌표와 차, 짝이 없는 것까지 */
  gapSheet(word: (ko: string) => string): string[][] {
    const { gaps, unit } = this;
    if (!gaps) return [];
    const u = unit ? ` (${unit})` : '';
    const own = this.given();
    const [a, b] = this.axes;
    const read = twisted(gaps.rows, gaps.twist);
    const z = own.some((r) => r.z !== null) || read.some((r) => r.z !== null);
    const three = (r: Row | null): string[] => (r ? [...this.pair(r.p), ...(z ? [r.z === null ? '' : fixed(r.z, this.how.places)] : [])] : ['', '', ...(z ? [''] : [])]);
    const head = (s: string): string[] => [a, b, ...(z ? ['Z'] : [])].map((n) => `${s}${n}${u}`);
    return [
      [word('번호'), ...head(`${word('도면')} `), ...head(`${word('잰 값')} `), ...head('d'), word('거리') + u, word('한계를 넘음')],
      ...gaps.pairs.map((p) => [own[p.i]!.no, ...three(own[p.i]!), ...three(p.got), ...three({ no: '', p: p.d, z: p.dz, note: '' }), fixed(p.dist, this.how.places), this.over(p) ? 'X' : '']),
      ...gaps.missing.map((i) => [own[i]!.no, ...three(own[i]!), ...three(null), ...three(null), '', word('재지 않음')]),
      ...gaps.strange.map((r) => [r.no, ...three(null), ...three(r), ...three(null), '', word('도면에 없음')]),
    ];
  }
  /** 측량기나 엑셀에 낼 열 */
  get columns(): Col[] {
    return columnsOf(this.cfg.cols)!.filter((c) => c !== 'Z' || this.how.z);
  }
}

/** 도면마다 하나. 판을 닫아도 넣지 않은 점이 남는다 */
const sets = new WeakMap<DocState, PointSet>();
export function pointsOf(app: App, st: DocState): PointSet {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new PointSet(app, st)));
  else if (s.late) s.load();
  return s;
}
