/**
 * 비교 화면에 띄우는 번호의 자리(788차). 도면에 넣는 번호(tags.ts)와 달리 확대해도 글의 크기가 그대로라, 보기가 바뀔 때마다 다시 놓는다. 화면과 앱을 모른다.
 * AutoCAD의 도면 비교에는 번호가 없어 모두 정한 것이다.
 *
 *  - 번호는 바뀐 것의 바깥에 놓고 지시선으로 제 것을 가리킨다. 바뀐 것, 다른 번호, 떠 있는 판과 겹치지 않고, 지시선끼리 엇갈리지 않는다
 *  - 가까이에 자리가 없으면 이웃과 묶어 「12 ~ 17」로 적는다. 확대해 자리가 나면 갈라진다. 고른 줄의 번호는 묶지 않는다
 *  - 묶어도 자리가 없으면 멀리 놓고 줄을 길게 긋고, 그래도 없으면 비켜선다(적지 않는다). 확대해 바뀐 것이 화면을 채운 때다
 *  - 보기를 통째로 품은 것은 화면에 보이는 것이 없으므로 세지 않는다. 보이는 자리의 반을 넘게 덮은 상자는 테두리만 비킨다
 *
 * 일의 양: 보이는 바뀐 것의 수와 그 선이 화면을 지나는 길이에, 번호의 수 × 찾아보는 자리의 수를 더한 만큼이다. 겹치는지는 화면을 4픽셀 칸으로 나눈 표에서 한 번에 본다
 */
import type { Box } from './sets';
import { type Figure, crosses, nearestOn, rimOf } from './figures';

export interface Item {
  no: number;
  figs: readonly Figure[];
  /** 고른 줄 */
  on?: boolean;
}
/** 화면의 네모(y는 아래로) */
export interface Callout {
  nos: number[];
  text: string;
  box: Box;
  /** 번호에서 제 것까지. 맞닿아 있어도 있다 */
  link: [{ x: number; y: number }, { x: number; y: number }];
  /** 묶은 것들을 두르는 네모. 하나면 null */
  round: Box | null;
  on: boolean;
}
export interface Layout {
  list: Callout[];
  /** 보이지만 적을 자리가 없는 번호 */
  aside: number[];
}

/** 칸의 크기, 번호와 둘레의 틈, 제 것에서 가장 멀리 놓는 거리(고른 것은 더 멀리), 찾아보는 걸음 */
const CELL = 4;
const GAP = 3;
const FAR = 110;
const STEP = 7;
/** 묶는 칸의 크기(px). 자리가 없는 것이 있는 칸만 한 단계씩 넓게 묶는다 */
const LEVELS = [48, 96, 192, 384];
/** 화면 가장자리나 판에 잘려 이보다 조금 보이는 것은 보이는 것으로 세지 않는다(px) */
const SLIVER = 8;
/** 이보다 많으면 처음부터 둘째 칸으로 묶고 시작한다 */
const MANY = 400;
/** 오른쪽 위부터 돌아가며 */
const WAYS = Array.from({ length: 16 }, (_, i) => ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI) / 8 - Math.PI / 4).map((a) => [Math.cos(a), Math.sin(a)] as const);

/** 1 ~ 3 · 5처럼. 끊긴 데가 셋을 넘으면 처음과 끝과 수를 적는다 */
export function rangeText(nos: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const n of nos) {
    const last = runs.at(-1);
    if (last && last[1] === n - 1) last[1] = n;
    else runs.push([n, n]);
  }
  if (runs.length > 3) return `${nos[0]} ~ ${nos.at(-1)} (${nos.length})`;
  return runs.map(([a, b]) => (a === b ? String(a) : b === a + 1 ? `${a} · ${b}` : `${a} ~ ${b}`)).join(' · ');
}

interface Seen {
  no: number;
  on: boolean;
  figs: Figure[];
  /** 번호를 놓으려고 둘레를 찾아볼 점들 */
  from: { x: number; y: number }[];
  box: Box;
}

const meet = (a: Box, b: Box): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
const clip = (a: Box, b: Box): Box => ({ minX: Math.max(a.minX, b.minX), minY: Math.max(a.minY, b.minY), maxX: Math.min(a.maxX, b.maxX), maxY: Math.min(a.maxY, b.maxY) });
const inBox = (b: Box, x: number, y: number): boolean => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;

/** 두 선분이 엇갈리는지. 끝이 닿기만 한 것은 아니다 */
function cut([a, b]: Callout['link'], [c, d]: Callout['link']): boolean {
  const side = (p: Callout['link'][0], q: Callout['link'][0], r: Callout['link'][0]): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9;
}

/** 선분에서 네모 안에 든 몫. 없으면 null */
function inside(ax: number, ay: number, bx: number, by: number, b: Box): [number, number] | null {
  let [lo, hi] = [0, 1];
  for (const [p, d, least, most] of [[ax, bx - ax, b.minX, b.maxX], [ay, by - ay, b.minY, b.maxY]] as const) {
    if (d === 0) {
      if (p < least || p > most) return null;
      continue;
    }
    const [s, t] = [(least - p) / d, (most - p) / d];
    [lo, hi] = [Math.max(lo, Math.min(s, t)), Math.min(hi, Math.max(s, t))];
  }
  return hi >= lo ? [lo, hi] : null;
}

/**
 * items = 화면 좌표의 바뀐 것들, area = 그릴 수 있는 네모, avoid = 떠 있는 판들, size = 글이 차지할 너비와 높이.
 * grid = 묶는 칸의 원점(도면의 한 점이 놓인 화면 자리): 옮기는 동안 묶음이 바뀌지 않는다. keep = 그 밖에 비킬 것(종이에서는 바뀌지 않은 글 — 791차)
 */
export function layoutCallouts(items: readonly Item[], area: Box, avoid: readonly Box[], size: (text: string) => { w: number; h: number }, grid: { x: number; y: number } = { x: 0, y: 0 }, keep: readonly Box[] = []): Layout {
  const [W, H] = [Math.max(1, Math.ceil((area.maxX - area.minX) / CELL)), Math.max(1, Math.ceil((area.maxY - area.minY) / CELL))];
  const full = (area.maxX - area.minX) * (area.maxY - area.minY);
  const cells = new Uint8Array(W * H);
  const col = (x: number): number => Math.floor((x - area.minX) / CELL);
  const row = (y: number): number => Math.floor((y - area.minY) / CELL);
  const fillBox = (to: Uint8Array, b: Box): void => {
    const [x0, x1, y0, y1] = [Math.max(0, col(b.minX)), Math.min(W - 1, col(b.maxX)), Math.max(0, row(b.minY)), Math.min(H - 1, row(b.maxY))];
    for (let j = y0; j <= y1; j++) if (x1 >= x0) to.fill(1, j * W + x0, j * W + x1 + 1);
  };
  const walk = (to: Uint8Array, ax: number, ay: number, bx: number, by: number, stop = false): boolean => {
    const n = Math.max(1, Math.ceil((Math.hypot(bx - ax, by - ay) / CELL) * 2));
    for (let k = 0; k <= n; k++) {
      const [i, j] = [col(ax + ((bx - ax) * k) / n), row(ay + ((by - ay) * k) / n)];
      if (i < 0 || j < 0 || i >= W || j >= H) continue;
      if (stop && to[j * W + i]) return true;
      if (!stop) to[j * W + i] = 1;
    }
    return false;
  };

  // --- 보이는 것 ---------------------------------------------------------------
  const seen: Seen[] = [];
  const hidden = (x: number, y: number): boolean => avoid.some((b) => inBox(b, x, y));
  for (const { no, figs, on = false } of items) {
    const mine: Figure[] = [];
    const from: { x: number; y: number; long: number }[] = [];
    let round: Box | null = null;
    for (const f of figs) {
      if (!(f.box.maxX >= area.minX && f.box.minX <= area.maxX && f.box.maxY >= area.minY && f.box.minY <= area.maxY)) continue;
      const part = clip(f.box, area);
      const wide = !f.line && (part.maxX - part.minX) * (part.maxY - part.minY) > full / 2;
      const line = f.line ?? (wide ? rimOf(f.box) : null);
      const here: Figure = { box: f.box, line };
      if (line) {
        let long = -1;
        let mid = { x: 0, y: 0 };
        for (let i = 0; i + 3 < line.length; i += 2) {
          const [ax, ay, bx, by] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
          const t = inside(ax, ay, bx, by, area);
          if (!t) continue;
          const at = (k: number): [number, number] => [ax + (bx - ax) * k, ay + (by - ay) * k];
          walk(cells, ...at(t[0]), ...at(t[1]));
          const l = Math.hypot(bx - ax, by - ay) * (t[1] - t[0]);
          if (l < SLIVER && (t[0] > 0 || t[1] < 1)) continue;
          // 판에 가린 데는 보이는 것이 아니다
          for (let k = 0; l > long && k <= 32; k++) {
            const [x, y] = at(t[0] + (t[1] - t[0]) * (0.5 + ((k % 2 ? -1 : 1) * Math.ceil(k / 2)) / 32));
            if (!hidden(x, y)) [long, mid] = [l, { x, y }];
          }
        }
        if (long < 0) continue;
        from.push({ ...mid, long });
      } else {
        fillBox(cells, part);
        const c = [[0.5, 0.5], [0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => ({ x: part.minX + (part.maxX - part.minX) * u!, y: part.minY + (part.maxY - part.minY) * v! })).find((p) => !hidden(p.x, p.y));
        const [pw, ph] = [part.maxX - part.minX, part.maxY - part.minY];
        if (!c || (pw < SLIVER && pw < f.box.maxX - f.box.minX) || (ph < SLIVER && ph < f.box.maxY - f.box.minY)) continue;
        from.push({ ...c, long: part.maxX - part.minX + part.maxY - part.minY });
      }
      mine.push(here);
      round = round ? { minX: Math.min(round.minX, part.minX), minY: Math.min(round.minY, part.minY), maxX: Math.max(round.maxX, part.maxX), maxY: Math.max(round.maxY, part.maxY) } : part;
    }
    if (round) seen.push({ no, on, figs: mine, from: from.sort((a, b) => b.long - a.long).slice(0, 3), box: round });
  }
  for (const b of avoid) fillBox(cells, b);
  for (const b of keep) fillBox(cells, b);
  // 네모 하나에 든 칸의 수를 네 번 읽어 안다
  const sum = new Int32Array((W + 1) * (H + 1));
  for (let j = 0; j < H; j++) for (let i = 0, run = 0; i < W; i++) sum[(j + 1) * (W + 1) + i + 1] = sum[j * (W + 1) + i + 1]! + (run += cells[j * W + i]!);

  // --- 놓기 --------------------------------------------------------------------
  let labels = new Uint8Array(W * H);
  let links = new Uint8Array(W * H);
  let drawn: Callout['link'][] = [];
  const free = (b: Box): boolean => {
    if (b.minX < area.minX || b.minY < area.minY || b.maxX > area.maxX || b.maxY > area.maxY) return false;
    const [x0, x1, y0, y1] = [Math.max(0, col(b.minX - GAP)), Math.min(W - 1, col(b.maxX + GAP)), Math.max(0, row(b.minY - GAP)), Math.min(H - 1, row(b.maxY + GAP))];
    if (sum[(y1 + 1) * (W + 1) + x1 + 1]! - sum[y0 * (W + 1) + x1 + 1]! - sum[(y1 + 1) * (W + 1) + x0]! + sum[y0 * (W + 1) + x0]!) return false;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (labels[j * W + i] || links[j * W + i]) return false;
    return true;
  };
  /** far = 묶어도 자리가 없었다: 멀리까지 찾는다 */
  const place = (g: readonly Seen[], far = false): Callout | null => {
    const on = g.some((s) => s.on);
    const nos = [...new Set(g.map((s) => s.no))].sort((a, b) => a - b);
    const text = rangeText(nos);
    const { w, h } = size(text);
    const figs = g.flatMap((s) => s.figs).slice(0, 200);
    const from = g.length > 1 ? g.slice(0, 3).flatMap((s) => s.from.slice(0, 1)) : g[0]!.from;
    const most = far || on ? 4 * FAR : FAR;
    // 상자의 가운데에서 찾기 시작했으면 그 상자를 벗어난 뒤부터 잰다
    const reach = Math.min(Math.hypot(area.maxX - area.minX, area.maxY - area.minY), most + g.reduce((m, s) => Math.max(m, ...s.figs.slice(0, 1).map((f) => (f.line ? 0 : Math.hypot(f.box.maxX - f.box.minX, f.box.maxY - f.box.minY) / 2))), 0));
    for (let r = GAP; r <= reach; r += STEP)
      for (const p of from)
        for (const [dx, dy] of WAYS) {
          const [cx, cy] = [p.x + dx * (r + (w / 2) * Math.abs(dx) + (h / 2) * Math.abs(dy)), p.y + dy * (r + (w / 2) * Math.abs(dx) + (h / 2) * Math.abs(dy))];
          const box = { minX: cx - w / 2, minY: cy - h / 2, maxX: cx + w / 2, maxY: cy + h / 2 };
          if (!free(box)) continue;
          const to = figs.reduce<{ x: number; y: number; d: number } | null>((m, f) => ((q) => (!m || q.d < m.d ? q : m))(nearestOn(f, cx, cy)), null)!;
          const start = { x: Math.max(box.minX, Math.min(box.maxX, to.x)), y: Math.max(box.minY, Math.min(box.maxY, to.y)) };
          if (Math.hypot(to.x - start.x, to.y - start.y) > most || !inBox(area, to.x, to.y) || hidden(to.x, to.y) || walk(labels, start.x, start.y, to.x, to.y, true) || drawn.some((q) => cut(q, [start, to]))) continue;
          fillBox(labels, box);
          walk(links, start.x, start.y, to.x, to.y);
          drawn.push([start, to]);
          return { nos, text, box, link: [start, { x: to.x, y: to.y }], round: g.length > 1 ? roundOf(g) : null, on };
        }
    return null;
  };
  /** 묶음의 가운데가 든 칸 */
  const cellOf = (g: readonly Seen[], l: number): string => `${Math.floor(((g[0]!.box.minX + g[0]!.box.maxX) / 2 - grid.x) / l)} ${Math.floor(((g[0]!.box.minY + g[0]!.box.maxY) / 2 - grid.y) / l)}`;
  const merge = (groups: readonly Seen[][], l: number, want: (key: string) => boolean): Seen[][] => {
    const at = new Map<string, Seen[]>();
    const out: Seen[][] = [];
    for (const g of groups) {
      const key = cellOf(g, l);
      const into = !g[0]!.on && want(key) ? at.get(key) : undefined;
      if (into) into.push(...g);
      else {
        const own = [...g];
        out.push(own);
        if (!g[0]!.on && want(key)) at.set(key, own);
      }
    }
    return out;
  };
  const roundOf = (g: readonly Seen[]): Box => g.reduce((m, q) => ({ minX: Math.min(m.minX, q.box.minX), minY: Math.min(m.minY, q.box.minY), maxX: Math.max(m.maxX, q.box.maxX), maxY: Math.max(m.maxY, q.box.maxY) }), g[0]!.box);
  /** 둘레가 반 넘게 겹친 묶음들은 하나로: 길이가 다른 선들이 서로 다른 칸에 들어 번호가 뒤섞인 묶음 둘이 되지 않게 */
  const fuse = (groups: Seen[][]): Seen[][] => {
    const many = groups.filter((g) => g.length > 1 && !g[0]!.on);
    const rounds = new Map(many.map((g) => [g, roundOf(g)]));
    const gone = new Set<Seen[]>();
    const size = (q: Box): number => Math.max(1, q.maxX - q.minX) * Math.max(1, q.maxY - q.minY);
    for (const g of many) {
      if (gone.has(g)) continue;
      for (const o of many) {
        if (o === g || gone.has(o)) continue;
        const [p, q] = [rounds.get(g)!, rounds.get(o)!];
        const c = clip(p, q);
        if (c.maxX < c.minX || c.maxY < c.minY || size(c) <= Math.min(size(p), size(q)) / 2) continue;
        g.push(...o);
        rounds.set(g, roundOf(g));
        gone.add(o);
      }
    }
    return groups.filter((g) => !gone.has(g));
  };
  // 고른 것을 먼저 놓는다
  let groups = [...seen.filter((s) => s.on), ...seen.filter((s) => !s.on)].map((s) => [s]);
  const first = groups.length > MANY ? 1 : 0;
  if (first) groups = fuse(merge(groups, LEVELS[first]!, () => true));
  for (let k = first; ; k++) {
    labels = new Uint8Array(W * H);
    links = new Uint8Array(W * H);
    drawn = [];
    const got = groups.map((g) => place(g));
    const lost = groups.filter((g, i) => !got[i] && !g[0]!.on);
    const l = LEVELS[k];
    if (lost.length && l !== undefined) {
      const bad = new Set(lost.map((g) => cellOf(g, l)));
      groups = fuse(merge(groups, l, (key) => bad.has(key)));
      continue;
    }
    // 더 묶지 않고, 멀리라도 자리가 있으면 줄을 길게 긋는다
    const list = [...got, ...lost.map((g) => place(g, true))].flatMap((c) => c ?? []);
    const told = new Set(list.flatMap((c) => c.nos));
    return { list, aside: [...new Set(seen.map((s) => s.no))].filter((n) => !told.has(n)) };
  }
}

/** 번호의 상자가 어느 바뀐 것과 겹치는지(시험과 견줌에 쓴다) */
export const covers = (b: Box, { box, line }: Figure): boolean => (line ? Array.from({ length: line.length / 2 - 1 }, (_, i) => i * 2).some((i) => crosses(line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!, b)) : meet(b, box));
