/**
 * 서로 걸친 해치 고리(753차): 겹친 두 객체를 골라 만든 해치처럼 고리가 서로를 가로지르면 품은 횟수(깊이)로는 칠하는 곳을 정할 수 없다.
 * 점을 품은 고리 수로 정한다 — 일반(0)은 홀수, 외부(1)는 딱 하나, 무시(2)는 하나 이상(752차에 정한 넓이의 뜻). 넓이(app/inquiry.ts)와 그림(build.ts)이 함께 쓴다.
 * 걸친 고리가 없는 해치는 이 파일의 가로 띠 훑기를 거치지 않는다(ringsCross가 거짓 — 채우기·무늬는 예전 길 그대로).
 */

/** 고리 끝점 사이 거리로 본 여유: 고리 상자 크기의 비율과 좌표의 반올림 몫 */
const SPAN_REL = 1e-9;
const ULP_REL = 1e-15;
/** 한 고리 짝의 맞닿음을 판정하는 데 쓰는 일 한도(변 하나에 이만큼). 넘으면 걸치지 않은 것으로 보고 예전처럼 그린다 */
const CROSS_WORK = 256;

/** 점을 품은 고리 수 c가 칠하는 곳인지(섬 감지 스타일 DXF 75) */
export function coverRule(style: number): (c: number) => boolean {
  return style === 1 ? (c) => c === 1 : style === 2 ? (c) => c > 0 : (c) => (c & 1) === 1;
}

function pointIn(x: number, y: number, c: readonly number[]): boolean {
  let r = false;
  for (let i = 0, n = c.length, j = n - 2; i < n; j = i, i += 2) {
    const yi = c[i + 1]!;
    const yj = c[j + 1]!;
    if (yi > y !== yj > y && x < ((c[j]! - c[i]!) * (y - yi)) / (yj - yi) + c[i]!) r = !r;
  }
  return r;
}

/**
 * 고리 둘이 서로 걸쳤는지(어느 쪽도 다른 쪽을 품지 않으면서 안쪽이 겹치는 짝이 하나라도 있는지). 고리 안에 고리가 든 것과 변·꼭짓점만 닿은 것은 걸친 것이 아니다.
 * 변을 칸에 넣어 같은 칸의 다른 고리 변끼리만 본다(변 수에 비례). 여유(tol — 곡선을 편 정도 이상)를 넘게 가로지르는 변이 있으면 걸친 것이고,
 * 여유 안에서 닿기만 하면 닿은 자리들 사이의 점이 상대 고리의 안과 밖에 모두 있는지로 가린다(변을 함께 쓰며 걸친 네모 둘)
 */
export function ringsCross(loops: readonly (readonly number[])[], tol = 0): boolean {
  const n = loops.length;
  if (n < 2) return false;
  let total = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const l of loops) {
    total += l.length >> 1;
    for (let i = 0; i + 1 < l.length; i += 2) {
      if (l[i]! < x0) x0 = l[i]!;
      if (l[i]! > x1) x1 = l[i]!;
      if (l[i + 1]! < y0) y0 = l[i + 1]!;
      if (l[i + 1]! > y1) y1 = l[i + 1]!;
    }
  }
  const w = x1 - x0;
  const h = y1 - y0;
  if (!(w > 0 && h > 0 && w < 1e100 && h < 1e100)) return false;
  const eps = Math.max(tol, SPAN_REL * Math.max(w, h), ULP_REL * Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)));
  const g = Math.min(1024, Math.max(1, Math.ceil(Math.sqrt(total / 2))));
  const cx = g / w;
  const cy = g / h;
  const col = (x: number) => Math.min(g - 1, Math.max(0, Math.floor((x - x0) * cx)));
  const row = (y: number) => Math.min(g - 1, Math.max(0, Math.floor((y - y0) * cy)));
  // 변(고리 번호와 두 끝, 원점을 상자 구석으로 옮긴 좌표)
  const ring = new Int32Array(total);
  const E = new Float64Array(total * 4);
  let m = 0;
  for (let k = 0; k < n; k++) {
    const l = loops[k]!;
    for (let i = 0, j = l.length - 2; i + 1 < l.length; j = i, i += 2) {
      ring[m] = k;
      E.set([l[j]! - x0, l[j + 1]! - y0, l[i]! - x0, l[i + 1]! - y0], m * 4);
      m++;
    }
  }
  const limit = CROSS_WORK * (total + 64);
  let work = 0;
  /** 변 e가 지나는 칸마다: 가로줄마다 그 줄 안에서 변이 덮는 x만(여유를 둔다) */
  const cells = (e: number, f: (cell: number) => void): void => {
    let [ax, ay, bx, by] = [E[e * 4]!, E[e * 4 + 1]!, E[e * 4 + 2]!, E[e * 4 + 3]!];
    if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
    const r0 = row(ay - eps + y0);
    const r1 = row(by + eps + y0);
    for (let r = r0; r <= r1; r++) {
      let u = ax;
      let v = bx;
      if (r1 > r0 && by > ay) {
        const at = (y: number) => ax + ((bx - ax) * (Math.min(by, Math.max(ay, y)) - ay)) / (by - ay);
        u = at(r / cy - eps);
        v = at((r + 1) / cy + eps);
      }
      const c0 = col(Math.min(u, v) - eps + x0);
      const c1 = col(Math.max(u, v) + eps + x0);
      for (let c = c0; c <= c1; c++) f(r * g + c);
    }
  };
  const start = new Int32Array(g * g + 1);
  for (let e = 0; e < total && work <= limit; e++) cells(e, (c) => (start[c + 1]!++, work++));
  if (work > limit) return false;
  for (let c = 0; c < g * g; c++) start[c + 1]! += start[c]!;
  const fill = start.slice(0, g * g);
  const items = new Int32Array(start[g * g]!);
  for (let e = 0; e < total; e++) cells(e, (c) => (items[fill[c]!++] = e));
  /** 닿은 고리 짝 → 정점이 적은 고리의 변과 그 위 자리 */
  const touches = new Map<number, { e: number; o: number; t: number }[]>();
  const off = (e: number, x: number, y: number): [number, number] => {
    const ax = E[e * 4]!;
    const ay = E[e * 4 + 1]!;
    const dx = E[e * 4 + 2]! - ax;
    const dy = E[e * 4 + 3]! - ay;
    const L = Math.hypot(dx, dy) || 1;
    return [(dx * (y - ay) - dy * (x - ax)) / L, ((x - ax) * dx + (y - ay) * dy) / (L * L)];
  };
  for (let c = 0; c < g * g; c++)
    for (let i = start[c]!; i < start[c + 1]!; i++)
      for (let j = i + 1; j < start[c + 1]!; j++) {
        let p = items[i]!;
        let q = items[j]!;
        if (ring[p] === ring[q]) continue;
        if (++work > limit) return false;
        const P = p * 4;
        const Q = q * 4;
        if (Math.max(E[P]!, E[P + 2]!) < Math.min(E[Q]!, E[Q + 2]!) - eps || Math.max(E[Q]!, E[Q + 2]!) < Math.min(E[P]!, E[P + 2]!) - eps) continue;
        if (Math.max(E[P + 1]!, E[P + 3]!) < Math.min(E[Q + 1]!, E[Q + 3]!) - eps || Math.max(E[Q + 1]!, E[Q + 3]!) < Math.min(E[P + 1]!, E[P + 3]!) - eps) continue;
        const [d0, t0] = off(p, E[Q]!, E[Q + 1]!);
        const [d1, t1] = off(p, E[Q + 2]!, E[Q + 3]!);
        if ((d0 > eps && d1 > eps) || (d0 < -eps && d1 < -eps)) continue;
        const [s0, u0] = off(q, E[P]!, E[P + 1]!);
        const [s1, u1] = off(q, E[P + 2]!, E[P + 3]!);
        if ((s0 > eps && s1 > eps) || (s0 < -eps && s1 < -eps)) continue;
        const cross = Math.abs(d0) > eps && Math.abs(d1) > eps && Math.abs(s0) > eps && Math.abs(s1) > eps;
        if (cross) return true;
        // 닿은 자리: 정점이 적은 고리(같으면 앞 고리)의 변 위에서
        const flip = loops[ring[q]!]!.length < loops[ring[p]!]!.length || (loops[ring[q]!]!.length === loops[ring[p]!]!.length && ring[q]! < ring[p]!);
        const at: number[] = [];
        if (flip) {
          if (Math.abs(d0) <= eps) at.push(0);
          if (Math.abs(d1) <= eps) at.push(1);
          if (Math.abs(s0) <= eps) at.push(u0);
          if (Math.abs(s1) <= eps) at.push(u1);
          [p, q] = [q, p];
        } else {
          if (Math.abs(s0) <= eps) at.push(0);
          if (Math.abs(s1) <= eps) at.push(1);
          if (Math.abs(d0) <= eps) at.push(t0);
          if (Math.abs(d1) <= eps) at.push(t1);
        }
        const key = ring[p]! * n + ring[q]!;
        let list = touches.get(key);
        if (!list) touches.set(key, (list = []));
        for (const t of at) if (t >= 0 && t <= 1) list.push({ e: p, o: q, t });
      }
  for (const [key, list] of touches) {
    const other = loops[key % n]!;
    let sides = 0;
    list.sort((a, b) => a.e - b.e || a.t - b.t);
    for (let i = 0; i < list.length && sides < 3; ) {
      const e = list[i]!.e;
      let k = i;
      while (k < list.length && list[k]!.e === e) k++;
      const near = [...new Set(list.slice(i, k).map((x) => x.o))];
      const ts = [0, ...list.slice(i, k).map((x) => x.t), 1];
      i = k;
      const dx = E[e * 4 + 2]! - E[e * 4]!;
      const dy = E[e * 4 + 3]! - E[e * 4 + 1]!;
      const L = Math.hypot(dx, dy);
      for (let r = 0; r + 1 < ts.length && sides < 3; r++) {
        if ((ts[r + 1]! - ts[r]!) * L <= 2 * eps) continue;
        const t = (ts[r]! + ts[r + 1]!) / 2;
        const x = E[e * 4]! + dx * t;
        const y = E[e * 4 + 1]! + dy * t;
        // 함께 쓰는 변 위의 점은 안도 밖도 아니다
        if (near.some((o) => { const [d, u] = off(o, x, y); return Math.abs(d) <= eps && u >= 0 && u <= 1; })) continue;
        work += other.length >> 1;
        if (work > limit) return false;
        sides |= pointIn(x + x0, y + y0, other) ? 1 : 2;
      }
    }
    if (sides === 3) return true;
  }
  return false;
}

interface Edge {
  id: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  k: number;
  loop: number;
}

const xAt = (e: Edge, y: number): number => (y <= e.y0 ? e.x0 : y >= e.y1 ? e.x1 : e.x0 + (y - e.y0) * e.k);

/**
 * 고리들이 칠하는 곳을 가로 띠로 훑어 띠마다 칠하는 칸(왼쪽 변, 오른쪽 변)을 낸다. 정점의 y마다 띠로 나누고, 띠 안에서 변이 엇갈리면 그 높이에서 다시 나눈다.
 * 좌표는 첫 고리의 첫 점(ox, oy)을 뺀 값이다. limit이 있으면 든 일(띠마다 지나는 변)이 넘을 때 null
 */
function sweep(loops: readonly (readonly number[])[], style: number, strip: (a: number, b: number, cells: Edge[]) => void, work?: { n: number; limit: number }): boolean {
  const filled = coverRule(style);
  const ox = loops[0]?.[0] ?? 0;
  const oy = loops[0]?.[1] ?? 0;
  const edges: Edge[] = [];
  const ys: number[] = [];
  loops.forEach((l, loop) => {
    for (let i = 0, n = l.length; i < n; i += 2) {
      const j = (i + 2) % n;
      let [xa, ya, xb, yb] = [l[i]! - ox, l[i + 1]! - oy, l[j]! - ox, l[j + 1]! - oy];
      ys.push(ya);
      if (ya === yb) continue;
      if (ya > yb) [xa, ya, xb, yb] = [xb, yb, xa, ya];
      edges.push({ id: edges.length, x0: xa, y0: ya, x1: xb, y1: yb, k: (xb - xa) / (yb - ya), loop });
    }
  });
  edges.sort((a, b) => a.y0 - b.y0);
  ys.sort((a, b) => a - b);
  const inLoop = new Uint8Array(loops.length);
  let next = 0;
  let active: Edge[] = [];
  const emit = (a: number, b: number): void => {
    const mid = (a + b) / 2;
    const row = active.map((e) => ({ x: xAt(e, mid), e })).sort((p, q) => p.x - q.x || p.e.id - q.e.id);
    inLoop.fill(0);
    let c = 0;
    const cells: Edge[] = [];
    let from: Edge | null = null;
    for (const { e } of row) {
      inLoop[e.loop]! ^= 1;
      c += inLoop[e.loop] ? 1 : -1;
      if (filled(c)) from ??= e;
      else if (from) {
        cells.push(from, e);
        from = null;
      }
    }
    strip(a, b, cells);
  };
  for (let i = 0; i + 1 < ys.length; i++) {
    const a = ys[i]!;
    const b = ys[i + 1]!;
    if (!(b > a)) continue;
    while (next < edges.length && edges[next]!.y0 <= a) active.push(edges[next++]!);
    active = active.filter((e) => e.y1 > a);
    if (active.length < 2) continue;
    if (work && (work.n += active.length + loops.length / 8) > work.limit) return false;
    // 띠 안에서 엇갈리는 높이: 아래에서 놓인 차례와 위에서 놓인 차례가 다른 짝
    const cuts: number[] = [];
    active.sort((p, q) => xAt(p, a) - xAt(q, a) || p.k - q.k);
    // 위에서 놓인 차례로 하나씩 끼워 넣으며 앞지른 짝을 모두 본다
    for (let u = 1; u < active.length; u++) {
      const q = active[u]!;
      let v = u - 1;
      for (; v >= 0 && xAt(active[v]!, b) > xAt(q, b); v--) {
        const p = active[v]!;
        const y = a + (xAt(q, a) - xAt(p, a)) / (p.k - q.k);
        if (y > a && y < b) cuts.push(y);
        active[v + 1] = p;
      }
      active[v + 1] = q;
    }
    let from = a;
    for (const y of cuts.sort((p, q) => p - q)) {
      if (y > from) emit(from, y);
      from = Math.max(from, y);
    }
    emit(from, b);
  }
  return true;
}

/** 고리들이 칠하는 넓이. 띠 안의 칸은 사다리꼴이라 가운데 폭 × 높이가 정확한 넓이다. work를 주고 일이 한도를 넘으면 NaN */
export function coveredArea(loops: readonly (readonly number[])[], style: number, work?: { n: number; limit: number }): number {
  let area = 0;
  const done = sweep(
    loops,
    style,
    (a, b, cells) => {
      const m = (a + b) / 2;
      let w = 0;
      for (let i = 0; i < cells.length; i += 2) w += xAt(cells[i + 1]!, m) - xAt(cells[i]!, m);
      area += w * (b - a);
    },
    work,
  );
  return done ? area : NaN;
}

/**
 * 고리들이 칠하는 곳의 삼각형 [x, y, …]. 왼쪽·오른쪽 변이 같은 칸은 띠를 넘어 하나로 잇고, 위아래로 맞닿은 칸의 꼭짓점을 서로의 변에 넣어
 * 돌려 보아도 삼각형 사이가 벌어지지 않는다. 일이 한도를 넘으면 null
 */
export function coverTriangles(loops: readonly (readonly number[])[], style: number, work?: { n: number; limit: number }): number[] | null {
  interface Cell {
    l: Edge;
    r: Edge;
    a: number;
    b: number;
  }
  const done: Cell[] = [];
  let open = new Map<number, Cell>();
  const ok = sweep(
    loops,
    style,
    (a, b, cells) => {
      const now = new Map<number, Cell>();
      for (let i = 0; i < cells.length; i += 2) {
        const l = cells[i]!;
        const r = cells[i + 1]!;
        // 겹친 두 변 사이의 폭 없는 칸
        if (!(xAt(r, a) - xAt(l, a) + (xAt(r, b) - xAt(l, b)) > 0)) continue;
        const key = l.id * 2 ** 26 + r.id;
        const was = open.get(key);
        if (was && was.b === a) {
          was.b = b;
          now.set(key, was);
        } else {
          const cell = { l, r, a, b };
          done.push(cell);
          now.set(key, cell);
        }
      }
      open = now;
    },
    work,
  );
  if (!ok) return null;
  const ox = loops[0]?.[0] ?? 0;
  const oy = loops[0]?.[1] ?? 0;
  /** 높이마다 칸 꼭짓점의 x */
  const at = new Map<number, number[]>();
  const put = (y: number, ...xs: number[]) => {
    const s = at.get(y);
    if (s) s.push(...xs);
    else at.set(y, xs);
  };
  for (const c of done) {
    put(c.a, xAt(c.l, c.a), xAt(c.r, c.a));
    put(c.b, xAt(c.l, c.b), xAt(c.r, c.b));
  }
  for (const s of at.values()) s.sort((p, q) => p - q);
  const chain = (y: number, xa: number, xb: number): number[] => {
    const s = at.get(y)!;
    // xa보다 큰 첫 자리부터
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (s[mid]! <= xa) lo = mid + 1;
      else hi = mid;
    }
    const out = [xa];
    for (; lo < s.length && s[lo]! < xb; lo++) if (s[lo]! !== out[out.length - 1]) out.push(s[lo]!);
    if (xb > xa) out.push(xb);
    return out;
  };
  const out: number[] = [];
  for (const c of done) {
    const lower = chain(c.a, xAt(c.l, c.a), xAt(c.r, c.a));
    const upper = chain(c.b, xAt(c.l, c.b), xAt(c.r, c.b));
    let i = 0;
    let j = 0;
    while (i + 1 < lower.length || j + 1 < upper.length) {
      // 두 줄을 고르게 나아간다
      const low = j + 1 >= upper.length || (i + 1 < lower.length && (i + 1) * (upper.length - 1) <= (j + 1) * (lower.length - 1));
      out.push(lower[i]! + ox, c.a + oy, upper[j]! + ox, c.b + oy);
      if (low) out.push(lower[++i]! + ox, c.a + oy);
      else out.push(upper[++j]! + ox, c.b + oy);
    }
  }
  return out;
}
