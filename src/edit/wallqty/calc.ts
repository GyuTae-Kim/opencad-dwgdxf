/**
 * 벽 토막들에서 종류마다의 물량(WALLQTY — 816차): 길이 · 넓이 · 부피, 벽돌과 블록의 장수, 석고보드의 장수, 스터드와 러너. 화면을 모른다. AutoCAD에 같은 기능이 없어 모두 정한 것이다.
 *  - 넓이 = 길이 × 높이 - 문과 창과 트인 데의 폭 × 높이. 문 위와 창 위아래의 벽은 든다. 트인 데는 문 높이까지 트인 것으로 본다(방 면적표의 마감 물량과 같다)
 *  - 문인지 창인지 모르는 자리는 바닥에서 꼭대기까지 빼고 「≥」로 적는다: 그 위아래의 벽만큼 더 있다
 *  - 창호표에서 높이를 읽은 문과 창은 그 높이로, 나머지는 넣은 높이로(817차)
 *  - 넣지 않은 높이가 있으면 넓이를 내지 않고 무엇이 모자란지 답한다. 앱이 짐작한 값은 없다
 *  - 보드: 두 면에 드러난 길이마다. 넓이로 나눈 것과, 벽마다 끝에서부터 세워 붙이고 남는 것을 다시 쓰지 않는 것. 문 자리에 통째로 드는 장만 빠진다. 두 면의 겹수가 다르면 많이 드는 쪽으로 본다
 *  - 벽을 읽을 때 한자리로 보는 3 mm 안의 차이로 장이나 스터드를 더하지 않는다(826차): 장의 줄과 1 mm 어긋나게 그린 문 때문에 온 높이의 한 줄이 늘었다
 *  - 스터드: 토막마다 한 끝에서 넣은 간격으로(어느 끝이냐에 따라 다르면 많은 쪽), 두 끝과 문 · 창의 옆과 다른 벽이 와 붙는 자리에 하나씩. 한자리에 겹치면 하나다. 문과 창 위아래의 짧은 것은 길이로 적는다
 *  - 러너: 위는 온 길이, 아래는 문과 트인 데를 뺀 길이. 문과 창의 위아래에 대는 것은 들지 않는다
 */
import { SAME } from '../plandim/walls';
import type { Hole, Span } from './read';

/** 종류 하나에 넣는 값. 0이나 null이면 넣지 않은 것 */
export interface Make {
  /** 쌓는 벽 · 뼈대에 보드를 붙인 벽. 빈 글이면 길이와 넓이만 */
  how: '' | 'brick' | 'board';
  /** 1 m²에 드는 장수와, 더 넣을 몫(%) */
  per: number | null;
  spare: number | null;
  /** 두 면의 보드 겹수 */
  plyA: number | null;
  plyB: number | null;
  /** 보드 한 장의 폭과 높이(mm) */
  wide: number | null;
  high: number | null;
  /** 스터드의 간격(mm) */
  step: number | null;
}
export const NO_MAKE: Make = { how: '', per: null, spare: null, plyA: null, plyB: null, wide: null, high: null, step: null };
/** 높이(mm): 벽 · 문 · 창. 넣지 않았으면 null */
export interface Highs {
  tall: number | null;
  door: number | null;
  window: number | null;
}
export type Lack = 'tall' | 'door' | 'window';
export interface Amount {
  /** 가운데 줄의 길이(mm), 토막의 수 */
  long: number;
  n: number;
  /** m² · m³. 높이가 모자라면 null */
  area: number | null;
  volume: number | null;
  lack: Lack[];
  /** 문 · 창 · 트인 데 · 모르는 자리의 수 */
  doors: number;
  windows: number;
  opens: number;
  unsure: number;
  /** 벽돌이나 블록의 장수(더 넣을 몫까지) */
  bricks: number | null;
  /** 보드: 넓이로 나눈 것과 남는 것을 다시 쓰지 않는 것 */
  boards: { area: number; whole: number } | null;
  /** 스터드: 온 높이의 수, 짧은 것까지의 길이(m), 러너의 길이(m) */
  studs: { n: number; run: number | null; track: number } | null;
}
const EPS = 1e-6;
/** 넣은 여럿을 올림. 셈의 끝자리로 한 장이 늘지 않게 */
export const up = (v: number): number => Math.ceil(v - 1e-6 * Math.max(1, v));
type Bit = [number, number];
const within = (l: readonly Bit[], a: number, b: number): Bit[] => l.flatMap(([p, q]): Bit[] => ((x, y) => (y - x > EPS ? [[x, y]] : []))(Math.max(a, p), Math.min(b, q)));
const total = (l: readonly Bit[]): number => l.reduce((n, [a, b]) => n + b - a, 0);

/** 그 자리에서 뺄 높이 */
const highIn = (H: number, door: number | null, window: number | null) => ({ kind, told }: Hole): number => (kind === 'unsure' ? H : Math.min(H, told?.h ?? (kind === 'window' ? window : door) ?? 0));
/** 토막의 온 넓이와, 거기서 뺀 문과 창마다의 넓이(mm²). 토막에 든 만큼만 뺀다 */
const bitsOf = (s: Span, H: number, highOf: (h: Hole) => number): { v: number; less: { hole: Hole; v: number }[] } => ({ v: s.long * H, less: s.holes.map((hole) => ({ hole, v: total(within(s.runs, hole.u0, hole.u1)) * highOf(hole) })) });
/** 구역마다 나눌 때(832차): 토막마다의 넓이와 뺀 것. 높이를 모르면 1 mm로 본 길이의 몫 */
export const wallBits = (s: Span, { tall, door, window }: Highs): ReturnType<typeof bitsOf> => bitsOf(s, tall ?? 1, highIn(tall ?? 1, door, window));

export function amountOf(spans: readonly Span[], { tall, door, window }: Highs, m: Make): Amount {
  const holes = spans.flatMap((s) => s.holes);
  const count = (...k: string[]): number => holes.filter((h) => k.includes(h.kind)).length;
  const out: Amount = { long: spans.reduce((n, s) => n + s.long, 0), n: spans.length, area: null, volume: null, lack: [], doors: count('door'), windows: count('window'), opens: count('open'), unsure: count('unsure'), bricks: null, boards: null, studs: null };
  out.lack = [...(tall === null ? ['tall' as const] : []), ...(door === null && holes.some((h) => !h.told && (h.kind === 'door' || h.kind === 'open')) ? ['door' as const] : []), ...(window === null && holes.some((h) => !h.told && h.kind === 'window') ? ['window' as const] : [])];
  const ready = !out.lack.length;
  const H = tall ?? 0;
  const highOf = highIn(H, door, window);
  if (ready) {
    const net = (s: Span): number => ((b) => b.v - b.less.reduce((n, l) => n + l.v, 0))(bitsOf(s, H, highOf));
    out.area = spans.reduce((n, s) => n + net(s), 0) / 1e6;
    out.volume = spans.reduce((n, s) => n + net(s) * s.look.t, 0) / 1e9;
  }
  if (m.how === 'brick' && m.per && out.area !== null) out.bricks = up(out.area * m.per * (1 + (m.spare ?? 0) / 100));
  if (m.how !== 'board') return out;
  const [A, B] = [m.plyA ?? 0, m.plyB ?? 0];
  const { wide, high, step } = m;
  if (ready && A + B > 0 && wide && high) {
    let [flat, whole] = [0, 0];
    for (const s of spans) {
      const cut = (a: number, b: number, k: number): number => s.holes.reduce((n, h) => n + total(within([[a, b]], h.u0, h.u1)) * (k ? highOf(h) : 0), 0);
      const size = s.faces.map((f) => f.reduce((n, [a, b]) => n + (b - a) * H - cut(a, b, 1), 0));
      const sheets = s.faces.map((f) => f.reduce((n, [a, b]) => n + sheetsIn(a, b, s), 0));
      const most = (v: number[]): number => Math.max(v[0]! * A + v[1]! * B, v[0]! * B + v[1]! * A);
      flat += most(size);
      whole += most(sheets);
    }
    out.boards = { area: up(flat / (wide * high)), whole };
  }
  /** 한 면의 한 구간에 세워 붙이는 장수. 문 자리에 통째로 드는 장은 들지 않는다. 어느 끝에서 시작하느냐에 따라 다르면 많은 쪽 */
  function sheetsIn(a: number, b: number, s: Span): number {
    const from = (back: boolean): number => {
      let n = 0;
      for (let i = 0; i * wide! < b - a - SAME; i++)
        for (let j = 0; j * high! < H - 1; j++) {
          const [p, q, y1] = [i * wide!, Math.min(b - a, (i + 1) * wide!), Math.min(H, (j + 1) * high!)];
          const [x0, x1] = back ? [b - q, b - p] : [a + p, a + q];
          if (!s.holes.some((h) => h.kind !== 'window' && h.u0 <= x0 + SAME && h.u1 >= x1 - SAME && highOf(h) >= y1 - 1)) n++;
        }
      return n;
    };
    return Math.max(from(false), from(true));
  }
  if (step) {
    let [n, short, foot, head] = [0, 0, 0, 0];
    for (const s of spans)
      for (const [a, b] of s.runs) {
        const mine = s.holes.filter((h) => h.u1 > a + SAME && h.u0 < b - SAME);
        const own = s.tees.filter((u) => u > a + SAME && u < b - SAME);
        /** 한 끝에서 세워 간 것: 온 높이의 수와 짧은 것의 길이 */
        const from = (back: boolean): [number, number] => {
          const posts = [b, ...mine.flatMap((h) => [Math.max(a, h.u0), Math.min(b, h.u1)]), ...own];
          for (let d = 0; d < b - a - SAME; d += step) posts.push(back ? b - d : a + d);
          if (back) posts.push(a);
          posts.sort((p, q) => p - q);
          let [k, low, last] = [0, 0, -Infinity];
          for (const u of posts) {
            if (u - last <= SAME) continue;
            last = u;
            const h = mine.find((x) => u > x.u0 + SAME && u < x.u1 - SAME);
            if (h) low += H - highOf(h);
            else k++;
          }
          return [k, low];
        };
        // 어느 끝에서 시작하느냐에 따라 다르면 많은 쪽
        const [x, y] = [from(false), from(true)];
        const [k, low] = x[0] > y[0] || (x[0] === y[0] && x[1] >= y[1]) ? x : y;
        n += k;
        short += low;
        head += b - a;
        foot += b - a - total(mine.filter((h) => h.kind !== 'window').map((h): Bit => [Math.max(a, h.u0), Math.min(b, h.u1)]));
      }
    out.studs = { n, run: ready ? (n * H + short) / 1000 : null, track: (head + foot) / 1000 };
  }
  return out;
}

// --- 종류로 묶기 -------------------------------------------------------------------------------

/** 같은 두께로 보는 차이(mm): 인치에서 옮긴 것과 조금 어긋나게 그린 것 */
export const SAME_T = 1.5;
/** 사람이 종류마다 넣은 것 */
export interface Kind extends Make {
  t: number;
  layer: string;
  pat: string;
  mark: string;
  /** 붙인 이름. 이름이 같은 종류는 한 줄로 더한다 */
  name: string;
  /** 세지 않음 */
  off: boolean;
  /** 이 종류만의 높이 */
  tall: number | null;
}
export interface Group {
  t: number;
  layer: string;
  pat: string;
  mark: string;
  spans: Span[];
}
/** 벽의 선이 하나도 없이 기둥 사이가 트였거나 모르는 자리뿐인 띠(818차): 기둥과 보만 늘어선 줄은 벽이 아니다. 기둥 사이의 창은 위아래에 벽이 있으므로 남긴다 */
export const isGap = (s: Span): boolean => !s.look.layers.length && s.holes.length > 0 && s.holes.every((h) => h.kind === 'open' || h.kind === 'unsure') && s.runs.every(([a, b]) => b - a - total(within(s.holes.map((h): Bit => [h.u0, h.u1]).sort((p, q) => p[0] - q[0]), a, b)) < 1);
/** 두께 · 도면층 · 해치 · 부호가 같은 것끼리. 두께는 반올림한 글로 가르지 않고 차례로 늘어놓아 앞의 것과 견준다 */
export function groupsOf(spans: readonly Span[]): Group[] {
  const out: Group[] = [];
  const layerOf = (s: Span): string => s.look.layers.join(' + ');
  for (const s of [...spans].sort((a, b) => a.look.t - b.look.t)) {
    const had = out.find((g) => s.look.t - g.t <= SAME_T && g.layer === layerOf(s) && g.pat === s.look.pat);
    if (had) had.spans.push(s);
    else out.push({ t: s.look.t, layer: layerOf(s), pat: s.look.pat, mark: '', spans: [s] });
  }
  return out.flatMap((g) => {
    const marks = [...new Set(g.spans.map((s) => s.look.mark).filter(Boolean))].sort();
    // 부호가 하나뿐이면 적지 않은 벽도 그 종류다. 둘 넘게 섞였으면 부호마다 나눈다
    if (marks.length < 2) return [{ ...g, mark: marks[0] ?? '' }];
    return [...marks, ''].flatMap((mark) => ((l) => (l.length ? [{ ...g, mark, spans: l }] : []))(g.spans.filter((s) => s.look.mark === mark)));
  });
}
/** 가장 많은 길이의 두께: 1.5 mm 안에서 섞인 것 */
export const thickOf = (g: Group): number => g.spans.reduce((m, s) => (s.long > m.long + 1 ? s : m), g.spans[0]!).look.t;
export const kindOf = (kinds: readonly Kind[], g: Pick<Group, 't' | 'layer' | 'pat' | 'mark'>): Kind | undefined => kinds.find((k) => Math.abs(k.t - g.t) <= 2 * SAME_T && k.layer === g.layer && k.pat === g.pat && k.mark === g.mark);
