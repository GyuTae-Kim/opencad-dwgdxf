/**
 * 배근도에서 글이 가리키는 철근과 놓이는 범위 찾기(REBAR — 813차). 자리는 모두 실제의 mm다. 하나로 정해지지 않으면 고르지 않는다: 사람이 잇는다. 규칙은 모두 정한 것이다
 *  - 지시선이나 화살표가 있으면 그 끝에 닿은 선이다. 없으면 글과 나란하고 글의 옆에 있는 선 가운데 가장 가까운 것. 둘째가 글자 높이의 절반도 더 멀지 않으면 모른다
 *  - 양 끝에 화살이나 점이 있는 선과 치수는 범위다. 글이 치수에 적혔거나 범위에 붙어 있으면(814차) 그 범위의 안쪽을 직각으로 지나는 선 가운데 철근이라는 근거가 있는 것 하나다: 다른 글이 가리킨 철근의 도면층, 이름이 철근인 도면층, 지나는 데 놓인 점
 *  - 그 선이 곧고 짧으면(1.5 m까지) 옆에서 본 늑근일 수 있어 모른다: 모양은 단면에 있다. 점이 놓였으면 범위의 표시라 철근이다
 *  - 범위는 철근의 가장 긴 변과 직각으로 만나는 것이다. 하나일 때만 잇는다
 *  - 같은 도면층에서 끝이 맞닿은 선들은 한 가닥이다(갈고리를 따로 그린 것). 셋이 모이면 잇지 않는다
 * 일의 양: 글마다 둘레의 선, 철근마다 그 변을 지나는 선
 */
import type { Vec2 } from '../../core/model';
import { Grid, boxGap, cross, dot, far, meets, sub, toSeg, unit } from '../runs/plane';
import { leadFinder } from '../runs/lead';
import type { Said } from './words';
import { TOUCH } from './shape';

/** 철근이나 범위일 수 있는 선 하나 */
export interface Wire {
  h: string;
  layer: string;
  pts: Vec2[];
}
export interface Word {
  h: string;
  said: Said;
  ring: Vec2[];
  tall: number;
  tips: Vec2[];
  /** 치수에 적힌 글이면 그 치수 */
  dim?: string;
}
/** 치수의 재는 두 점을 잇는 치수선 */
export interface Gauge {
  h: string;
  a: Vec2;
  b: Vec2;
}
export interface Found {
  word: Word;
  /** 철근의 선들. 없거나 여럿이거나 글이 범위에 붙어 있으면 비었다 */
  bar: string[];
  /** 범위. 없거나 여럿이면 비었다 */
  spans: string[];
  /** 이은 범위와 한 줄에 놓였지만 이 철근을 지나지 않고 다른 글의 것도 아닌 범위들 */
  beyond: string[];
}
interface Chain {
  id: number;
  wires: Wire[];
  /** 가장 긴 곧은 토막 */
  main: [Vec2, Vec2];
  span: boolean;
}
/** 이름이 철근인 도면층 */
const BAR_LAYER = /철근|배근|REBAR|REINF|(?:^|[^A-Z])(?:BARS?|RB|RFT|STEEL)(?:$|[^A-Z])|鉄筋|配筋|钢筋|鋼筋/i;
/** 이보다 짧은 곧은 선은 옆에서 본 늑근일 수 있다(mm) */
const TIE = 1500;

/** marks = 화살 · 점처럼 선의 끝에 놓인 작은 것들의 자리 */
export function findBars(words: readonly Word[], wires: readonly Wire[], gauges: readonly Gauge[], marks: readonly Vec2[]): Found[] {
  if (!words.length) return [];
  const h = [...words.map((w) => w.tall)].sort((a, b) => a - b)[words.length >> 1]!;
  const cell = Math.max(50, 4 * h);
  const long = (w: Wire): number => w.pts.slice(1).reduce((n, p, i) => n + far(p, w.pts[i]!), 0);
  const tiny = new Set(wires.filter((w) => long(w) <= 1.5 * h));
  // 끝에 놓인 작은 것. 화살은 끝에 짧은 선이 둘이고, 빗금은 가운데가 끝에 놓인다. 짧은 선이 하나면 따로 그린 갈고리다
  const spots = new Grid<{ p: Vec2; u: Vec2 | null; end: boolean }>(cell);
  for (const w of tiny) {
    const [a, b] = [w.pts[0]!, w.pts.at(-1)!];
    const u = unit(sub(b, a));
    for (const p of [a, b]) spots.put({ p, u, end: true }, p, p);
    ((m) => spots.put({ p: m, u, end: false }, m, m))({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  for (const p of marks) spots.put({ p, u: null, end: false }, p, p);
  const seen = (p: Vec2): { u: Vec2 | null; end: boolean }[] => [...spots.near(p, p)].filter((s) => far(s.p, p) <= Math.max(TOUCH, 0.05 * h));
  const tipped = (p: Vec2, u: Vec2): boolean => {
    const on = seen(p).filter((s) => !s.u || Math.abs(cross(s.u, u)) > 0.1);
    return on.some((s) => !s.end) || on.length > 1;
  };

  // 끝이 맞닿은 선들을 한 가닥으로
  const ends = new Grid<{ w: Wire; p: Vec2 }>(cell);
  for (const w of wires) if (!tiny.has(w) || long(w) > TOUCH) for (const p of [w.pts[0]!, w.pts.at(-1)!]) ends.put({ w, p }, p, p);
  const up = new Map<Wire, Wire>();
  const root = (w: Wire): Wire => {
    let r = w;
    while (up.has(r)) r = up.get(r)!;
    return r;
  };
  for (const w of wires)
    for (const p of [w.pts[0]!, w.pts.at(-1)!]) {
      const met = [...ends.near(p, p)].filter((x) => x.w !== w && x.w.layer === w.layer && far(x.p, p) <= TOUCH);
      // 점이나 빗금이 놓인 데는 두 범위가 맞닿은 데다
      if (met.length !== 1 || far(w.pts[0]!, w.pts.at(-1)!) <= TOUCH || seen(p).some((s) => !s.end)) continue;
      const [a, b] = [root(w), root(met[0]!.w)];
      if (a !== b) up.set(a, b);
    }
  const by = new Map<Wire, Wire[]>();
  for (const w of wires) ((r) => ((l) => (l ? void l.push(w) : void by.set(r, [w])))(by.get(r)))(root(w));
  const chains: Chain[] = [...by.values()].map((list, id) => {
    let main: [Vec2, Vec2] = [list[0]!.pts[0]!, list[0]!.pts[1]!];
    for (const w of list) w.pts.slice(1).forEach((q, i) => far(w.pts[i]!, q) > far(...main) + 1e-9 && (main = [w.pts[i]!, q]));
    const u = unit(sub(main[1], main[0]));
    return { id, wires: list, main, span: list.length === 1 && list[0]!.pts.length === 2 && !tiny.has(list[0]!) && tipped(main[0], u) && tipped(main[1], u) };
  });
  const segs = new Grid<{ c: Chain; p: Vec2; q: Vec2 }>(cell);
  for (const c of chains) for (const w of c.wires) w.pts.slice(1).forEach((q, i) => segs.put({ c, p: w.pts[i]!, q }, w.pts[i]!, q));
  const lines = new Grid<{ g: Gauge }>(cell);
  for (const g of gauges) lines.put({ g }, g.a, g.b);

  const sticks = wires.flatMap((w) => w.pts.slice(1).map((q, i) => ({ p: w.pts[i]!, q, layer: w.layer, w })));
  const drawn = leadFinder(sticks, h, false);
  const own = new Map(sticks.map((s, i) => [i, s.w]));

  /** 지시선의 끝에 닿은 가닥 */
  const at = (p: Vec2, w: Word, not: ReadonlySet<Wire>): Chain[] => {
    const near = new Map<Chain, number>();
    for (const s of segs.near(p, p)) if (!s.c.wires.some((x) => not.has(x) || tiny.has(x) && s.c.wires.length === 1)) near.set(s.c, Math.min(near.get(s.c) ?? Infinity, toSeg(p, s.p, s.q).d));
    const list = [...near].filter(([, d]) => d <= 0.6 * w.tall).sort((a, b) => a[1] - b[1]);
    // 꼭 닿은 것이 하나면 그것이다
    const on = list.filter(([, d]) => d <= Math.max(TOUCH, 0.05 * w.tall));
    return (on.length === 1 ? on : list).map(([c]) => c);
  };
  /** 글의 받침에서 이어진 지시선 같은 가닥인지. u = 글의 방향 */
  const led = (c: Chain, u: Vec2): boolean =>
    c.wires.some((w) => w.pts.slice(1).some((q, i) => far(q, w.pts[i]!) > h && ((v) => Math.abs(cross(u, v)) > 0.1 && Math.abs(dot(u, v)) > 0.1)(unit(sub(q, w.pts[i]!))))) ||
    c.wires.some((w) => [w.pts[0]!, w.pts.at(-1)!].some((p) => [...segs.near(p, p)].some((s) => s.c !== c && !s.c.span && !s.c.wires.every((x) => tiny.has(x)) && toSeg(p, s.p, s.q).d <= TOUCH)));
  /** 글의 옆에 나란한 가닥. 치수선이 더 가까우면 그 치수 */
  const beside = (w: Word): Chain[] | string => {
    const [a, b, c, d] = w.ring as [Vec2, Vec2, Vec2, Vec2];
    const wide = far(a, b);
    const u = unit(sub(b, a));
    const m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
    const near = new Map<Chain, number>();
    const reach = [a, b, c, d].map((p) => ({ x: m.x + (p.x - m.x) * 1.1 + Math.sign(p.x - m.x) * 1.3 * w.tall, y: m.y + (p.y - m.y) * 1.1 + Math.sign(p.y - m.y) * 1.3 * w.tall }));
    const hit = new Set([...segs.near(reach[0]!, reach[1]!), ...segs.near(reach[3]!, reach[2]!), ...segs.near(m, m)]);
    for (const s of hit) {
      const v = sub(s.q, s.p);
      const l = Math.hypot(v.x, v.y);
      if (l < 0.5 * w.tall || Math.abs(cross(u, v)) > 0.05 * l) continue;
      const t = dot(sub(m, s.p), v) / (l * l);
      if (t < 0 || t > 1) continue;
      const gap = boxGap(w.ring, s.p, s.q);
      // 글에 바로 붙은, 글만큼 짧은 선은 글의 밑줄인지 짧은 철근인지 모른다
      if (gap <= 0.4 * w.tall && s.c.wires.length === 1 && s.c.wires[0]!.pts.length === 2 && l <= 1.15 * wide) return [];
      // 글의 받침에서 이어진 지시선일 수 있다: 비스듬한 데가 있거나 끝이 다른 선에 닿았다. 그 선을 철근으로 보지 않는다
      if (gap <= 0.9 * w.tall && l <= wide + 4 * w.tall && led(s.c, u)) return [];
      if (gap <= 1.3 * w.tall) near.set(s.c, Math.min(near.get(s.c) ?? Infinity, gap));
    }
    const list = [...near].sort((p, q) => p[1] - q[1]);
    let line = { h: '', d: 1.3 * w.tall };
    for (const { g } of new Set([...lines.near(reach[0]!, reach[1]!), ...lines.near(reach[3]!, reach[2]!), ...lines.near(m, m)])) {
      const v = sub(g.b, g.a);
      const l = Math.hypot(v.x, v.y);
      const t = dot(sub(m, g.a), v) / (l * l);
      if (Math.abs(cross(u, v)) > 0.05 * l || t < 0 || t > 1) continue;
      const d = boxGap(w.ring, g.a, g.b);
      if (d <= line.d) line = { h: g.h, d };
    }
    if (line.h && line.d < (list[0]?.[1] ?? Infinity) + 0.5 * w.tall) return !list.length || line.d + 0.5 * w.tall <= list[0]![1] ? line.h : [];
    return list.filter(([, g]) => g < list[0]![1] + 0.5 * w.tall).map(([x]) => x);
  };
  /** 철근의 긴 변과 직각으로 만나는 범위들 */
  const spansOf = (c: Chain): string[] => {
    const [p, q] = c.main;
    const u = unit(sub(q, p));
    const square = (a: Vec2, b: Vec2): boolean => Math.abs(dot(u, unit(sub(b, a)))) < 0.03;
    const touch = (a: Vec2, b: Vec2): boolean => meets(p, q, a, b) || toSeg(a, p, q).d <= TOUCH || toSeg(b, p, q).d <= TOUCH;
    const out = new Set<string>();
    for (const s of segs.near(p, q)) if (s.c !== c && s.c.span && square(s.p, s.q) && touch(s.p, s.q)) out.add(s.c.wires[0]!.h);
    for (const { g } of lines.near(p, q)) if (square(g.a, g.b) && touch(g.a, g.b)) out.add(g.h);
    return [...out];
  };

  /** 한 범위와 나란하고, 늘이면 같은 철근(main)을 지나는 다른 범위들: 그 길이만큼 더 나간 데까지. 철근을 모르면 한 줄에 놓인 것만 */
  const ranges = new Map<string, [Vec2, Vec2]>([...chains.filter((c) => c.span).map((c) => [c.wires[0]!.h, c.main] as const), ...gauges.map((g) => [g.h, [g.a, g.b]] as [string, [Vec2, Vec2]])]);
  const inLine = (h0: string, main?: Chain['main']): string[] => {
    const [p, q] = ranges.get(h0)!;
    const d = sub(q, p);
    const [a, b] = [{ x: p.x - d.x, y: p.y - d.y }, { x: q.x + d.x, y: q.y + d.y }];
    const u = unit(d);
    const off = (c: Vec2): number => cross(u, sub(c, p));
    const [lo, hi] = main ? [off(main[0]), off(main[1])].sort((x, y) => x - y) as [number, number] : [0, 0];
    const out = new Set<string>();
    const see = (k: string, x: Vec2, y: Vec2): void => {
      const [m, n] = [dot(u, sub(x, p)), dot(u, sub(y, p))];
      if (k !== h0 && Math.abs(off(x) - off(y)) <= 0.02 * far(x, y) && off(x) >= lo - 0.3 * h && off(x) <= hi + 0.3 * h && Math.max(m, n) >= -far(p, q) && Math.min(m, n) <= 2 * far(p, q)) out.add(k);
    };
    const put = (x: Vec2, y: Vec2): void => {
      for (const s of segs.near(x, y)) if (s.c.span) see(s.c.wires[0]!.h, s.p, s.q);
      for (const { g } of lines.near(x, y)) see(g.h, g.a, g.b);
    };
    put(a, b);
    // 철근을 따라 옆으로 비켜 그린 것도: 철근의 길이만큼을 범위의 두 끝에서 훑는다
    if (main) for (const c of [a, p, q, b]) ((v) => put({ x: c.x + v.x * lo, y: c.y + v.y * lo }, { x: c.x + v.x * hi, y: c.y + v.y * hi }))({ x: -u.y, y: u.x });
    return [...out];
  };

  /** 범위에 붙은 글: 그 범위. 철근은 다른 글을 다 읽은 뒤에 찾는다 */
  const held = new Map<Found, string>();
  const known = new Map<Chain, Found[]>();
  const found = words.map((word): Found => {
    const lost = (span?: string): Found => {
      const f: Found = { word, bar: [], spans: span ? [span] : [], beyond: span ? inLine(span) : [] };
      if (span) held.set(f, span);
      return f;
    };
    if (word.dim) return lost(word.dim);
    let list: Chain[] | string;
    if (word.tips.length) {
      const all = word.tips.map((p) => at(p, word, new Set()));
      // 화살이 여럿이면 모두 같은 가닥을 가리켜야 한다
      list = all[0]!.filter((c) => all.every((l) => l.includes(c)));
      if (!list.length && all.some((l) => l.length)) return lost();
    } else {
      const lead = word.ring.length === 4 ? drawn({ ring: word.ring, h: word.tall, u: unit(sub(word.ring[1]!, word.ring[0]!)) }) : null;
      list = lead ? at(lead.at, word, new Set([...lead.path, ...lead.barbs].map((i) => own.get(i)!))) : [];
      if (!list.length && word.ring.length === 4) list = beside(word);
    }
    if (typeof list === 'string') return lost(list);
    // 하나일 때만 잇는다
    const c = list.length === 1 ? list[0]! : null;
    if (!c) return lost();
    if (c.span) return lost(c.wires[0]!.h);
    const f: Found = { word, bar: c.wires.map((w) => w.h), spans: [], beyond: [] };
    known.set(c, [...(known.get(c) ?? []), f]);
    return f;
  });
  // 다른 배근의 글이 붙은 범위는 그 글의 것이다. 그것밖에 없으면 한 배근을 두 번 적은 것이다
  const owned = new Set(held.values());
  for (const [c, list] of known)
    for (const f of list) {
      if (f.word.said.gap === null) continue;
      const all = spansOf(c);
      const free = all.filter((x) => !owned.has(x));
      const spans = free.length ? free : all;
      if (spans.length === 1) [f.spans, f.beyond] = [spans, inLine(spans[0]!, c.main)];
    }
  // 0 도면층이나 선이 모두 든 도면층은 벽도 함께 그린 데라 근거가 되지 못한다
  const mixed = new Set(wires.map((w) => w.layer)).size < 2;
  const layers = new Set([...known.keys()].flatMap((c) => c.wires.flatMap((w) => (mixed || w.layer === '0' ? [] : [w.layer]))));
  for (const [f, span] of held) {
    const [a, b] = ranges.get(span)!;
    const [u, l] = [unit(sub(b, a)), far(a, b)];
    const on = new Map<Chain, boolean>();
    for (const s of segs.near(a, b)) {
      const { c } = s;
      const [p, q] = c.main;
      if (c.span || on.has(c) || c.wires.every((w) => tiny.has(w)) || Math.abs(dot(u, unit(sub(q, p)))) >= 0.03 || !(meets(p, q, a, b) || toSeg(p, a, b).d <= TOUCH || toSeg(q, a, b).d <= TOUCH)) continue;
      const v = sub(q, p);
      const t = cross(sub(p, a), v) / cross(u, v);
      const at = { x: a.x + u.x * t, y: a.y + u.y * t };
      const dotted = seen(at).some((x) => !x.u);
      // 범위의 끝에 놓인 선은 콘크리트의 겉이나 보조선이다. 다른 글이 이미 센 철근도 뺀다: 한 배근을 두 번 적은 것이면 두 번 세게 된다
      if (t <= TOUCH || t >= l - TOUCH || known.get(c)?.some((x) => x.spans.length)) continue;
      if (dotted || c.wires.some((w) => layers.has(w.layer) || BAR_LAYER.test(w.layer))) on.set(c, dotted || c.wires.length > 1 || c.wires[0]!.pts.length > 2 || far(p, q) > TIE);
    }
    const [c, sure] = [...on][0] ?? [];
    if (on.size === 1 && c && sure) [f.bar, f.beyond] = [c.wires.map((w) => w.h), inLine(span, c.main)];
  }
  // 다른 글이 잇거나 가리킨 범위는 그 글의 것이다
  const taken = new Set(found.flatMap((f) => f.spans));
  for (const f of found) f.beyond = f.beyond.filter((x) => !taken.has(x));
  return found;
}
