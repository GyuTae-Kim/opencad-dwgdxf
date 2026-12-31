/**
 * 등의 개수와 방의 밝기(ROOMLIGHT — 823차): 광속법의 개수와 평균, 놓인 등으로 낸 점마다의 밝기. 화면을 모른다. 길이는 mm, 넓이는 m², 밝기는 lx
 * AutoCAD에 같은 명령이 없어 규칙은 모두 정한 것이고, 바라는 밝기 · 조명률 · 보수율은 앱이 정하지 않는다
 *  - 광속법: 개수 = 밝기 × 넓이 ÷ (등 하나의 광속 × 조명률 × 보수율), 올림. 실지수 = 2 × 넓이 ÷ (등에서 작업면까지 × 둘레): 네모난 방에서는 가로 × 세로 ÷ (높이 × (가로 + 세로))와 같다
 *  - 점마다: 등 하나를 점으로 보고 광도 × 코사인 ÷ 거리의 제곱. 벽과 기둥에 가린 등은 더하지 않는다. 되비친 빛 · 창의 빛 · 가구의 그늘은 셈하지 않는다
 */
import type { Vec2 } from '../../core/model';
import { cross, far, sub } from '../runs/plane';
import { type Ies, candela } from './ies';

const RAD = Math.PI / 180;

// ---------------------------------------------------------------------------
// 방의 꼴
// ---------------------------------------------------------------------------

export interface Shape {
  /** 바깥 둘레와, 안에 선 기둥과 벽의 둘레들 */
  ring: readonly Vec2[];
  inner: readonly (readonly Vec2[])[];
}
export const areaOf = (r: readonly Vec2[]): number => Math.abs(r.reduce((n, p, i) => n + cross(sub(p, r[0]!), sub(r[(i + 1) % r.length]!, r[0]!)), 0)) / 2;
export const lengthOf = (r: readonly Vec2[]): number => r.reduce((n, p, i) => n + far(p, r[(i + 1) % r.length]!), 0);
/** m²와 m. 넓이는 안에 선 것을 뺀 것, 둘레는 바깥만 */
export const sizeOf = (s: Shape): { area: number; per: number } => ({ area: (areaOf(s.ring) - s.inner.reduce((n, r) => n + areaOf(r), 0)) / 1e6, per: lengthOf(s.ring) / 1000 });
export function inRing(ring: readonly Vec2[], p: Vec2): boolean {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
}
export const inside = (s: Shape, p: Vec2): boolean => inRing(s.ring, p) && !s.inner.some((r) => inRing(r, p));

/** 실지수와, 북미의 표에서 쓰는 방 공간 비(RCR). h = 등에서 작업면까지(m) */
export const indexOf = ({ area, per }: { area: number; per: number }, h: number): { k: number; rcr: number } => ({ k: (2 * area) / (h * per), rcr: (2.5 * per * h) / area });

// ---------------------------------------------------------------------------
// 조명률
// ---------------------------------------------------------------------------

/** 붙여 넣은 조명률 표: 첫 줄이 반사율의 칸, 첫 칸이 방의 지수 */
export interface Table {
  cols: string[];
  rows: { at: number; u: number[] }[];
  /** %로 적힌 표였다 */
  percent: boolean;
}
/** 붙여 넣은 글을 칸으로: 스프레드시트의 탭, 쌍반점, 쉼표, 없으면 빈칸. 「0,35 0,41」의 쉼표는 소수점이다 */
export function cellsIn(text: string): string[][] {
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim());
  const by = (s: string): string[][] => lines.map((l) => l.split(s));
  if (lines.some((l) => l.includes('\t'))) return by('\t');
  if (lines.some((l) => l.includes(';'))) return by(';');
  if (lines.some((l) => l.includes(',')) && lines.every((l) => !/\d,\d/.test(l) || /,\s/.test(l) || !/\s/.test(l.trim()))) return by(',');
  return lines.map((l) => l.trim().split(/\s+/));
}
const numOf = (s: string): number => (/^[-+]?(?:\d+(?:[.,]\d*)?|[.,]\d+)\s*%?$/.test(s.trim()) ? Number(s.replace('%', '').replace(',', '.').trim()) : NaN);
/** 칸으로 나눈 글을 표로. 읽지 못하면 까닭: head = 반사율의 줄이 없음, rows = 값의 줄이 없음, cell = 수가 아닌 칸이나 모자란 칸이 있음(몇째 줄) */
export function readTable(cells: readonly (readonly string[])[]): Table | { bad: 'head' | 'rows' | 'cell'; line: number } {
  const all = cells.map((r) => r.map((s) => s.trim())).filter((r) => r.some(Boolean));
  const first = all.findIndex((r) => Number.isFinite(numOf(r[0] ?? '')) && r.slice(1).some(Boolean));
  if (first < 0) return { bad: 'rows', line: 0 };
  if (!first) return { bad: 'head', line: 0 };
  const body = all.slice(first).map((r) => r.map(numOf));
  // 첫 칸의 이름을 빼고 반사율만 적은 머리글은 한 칸 밀어 읽는다
  const span = (r: readonly string[]): number => r.reduce((m, s, i) => (s ? i + 1 : m), 0);
  const deep = all.slice(first).reduce((m, r) => Math.max(m, span(r)), 0);
  const heads = all.slice(0, first).map((r) => (r.length === deep - 1 && /\d/.test(r[0]!) ? ['', ...r] : r));
  // 머리글이 값보다 많은 표도 어느 칸이 빠졌는지 모른다
  const wide = heads.reduce((m, r) => Math.max(m, span(r)), deep);
  const bad = body.findIndex((r) => r.length < wide || r.slice(0, wide).some((x) => !(x > 0)));
  if (bad >= 0) return { bad: 'cell', line: first + bad + 1 };
  // 머리글이 여러 줄이면(천장 · 벽 · 바닥) 칸마다 위에서 아래로 잇는다
  const cols = Array.from({ length: wide - 1 }, (_, i) => heads.map((r) => r[i + 1] ?? '').filter(Boolean).join('/') || String(i + 1));
  const percent = body.some((r) => r.slice(1, wide).some((x) => x > 2));
  const rows = body.map((r) => ({ at: r[0]!, u: r.slice(1, wide).map((x) => (percent ? x / 100 : x)) })).sort((a, b) => a.at - b.at);
  // 같은 지수의 줄이 둘이면 어느 것인지 모른다
  const twice = rows.find((r, i) => i && r.at === rows[i - 1]!.at);
  if (twice) return { bad: 'cell', line: first + body.map((r) => r[0]).lastIndexOf(twice.at) + 1 };
  return { cols, rows, percent };
}
/** 표의 그 칸에서 지수의 조명률. 두 줄 사이는 곧게 잇는다. 표보다 넓은 방이면 끝 줄의 값(모자라지 않다), 표보다 좁은 방이면 모른다: 끝 줄의 값은 실제보다 크다 */
export function utilAt({ rows }: Table, col: number, at: number, kind: 'k' | 'rcr'): { u: number; end: boolean } | null {
  const [lo, hi] = [rows[0]!, rows.at(-1)!];
  const [wide, tight] = kind === 'k' ? [hi, lo] : [lo, hi];
  if (kind === 'k' ? at < tight.at * (1 - 1e-9) : at > tight.at * (1 + 1e-9)) return null;
  if (kind === 'k' ? at >= wide.at : at <= wide.at) return { u: wide.u[col]!, end: Math.abs(at - wide.at) > 1e-9 };
  const i = Math.max(1, rows.findIndex((r) => r.at >= at));
  const [a, b] = [rows[i - 1]!, rows[i]!];
  return { u: a.u[col]! + ((b.u[col]! - a.u[col]!) * (at - a.at)) / (b.at - a.at), end: false };
}

// ---------------------------------------------------------------------------
// 광속법
// ---------------------------------------------------------------------------

/** 어느 광속인지: 램프의 것 · 기구에서 나오는 것 */
export type Base = 'lamp' | 'out';
/** 광속 flux(from)를 to의 것으로. eff = 기구의 효율(0 ~ 1). 효율을 모르면 null: 두 번 곱하거나 빼먹지 않게 */
export const fluxTo = (flux: number, from: Base, to: Base, eff: number | null): number | null => (from === to ? flux : eff === null ? null : from === 'lamp' ? flux * eff : flux / eff);
/** 드는 개수: 셈한 값과 올린 수 */
export const needOf = (lux: number, area: number, flux: number, u: number, m: number): { raw: number; n: number } => ((raw) => ({ raw, n: Math.max(1, Math.ceil(raw * (1 - 1e-9))) }))((lux * area) / (flux * u * m));

// ---------------------------------------------------------------------------
// 점마다의 밝기
// ---------------------------------------------------------------------------

/** 등 하나의 배광. out = 기구에서 나오는 광속(lm) */
export type Spread = { k: 'ies'; ies: Ies; out: number } | { k: 'cone'; beam: number; out: number } | { k: 'soft'; out: number };
/** 그 쪽의 광도(cd). c = 배광의 0°에서 잰 가로 각(도), down = 바로 아래에서 잰 각(도) */
export function powerAt(s: Spread, c: number, down: number): number {
  if (s.k === 'ies') return candela(s.ies, c, down) * (s.out / s.ies.out);
  if (s.k === 'cone') return down <= s.beam / 2 + 1e-9 ? s.out / (2 * Math.PI * (1 - Math.cos((s.beam / 2) * RAD))) : 0;
  return down < 90 ? (s.out / Math.PI) * Math.cos(down * RAD) : 0;
}
export interface Lit {
  at: Vec2;
  /** 배광의 0°가 도면에서 가리키는 쪽(라디안)과, 거울로 놓였는지. 가로 각은 위에서 본 시계 방향으로 잰다(ies.ts) */
  turn: number;
  flip: boolean;
  /** 작업면에서 등까지(mm) */
  h: number;
  spread: Spread;
  /** 보수율 */
  keep: number;
}
/** 등 하나가 그 점의 작업면에 주는 밝기(lx). 가림은 보지 않는다 */
export function luxOf(l: Lit, p: Vec2): number {
  if (!(l.h > 0)) return 0;
  const [dx, dy] = [p.x - l.at.x, p.y - l.at.y];
  const flat = Math.hypot(dx, dy);
  const d2 = (flat * flat + l.h * l.h) / 1e6;
  const cos = l.h / 1000 / Math.sqrt(d2);
  const c = l.spread.k === 'ies' && l.spread.ies.h.length > 1 && flat > 0 ? ((l.turn - Math.atan2(dy, dx)) * (l.flip ? -1 : 1)) / RAD : 0;
  return ((powerAt(l.spread, c, Math.atan2(flat, l.h) / RAD) * cos) / d2) * l.keep;
}

/** 두 점 사이를 벽이나 기둥이 막는지 보는 함수. 볼록하고 안에 선 것이 없는 방이면 늘 보인다. 귀를 스치거나 면을 따라가기만 한 것은 막은 것이 아니다 */
export function sightIn(s: Shape): (a: Vec2, b: Vec2) => boolean {
  const { ring } = s;
  const turns = ring.map((p, i) => cross(sub(ring[(i + 1) % ring.length]!, p), sub(ring[(i + 2) % ring.length]!, ring[(i + 1) % ring.length]!)));
  const edgesOf = (r: readonly Vec2[]): { a: Vec2; b: Vec2 }[] => r.map((a, i) => ({ a, b: r[(i + 1) % r.length]! }));
  // 기둥은 두른 동그라미에 선이 닿을 때만 변을 본다. 둘레가 볼록하면 둘레의 변은 볼 것이 없다
  const bare = turns.every((t) => t >= -1e-6) || turns.every((t) => t <= 1e-6);
  const outer = bare ? [] : edgesOf(ring);
  const posts = s.inner.map((r) => {
    const [x0, y0, x1, y1] = boxOf(r);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.hypot(x1 - x0, y1 - y0) / 2 + 1, own: edgesOf(r) };
  });
  return (p, q) => {
    const d = sub(q, p);
    const l = Math.hypot(d.x, d.y);
    if (l < 1e-6) return true;
    let edges = outer;
    for (const c of posts) {
      const t = ((c.x - p.x) * d.x + (c.y - p.y) * d.y) / (l * l);
      const m = t < 0 ? 0 : t > 1 ? 1 : t;
      const [x, y] = [p.x + d.x * m - c.x, p.y + d.y * m - c.y];
      if (x * x + y * y <= c.r * c.r) edges = [...edges, ...c.own];
    }
    if (!edges.length) return true;
    const at: number[] = [];
    for (const { a, b } of edges) {
      const [u, v] = [cross(d, sub(a, p)) / l, cross(d, sub(b, p)) / l];
      if ((u > 1e-6 && v > 1e-6) || (u < -1e-6 && v < -1e-6)) continue;
      // 나란히 겹친 변이면 두 끝이 자리다
      if (Math.abs(u - v) < 1e-9) at.push(((a.x - p.x) * d.x + (a.y - p.y) * d.y) / (l * l), ((b.x - p.x) * d.x + (b.y - p.y) * d.y) / (l * l));
      else ((x, y) => at.push(((x - p.x) * d.x + (y - p.y) * d.y) / (l * l)))(a.x + ((b.x - a.x) * u) / (u - v), a.y + ((b.y - a.y) * u) / (u - v));
    }
    const cuts = [0, ...at.filter((t) => t > 1e-9 && t < 1 - 1e-9).sort((m, n) => m - n), 1];
    // 변에 닿은 자리들 사이의 가운데가 모두 방 안이면 보인다. 틈이 0.01 mm보다 좁으면 보지 않는다
    return cuts.slice(1).every((t, i) => (t - cuts[i]!) * l < 0.01 || ((m) => inside(s, m) || edges.some(({ a, b }) => gap(m, a, b) < 0.01))({ x: p.x + (d.x * (t + cuts[i]!)) / 2, y: p.y + (d.y * (t + cuts[i]!)) / 2 }));
  };
}

/** 방의 방향: 둘레의 변이 가장 길게 놓인 쪽(-45° ~ 45°) */
export function leanOf(ring: readonly Vec2[]): number {
  const by: { a: number; l: number }[] = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const l = far(p, q);
    if (l < 1e-6) return;
    const t = Math.atan2(q.y - p.y, q.x - p.x);
    const a = t - Math.round(t / (Math.PI / 2)) * (Math.PI / 2);
    const had = by.find((x) => Math.abs(Math.sin(2 * (x.a - a))) < 0.004);
    if (had) had.l += l;
    else by.push({ a, l });
  });
  const best = by.reduce((m, x) => (x.l > m.l * (1 + 1e-9) ? x : m), { a: 0, l: 0 }).a;
  return Math.abs(best) < 1e-9 ? 0 : best;
}
/** 방의 방향으로 돌린 좌표와 그 되돌림 */
export const frameOf = (turn: number): { to: (p: Vec2) => Vec2; back: (p: Vec2) => Vec2 } => {
  const [c, s] = turn ? [Math.cos(turn), Math.sin(turn)] : [1, 0];
  return { to: (p) => ({ x: p.x * c + p.y * s, y: p.y * c - p.x * s }), back: (p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }) };
};
export const boxOf = (l: readonly Vec2[]): [number, number, number, number] => l.reduce<[number, number, number, number]>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);

/** 고리의 선에서 떨어진 거리 */
export const offRing = (ring: readonly Vec2[], p: Vec2): number => ring.reduce((d, a, i) => Math.min(d, gap(p, a, ring[(i + 1) % ring.length]!)), Infinity);

/** 재는 점들: 방의 방향으로 두른 네모를 step(mm)을 넘지 않는 칸으로 고르게 나눈 칸의 가운데 가운데, 방 안이고 벽과 기둥에서 rim(mm)보다 먼 것. 벽의 선에 꼭 놓인 것은 방 안이 아니다 */
export function pointsIn(s: Shape, turn: number, step: number, rim: number): Vec2[] {
  const f = frameOf(turn);
  const [x0, y0, x1, y1] = boxOf(s.ring.map(f.to));
  const [n, m] = [Math.max(1, Math.ceil((x1 - x0) / step - 1e-6)), Math.max(1, Math.ceil((y1 - y0) / step - 1e-6))];
  const lines = [s.ring, ...s.inner];
  const reach = Math.max(0.01, rim - 1e-6);
  const out: Vec2[] = [];
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const p = f.back({ x: x0 + ((x1 - x0) * (i + 0.5)) / n, y: y0 + ((y1 - y0) * (j + 0.5)) / m });
      if (inside(s, p) && lines.every((r) => offRing(r, p) >= reach)) out.push(p);
    }
  return out;
}
const gap = (c: Vec2, p: Vec2, q: Vec2): number => {
  const [ux, uy] = [q.x - p.x, q.y - p.y];
  const l = ux * ux + uy * uy;
  const t = l ? Math.max(0, Math.min(1, ((c.x - p.x) * ux + (c.y - p.y) * uy) / l)) : 0;
  return Math.hypot(p.x + ux * t - c.x, p.y + uy * t - c.y);
};

/** 방 쪽으로 오목하게 들어간 귀들(15° 넘게 꺾인 데). 굽은 벽을 나눈 마디와 튀어나온 모서리는 귀가 아니다 */
export function cornersOf(ring: readonly Vec2[]): Vec2[] {
  const pts = ring.filter((p, i) => far(p, ring[(i + 1) % ring.length]!) > 1);
  const sign = Math.sign(pts.reduce((n, p, i) => n + cross(p, pts[(i + 1) % pts.length]!), 0));
  return pts.filter((p, i) => {
    const [a, b] = [sub(p, pts[(i + pts.length - 1) % pts.length]!), sub(pts[(i + 1) % pts.length]!, p)];
    return (sign * cross(a, b)) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y)) > 0.26 || (cross(a, b) * sign >= 0 && a.x * b.x + a.y * b.y < 0);
  });
}
export interface Seen {
  pts: { p: Vec2; e: number }[];
  avg: number;
  min: number;
  max: number;
  /** 가장 어두운 점 */
  at: Vec2;
  /** 방의 귀 가운데 가장 어두운 데. 귀가 없는 둥근 방이면 null */
  corner: { p: Vec2; e: number } | null;
}
/** 점마다의 밝기. 일의 양: 점의 수 × 등의 수, 꺾인 방이면 그 곱에 변의 수 */
export function lightUp(s: Shape, list: readonly Lit[], pts: readonly Vec2[]): Seen | null {
  if (!pts.length) return null;
  const sees = sightIn(s);
  const at = (p: Vec2): number => list.reduce((n, l) => ((e) => (e > 0 && sees(l.at, p) ? n + e : n))(luxOf(l, p)), 0);
  const all = pts.map((p) => ({ p, e: at(p) }));
  const low = all.reduce((m, x) => (x.e < m.e - 1e-9 ? x : m));
  const corners = cornersOf(s.ring).map((p) => ({ p, e: at(p) }));
  return { pts: all, avg: all.reduce((n, x) => n + x.e, 0) / all.length, min: low.e, max: all.reduce((m, x) => Math.max(m, x.e), 0), at: low.p, corner: corners.length ? corners.reduce((m, x) => (x.e < m.e - 1e-9 ? x : m)) : null };
}
