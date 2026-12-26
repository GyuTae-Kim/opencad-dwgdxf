/**
 * 기호 세기(SYMBOLCOUNT — 808차)가 보는 도면의 조각들과, 자리로 조각을 찾는 칸. 화면과 도면의 꼴을 모른다. 정한 것이다
 *  - 폴리선 · 블록 · 선으로 푼 것이 모두 같은 조각이 된다: 곧은 선 · 호 · 글 · 채운 자리. 타원과 스플라인은 잘게 나눈 선이다(soft)
 *  - 조각은 지나는 칸에 둔다. 긴 선은 큰 칸에 두어 칸의 수가 백 남짓을 넘지 않는다: 몇 km짜리 선이 수만 개여도 한 칸에는 그 칸을 지나는 것만 든다. 찾을 때는 크기마다의 칸을 모두 본다
 */
import type { Vec2 } from '../../core/model';

interface Base {
  /** 맨 위 객체부터 그 객체까지의 핸들. 모르면 빈 목록 */
  on: readonly string[];
  layer: string;
  /** 보이는 색과 선종류 */
  look: string;
}
export type Mark = Base &
  (
    | { k: 'l'; a: Vec2; b: Vec2; soft?: true }
    /** 가운데, 반지름, 시작 각과 도는 각(반시계). 온 동그라미면 2π */
    | {
        k: 'a';
        c: Vec2;
        r: number;
        a0: number;
        sw: number;
        /** 곧은 토막으로 나눠 그린 것이면 그 수와, 낱낱의 선이면 그 맨 위 객체들(chords.ts — 809차) */
        n?: number;
        tops?: readonly string[];
      }
    /** dir = 읽는 방향(라디안). 모르면 없다(810차) */
    | { k: 't'; c: Vec2; h: number; text: string; dir?: number }
    /** 채운 자리의 고리. pat = 무늬의 이름 */
    | { k: 'f'; c: Vec2; area: number; ring: readonly Vec2[]; pat: string }
  );

/** 조각을 그린 맨 위 객체들의 핸들 */
export const topsOf = (m: Mark): readonly string[] => (m.k === 'a' && m.tops) || m.on.slice(0, 1);
export const TAU = Math.PI * 2;
export const far = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
export const turn = (a: number): number => ((a % TAU) + TAU) % TAU;
export const onArc = (c: Vec2, r: number, a: number): Vec2 => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
export const full = (m: { sw: number }): boolean => m.sw >= TAU - 1e-6;

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** 조각을 두른 네모. 호는 온 동그라미의 것 */
export function boxOf(m: Mark): Rect {
  if (m.k === 'l') return { x0: Math.min(m.a.x, m.b.x), y0: Math.min(m.a.y, m.b.y), x1: Math.max(m.a.x, m.b.x), y1: Math.max(m.a.y, m.b.y) };
  if (m.k === 'f') return m.ring.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const r = m.k === 'a' ? m.r : 0;
  return { x0: m.c.x - r, y0: m.c.y - r, x1: m.c.x + r, y1: m.c.y + r };
}
/** 고리의 가운데와 넓이 */
export function middleOf(ring: readonly Vec2[]): { c: Vec2; area: number } {
  const o = ring[0]!;
  let [s, x, y] = [0, 0, 0];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const w = (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y);
    s += w;
    x += (p.x + q.x - 2 * o.x) * w;
    y += (p.y + q.y - 2 * o.y) * w;
  });
  return s ? { c: { x: o.x + x / (3 * s), y: o.y + y / (3 * s) }, area: Math.abs(s / 2) } : { c: { ...o }, area: 0 };
}

/** 선 하나가 지나는 칸의 수(가로나 세로로) */
const ALONG = 48;

export class Grid {
  private readonly cells = new Map<number, number[]>();
  private readonly levels = new Set<number>();
  private readonly seen: Int32Array;
  private turnNo = 0;
  /** unit = 가장 작은 칸의 크기. later면 비워 두고 fill로 나눠 채운다 */
  constructor(
    readonly marks: readonly Mark[],
    private readonly unit: number,
    later = false,
  ) {
    this.seen = new Int32Array(marks.length);
    if (!later) this.fill(0, marks.length);
  }
  fill(from: number, to: number): void {
    const { marks, unit, levels } = this;
    for (let i = from; i < Math.min(to, marks.length); i++) {
      const m = marks[i]!;
      const b = boxOf(m);
      const l = Math.max(0, Math.ceil(Math.log2(Math.max(b.x1 - b.x0, b.y1 - b.y0, 1e-300) / (m.k === 'l' ? ALONG * unit : unit))));
      if (!Number.isFinite(l)) continue;
      levels.add(l);
      const w = unit * 2 ** l;
      const put = (x: number, y0: number, y1: number): void => {
        for (let y = y0; y <= y1; y++) {
          const k = keyOf(l, x, y);
          const had = this.cells.get(k);
          if (had) had.push(i);
          else this.cells.set(k, [i]);
        }
      };
      // 선은 세로줄마다 그 안에서 지나는 높이의 칸들에만
      const slope = m.k === 'l' && b.x1 > b.x0 ? (m.b.y - m.a.y) / (m.b.x - m.a.x) : null;
      for (let x = Math.floor(b.x0 / w); x <= Math.floor(b.x1 / w); x++) {
        if (slope === null || m.k !== 'l') put(x, Math.floor(b.y0 / w), Math.floor(b.y1 / w));
        else {
          const [p, q] = [Math.max(b.x0, x * w), Math.min(b.x1, (x + 1) * w)].map((u) => m.a.y + (u - m.a.x) * slope) as [number, number];
          put(x, Math.floor((Math.min(p, q) - 1e-9 * w) / w), Math.floor((Math.max(p, q) + 1e-9 * w) / w));
        }
      }
    }
  }
  /** 네모에 닿을 수 있는 조각마다 한 번씩. 참을 돌려주면 그친다 */
  near(p: Vec2, r: number, take: (m: Mark, i: number) => boolean | void): void {
    const now = ++this.turnNo;
    for (const l of this.levels) {
      const w = this.unit * 2 ** l;
      for (let x = Math.floor((p.x - r) / w); x <= Math.floor((p.x + r) / w); x++)
        for (let y = Math.floor((p.y - r) / w); y <= Math.floor((p.y + r) / w); y++)
          for (const i of this.cells.get(keyOf(l, x, y)) ?? []) {
            if (this.seen[i] === now) continue;
            this.seen[i] = now;
            if (take(this.marks[i]!, i)) return;
          }
    }
  }
}
/** 칸의 열쇠. 다른 칸과 겹쳐도 자리를 다시 보므로 답은 같다 */
const keyOf = (l: number, x: number, y: number): number => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(l + 1, 83492791)) | 0;

/** 그 점이 조각 위에 있는지: 거리는 tol 안, 방향은 같은 쪽. dir = 점에서의 방향(라디안) */
export function covers(m: Mark, p: Vec2, dir: number, tol: number): boolean {
  if (m.k === 'l') {
    const [dx, dy] = [m.b.x - m.a.x, m.b.y - m.a.y];
    const l = Math.hypot(dx, dy);
    if (!(l > 0)) return false;
    const t = ((p.x - m.a.x) * dx + (p.y - m.a.y) * dy) / l;
    if (t < -tol || t > l + tol || Math.abs((p.x - m.a.x) * dy - (p.y - m.a.y) * dx) / l > tol) return false;
    // 아주 짧은 선은 끝의 어긋남만으로 방향이 달라진다
    return Math.abs(dx * Math.sin(dir) - dy * Math.cos(dir)) / l <= Math.max(m.soft ? 0.3 : 0.12, Math.min(0.5, tol / l));
  }
  if (m.k !== 'a') return false;
  const d = far(p, m.c);
  if (Math.abs(d - m.r) > tol) return false;
  const a = Math.atan2(p.y - m.c.y, p.x - m.c.x);
  const s = tol / m.r;
  return Math.abs(Math.cos(a - dir)) <= 0.3 && (full(m) || turn(a - m.a0 + s) <= m.sw + 2 * s);
}
