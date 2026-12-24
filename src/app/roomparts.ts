/**
 * 새 판에서 평면이 저마다 움직였을 때 앞 목록의 방들을 묶음으로 나눠 따라가는 셈(782차): 도면 틀과 표제란은 두고 안의 평면만 돌리거나 옮긴 판, 1층은 두고 2층만 옮긴 판,
 * 이름 글이 없어 글로는 각을 알 수 없는 판. 화면과 앱을 모른다. AutoCAD에 같은 기능이 없어 모두 정한 것이다.
 *
 *  - 자리 모으기: 제자리에 없는 방의 이름이 적힌 곳을 지금 도면에서 재어 본다. 이름이 모자라면 방의 변만 한 벽의 양옆을 재어 본다
 *  - 어림: 넓이 · 둘레 · 안쪽 도형 · 이름이 앞 방과 같은 자리 둘이면, 앞 방 둘의 가운데 사이와 견줘 각과 옮김이 꼭 정해진다. 같은 어림에 맞는 자리가 많은 것부터 본다
 *  - 한 묶음으로 보는 조건: 같은 각과 같은 옮김으로 모양과 이름이 모두 그대로인 방이 셋 이상이고, 그 방들이 놓였던 네모 안의 방의 절반 이상. 둘이면 남은 방이 그 둘뿐이고
 *    크기가 다를 때만이다. 한 줄로만 놓였으면 남은 방이 모두 맞거나, 이름 글까지 함께 움직였고 옆에 붙은 방까지 세어 절반을 넘어야 한다(거울로 뒤집은 판의 한 줄은
 *    돌리거나 옮긴 것과 같다)
 *  - 이웃한 방들이 제자리에 있는 방은 묶음을 이루지 못한다: 그 평면은 그대로이고 그 방이 바뀐 것이다. 같은 평면이 다른 층에 또 있으면 그리로 옮겨진 것처럼 보인다
 *  - 다른 줄이 이미 찾은 자리는 다시 쓰지 않는다. 여러 어림이 똑같이 맞으면 남은 방이 모두 맞는 것, 이름 글이 함께 움직인 것, 돌리지 않은 것의 차례로 하나를 고르고
 *    그래도 여럿이면 따라가지 않는다
 */
import type { Box } from '../edit/geom/math';
import type { KeptRoom, Shift } from './roomkeep';
import { nameKey, planOf, sameShape, sameSize, shiftPt } from './roompast';
import { type Asked, type Met, type Names, type Seen, aim, alongWith, gap, inLine, middle, round, turnTo } from './roomturn';
import type { Pt } from './view';

/** 함께 움직인 방들 */
export interface Group {
  to: Shift;
  rooms: readonly KeptRoom[];
}
export interface Field extends Pick<Asked, 'names' | 'scales' | 'e' | 'look' | 'pause'> {
  /** 벽의 양옆에 놓인 점들. side = 볼 벽의 길이(가장 짧은 것과 긴 것), off = 벽에서 비킬 거리 */
  walls: (side: readonly [number, number], off: number) => Promise<Pt[]>;
}

/** 한 묶음을 찾으며 자세히 볼 어림의 수와, 어림마다 먼저 볼 방의 수 */
const [TRIES, SOME] = [8, 24];
/** 방을 찾아 재어 볼 자리의 수: 이만큼까지, 방이 많으면 그 두 배까지. 앞의 목록이 이미 다 썼으면 LAST까지만: 현장마다 「평면도.dwg」이면 대어 볼 목록이 많다 */
const [LOOKS, LAST] = [96, 24];
/** 자리 둘과 방 둘로 맞춰 볼 어림의 수 */
const AIMS = 2000;
/** 자리 둘에 크기가 같은 방들이 이보다 많이 짝지어지면 어림하지 않는다: 똑같은 방이 수십 곳이면 그 둘로는 어느 방인지 알 수 없다 */
const ALIKE = 2500;

const apart = (a: Box, b: Box): number => Math.hypot(Math.max(0, a.minX - b.maxX, b.minX - a.maxX), Math.max(0, a.minY - b.maxY, b.minY - a.maxY));
const holds = (b: Box, p: Pt): boolean => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
const sides = (b: Box): [number, number] => [b.maxX - b.minX, b.maxY - b.minY].sort((p, q) => p - q) as [number, number];
/** 두 방이 얼마나 가까운지: 네모 사이의 거리에 가운데 사이의 거리를 조금 더한 것 */
const farOf = (a: KeptRoom, b: KeptRoom): number => apart(a.box, b.box) + 0.25 * gap(middle(a.box), middle(b.box));
/** 네모난 방: 가운데가 각에 따라 달라지지 않는다 */
function boxy({ box, raw, isles }: KeptRoom): boolean {
  const [w, h] = sides(box);
  return Math.abs(raw + isles.a - w * h) <= 1e-4 * w * h;
}
/** 옮긴 자리의 점을 앞 도면의 자리로 */
const backPt = (t: Shift, p: Pt): Pt => shiftPt({ s: 1 / t.s, x: 0, y: 0, ...(t.r ? { r: -t.r } : {}) }, { x: p.x - t.x, y: p.y - t.y });

/** 지금 도면에서 재어 둔 자리들: 여러 어림과 여러 목록이 같은 자리를 두 번 재지 않는다 */
export class Ground {
  private readonly had = new Map<string, Seen[]>();
  /** 방을 찾느라 재어 본 수 */
  spent = 0;

  /** 같은 배율과 같은 뷰포트로 재어 둔 자리들 */
  of(k: KeptRoom, s: number): Seen[] {
    const key = `${s} ${k.vp?.layout ?? ''} ${k.vp?.handle ?? ''}`;
    let list = this.had.get(key);
    if (!list) this.had.set(key, (list = []));
    return list;
  }
  find = (k: KeptRoom, p: Pt, s: number): Seen | null => this.of(k, s).find((m) => holds(m.cover, p) && m.inside(p)) ?? null;
  at(look: Asked['look'], k: KeptRoom, p: Pt, t: Shift): Seen | null {
    const old = this.find(k, p, t.s);
    if (old) return old;
    const m = look(k, p, t);
    if (m) this.of(k, t.s).push(m);
    return m;
  }
}

/** 이름이 그대로인지. 한쪽에 글이 없으면 그렇다고 본다. 이름이 여럿인 방은 앞 이름이 그 안에 있으면 된다 */
export function sameName(k: KeptRoom, m: Seen, names: Names): boolean {
  const [a, b] = [nameKey(k.drawn), nameKey(m.drawn)];
  return a === b || !a || !b || !!names.get(a)?.some((x) => m.inside(x.c));
}

/** 크기와 이름이 앞 방과 같은 자리와 그 방들(가운데의 x 차례) */
interface Spot {
  m: Seen;
  s: number;
  ks: readonly KeptRoom[];
}
interface Rated {
  t: Shift;
  fit: readonly KeptRoom[];
  /** 본 방들 */
  some: readonly KeptRoom[];
}

class Splitter {
  private readonly left: Set<KeptRoom>;
  private spots: Spot[] = [];
  private readonly met = new Set<Seen>();
  private guesses = new Map<string, Shift>();
  private readonly dead = new Set<string>();
  private aims = 0;
  /** 다음에 어림을 세어 볼 자리의 수 */
  private due = 3;
  readonly out: Group[] = [];
  vague = false;
  /** 똑같은 방이 너무 많아 어림하지 않은 자리들이 있다 */
  private crowd = false;

  constructor(
    private readonly q: Field,
    private readonly ground: Ground,
    left: readonly KeptRoom[],
    private readonly lonely: ReadonlySet<KeptRoom>,
    private readonly stays: readonly KeptRoom[],
    /** 다른 줄이 이미 찾은 자리들 */
    private readonly taken: Pt[],
  ) {
    this.left = new Set([...left].sort((a, b) => a.box.minX + a.box.maxX - b.box.minX - b.box.maxX));
  }

  /** 묶음을 이룰 만한 방 가운데 남은 수 */
  private alone(): number {
    let n = 0;
    for (const k of this.left) if (this.lonely.has(k)) n++;
    return n;
  }
  open = (): boolean => this.alone() > 1;

  private free = (m: Seen): boolean => !this.taken.some((p) => holds(m.cover, p) && m.inside(p));
  private readonly key = (t: Shift): string => {
    const [w, h] = sides(this.plan);
    const c = shiftPt(t, middle(this.plan));
    const cell = 1e-3 * Math.hypot(w, h) * t.s;
    return [t.s, Math.round(round((t.r ?? 0) - 1e-4) * 100), Math.round(c.x / cell), Math.round(c.y / cell)].join(' ');
  };
  private get plan(): Box {
    return (this.planned ??= planOf([...this.left]));
  }
  private planned: Box | null = null;

  /** 새로 본 자리: 앞 방과 크기 · 이름이 같으면 앞서 본 자리들과 짝지어 어림한다 */
  private meet(m: Seen, s: number, vp: string): void {
    if (this.met.has(m)) return;
    this.met.add(m);
    const ks = [...this.left].filter((k) => (k.vp?.handle ?? '') === vp && sameSize(k, m, s, this.q.e) && sameName(k, m, this.q.names));
    if (!ks.length || !this.free(m)) return;
    for (const o of this.spots) {
      if (o.s !== s || this.aims >= AIMS) continue;
      if (o.ks.length * ks.length > ALIKE) this.crowd = true;
      else for (const a of o.ks) for (const b of ks) if (a !== b) this.guess({ k: a, m: o.m }, { k: b, m }, s);
    }
    this.spots.push({ m, s, ks });
  }

  private guess(a: Met, b: Met, s: number): void {
    const [p, q, c, d] = [middle(a.k.box), middle(b.k.box), middle(a.m.cover), middle(b.m.cover)];
    const long = gap(p, q) * s;
    // 네모나지 않은 방의 가운데는 각에 따라 방 안에서 조금 옮겨 다닌다
    const loose = [a.k, b.k].reduce((sum, k) => sum + (boxy(k) ? 0 : sides(k.box)[1] * s), 1e-3 * long);
    if (!(long > 0) || Math.abs(gap(c, d) - long) > loose) return;
    this.aims++;
    const t = aim(a, b, { s, x: 0, y: 0, r: turnTo(p, q, c, d) }, this.q.e);
    if (!sameShape(a.k, a.m, t) || !sameShape(b.k, b.m, t)) return;
    const key = this.key(t);
    if (!this.dead.has(key) && !this.guesses.has(key)) this.guesses.set(key, t);
  }

  /** 어림에 맞는 자리의 방들 */
  private back(t: Shift): KeptRoom[] {
    const out = new Set<KeptRoom>();
    for (const { m, s, ks } of this.spots) {
      if (s !== t.s) continue;
      const turned = !!t.r && !boxy(ks[0]!);
      const c = backPt(t, turned ? shiftPt({ s: 1, x: 0, y: 0, r: t.r! }, middle(m.turned(t.r!))) : middle(m.cover));
      const slack = 1e-3 * sides(ks[0]!.box)[1];
      const mid = (k: KeptRoom): number => middle(k.box).x;
      let [lo, hi] = [0, ks.length];
      while (lo < hi) {
        const at = (lo + hi) >> 1;
        if (mid(ks[at]!) < c.x - slack) lo = at + 1;
        else hi = at;
      }
      for (; lo < ks.length && mid(ks[lo]!) <= c.x + slack; lo++)
        if (gap(middle(ks[lo]!.box), c) <= slack && !out.has(ks[lo]!)) {
          out.add(ks[lo]!);
          break;
        }
    }
    return [...out];
  }

  private async fits(k: KeptRoom, t: Shift): Promise<boolean> {
    await this.q.pause();
    const m = this.ground.at(this.q.look, k, shiftPt(t, k.seed), t);
    return !!m && sameShape(k, m, t) && sameName(k, m, this.q.names) && this.free(m);
  }

  /** 어림한 자리에 남은 방들이 그대로 있는지. 맞은 방에서 가까운 것부터 */
  private async rate(t: Shift, from: readonly KeptRoom[]): Promise<Rated> {
    const c = middle(planOf(from));
    const some = [...this.left].map((k) => ({ k, d: gap(middle(k.box), c) })).sort((a, b) => a.d - b.d).slice(0, SOME).map((x) => x.k);
    const fit: KeptRoom[] = [];
    for (const k of some) if (await this.fits(k, t)) fit.push(k);
    return { t, fit, some };
  }

  /** 함께 움직인 평면으로 믿을 만한지 */
  private sound({ t, fit, some }: Rated): boolean {
    if (fit.length < 3 && !(fit.length === 2 && this.alone() === 2 && !sameArea(fit[0]!, fit[1]!))) return false;
    if (2 * fit.filter((k) => this.lonely.has(k)).length < fit.length) return false;
    const plan = planOf(fit);
    const all = [...some, ...this.stays];
    if (2 * fit.length < all.filter((k) => holds(plan, middle(k.box))).length) return false;
    if (fit.length === this.left.size || !inLine(fit.map((k) => middle(k.box)))) return true;
    // 한 줄: 거울로 뒤집은 평면은 세로줄마다 옮긴 것처럼 맞는다. 옆에 붙은 방까지 세어 절반을 넘어야 한다
    return alongWith(fit, this.q.names, t) && 2 * fit.length > all.filter((k) => holds(plan, middle(k.box)) || fit.some((o) => apart(o.box, k.box) <= 0.5 * sides(k.box)[1])).length;
  }

  /** 자리가 least개 넘게 맞는 어림 가운데 하나를 묶음으로 삼는다. 더 볼 것이 없으면 false */
  private async pick(least: number): Promise<boolean> {
    const live = [...this.guesses].map(([key, t]) => ({ key, t, from: this.back(t) })).filter((g) => g.from.length >= least && g.t.s === (this.out[0]?.to.s ?? g.t.s));
    const plain = (t: Shift): number => (t.r ? 1 + Math.abs(Math.sign(t.r % 90)) : 0);
    live.sort((a, b) => b.from.length - a.from.length || plain(a.t) - plain(b.t));
    const rated: Rated[] = [];
    for (const { key, t, from } of live) {
      if (2 * from.length < live[0]!.from.length || rated.length >= TRIES) break;
      const r = await this.rate(t, from);
      if (rated.some((o) => this.alike(o.t, t))) this.guesses.delete(key);
      else if (this.sound(r)) rated.push(r);
      else {
        this.guesses.delete(key);
        this.dead.add(key);
      }
    }
    if (!rated.length) return live.length > 0;
    rated.sort((a, b) => b.fit.length - a.fit.length);
    const top = rated[0]!;
    const had = new Set(top.fit);
    const close = rated.filter((r) => 2 * r.fit.length > top.fit.length && r.fit.some((k) => had.has(k)));
    const one = this.only(close);
    const done = one ? await this.all(one.t) : [...new Set(close.flatMap((r) => r.fit))];
    if (one) this.out.push({ to: one.t, rooms: done });
    else this.vague = true;
    for (const k of done) this.left.delete(k);
    this.spots = this.spots.map((x) => ({ ...x, ks: x.ks.filter((k) => this.left.has(k)) })).filter((x) => x.ks.length && this.free(x.m));
    for (const { t } of close) (this.guesses.delete(this.key(t)), this.dead.add(this.key(t)));
    this.due = this.spots.length + 1;
    return true;
  }

  private alike(a: Shift, b: Shift): boolean {
    const c = middle(this.plan);
    const [w, h] = sides(this.plan);
    return a.s === b.s && Math.abs(round((a.r ?? 0) - (b.r ?? 0))) < 0.05 && gap(shiftPt(a, c), shiftPt(b, c)) <= 2e-3 * Math.hypot(w, h) * a.s;
  }

  /** 똑같이 맞는 어림들 가운데 하나. 알 수 없으면 null */
  private only(close: readonly Rated[]): Rated | null {
    if (close.length === 1) return close[0]!;
    const all = new Set(close.flatMap((r) => r.fit)).size;
    const full = close.filter((r) => r.fit.length === all);
    if (full.length === 1) return full[0]!;
    const some = full.length ? full : close;
    const along = some.filter((r) => alongWith(r.fit, this.q.names, r.t));
    if (along.length === 1) return along[0]!;
    const still = full.filter((r) => !r.t.r);
    return !along.length && still.length === 1 ? still[0]! : null;
  }

  /** 어림한 자리에 그대로 있는 방 모두. 그 자리들은 다시 쓰지 않는다 */
  private async all(t: Shift): Promise<KeptRoom[]> {
    const out: KeptRoom[] = [];
    for (const k of this.left) if (await this.fits(k, t)) out.push(k);
    this.taken.push(...out.map((k) => shiftPt(t, k.seed)));
    return out;
  }

  /** 점들을 재어 자리를 모은다. 자리가 쌓일 때마다 어림을 세어 본다 */
  private async walk(points: readonly { p: Pt; k: KeptRoom }[], scales = this.q.scales): Promise<void> {
    const { ground } = this;
    const most = Math.max(ground.spent + LAST, LOOKS, 2 * this.left.size);
    for (const { p, k } of points)
      for (const s of scales) {
        if (ground.spent >= most || !this.open()) return;
        let m = ground.find(k, p, s);
        if (!m) {
          await this.q.pause();
          ground.spent++;
          const c = middle(k.box);
          m = ground.at(this.q.look, k, p, { s, x: p.x - s * c.x, y: p.y - s * c.y });
        }
        if (m) this.meet(m, s, k.vp?.handle ?? '');
        if (this.spots.length < this.due) continue;
        this.due = Math.ceil(this.spots.length * 1.6);
        while ((await this.pick(3)) && this.open());
      }
  }

  async run(): Promise<void> {
    await this.search();
    if (this.crowd && !this.out.length) this.vague = true;
  }

  private async search(): Promise<void> {
    if (!this.open()) return;
    const first = [...this.left];
    for (const vp of new Map(first.map((k) => [k.vp?.handle ?? '', k])).values()) for (const s of this.q.scales) for (const m of [...this.ground.of(vp, s)]) this.meet(m, s, vp.vp?.handle ?? '');
    // 같은 이름은 한 번씩, 드문 이름부터
    const named = new Map(first.flatMap((k) => (k.text && k.drawn && this.q.names.has(nameKey(k.drawn)) ? [[nameKey(k.drawn), k] as const] : [])));
    const at = [...named].map(([key, k]) => ({ k, at: this.q.names.get(key)! })).sort((a, b) => a.at.length - b.at.length);
    await this.walk(at.flatMap(({ k, at: list }) => list.map(({ c }) => ({ p: c, k }))));
    while (this.open() && (await this.pick(2)));
    // 이름으로 볼 수 있는 방이 넉넉했으면 벽을 보지 않는다
    const known = first.filter((k) => k.drawn && named.has(nameKey(k.drawn))).length;
    if (!this.open() || known >= Math.max(3, first.length / 2)) return;
    for (const s of this.q.scales) {
      const lone = [...this.left].filter((k) => this.lonely.has(k));
      if (lone.length < 2) return;
      const big = lone.reduce((m, k) => (sides(k.box)[1] > sides(m.box)[1] ? k : m));
      const thin = lone.map((k) => sides(k.box)[0]).sort((a, b) => a - b);
      const beside = await this.q.walls([0.5 * thin[0]! * s, 1.5 * sides(big.box)[1] * s], 0.25 * thin[thin.length >> 1]! * s);
      await this.walk(beside.map((p) => ({ p, k: big })), [s]);
      while (this.open() && (await this.pick(2)));
    }
  }
}

const sameArea = (a: KeptRoom, b: KeptRoom): boolean => Math.abs(a.raw - b.raw) <= 1e-6 * a.raw && Math.abs(a.full - b.full) <= 1e-6 * a.full;

/** 묶음을 이룰 만한 방들: 가장 가까운 방 셋 가운데 제자리에 있는 이웃(stays)이 하나까지다. 제 크기의 반보다 멀면 이웃이 아니라 옆 평면이다. 일의 양: 보는 방 × 모든 방 */
export function loneOf(left: readonly KeptRoom[], stays: readonly KeptRoom[]): Set<KeptRoom> {
  const there = new Set(stays);
  const all = [...left, ...stays];
  return new Set(
    left.filter((k) => {
      /** 가까운 것부터 셋 */
      const near: { k: KeptRoom; d: number }[] = [];
      for (const o of all) {
        const d = o === k ? Infinity : farOf(k, o);
        if (d >= (near[2]?.d ?? Infinity)) continue;
        near.splice(near.findIndex((x) => x.d > d) >>> 0, 0, { k: o, d });
        near.length = Math.min(near.length, 3);
      }
      return near.filter((x) => there.has(x.k) && apart(k.box, x.k.box) <= 0.5 * sides(k.box)[1]).length < 2;
    }),
  );
}

/**
 * 제자리에 없는 방들(lone과 more)을 함께 움직인 묶음으로 나눈다. lone = 묶음을 이룰 만한 방, more = 묶음이 정해진 뒤 함께 갈 수 있는 방, stays = 제자리에 있는 방,
 * taken = 그 방들의 지금 자리. vague = 맞는 어림이 여럿이라 고르지 못했다
 */
export async function groupsOf(q: Field, ground: Ground, lone: ReadonlySet<KeptRoom>, more: readonly KeptRoom[], stays: readonly KeptRoom[], taken: readonly Pt[]): Promise<{ groups: Group[]; vague: boolean }> {
  const s = new Splitter(q, ground, [...lone, ...more], lone, stays, [...taken]);
  await s.run();
  return { groups: s.out, vague: s.vague };
}

/** 앞 방을 거울에 비친 것(x를 뒤집음) */
const mirror = (k: KeptRoom): KeptRoom => {
  const flip = (p: Pt): Pt => ({ x: -p.x, y: p.y });
  const { minX, minY, maxX, maxY } = k.box;
  return { ...k, seed: flip(k.seed), box: { minX: -maxX, minY, maxX: -minX, maxY }, spots: k.spots.map(flip), text: k.text && { ...k.text, c: flip(k.text.c) } };
};
/**
 * 제자리에도, 함께 움직인 묶음에도 없는 방들 가운데 평면째로 거울에 비친 방들(783차): 거울에 비춘 방들로 묶음을 찾는다. 뒤집힌 판은 따라가지 않으므로 그렇다고 말할 때만 쓴다.
 * 돌리거나 옮긴 것으로 맞으면 앞서 묶음이 되었으므로 여기서 맞는 것은 뒤집어야만 맞는 것이다. 둘뿐이면 우연히 맞을 수 있어 말하지 않는다
 */
export async function mirroredOf(q: Field, left: readonly KeptRoom[], stays: readonly KeptRoom[], taken: readonly Pt[]): Promise<KeptRoom[]> {
  const lone = loneOf(left, stays);
  if (lone.size < 3) return [];
  const back = new Map(left.map((k) => [mirror(k), k] as const));
  const [some, more]: [Set<KeptRoom>, KeptRoom[]] = [new Set(), []];
  for (const [m, k] of back) if (lone.has(k)) some.add(m);
    else more.push(m);
  const ground = new Ground();
  // 거울에 비추지 않고도 맞는 자리가 있으면(여럿이라 고르지 못한 것까지) 뒤집힌 것이 아니라 똑같은 다른 평면일 수 있다
  const plain = await groupsOf(q, ground, lone, left.filter((k) => !lone.has(k)), stays, taken);
  if (plain.vague || plain.groups.length) return [];
  const { groups } = await groupsOf(q, new Ground(), some, more, stays.map(mirror), taken);
  return groups.flatMap((g) => (g.rooms.length > 2 ? g.rooms.map((m) => back.get(m)!) : []));
}

/** 방마다 어느 묶음을 따라 견줄지: 제 묶음, 묶음에 들지 않은 방(벽이 바뀐 방)은 가장 가까운 방의 묶음. 그 평면의 크기보다 먼 방은 첫 묶음 */
export function partsOf(rooms: readonly KeptRoom[], groups: readonly Group[]): Map<KeptRoom, Group> {
  const own = new Map(groups.flatMap((g) => g.rooms.map((k) => [k, g] as const)));
  const reach = new Map(groups.map((g) => [g, sides(planOf(g.rooms))[1]]));
  return new Map(
    rooms.map((k) => {
      let best = own.get(k);
      let far = Infinity;
      if (!best)
        for (const [o, g] of own) {
          const d = farOf(k, o);
          if (d < far && (g === groups[0] || apart(k.box, o.box) <= reach.get(g)!)) [best, far] = [g, d];
        }
      return [k, best ?? groups[0]!];
    }),
  );
}
