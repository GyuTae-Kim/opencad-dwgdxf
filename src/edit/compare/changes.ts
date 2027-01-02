/**
 * 도면 비교의 바뀐 것 목록(785차): COMPARE가 「앞 도면에서만」 「뒤 도면에서만」으로 남긴 객체들을 짝지어, 옮겨짐 · 돌아감 · 글이 바뀜처럼 말한다. 화면과 앱을 모른다.
 * AutoCAD의 도면 비교에는 이런 목록이 없어 규칙은 모두 정한 것이다.
 *
 * 틀린 짝을 말하는 것이 가장 나쁘다. 그래서 정할 수 없으면 짝짓지 않고 「지워짐」과 「새로 생김」으로 둔다. COMPARE가 남긴 객체는 꼭 한 줄에 한 번씩 든다.
 *  1. 핸들과 종류가 같고 무엇이든 남은 것이 있으면(글 · 자리 · 크기 · 함께 지나는 점) 짝이다. 핸들을 믿을 수 있는지는 lineage.ts가 가린다
 *  2. 남은 것은 꼴로 찾는다. 두 도면에 하나씩만 있는 꼴이면 짝이고, 똑같은 것이 여럿이면 **다른 짝이 말해 준 옮김**이 그 자리로 데려갈 때만 짝이다.
 *     선이나 원처럼 흔한 꼴은 하나씩뿐이어도 가까이 있거나 다른 꼴이 같은 만큼 옮겨졌을 때만 짝짓는다
 *  3. 자리가 그대로인데 글이나 유형만 다른 것, 한쪽 끝이 그대로인 것은 서로에게 하나뿐일 때 짝이다
 *  4. 글도 자리도 달라진 문자는 가까운 데(글자 높이의 20배)의 비슷한 글이 서로에게 하나뿐일 때 짝이다(795차 — wording.ts). 짧은 글과, 수만 다른 글이 또 있는 것
 *     (방 번호)은 바로 곁(3배)만 본다
 *
 * 일의 양: 남은 객체의 수에 비례한다. 꼴을 견주는 짝은 격자에서 찾고, 바뀌지 않은 객체는 정할 꼴과 종류 · 이름이 같은 것만 본다.
 */
import type { CadDocument, Entity, Vec2 } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import type { Affine } from '../geom/math';
import { type Lineage, lineageOf } from './lineage';
import { DrawingComparer, hiddenLayers, spaceEntities } from './match';
import { type ChangeKind, type Detail, type Frame, type Link, type Motion, Relater, Spots, at, family, frameOf, isShift, isStill, rawText, sharedPoints, signed, tidy } from './relate';
import { type CompareOptions, type Signature, isCompared, nearSignature, plainBlockName } from './signature';
import { alike, maskOf, numbersIn } from './wording';

export interface Change {
  /** 갈래들. 첫째가 대표 */
  kinds: ChangeKind[];
  details: Detail[];
  before: Entity | null;
  after: Entity | null;
  /** 옮겨졌으면 옮긴 법 */
  motion: Motion | null;
  /** 같은 옮김을 한 것끼리의 번호(혼자면 −1) */
  bunch: number;
}

export interface ChangeInput {
  before: CadDocument;
  after: CadDocument;
  onlyBefore: readonly string[];
  onlyAfter: readonly string[];
  /** 차이 없는 쌍 가운데 핸들이 다른 것 [앞, 뒤] */
  renamed: readonly (readonly [string, string])[];
  options: CompareOptions;
  space?: string;
  /** 한참 셈할 때마다 부른다(화면을 그릴 틈). 던지면 그만둔다 */
  rest?: () => Promise<unknown>;
}

interface Item {
  e: Entity;
  f: Frame;
  mate: Pair | null;
}
interface Pair {
  b: Item;
  a: Item;
  link: Link;
}

/** 꼴마다 두 도면의 남은 것 */
interface Group {
  bs: Item[];
  as: Item[];
  /** 바뀌지 않았거나 이미 짝이 있는 것 가운데 같은 꼴인 것들의 자리 */
  same?: Spots<number>;
}
type Sorted = Map<number, Group>;

/** 대표 갈래를 고르는 차례 */
const RANK: readonly ChangeKind[] = ['text', 'dim', 'attr', 'block', 'shape', 'turn', 'move', 'prop'];
/** 흔한 꼴: 하나씩뿐이어도 우연히 같을 수 있다 */
const PLAIN = new Set<Entity['type']>(['LINE', 'POINT', 'CIRCLE', 'ARC', 'ELLIPSE', 'XLINE', 'RAY', 'SOLID', 'TRACE', '3DFACE', 'WIPEOUT', 'HATCH', 'DIMENSION']);
/** 이만큼까지의 글자는 하나씩뿐이어도 우연히 같을 수 있고, 글자 높이의 이 배 안에서 옮긴 것(방 안에서 비킨 이름)만 짝으로 본다 */
const SHORT = 4;
const LABEL = 20;
/** 짧은 글과 번호가 비킨 만큼: 글자 높이의 배 */
const BESIDE = 3;
/** 글이 자리를 말해 주지 않는 종류 */
const WRITTEN = new Set<Entity['type']>(['TEXT', 'MTEXT', 'ATTDEF', 'TOLERANCE', 'MULTILEADER']);
/** 견줄 옮김의 수: 많이 말한 것부터 */
const VOTES = 48;
/** 한 점에 이보다 많이 모였으면 그 점은 어느 것이 짝인지 말해 주지 않는다. 모인 수의 제곱으로 느는 일도 막는다 */
const CROWD = 64;

export async function listChanges(input: ChangeInput): Promise<Change[]> {
  const items = async (doc: CadDocument, handles: readonly string[]): Promise<Item[]> => {
    const out: Item[] = [];
    for (const h of handles) {
      const e = doc.entityIndex.get(h);
      if (e) out.push({ e, f: frameOf(e, doc), mate: null });
      await input.rest?.();
    }
    return out;
  };
  const f = new Finder(input, await items(input.before, input.onlyBefore), await items(input.after, input.onlyAfter));
  await f.byHandle();
  await f.byShape();
  await f.inPlace();
  await f.reworded();
  return f.finish();
}

class Finder {
  private readonly rel: Relater;
  private readonly shapes: DrawingComparer;
  private readonly tol: number;
  private readonly rest: () => Promise<unknown>;
  private readonly opt: CompareOptions;
  private pairs: Pair[] = [];
  /** 짝들이 말해 준 옮김 */
  private moves: Moves;
  /** 두 도면에 다 있는 번호라 다른 번호의 객체와 짝지을 수 없는 것들 */
  private held: (handle: string) => boolean = () => false;

  constructor(
    private readonly q: ChangeInput,
    private readonly listB: Item[],
    private readonly listA: Item[],
  ) {
    this.opt = { ...q.options, hiddenLayer: q.options.hiddenLayer ?? hiddenLayers(q.after, q.before) };
    const plain = { ...this.opt, props: 0 };
    this.shapes = new DrawingComparer(q.before, q.after, plain);
    const full = this.opt.props ? new DrawingComparer(q.before, q.after, this.opt) : this.shapes;
    const size = Math.max(reach(listB), reach(listA));
    // 두 도면의 좌표가 저마다 반올림되어 있고, 옮긴 만큼도 두 좌표의 차다
    this.tol = 4 * this.shapes.tol + 64 * Number.EPSILON * size;
    this.rel = new Relater(q.before, q.after, this.shapes, full, this.tol);
    this.rest = q.rest ?? (() => Promise.resolve());
    this.moves = new Moves(this.tol, size);
  }

  private join(b: Item, a: Item, link: Link): void {
    if (b.mate || a.mate) return;
    const p = { b, a, link };
    b.mate = a.mate = p;
    this.pairs.push(p);
  }

  /** 꼴이 같아 짓는 짝. 이름 없는 블록은 폭만 다른 문처럼 꼴의 열쇠가 같아도 내용이 다를 수 있다 */
  private match(b: Item, a: Item, link = this.link(b, a)): void {
    if (b.e.type === 'INSERT' && a.e.type === 'INSERT' && b.e.block.startsWith('*') && !this.shapes.blockEqual(tableKey(b.e.block), tableKey(a.e.block))) return;
    this.join(b, a, link);
  }

  private split(drop: ReadonlySet<Pair>): void {
    if (!drop.size) return;
    for (const p of drop) p.b.mate = p.a.mate = null;
    this.pairs = this.pairs.filter((p) => !drop.has(p));
    // 푼 짝이 말한 옮김은 믿지 않는다
    this.moves = new Moves(this.tol, this.moves.size);
    for (const p of this.pairs) if (!isStill(p.link.t, this.tol)) this.moves.vote(p.link.t, p.b.e.handle, true);
  }

  private left(l: Item[]): Item[] {
    return l.filter((x) => !x.mate && !this.held(x.e.handle));
  }

  // --- 1. 핸들 -------------------------------------------------------------------

  async byHandle(): Promise<void> {
    const { before, after, renamed, space = MODEL_SPACE } = this.q;
    const known = (doc: CadDocument): Entity[] => spaceEntities(doc, space).filter((e) => e.type !== 'VIEWPORT' && isCompared(e, this.opt));
    const listB = known(before);
    await this.rest();
    const listA = known(after);
    await this.rest();
    const ask = { before, after, listB, listA, onlyB: new Set(this.q.onlyBefore), onlyA: new Set(this.q.onlyAfter), renamed };
    await this.rest();
    const byName = new Map(this.listB.map((b) => [b.e.handle, b]));
    await this.rest();
    let line = lineageOf(ask);
    await this.rest();
    if (this.listA.some((a) => byName.has(a.e.handle) && line.trusts(a.e.handle) && !line.firm(a.e.handle))) {
      // 통째로 옮긴 도면처럼 바뀌지 않은 것이 없거나 끝자리뿐이면, 하나씩뿐인 꼴의 짝에게 번호가 그대로인지 묻는다
      const known = await this.landmarks();
      const [onlyB, onlyA] = [new Set(ask.onlyB), new Set(ask.onlyA)];
      for (const [b, a] of known) {
        onlyB.delete(b);
        onlyA.delete(a);
      }
      await this.rest();
      line = lineageOf({ ...ask, onlyB, onlyA, renamed: [...renamed, ...known.filter(([b, a]) => b !== a)] });
      await this.rest();
    }
    const sure: Pair[] = [];
    const maybe = new Set<Pair>();
    // 함께 커지거나 작아진 묶음: 크기까지 넣은 옮김이 둘에게 똑같으면 우연이 아니다
    const grown = new Moves(this.tol, this.moves.size);
    const rest: { p: Pair; t: Motion }[] = [];
    let odd = 0;
    for (const a of this.listA) {
      const b = byName.get(a.e.handle);
      if (!b || !line.trusts(a.e.handle)) continue;
      const link = family(b.e) === family(a.e) ? this.rel.relate(b.e, b.f, a.e, a.f) : null;
      const how = link ? this.keeps(b, a, link, line.proven || line.firm(a.e.handle)) : 'no';
      const p = link && { b, a, link };
      const t = p && (p.link.fit === 'whole' && !isShift(p.link.t) ? p.link.t : p.link.fit === 'whole' ? null : this.rel.grown(b.e, b.f, a.e, a.f));
      if (t) grown.vote(t, b.e.handle, false);
      if (how === 'no') odd++;
      else if (how === 'yes') sure.push(p!);
      else maybe.add(p!);
      if (p && t && how !== 'yes') rest.push({ p, t });
      await this.rest();
    }
    for (const { p, t } of rest) {
      if (grown.tally(t) < 2 || this.rel.fitAt(p.b.e, p.a.e, t, false) !== 'whole') continue;
      sure.push({ ...p, link: { t, fit: 'whole' } });
      if (!maybe.delete(p)) odd--;
    }
    // 같은 번호의 절반 넘게가 아무 상관이 없으면 번호를 우연히 함께 쓰는 두 도면이다
    if (odd > sure.length + maybe.size) return;
    for (const p of sure) {
      if (!isStill(p.link.t, this.tol)) this.moves.vote(p.link.t, p.b.e.handle, true);
      await this.rest();
    }
    // 글도 자리도 달라진 것은, 다른 것들이 함께 옮겨진 만큼 옮겨졌을 때만 같은 것으로 본다
    for (const p of maybe) if (this.moves.strong(p.link.t)) sure.push(p);
    for (const p of sure) this.join(p.b, p.a, p.link);
    await this.rest();
    // 번호가 밀린 자리가 드러났으면, 번호가 두 도면에 다 있다는 것도 아무것도 말해 주지 않는다
    if (!(await this.weed(line))) this.held = (h) => line.trusts(h) && line.firm(h) && before.entityIndex.has(h) && after.entityIndex.has(h);
  }

  /** 핸들을 보지 않고도 뚜렷한 짝들의 핸들 */
  private async landmarks(): Promise<[string, string][]> {
    const kinds = new Kinds(this.tol);
    const by = await this.sort(kinds, true);
    const others = await this.others(kinds, by, true);
    const lone: { b: Item; a: Item; t: Motion }[] = [];
    const votes = new Moves(this.tol, this.moves.size);
    for (const [id, { bs, as }] of by) {
      if (bs.length !== 1 || as.length !== 1 || others.has(id)) continue;
      const [b, a] = [bs[0]!, as[0]!];
      const { t, fit } = this.link(b, a);
      if (fit !== 'whole') continue;
      lone.push({ b, a, t });
      votes.vote(t, b.e.handle, this.telling(b, t));
      await this.rest();
    }
    return lone.flatMap(({ b, a, t }) => (votes.strong(t) || votes.tally(t) > 1 ? [[b.e.handle, a.e.handle] as [string, string]] : []));
  }

  /** 같은 핸들의 두 객체에 남은 것이 있는지. maybe = 다른 증거가 있어야 한다 */
  private keeps(b: Item, a: Item, { t, fit }: Link, firm: boolean): 'yes' | 'maybe' | 'no' {
    const [x, y] = [b.e, a.e];
    const gap = Math.hypot(t.dx, t.dy);
    const still = gap <= this.tol;
    const text = WRITTEN.has(x.type);
    if (fit === 'whole') return t.scale === 1 || still || sharedPoints(b.f, a.f, this.tol) > 0 || b.f.verts.length > 4 ? 'yes' : 'no';
    if (x.type === 'INSERT' && y.type === 'INSERT') return tableKey(x.block) === tableKey(y.block) || still ? 'yes' : fit ? 'maybe' : 'no';
    if (text && rawText(x) === rawText(y)) return 'yes';
    if (text) return gap <= 2 * heightOf(y) || (firm && alike(rawText(x) ?? '', rawText(y) ?? '')) ? 'yes' : fit ? 'maybe' : 'no';
    if (x.type === 'CIRCLE') return still ? 'yes' : 'no';
    if (fit) return 'yes';
    if (x.type === 'LINE') return overlaps(b.f, a.f, this.tol) || sharedPoints(b.f, a.f, this.tol) > 0 ? 'yes' : 'no';
    return still || sharedPoints(b.f, a.f, this.tol) > 0 || common(b.f, a.f) > 0.5 ? 'yes' : 'no';
  }

  /**
   * 번호가 밀리지 않았다는 증거가 없는 자리에서, 똑같은 것이 여럿이면 핸들이 이웃을 가리킬 수 있다. 모두 한 번에 같은 만큼 옮겨진 것으로 볼 수 있으면 그쪽이 맞고,
   * 수가 다르면 어느 것이 빠졌는지 알 수 없다. 앞뒤의 번호가 그대로여도 하나가 끼고 하나가 빠지면 그 사이는 밀린다: 다른 것들이 함께 옮겨진 만큼으로도 똑같은 것에 닿으면
   * 그쪽을 먼저 본다. 그런 짝은 풀고 꼴로 다시 찾는다. 푼 것이 있으면 true
   */
  private async weed(line: Lineage): Promise<boolean> {
    if (line.proven) return false;
    const loose = new Set(this.pairs.filter((p) => !isStill(p.link.t, this.tol) && p.link.fit === 'whole'));
    if (!loose.size) return false;
    const main = this.moves.list(() => true).filter((v) => v.n > 2).slice(0, 8);
    const names = new Set([...loose].map((p) => nameOf(p.b.e)));
    const kinds = new Kinds(this.tol);
    const [ofB, ofA] = [new Map<number, Item[]>(), new Map<number, Item[]>()];
    for (const [side, l, m] of [[0, this.listB, ofB], [1, this.listA, ofA]] as const)
      for (const x of l) {
        if (!names.has(nameOf(x.e))) continue;
        const id = this.kindOf(kinds, side, x, true);
        const g = m.get(id);
        if (g) g.push(x);
        else m.set(id, [x]);
        await this.rest();
      }
    const drop = new Set<Pair>();
    for (const [id, bs] of ofB) {
      const as = ofA.get(id) ?? [];
      if (id < 0 || (bs.length < 2 && as.length < 2)) continue;
      const held = bs.flatMap((b) => (b.mate && loose.has(b.mate) ? [b.mate] : []));
      if (!held.length) continue;
      if (main.length) {
        const spots = this.spots(as);
        await this.rest();
        const far = (p: Pair, t: Motion): boolean => Math.hypot(at(t, p.b.f.at).x - p.a.f.at.x, at(t, p.b.f.at).y - p.a.f.at.y) > this.moves.slack;
        const wrong = new Set<number>();
        for (const p of held) {
          if (main.some((v) => v.n > this.moves.tally(p.link.t) && far(p, v.t) && spots.near('', at(v.t, p.b.f.at)).length > 0)) wrong.add(this.moves.find(p.link.t));
          await this.rest();
        }
        // 밀린 줄의 끝에 있는 것은 저만 보아서는 드러나지 않는다
        for (const p of held) if (wrong.has(this.moves.find(p.link.t))) drop.add(p);
      }
      const own = held.filter((p) => !line.firm(p.a.e.handle));
      if (!own.length) continue;
      const votes = new Moves(this.tol, this.moves.size);
      for (const p of held) {
        votes.vote(p.link.t, p.b.e.handle, false);
        await this.rest();
      }
      if (votes.tally(own[0]!.link.t) === Math.min(bs.length, as.length)) continue;
      // 모두 한 번에 옮겨진 것으로 볼 수 있으면 그만큼 옮겨진 짝만 남긴다
      const all = !line.shuffled && bs.length === as.length ? (own.every((p) => isShift(p.link.t)) ? this.cover(bs, as) : null) : undefined;
      for (const p of own) if (all === undefined || (all && votes.find(all) !== votes.find(p.link.t))) drop.add(p);
    }
    this.split(drop);
    return drop.size > 0;
  }

  // --- 2. 꼴 --------------------------------------------------------------------

  /** 대표점을 원점으로(turned면 제 방향도 0으로) 옮겨 놓은 꼴의 번호. 옮길 수 없는 종류면 −1 */
  private kindOf(kinds: Kinds, side: 0 | 1, x: Item, turned: boolean, make = true): number {
    const { at: p, ang } = x.f;
    const [c, s] = turned && ang !== null ? [Math.cos(-ang), Math.sin(-ang)] : [1, 0];
    const m: Affine = [c, s, -s, c, -(c * p.x - s * p.y), -(s * p.x + c * p.y)];
    const e = this.rel.moved(x.e, { m, dx: 0, dy: 0, dz: 0, angle: 0, scale: 1, mirror: false });
    return e ? kinds.of(this.shapes.signature(side, tidy(e)), x.f.size, make) : -1;
  }

  async byShape(): Promise<void> {
    if (!this.left(this.listB).length || !this.left(this.listA).length) return;
    const shifts = await this.shifts();
    await this.turns();
    // 뚜렷한 꼴이 말한 옮김부터. 반 바퀴 돈 네모난 방의 벽은 옮기기만 한 것처럼도 보이므로, 흔한 꼴끼리만 말한 옮김은 나중에 본다
    for (const sure of [true, false]) {
      await this.shifted(shifts, sure);
      await this.turned(sure);
    }
  }

  private async sort(kinds: Kinds, turned: boolean): Promise<Sorted> {
    const by: Sorted = new Map();
    for (const [side, l] of [[0, this.left(this.listB)], [1, this.left(this.listA)]] as const)
      for (const x of l) {
        const id = this.kindOf(kinds, side, x, turned);
        await this.rest();
        if (id < 0) continue;
        let g = by.get(id);
        if (!g) by.set(id, (g = { bs: [], as: [] }));
        (side ? g.as : g.bs).push(x);
      }
    for (const [id, g] of by) if (!g.bs.length || !g.as.length) by.delete(id);
    return by;
  }

  /** 바뀌지 않았거나 이미 짝이 있는 객체 가운데 같은 꼴인 것들의 자리 */
  private async others(kinds: Kinds, by: ReadonlyMap<number, { bs: Item[] }>, turned: boolean): Promise<Map<number, Vec2[]>> {
    const names = new Set<string>();
    for (const g of by.values()) names.add(nameOf(g.bs[0]!.e));
    const only = new Set(this.listB.flatMap((x) => (x.mate ? [] : [x.e.handle])));
    const out = new Map<number, Vec2[]>();
    for (const e of spaceEntities(this.q.before, this.q.space ?? MODEL_SPACE)) {
      await this.rest();
      if (only.has(e.handle) || !names.has(nameOf(e)) || !isCompared(e, this.opt)) continue;
      const x: Item = { e, f: frameOf(e, this.q.before), mate: null };
      const id = this.kindOf(kinds, 0, x, turned, false);
      if (!by.has(id)) continue;
      const l = out.get(id);
      if (l) l.push(x.f.at);
      else out.set(id, [x.f.at]);
    }
    return out;
  }

  private link(b: Item, a: Item): Link {
    return this.rel.relate(b.e, b.f, a.e, a.f);
  }

  /** 옮기기만 한 것들의 꼴. 하나씩뿐인 것과 모두 한 번에 옮겨진 것은 그 자리에서 짝짓는다 */
  private async shifts(): Promise<Sorted> {
    const kinds = new Kinds(this.tol);
    const by = await this.sort(kinds, false);
    const others = by.size ? await this.others(kinds, by, false) : new Map<number, Vec2[]>();
    let seats: [Spots<Item>, Spots<Item>] | null = null;
    /** 둘 다 제자리에 저마다의 짝이 있다(835차): 치수 5,300과 5,400이 함께 100씩 늘면 5,400이 둘 사이에 하나씩이라, 앞의 5,400이 뒤의 5,400으로 옮겨 가고 5,300은 지워지고 5,500이 생긴 것으로 보았다 */
    const stays = (b: Item, a: Item): boolean => {
      if (b.e.type !== 'DIMENSION' && b.e.type !== 'LINE') return false;
      seats ??= [this.tips(this.left(this.listB)), this.tips(this.left(this.listA))];
      return this.atTips(seats[1], b).some((o) => o !== a && !o.mate && this.stretched(b, o)) && this.atTips(seats[0], a).some((o) => o !== b && !o.mate && this.stretched(o, a));
    };
    for (const [id, g] of by) {
      const { bs, as } = g;
      const same = others.get(id) ?? [];
      if (same.length) g.same = this.places(same);
      const t = bs.length === as.length ? (bs.length === 1 ? shiftOf(bs[0]!, as[0]!) : this.cover(bs, as)) : null;
      if (!t || (bs.length === 1 && !isStill(t, this.tol) && stays(bs[0]!, as[0]!))) continue;
      const sure = (bs.length === 1 ? !same.length : !same.length || !this.onGrid(t, bs, same)) && this.telling(bs[0]!, t);
      // 하나씩뿐이지만 흔한 꼴이면 옮김만 적어 둔다: 다른 꼴이 같은 만큼 옮겨졌으면 우연이 아니다
      if (sure || !same.length) this.moves.vote(t, `#${id}`, sure);
      if (sure) for (const [b, a] of this.mates(bs, as, t)) this.match(b, a);
      await this.rest();
    }
    return by;
  }

  private async shifted(by: Sorted, sure: boolean): Promise<void> {
    const votes = this.moves.list(isShift, sure);
    const all = this.moves.list(isShift);
    const free = (l: Item[]): Item[] => l.filter((x) => !x.mate);
    let live = [...by.values()].flatMap(({ bs, as, same }) => {
      const [p, q] = [free(bs), free(as)];
      return p.length && q.length ? [{ p, q, same, to: this.spots(q), from: this.spots(p) }] : [];
    });
    for (const v of votes) {
      // 비슷하거나 더 많이 말한 다른 옮김으로도 짝이 있으면 어느 쪽인지 알 수 없다
      const rivals = all.filter((o) => o.i !== v.i && o.n * 4 >= v.n);
      for (const g of live) {
        for (const [b, a] of this.mates(g.p, g.q, v.t, g.to)) {
          const torn = rivals.some(({ t }) => free(g.to.near('', at(t, b.f.at))).length > 0 || free(g.from.near('', { x: a.f.at.x - t.dx, y: a.f.at.y - t.dy })).length > 0);
          if (!torn && !(g.same && this.inRow(v.t, b, g.same))) this.match(b, a);
        }
        g.p = free(g.p);
        await this.rest();
      }
      live = live.filter((g) => g.p.length);
    }
  }

  /** 하나씩뿐인 꼴이 우연히 같은 것이 아니라고 볼 만한지 */
  private telling(b: Item, t: Motion): boolean {
    const text = rawText(b.e);
    // 「방」이나 「18.9」처럼 짧은 글은 하나를 지우고 먼 데에 똑같이 쓰는 일이 흔하다(785차 검토)
    if (text !== null && 'height' in b.e && [...text.trim()].length <= SHORT) return Math.hypot(t.dx, t.dy) <= LABEL * (b.e.height as number);
    const plain = PLAIN.has(b.e.type) || ((b.e.type === 'LWPOLYLINE' || b.e.type === 'POLYLINE') && b.f.verts.length < 6);
    return !plain || Math.hypot(t.dx, t.dy) <= 2 * b.f.size;
  }

  private spots(l: readonly Item[]): Spots<Item> {
    const s = new Spots<Item>(this.tol * 4, l.reduce((m, x) => Math.max(m, Math.abs(x.f.at.x), Math.abs(x.f.at.y)), 0));
    for (const x of l) s.add('', x.f.at, x);
    return s;
  }

  /** 그 옮김으로 서로에게 하나뿐인 짝들. taken이면 이미 짝이 있는 것도 넣는다 */
  private mates(bs: readonly Item[], as: readonly Item[], t: Motion, spots = this.spots(as), taken = false): [Item, Item][] {
    const out = new Map<Item, Item | null>();
    for (const b of bs) {
      if (b.mate && !taken) continue;
      const all = spots.near('', at(t, b.f.at));
      if (all.length > CROWD) continue;
      const l = all.filter((a) => taken || !a.mate);
      if (l.length === 1) out.set(l[0]!, out.has(l[0]!) ? null : b);
      else for (const a of l) out.set(a, null);
    }
    return [...out].flatMap(([a, b]) => (b ? [[b, a] as [Item, Item]] : []));
  }

  /** 적은 쪽을 모두 많은 쪽으로 데려가는 옮김 하나. 없거나 둘 이상이면 null */
  private cover(bs: readonly Item[], as: readonly Item[]): Motion | null {
    const few = Math.min(bs.length, as.length);
    // 한 방향으로 늘어세우면 옮겨도 차례가 그대로다
    const key = (x: Item): number => x.f.at.x + x.f.at.y * 0.6180339887;
    const ends = (l: readonly Item[]): [Item, Item] => [l.reduce((m, x) => (key(x) < key(m) ? x : m)), l.reduce((m, x) => (key(x) > key(m) ? x : m))];
    const [b0, b1] = ends(bs);
    const [a0, a1] = ends(as);
    const tries = bs.length === as.length ? [shiftOf(b0, a0)] : bs.length * as.length <= 250_000 ? (bs.length < as.length ? as.map((a) => shiftOf(b0, a)) : bs.map((b) => shiftOf(b, a0))) : [shiftOf(b0, a0), shiftOf(b1, a1)];
    const spots = this.spots(as);
    let hit: Motion | null = null;
    for (const t of tries) {
      if (this.mates(bs, as, t, spots, true).length !== few) continue;
      if (hit) return null;
      hit = t;
    }
    return hit;
  }

  /** 사이에 똑같은 것이 고르게 놓였는지: 한 줄이 한 칸씩 밀려도 첫째 것이 끝으로 간 것처럼 보인다 */
  private inRow(t: Motion, b: Item, all: Spots<number>): boolean {
    for (let k = 2; k <= 64; k++) if (all.near('', { x: b.f.at.x + t.dx / k, y: b.f.at.y + t.dy / k }).length) return true;
    return false;
  }

  private places(same: readonly Vec2[]): Spots<number> {
    const all = new Spots<number>(this.tol * 4, same.reduce((m, p) => Math.max(m, Math.abs(p.x), Math.abs(p.y)), 0));
    same.forEach((p, i) => all.add('', p, i));
    return all;
  }

  /** 그 옮김이 똑같은 것들의 사이 거리인지: 줄지어 놓인 것에서는 하나를 지우고 다른 데 그려도 같은 만큼 옮긴 것처럼 보인다 */
  private onGrid(t: Motion, bs: readonly Item[], same: readonly Vec2[]): boolean {
    const spots = this.spots(bs);
    const all = this.places(same);
    if (bs.some((b) => this.inRow(t, b, all))) return true;
    return same.some((p) => {
      const [to, from] = [at(t, p), { x: p.x - t.dx, y: p.y - t.dy }];
      return all.near('', to).length > 0 || spots.near('', to).length > 0 || spots.near('', from).length > 0;
    });
  }

  /** 돌면서 옮긴 것들 가운데 하나씩뿐인 것 */
  private async turns(): Promise<void> {
    const kinds = new Kinds(this.tol);
    const by = await this.sort(kinds, true);
    if (!by.size) return;
    const others = await this.others(kinds, by, true);
    for (const [id, { bs, as }] of by) {
      if (bs.length !== 1 || as.length !== 1 || others.has(id)) continue;
      const link = this.link(bs[0]!, as[0]!);
      if (link.fit !== 'whole' || isShift(link.t)) continue;
      const sure = this.telling(bs[0]!, link.t) && !PLAIN.has(bs[0]!.e.type);
      this.moves.vote(link.t, `@${id}`, sure);
      if (sure) this.match(bs[0]!, as[0]!, link);
      await this.rest();
    }
  }

  private async turned(sure: boolean): Promise<void> {
    for (const { t } of this.moves.list((m) => !isShift(m), sure)) {
      const [p, q] = [this.left(this.listB), this.left(this.listA)];
      if (!p.length || !q.length) return;
      const spots = this.spots(q);
      for (const b of p) {
        await this.rest();
        const all = spots.near('', at(t, b.f.at));
        const hits = all.length > CROWD ? [] : all.filter((a) => !a.mate && family(a.e) === family(b.e) && this.rel.fitAt(b.e, a.e, t, false) === 'whole');
        if (hits.length === 1) this.match(b, hits[0]!, { t: along(t, b, hits[0]!), fit: 'whole' });
      }
    }
  }

  // --- 3. 제자리 ------------------------------------------------------------------

  async inPlace(): Promise<void> {
    const stay: Motion = { m: [1, 0, 0, 1, 0, 0], dx: 0, dy: 0, dz: 0, angle: 0, scale: 1, mirror: false };
    for (const t of [stay, ...this.moves.list(() => true).map((v) => v.t)]) {
      const [p, q] = [this.left(this.listB), this.left(this.listA)];
      if (!p.length || !q.length) return;
      const spots = this.spots(q);
      const still = t === stay;
      await this.settle(p, (b) => {
        const all = spots.near('', at(t, b.f.at));
        const l = all.length > CROWD ? [] : all.filter((a) => family(a.e) === family(b.e));
        return l.flatMap((a) => {
          const fit = this.rel.fitAt(b.e, a.e, t);
          // 옮긴 자리에서 꼭 같은 것은 앞에서 이미 보았다: 남았으면 어느 것인지 정하지 못한 것이다
          const told = still ? fit : fit === 'form' && this.dressing(b.e, a.e) ? fit : null;
          if (told) return [[a, { t: still ? stay : along(t, b, a), fit: told }] as [Item, Link]];
          // 제자리에서 돌거나 커진 블록
          if (still && b.e.type === 'INSERT' && a.e.type === 'INSERT' && tableKey(b.e.block) === tableKey(a.e.block)) return [[a, this.link(b, a)] as [Item, Link]];
          return [];
        });
      });
    }
    const [p, q] = [this.left(this.listB), this.left(this.listA)];
    if (!p.length || !q.length) return;
    const ends = this.tips(q);
    await this.settle(p, (b) => this.atTips(ends, b).flatMap((a) => (this.stretched(b, a) ? [[a, this.link(b, a)] as [Item, Link]] : [])));
  }

  /** 점마다의 자리: 같은 종류이고 같은 도면층인 것만 만난다 */
  private tips(l: readonly Item[]): Spots<Item> {
    const s = new Spots<Item>(this.tol, l.reduce((m, x) => Math.max(m, Math.abs(x.f.at.x) + x.f.size, Math.abs(x.f.at.y) + x.f.size), 0));
    for (const x of l) for (const v of x.f.verts) s.add(`${family(x.e)}\n${x.e.layer.toUpperCase()}`, v, x);
    return s;
  }
  /** 그것과 점을 함께 쓰는 것들 */
  private atTips(s: Spots<Item>, x: Item): Item[] {
    const near = new Set<Item>();
    for (const v of x.f.verts) {
      const l = s.near(`${family(x.e)}\n${x.e.layer.toUpperCase()}`, v);
      if (l.length <= CROWD) for (const o of l) near.add(o);
    }
    return [...near];
  }

  /** 묶음을 따라 옮겨지면서 글이나 유형이 바뀐 것으로 볼 만한지 */
  private dressing(b: Entity, a: Entity): boolean {
    return b.type === 'INSERT' && a.type === 'INSERT' ? tableKey(b.block) === tableKey(a.block) : WRITTEN.has(b.type) || b.type === 'DIMENSION' || b.type === 'HATCH';
  }

  /** 서로에게 하나뿐인 짝만 짓는다 */
  private async settle(bs: readonly Item[], find: (b: Item) => [Item, Link][]): Promise<void> {
    const claims = new Map<Item, { b: Item; link: Link } | null>();
    for (const b of bs) {
      const l = find(b);
      for (const [a, link] of l) claims.set(a, l.length > 1 || claims.has(a) ? null : { b, link });
      await this.rest();
    }
    for (const [a, c] of claims) if (c) this.join(c.b, a, c.link);
  }

  /** 핸들 없이도 늘이거나 자른 것으로 볼 만한지: 점의 절반이 그대로이고 거의 같은 자리를 덮는다 */
  private stretched(b: Item, a: Item): boolean {
    const [x, y] = [b.e, a.e];
    const n = sharedPoints(b.f, a.f, this.tol);
    if (x.type === 'LINE') return n === 1 && overlaps(b.f, a.f, this.tol);
    if (x.type === 'DIMENSION' && y.type === 'DIMENSION') return n > 0 && (x.dimType & 7) === (y.dimType & 7) && Math.abs(signed(x.rotation - y.rotation)) < 1e-9 && sameLine(x, y, this.tol) && common(b.f, a.f) > 0;
    if (b.f.verts.length < 3) return false;
    return n >= Math.max(2, Math.ceil(Math.min(b.f.verts.length, a.f.verts.length) / 2)) && common(b.f, a.f) > 0.3;
  }

  // --- 4. 글과 자리가 함께 바뀐 문자 -------------------------------------------------

  /** 일의 양: 남은 문자마다 가까운 칸 아홉의 것만 본다. 한 칸에 CROWD보다 많이 모였으면 보지 않는다 */
  async reworded(): Promise<void> {
    const texts = (l: Item[]): Item[] => this.left(l).filter((x) => (x.e.type === 'TEXT' || x.e.type === 'MTEXT') && heightOf(x.e) > 0 && !!rawText(x.e)?.trim());
    const [p, q] = [texts(this.listB), texts(this.listA)];
    if (!p.length || !q.length) return;
    // 수만 다른 글이 또 있으면 번호나 넓이다: 하나를 지우고 이웃에 새로 쓴 것과 가를 수 없다
    const masks = new Map<string, number>();
    for (const doc of [this.q.before, this.q.after])
      for (const e of spaceEntities(doc, this.q.space ?? MODEL_SPACE)) {
        if (e.type === 'TEXT' || e.type === 'MTEXT') masks.set(maskOf(e.text), (masks.get(maskOf(e.text)) ?? 0) + 1);
        await this.rest();
      }
    const wide = (x: Item): number => heightOf(x.e) * LABEL;
    const key = (x: Item, i = 0, j = 0): string => `${x.e.type}\n${x.e.layer.toUpperCase()}\n${heightOf(x.e).toPrecision(6)}\n${Math.floor(x.f.at.x / wide(x)) + i},${Math.floor(x.f.at.y / wide(x)) + j}`;
    const cells = new Map<string, Item[]>();
    for (const a of q) {
      const l = cells.get(key(a));
      if (l) l.push(a);
      else cells.set(key(a), [a]);
    }
    await this.settle(p, (b) => {
      const was = rawText(b.e)!;
      const around = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => cells.get(key(b, i, j)) ?? []));
      if (around.some((l) => l.length > CROWD)) return [];
      const near = around.flat();
      const list = near.flatMap((a) => {
        const now = rawText(a.e)!;
        const [mb, ma] = [maskOf(was), maskOf(now)];
        // 이 둘 말고 같은 꼴의 글이 또 있는지
        const serial = mb === ma && mb.includes('#') && masks.get(mb)! > 2;
        const reach = heightOf(b.e) * (serial || Math.min([...was.trim()].length, [...now.trim()].length) <= SHORT ? BESIDE : LABEL);
        return Math.hypot(a.f.at.x - b.f.at.x, a.f.at.y - b.f.at.y) <= reach && alike(was, now) ? [[a, this.link(b, a)] as [Item, Link]] : [];
      });
      // 비슷한 것이 여럿이면 적힌 수가 그대로인 하나: 「1층 …」 「2층 …」처럼 줄지은 글
      const own = list.length > 1 && /\d/.test(was) ? list.filter(([a]) => numbersIn(rawText(a.e)!) === numbersIn(was)) : list;
      return own.length === 1 ? own : list;
    });
  }

  // --- 마무리 -------------------------------------------------------------------

  async finish(): Promise<Change[]> {
    await this.rejoin();
    const bunches = new Moves(this.tol, this.moves.size);
    const of = new Map<Pair, number>();
    for (const p of this.pairs) {
      if (!isStill(p.link.t, this.tol) && p.link.fit) of.set(p, bunches.vote(p.link.t, p.b.e.handle, false));
      await this.rest();
    }
    const out: Change[] = [];
    const one = (p: Pair): Change => {
      const details = this.rel.describe(p.b.e, p.a.e, p.link);
      const kinds = RANK.filter((k) => details.some((d) => d.kind === k));
      const id = of.get(p) ?? -1;
      return { kinds, details, before: p.b.e, after: p.a.e, motion: p.link.fit && !isStill(p.link.t, this.tol) ? p.link.t : null, bunch: id >= 0 && bunches.count(id) > 1 ? id : -1 };
    };
    for (const a of this.listA) {
      out.push(a.mate ? one(a.mate) : { kinds: ['add'], details: [], before: null, after: a.e, motion: null, bunch: -1 });
      await this.rest();
    }
    for (const b of this.listB) if (!b.mate) out.push({ kinds: ['del'], details: [], before: b.e, after: null, motion: null, bunch: -1 });
    return out;
  }

  /**
   * 함께 돌거나 뒤집힌 묶음에서 원처럼 방향이 없는 것과 선처럼 어느 쪽으로도 볼 수 있는 것은 혼자 다르게 옮겨진 것처럼 보인다. 묶음의 옮김으로도 맞으면 그쪽으로 적는다
   */
  private async rejoin(): Promise<void> {
    const votes = new Moves(this.tol, this.moves.size);
    const id = new Map<Pair, number>();
    for (const p of this.pairs) {
      if (p.link.fit && !isStill(p.link.t, this.tol)) id.set(p, votes.vote(p.link.t, p.b.e.handle, false));
      await this.rest();
      if (p.link.fit === 'whole') continue;
      const t = this.rel.grown(p.b.e, p.b.f, p.a.e, p.a.f);
      if (t) id.set(p, votes.vote(t, p.b.e.handle, false));
    }
    const groups = votes.list((t) => !isShift(t), 'any').slice(0, 8);
    if (!groups.length) return;
    for (const [p, k] of id) {
      for (const g of groups) {
        // 앞의 것이 옮겨 와 커진 묶음은 그만큼 센다
        if (g.i === k || votes.count(g.i) < (p.link.fit === 'whole' ? votes.count(k) : 1)) continue;
        const spot = at(g.t, p.b.f.at);
        if (Math.hypot(spot.x - p.a.f.at.x, spot.y - p.a.f.at.y) > this.moves.slack) continue;
        if (this.rel.fitAt(p.b.e, p.a.e, g.t, false) !== 'whole') continue;
        p.link = { t: along(g.t, p.b, p.a), fit: 'whole' };
        votes.vote(g.t, p.b.e.handle, false);
        break;
      }
      await this.rest();
    }
  }
}

/** 짝을 찾을 때 먼저 가르는 이름: 종류와 블록 · 글 */
const nameOf = (e: Entity): string => `${family(e)}\n${e.type === 'INSERT' ? (e.block.startsWith('*') ? '*' : plainBlockName(tableKey(e.block))) : (rawText(e) ?? '')}`;

const heightOf = (e: Entity): number => ('height' in e && typeof e.height === 'number' ? e.height : e.type === 'MULTILEADER' ? (e.context.text?.height ?? 0) : 0);

const shiftOf = (b: Item, a: Item): Motion => {
  const [dx, dy] = [a.f.at.x - b.f.at.x, a.f.at.y - b.f.at.y];
  return { m: [1, 0, 0, 1, dx, dy], dx, dy, dz: a.f.z - b.f.z, angle: 0, scale: 1, mirror: false };
};
/** 묶음의 옮김을 그 객체의 것으로: 대표점이 간 만큼만 다르다 */
const along = (t: Motion, b: Item, a: Item): Motion => ({ ...t, dx: a.f.at.x - b.f.at.x, dy: a.f.at.y - b.f.at.y, dz: a.f.z - b.f.z });

/** 좌표 가운데 가장 큰 절댓값 */
function reach(l: readonly Item[]): number {
  let m = 0;
  for (const { f } of l) m = Math.max(m, Math.abs(f.at.x) + f.size, Math.abs(f.at.y) + f.size);
  return Number.isFinite(m) ? m : 0;
}

/** 두 선이 한 직선 위에서 겹치는지 */
function overlaps(b: Frame, a: Frame, tol: number): boolean {
  const [p, q] = [b.verts[0]!, b.verts[1]!];
  const n = Math.hypot(q.x - p.x, q.y - p.y);
  if (!(n > 0)) return false;
  const [ux, uy] = [(q.x - p.x) / n, (q.y - p.y) / n];
  const run = a.verts.map((v) => ({ s: (v.x - p.x) * ux + (v.y - p.y) * uy, off: Math.abs((v.y - p.y) * ux - (v.x - p.x) * uy) }));
  if (run.some((r) => r.off > tol * 4)) return false;
  return Math.min(n, Math.max(run[0]!.s, run[1]!.s)) - Math.max(0, Math.min(run[0]!.s, run[1]!.s)) > tol * 4;
}

/** 두 객체의 상자가 겹친 넓이의 몫(겹친 것 ÷ 합친 것). 한 줄로 납작한 것은 길이로 본다 */
function common(b: Frame, a: Frame): number {
  const box = (f: Frame) => [Math.min, Math.max].flatMap((g) => (['x', 'y'] as const).map((k) => f.verts.reduce((m, p) => g(m, p[k]), f.at[k] + (g === Math.min ? -1 : 1) * (f.verts.length ? 0 : f.size))));
  const [p, q] = [box(b), box(a)];
  let [inter, one, two] = [1, 1, 1];
  for (const k of [0, 1]) {
    const [w1, w2] = [p[k + 2]! - p[k]!, q[k + 2]! - q[k]!];
    if (w1 <= 0 && w2 <= 0) continue;
    inter *= Math.max(0, Math.min(p[k + 2]!, q[k + 2]!) - Math.max(p[k]!, q[k]!));
    one *= w1;
    two *= w2;
  }
  return one + two - inter > 0 ? inter / (one + two - inter) : 0;
}

/** 두 선형 치수의 치수선이 한 직선 위에 있는지 */
function sameLine(b: Extract<Entity, { type: 'DIMENSION' }>, a: Extract<Entity, { type: 'DIMENSION' }>, tol: number): boolean {
  if ((b.dimType & 7) !== 0) return true;
  const [s, c] = [Math.sin(b.rotation), Math.cos(b.rotation)];
  return Math.abs((a.defPoint.y - b.defPoint.y) * c - (a.defPoint.x - b.defPoint.x) * s) <= tol * 4;
}

/** 꼴의 번호: 원점으로 옮겨 놓은 서명이 허용 오차 안에서 같으면 같은 꼴 */
class Kinds {
  private readonly spots: Spots<{ s: Signature; id: number }>;
  private n = 0;
  constructor(private readonly tol: number) {
    this.spots = new Spots(tol, 1e9);
  }

  of(s: Signature, size: number, make = true): number {
    let top = 0;
    for (const v of s.nums) top = Math.max(top, Math.abs(v));
    const p = { x: size, y: top };
    for (const o of this.spots.near(s.key, p)) if (nearSignature(s, o.s, this.tol)) return o.id;
    if (!make) return -1;
    this.spots.add(s.key, p, { s, id: this.n });
    return this.n++;
  }
}

/** 옮김들의 표. 같은 옮김끼리 모은다 */
class Moves {
  private readonly shifts: Spots<number>;
  private readonly turns: Spots<number>;
  private readonly all: { t: Motion; by: Set<string>; sure: boolean }[] = [];
  /** 도는 각의 끝자리가 도면 끝에서 벌어지는 만큼 */
  readonly slack: number;

  constructor(
    private readonly tol: number,
    readonly size: number,
  ) {
    this.slack = 4 * tol + 2e-8 * size;
    this.shifts = new Spots(tol, 2 * size);
    this.turns = new Spots(this.slack, 4 * size);
  }

  /** 같은 옮김의 번호. 없으면 −1 */
  find(t: Motion): number {
    if (isShift(t)) return this.shifts.near('', { x: t.dx, y: t.dy }).find((i) => Math.abs(this.all[i]!.t.dz - t.dz) <= this.tol) ?? -1;
    return this.turns.near(t.mirror ? 'x' : 'r', { x: t.m[4], y: t.m[5] }).find((i) => {
      const o = this.all[i]!.t;
      return Math.abs(signed((o.angle - t.angle) * (t.mirror ? 2 : 1))) < 1e-6 && Math.abs(o.scale - t.scale) < 1e-6 * t.scale && Math.abs(o.dz - t.dz) <= this.tol;
    }) ?? -1;
  }

  /** 옮김 하나를 적고 그 번호를 준다. by = 말한 꼴이나 객체 */
  vote(t: Motion, by: string, sure: boolean): number {
    let i = this.find(t);
    if (i < 0) {
      i = this.all.length;
      this.all.push({ t, by: new Set(), sure: false });
      if (isShift(t)) this.shifts.add('', { x: t.dx, y: t.dy }, i);
      else this.turns.add(t.mirror ? 'x' : 'r', { x: t.m[4], y: t.m[5] }, i);
    }
    const o = this.all[i]!;
    o.by.add(by);
    o.sure ||= sure;
    return i;
  }

  /** 그 옮김을 말한 수 */
  tally(t: Motion): number {
    const i = this.find(t);
    return i < 0 ? 0 : this.count(i);
  }

  count(i: number): number {
    return this.all[i]!.by.size;
  }

  strong(t: Motion): boolean {
    const i = this.find(t);
    return i >= 0 && this.all[i]!.sure;
  }

  /** 믿을 만한 옮김들: 뚜렷한 짝이 말했거나(sure면 이것만) 서로 다른 것 둘이 말한 것. any면 모두. 많이 말한 것부터 */
  list(which: (t: Motion) => boolean, sure: boolean | 'any' = false): { t: Motion; n: number; i: number }[] {
    return this.all
      .map((o, i) => ({ ...o, n: o.by.size, i }))
      .filter((o) => which(o.t) && (sure === 'any' || o.sure || (!sure && o.n > 1)))
      .sort((x, y) => y.n - x.n)
      .slice(0, VOTES);
  }
}
