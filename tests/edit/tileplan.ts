/**
 * 784차 검토: 닫힌 도형이 서로 변을 맞댄 견줌 도면(방의 경계 · 나란한 장 · 원둘레의 부채꼴). 모눈의 칸을 모아 도형을 지으므로, 모눈의 변마다 안쪽이 어느 쪽인지는 양옆의
 * 칸이 그 도형에 들었는지로 바로 안다. 앱의 셈(도는 쪽, 감은 수)은 쓰지 않는다
 */
import type { V3 } from './qtyplan';
import { type Look, type Made, type Plan, arc, circle, ellipse, insert, line, poly, poly3, rng } from './qtyplan';
import { type Count, type Drawn, blank, tally } from './tally';

interface Row { widths: number[]; ring: boolean; spans: Map<string, Drawn[]> }
/** 도형의 꼭짓점: 자리와, 다음 꼭짓점까지의 볼록도 */
type Ring = V3[];
const TAU = 2 * Math.PI;

export function tilePlan(seed: number, ways: Map<string, number>): { plan: Plan; parts: Map<string, Count> } {
  const r = rng(seed);
  const way = (w: string): void => void ways.set(w, (ways.get(w) ?? 0) + 1);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!;
  const int = (n: number): number => Math.floor(r() * n);
  const of = (a: number, b: number): number => a + (b - a) * r();
  const items: Made[] = [];
  const blocks: Plan['blocks'] = {};
  const layerOf = (): string => (r() < 0.9 ? '구적' : '벽');
  const far = pick([0, 0, 5e6, 215_431_207.25]);
  way(`원점에서 ${far ? far.toExponential(0) : 0}`);
  const spin = pick([0, 0, Math.PI / 4, of(0, 6)]);
  /** 도면 전체를 돌려 놓는다 */
  const at = (x: number, y: number): V3 => [far + x * Math.cos(spin) - y * Math.sin(spin), far * 1.7 + x * Math.sin(spin) + y * Math.cos(spin), 0];
  const note = (row: Row, layer: string, s: Drawn): void => void (row.spans.get(layer) ?? (row.spans.set(layer, []), row.spans.get(layer)!)).push(s);

  /** 블록에 넣어 돌리고 늘리고 뒤집어 제자리에 놓는다 */
  const boxed = (layer: string, make: (into: (p: V3) => V3, flip: boolean, l: Look) => Made, deep: number): Made => {
    const put = (inner: typeof make, look: Look, spot: V3): Made => {
      const [s, flip, rot] = [pick([1, 2, 0.5, 25.4]), r() < 0.5, of(0, 6)];
      const [c, n] = [Math.cos(rot), Math.sin(rot)];
      const name = `B${Object.keys(blocks).length}`;
      blocks[name] = { items: [] };
      const into = (p: V3): V3 => ((x, y): V3 => [((flip ? -1 : 1) * (x * c + y * n)) / s, (y * c - x * n) / s, p[2]])(p[0] - spot[0], p[1] - spot[1]);
      blocks[name]!.items.push(inner(into, flip, {}));
      way(flip ? '거울 블록' : '블록');
      return insert(name, { at: spot, rot, scale: [flip ? -s : s, s, s] }, look);
    };
    const spot = at(of(-50, 50), of(-50, 50));
    if (!deep) return put(make, { layer }, spot);
    way('블록 안의 블록');
    return put((into, flip, l) => put((q, f2, l2) => make((p) => q(into(p)), flip !== f2, l2), l, [of(-5, 5), of(-5, 5), 0]), { layer }, spot);
  };
  /** 끝이 될 수 있는 점들. 새로 나눈 자리는 이것들에서 떨어져 있어야 한다: 0.002 안에서 엇갈린 끝은 맞닿은 것으로 치므로 답이 갈린다 */
  const ends: V3[] = [];
  const clear = (p: V3): boolean => !ends.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01) && ends.push(p) > 0;
  /** 닫힌 도형 하나를 여러 꼴로 그린다. ring은 안쪽을 왼쪽에 두고 돈다 */
  const draw = (layer: string, ring0: Ring): Made => {
    let ring = ring0;
    if (r() < 0.5) {
      way('시계 방향');
      ring = ring.map((_, i): V3 => ((p, q) => [p[0], p[1], -q[2]])(ring0[ring0.length - 1 - i]!, ring0[(2 * ring0.length - 2 - i) % ring0.length]!));
    }
    // 곧은 변을 아무 데서나 잘게 나눈다: 꼭짓점이 많은 도형
    if (r() < 0.15) {
      way('꼭짓점이 많은 도형');
      ring = ring.flatMap((p, i): V3[] => {
        const q = ring[(i + 1) % ring.length]!;
        const cuts = p[2] ? [] : Array.from({ length: 5 + int(5) }, () => of(0.02, 0.98)).sort((a, b) => a - b);
        return [p, ...cuts.map((t): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0]).filter(clear)];
      });
    }
    const k = int(ring.length);
    ring = [...ring.slice(k), ...ring.slice(0, k)];
    const open = r() < 0.2;
    if (open) way('닫혔다고 적지 않고 처음으로 돌아온 폴리선');
    const bent = ring.some((v) => v[2]);
    const make = (pts: Ring, l: Look): Made => poly(open ? [...pts, [pts[0]![0], pts[0]![1], 0]] : pts, !open, l);
    const how = pick(['그대로', '그대로', '엎은 것', '블록', '블록', '겹겹 블록', ...(bent ? [] : ['3D 폴리선'])]);
    way(`닫힌 도형: ${how}${bent ? '(호)' : ''}`);
    if (how === '엎은 것') return make(ring.map(([x, y, b]): V3 => [-x, y, -b]), { layer, up: [0, 0, -1] });
    if (how === '3D 폴리선') return poly3((open ? [...ring, ring[0]!] : ring).map(([x, y]): V3 => [x, y, 0]), !open, { layer });
    if (how === '그대로') return make(ring, { layer });
    return boxed(layer, (into, flip, l) => make(ring.map(([x, y, b]): V3 => ((q): V3 => [q[0], q[1], flip ? -b : b])(into([x, y, 0]))), l), how === '겹겹 블록' ? 1 : 0);
  };

  // --- 네모난 모눈 ---
  const [nx, ny] = [3 + int(3), 3 + int(2)];
  const [X, Y] = [nx, ny].map((n) => Array.from({ length: n }, () => pick([1, 2.4, 7.3, of(0.8, 9)])));
  const [xs, ys] = [X!, Y!].map((l) => l.reduce((a, w) => [...a, a.at(-1)! + w], [0]));
  const across = Array.from({ length: ny + 1 }, (): Row => ({ widths: X!, ring: false, spans: new Map() }));
  const upward = Array.from({ length: nx + 1 }, (): Row => ({ widths: Y!, ring: false, spans: new Map() }));
  const g = (i: number, j: number): V3 => at(xs![i]!, ys![j]!);
  type Node = [number, number];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) ends.push(g(i, j));
  /** 꼭짓점들을 이은 변마다 줄에 적는다. has = 칸이 도형에 들었는지, null이면 안쪽을 정할 수 없는 도형 */
  const record = (layer: string, m: Made, nodes: readonly Node[], has: ((i: number, j: number) => boolean) | null, shut = true): void => {
    nodes.slice(0, shut ? undefined : -1).forEach(([i, j], k) => {
      const [p, q] = nodes[(k + 1) % nodes.length]!;
      if (i !== p && j !== q) return;
      const flat = j === q;
      const row = flat ? across[j]! : upward[i]!;
      const [a, b] = flat ? [Math.min(i, p), Math.max(i, p)] : [Math.min(j, q), Math.max(j, q)];
      const side = (c: number): number => {
        if (!has) return 0;
        const [l, w] = flat ? [has(c, j), has(c, j - 1)] : [has(i - 1, c), has(i, c)];
        return l === w ? 0 : l ? 1 : -1;
      };
      note(row, layer, { a, b, solo: false, owner: m.e.handle, ...(shut ? { shape: m.e.handle, side } : {}) });
    });
  };
  const ringOf = (nodes: readonly Node[]): Ring => nodes.map(([i, j]): V3 => ((p): V3 => [p[0], p[1], 0])(g(i, j)));
  const put = (nodes: Node[], has: ((i: number, j: number) => boolean) | null, layer = layerOf()): void => {
    const m = draw(layer, ringOf(nodes));
    items.push(m);
    record(layer, m, nodes, has);
  };
  const seen = new Set<string>();
  /** 칸들의 테두리를 안쪽을 왼쪽에 두고 따라간다. 한 꼭짓점에서 만난 두 칸은 한 붓으로 잇는다. 구멍이 있으면 null */
  const trace = (cells: ReadonlySet<string>): Node[] | null => {
    const has = (i: number, j: number): boolean => cells.has(`${i},${j}`);
    const from = new Map<string, Node[]>();
    let n = 0;
    const edge = (a: Node, b: Node): void => void (n++, (from.get(a.join()) ?? (from.set(a.join(), []), from.get(a.join())!)).push(b));
    for (const c of cells) {
      const [i, j] = c.split(',').map(Number) as Node;
      if (!has(i, j - 1)) edge([i, j], [i + 1, j]);
      if (!has(i + 1, j)) edge([i + 1, j], [i + 1, j + 1]);
      if (!has(i, j + 1)) edge([i + 1, j + 1], [i, j + 1]);
      if (!has(i - 1, j)) edge([i, j + 1], [i, j]);
    }
    const out: Node[] = [];
    let at0 = [...from.keys()][0]!.split(',').map(Number) as Node;
    let was: Node = [0, 0];
    for (let k = 0; k < n; k++) {
      const l = from.get(at0.join())!;
      // 갈림길에서는 오른쪽으로 꺾어 맞은편 칸으로 건너간다
      const turn = ([p, q]: Node): number => was[0] * (q - at0[1]) - was[1] * (p - at0[0]);
      const next = l.length > 1 ? l.reduce((a, b) => (turn(b) < turn(a) ? b : a)) : l[0];
      if (!next) return null;
      l.splice(l.indexOf(next), 1);
      out.push(at0);
      was = [next[0] - at0[0], next[1] - at0[1]];
      at0 = next;
    }
    if (at0.join() !== out[0]!.join()) return null;
    // 곧게 지나는 꼭짓점은 더러 남긴다
    return out.filter(([i, j], k) => {
      const [a, b] = [out.at(k - 1)!, out[(k + 1) % out.length]!];
      return (i - a[0]) * (b[1] - j) !== (j - a[1]) * (b[0] - i) || r() < 0.3;
    });
  };
  const cover = (cells: ReadonlySet<string>): void => {
    const key = [...cells].sort().join(' ');
    const nodes = seen.has(key) ? null : trace(cells);
    if (!nodes) return;
    seen.add(key);
    if (new Set(nodes.map(String)).size < nodes.length) way('한 꼭짓점에서 만난 두 칸');
    put(nodes, (i, j) => cells.has(`${i},${j}`));
  };
  // 모눈을 남김없이 나눈다
  const left = new Set(Array.from({ length: nx * ny }, (_, k) => `${k % nx},${Math.floor(k / nx)}`));
  const grow = (want: number, free: ReadonlySet<string>): Set<string> => {
    const cells = new Set([pick([...free])]);
    while (cells.size < want) {
      const near = [...cells].flatMap((c) => ((i, j) => [`${i + 1},${j}`, `${i - 1},${j}`, `${i},${j + 1}`, `${i},${j - 1}`, ...(r() < 0.1 ? [`${i + 1},${j + 1}`] : [])])(...(c.split(',').map(Number) as Node))).filter((c) => free.has(c) && !cells.has(c));
      if (!near.length) break;
      cells.add(pick(near));
    }
    return cells;
  };
  const whole = new Set(left);
  while (left.size) {
    const cells = grow(1 + int(4), left);
    for (const c of cells) left.delete(c);
    if (r() < 0.9) cover(cells);
  }
  // 나눈 것과 겹치는 도형
  for (let k = int(3); k > 0; k--) (way('같은 쪽에서 겹친 도형'), cover(grow(1 + int(6), whole)));
  const [i0, j0] = [int(nx - 2), int(ny - 2)];
  const block = (w: number, h: number) => (i: number, j: number): boolean => i >= i0 && i < i0 + w && j >= j0 && j < j0 + h;
  const odd = pick(['', '', '구멍을 이은 것', '삐져나갔다 되돌아온 것', '엇갈린 8자', '나비넥타이', '넓이 없는 것', '두 번 돈 것']);
  if (odd) way(odd);
  if (odd === '구멍을 이은 것') put([[i0, j0], [i0 + 1, j0], [i0 + 1, j0 + 1], [i0 + 1, j0 + 2], [i0 + 2, j0 + 2], [i0 + 2, j0 + 1], [i0 + 1, j0 + 1], [i0 + 1, j0], [i0 + 3, j0], [i0 + 3, j0 + 3], [i0, j0 + 3]], (i, j) => block(3, 3)(i, j) && !(i === i0 + 1 && j === j0 + 1));
  else if (odd === '삐져나갔다 되돌아온 것') put([[i0, j0], [i0 + 3, j0], [i0 + 2, j0], [i0 + 2, j0 + 2], [i0, j0 + 2]], block(2, 2));
  // 같은 두 칸을 엇갈리지 않게 이은 것이 있으면 선이 모두 같아 꼭 같은 것이 된다
  else if (odd === '엇갈린 8자' && !seen.has([`${i0},${j0}`, `${i0 + 1},${j0 + 1}`].sort().join(' '))) put([[i0 + 1, j0 + 1], [i0, j0 + 1], [i0, j0], [i0 + 1, j0], [i0 + 1, j0 + 1], [i0 + 1, j0 + 2], [i0 + 2, j0 + 2], [i0 + 2, j0 + 1]], null);
  else if (odd === '나비넥타이') put([[i0, j0], [i0 + 1, j0], [i0, j0 + 1], [i0 + 1, j0 + 1]], null);
  else if (odd === '넓이 없는 것') put([[i0, j0], [i0 + 2, j0]], null);
  else if (odd === '두 번 돈 것') put([0, 1].flatMap((): Node[] => [[i0, j0], [i0 + 2, j0], [i0 + 2, j0 + 1], [i0, j0 + 1]]), null);
  // 덧그은 선
  for (let k = int(6); k > 0; k--) {
    const flat = r() < 0.5;
    const n = flat ? nx : ny;
    const [a, w] = [int(n), 1 + int(3)];
    const b = Math.min(n, a + w);
    const c = int((flat ? ny : nx) + 1);
    const nodes: Node[] = flat ? [[a, c], [b, c]] : [[c, a], [c, b]];
    const layer = layerOf();
    const m = line(g(...nodes[0]!), g(...nodes[1]!), { layer });
    way('덧그은 선');
    items.push(m);
    note(flat ? across[c]! : upward[c]!, layer, { a, b, solo: true, owner: m.e.handle });
  }

  // --- 둥근 모눈 ---
  const n = 5 + int(5);
  const angles = Array.from({ length: n }, () => of(0.5, 1.5)).reduce((a, w) => [...a, a.at(-1)! + w], [0]).map((a, _, l) => (a / l.at(-1)!) * TAU);
  const radii = [pick([1, 5]), 0, 0, 0].reduce<number[]>((a, v) => [...a, v || a.at(-1)! + pick([1, 3, of(1, 9)])], []);
  const [cx, cy] = [-60, 40];
  const wide = (s: number): number => angles[s + 1]! - angles[s]!;
  const rounds = radii.map((q): Row => ({ widths: Array.from({ length: n }, (_, s) => wide(s) * q), ring: true, spans: new Map() }));
  const spokes = Array.from({ length: n }, (): Row => ({ widths: radii.slice(1).map((q, i) => q - radii[i]!), ring: false, spans: new Map() }));
  const polar = (k: number, s: number): V3 => ((a) => at(cx + radii[k]! * Math.cos(a), cy + radii[k]! * Math.sin(a)))(angles[s % n]! + (s >= n ? TAU : 0));
  for (let k = 0; k < radii.length; k++) for (let s = 0; s < n; s++) ends.push(polar(k, s));
  const sweep = (s: number, w: number): number => Array.from({ length: w }, (_, i) => wide((s + i) % n)).reduce((a, b) => a + b, 0);
  const sector = (q0: number, q1: number, s: number, w: number): void => {
    const key = [q0, q1, s, w].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const layer = layerOf();
    const cut = w > 1 && r() < 0.4 ? 1 + int(w - 1) : w;
    if (cut < w) way('나눠 그린 호');
    const node = (k: number, t: number, bulge: number): V3 => ((p): V3 => [p[0], p[1], bulge])(polar(k, t));
    const bend = (t: number, u: number, d: number): number => d * Math.tan(sweep(t % n, u - t) / 4);
    const ring: Ring = [node(q0, s, 0), node(q1, s, bend(s, s + cut, 1)), ...(cut < w ? [node(q1, s + cut, bend(s + cut, s + w, 1))] : []), node(q1, s + w, 0), node(q0, s + w, bend(s, s + w, -1))];
    const m = draw(layer, ring);
    items.push(m);
    const has = (q: number, t: number): boolean => q >= q0 && q < q1 && (((t - s) % n) + n) % n < w;
    const both = { solo: false, owner: m.e.handle, shape: m.e.handle };
    /** 둥근 줄의 안쪽 칸은 q = k − 1, 바깥 칸은 k */
    const inOut = (k: number) => (c: number): number => (has(k - 1, c) === has(k, c) ? 0 : has(k - 1, c) ? 1 : -1);
    const beside = (t: number) => (c: number): number => (has(c, t) === has(c, t - 1) ? 0 : has(c, t) ? 1 : -1);
    for (const [k, a, b] of [[q0, s, s + w], [q1, s, s + cut], ...(cut < w ? [[q1, s + cut, s + w]] : [])] as [number, number, number][]) note(rounds[k]!, layer, { ...both, a: a % n, b: (a % n) + b - a, side: inOut(k) });
    for (const t of [s % n, (s + w) % n]) note(spokes[t]!, layer, { ...both, a: q0, b: q1, side: beside(t) });
  };
  // 고리마다 부채꼴로 나눈다
  for (let q = 0; q < 3; q++) for (let s = int(n), rest = n; rest > 0; ) {
    const w = Math.min(rest, 1 + int(n - 1), n - 1);
    if (r() < 0.8) sector(q, q + 1, s % n, w);
    s += w;
    rest -= w;
  }
  for (let k = int(3); k > 0; k--) (way('같은 쪽에서 겹친 부채꼴'), sector(...((q) => [q, q + 1 + int(3 - q)] as [number, number])(int(3)), int(n), 1 + int(n - 1)));
  radii.forEach((q, k) => {
    if (r() < 0.5) return;
    const layer = layerOf();
    const c = at(cx, cy);
    const how = pick(['원', '온 타원', '두 호의 폴리선', '블록 안의 원']);
    way(`닫힌 원: ${how}`);
    const cut = 1 + int(n - 1);
    const bend = (t: number, w: number): number => Math.tan(sweep(t, w) / 4);
    const m = how === '원' ? circle(c, q, { layer }) : how === '온 타원' ? ellipse(c, [0, q, 0], 1, 0, TAU, { layer }) : how === '블록 안의 원' ? boxed(layer, (into, _f, l) => ((o, e): Made => circle(o, Math.hypot(e[0] - o[0], e[1] - o[1]), l))(into(c), into(polar(k, 0))), 0) : draw(layer, [((p): V3 => [p[0], p[1], bend(0, cut)])(polar(k, 0)), ((p): V3 => [p[0], p[1], bend(cut, n - cut)])(polar(k, cut))]);
    items.push(m);
    const whole1 = { owner: m.e.handle, shape: m.e.handle, side: () => 1 };
    if (how === '두 호의 폴리선') for (const [a, b] of [[0, cut], [cut, n]] as const) note(rounds[k]!, layer, { ...whole1, a, b, solo: false });
    else note(rounds[k]!, layer, { ...whole1, a: 0, b: n, solo: true });
  });
  for (let k = int(5); k > 0; k--) {
    const [q, s, w, layer] = [int(4), int(n), 1 + int(n - 1), layerOf()];
    const a = angles[s]! + spin;
    const m = arc(at(cx, cy), radii[q]!, a, a + sweep(s, w), { layer });
    way('덧그은 호');
    items.push(m);
    note(rounds[q]!, layer, { a: s, b: s + w, solo: true, owner: m.e.handle });
  }

  for (let i = items.length - 1; i > 0; i--) {
    const j = int(i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  const rank = new Map(items.map((m, i) => [m.e.handle, i]));
  const parts = new Map<string, Count>();
  for (const row of [...across, ...upward, ...rounds, ...spokes])
    for (const [layer, spans] of row.spans) {
      if (!parts.has(layer)) parts.set(layer, blank());
      tally(parts.get(layer)!, row.widths, row.ring, spans, rank);
      // 이웃만 하여 봐준 변이 얼마나 되는지
      for (let c = 0; c < row.widths.length; c++) {
        const l = spans.filter((s) => (c >= s.a && c < s.b) || (row.ring && c + row.widths.length < s.b));
        if (new Set(l.filter((s) => s.shape && s.side!(c)).map((s) => s.side!(c))).size > 1) way(`맞댄 변(겹 ${Math.min(l.length, 4)})`);
      }
    }
  return { plan: { layers: { '0': {}, 구적: {}, 벽: {} }, blocks, items }, parts };
}
