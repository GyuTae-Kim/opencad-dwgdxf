/**
 * 곧은 토막으로 잘게 나눠 그린 동그라미와 호를 찾는다(기호 세기 — 809차): 분해하거나 PDF에서 가져온 기호의 동그라미는 짧은 선 수십 개다. 화면을 모른다. 정한 것이다
 *  - 끝이 맞닿아 이어지고, 길이가 같고(2%), 같은 쪽으로 같은 만큼(반지름의 1% 안에서 한 동그라미에) 꺾이는 선들이다
 *  - 한 바퀴에 열여섯 토막부터: 열두 토막까지는 다각형으로 그린 기호일 수 있다. 덜 돈 것은 토막 넷부터 호다
 * 일의 양: 선의 수에 비례한다. 끝점마다 닿은 선만 본다
 */
import type { Vec2 } from '../../core/model';
import { TAU, far, turn } from './ink';

interface Line {
  a: Vec2;
  b: Vec2;
  layer: string;
  look?: string;
}
export interface ChordRun {
  /** 이룬 선들의 차례 */
  of: number[];
  c: Vec2;
  r: number;
  a0: number;
  sw: number;
}
const [LEAST, FULL] = [4, 16];
/** 한 번에 꺾이는 각의 한도: 한 바퀴에 열여섯 토막 */
const BEND = TAU / FULL + 0.02;

export function chordRuns(lines: readonly Line[]): ChordRun[] {
  if (lines.length < LEAST) return [];
  const size = lines.reduce((m, l) => Math.max(m, Math.abs(l.a.x), Math.abs(l.a.y)), 0);
  const cells = new Map<number, number[]>();
  // 끝점이 꼭 같은 것끼리 이어진다. 측량 좌표의 끝자리만큼은 봐준다
  const tol = Math.max(size * 1e-11, 1e-9);
  const w = tol * 64;
  const keyOf = (x: number, y: number): number => (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul((x / 4294967296) | 0, 83492791)) | 0;
  const put = (p: Vec2, i: number): void => ((k) => ((c) => (c ? void c.push(i) : void cells.set(k, [i])))(cells.get(k)))(keyOf(Math.floor(p.x / w), Math.floor(p.y / w)));
  lines.forEach((l, i) => (put(l.a, i), put(l.b, i)));
  const touching = (p: Vec2): number[] => {
    const out: number[] = [];
    const [x, y] = [p.x / w, p.y / w];
    // 칸의 가장자리에 놓인 점만 옆 칸도 본다
    for (const i of new Set([Math.floor(x - 0.05), Math.floor(x + 0.05)])) for (const j of new Set([Math.floor(y - 0.05), Math.floor(y + 0.05)])) out.push(...(cells.get(keyOf(i, j)) ?? []));
    return out;
  };
  const used = new Uint8Array(lines.length);
  /** 끝 p로 온 선 i를 이어 같은 길이로 조금 꺾이는 다음 선. bend가 있으면 같은 만큼 꺾여야 한다 */
  const next = (i: number, from: Vec2, p: Vec2, len: number, bend: number | null): { i: number; to: Vec2; bend: number } | null => {
    const d = Math.atan2(p.y - from.y, p.x - from.x);
    for (const k of touching(p)) {
      if (k === i || used[k]) continue;
      const l = lines[k]!;
      const to = far(l.a, p) <= tol ? l.b : far(l.b, p) <= tol ? l.a : null;
      if (!to || l.layer !== lines[i]!.layer || l.look !== lines[i]!.look || Math.abs(far(p, to) - len) > 0.02 * len) continue;
      const t = ((e) => e - TAU * Math.round(e / TAU))(Math.atan2(to.y - p.y, to.x - p.x) - d);
      if (Math.abs(t) < 0.01 || Math.abs(t) > BEND || (bend !== null && Math.abs(t - bend) > 0.1 * Math.abs(bend))) continue;
      return { i: k, to, bend: t };
    }
    return null;
  };
  const out: ChordRun[] = [];
  lines.forEach((l, i) => {
    if (used[i]) return;
    const len = far(l.a, l.b);
    if (!(len > 0)) return;
    const first = next(i, l.a, l.b, len, null);
    const other = first ? null : next(i, l.b, l.a, len, null);
    const start = first ?? other;
    if (!start) return;
    used[i] = 1;
    // 한쪽 끝까지 갔다가 다른 쪽으로도 잇는다
    const pts = first ? [l.a, l.b] : [l.b, l.a];
    const of = [i];
    const walk = (back: boolean): void => {
      for (;;) {
        const [from, p] = back ? [pts[1]!, pts[0]!] : [pts.at(-2)!, pts.at(-1)!];
        const n = next(back ? of[0]! : of.at(-1)!, from, p, len, back ? -start.bend : start.bend);
        if (!n) return;
        used[n.i] = 1;
        if (back) (pts.unshift(n.to), of.unshift(n.i));
        else (pts.push(n.to), of.push(n.i));
      }
    };
    walk(false);
    const shut = far(pts[0]!, pts.at(-1)!) <= tol;
    if (!shut) walk(true);
    const round = fit(pts, shut);
    const n = of.length;
    if (round && (shut ? n >= FULL : n >= LEAST && (n * TAU) / round.sw >= FULL - 0.5)) return void out.push({ of, ...round });
    for (const k of of.slice(1)) if (k !== i) used[k] = 0;
  });
  return out;
}

/** 점들이 놓인 동그라미. 반지름의 1% 안에 다 들지 않으면 null */
function fit(pts: readonly Vec2[], shut: boolean): Pick<ChordRun, 'c' | 'r' | 'a0' | 'sw'> | null {
  const o = pts[0]!;
  const rel = pts.map((p) => ({ x: p.x - o.x, y: p.y - o.y }));
  const [p, q] = shut ? [rel[Math.floor(pts.length / 3)]!, rel[Math.floor((2 * pts.length) / 3)]!] : [rel[pts.length >> 1]!, rel.at(-1)!];
  const d = 2 * (p.x * q.y - p.y * q.x);
  if (!d) return null;
  const [pp, qq] = [p.x * p.x + p.y * p.y, q.x * q.x + q.y * q.y];
  const c = { x: (q.y * pp - p.y * qq) / d, y: (p.x * qq - q.x * pp) / d };
  const r = Math.hypot(c.x, c.y);
  if (rel.some((x) => Math.abs(far(x, c) - r) > 0.01 * r)) return null;
  const at = (x: Vec2): number => Math.atan2(x.y - c.y, x.x - c.x);
  const [s, e] = [at(rel[0]!), at(rel.at(-1)!)];
  const ccw = d > 0;
  return { c: { x: c.x + o.x, y: c.y + o.y }, r, a0: turn(shut || ccw ? s : e), sw: shut ? TAU : turn(ccw ? e - s : s - e) };
}
