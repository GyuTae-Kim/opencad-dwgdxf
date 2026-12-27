/**
 * 계단의 평면(STAIR — 811차). 첫 챌판의 앞면을 x = 0으로 한 mm 좌표의 그림. 규칙은 모두 정한 것이고, 자르는 데는 AutoCAD Architecture의 도움말(계단의 시작에서 잰 높이에 가장 가까운 디딤판의 가운데)을 따랐다
 *  - 층마다 다르다. 맨 아래층은 자른 선까지만, 가운데층은 자른 선 너머에 아래층에서 올라온 단이, 맨 위층은 자른 선 없이 내려가는 단이 모두 보인다
 *  - 단의 선은 코끝의 선이다. 챌판마다 하나씩이고, 마지막 것은 참이나 바닥의 가장자리다: 선의 수가 챌판의 수다
 *  - 층고가 층마다 다르면(812차) 자른 선까지는 이 층의 계단이고 그 너머는 아래층의 계단이다. 디딤판의 너비가 같고 참이 한 줄에 놓여 단의 선이 이어진다
 *  - 화살표는 걷는 쪽으로. 글에는 층 하나를 오르내리는 챌판의 수를 적는다(UP 18R)
 */
import type { Vec2 } from '../../core/model';
import { type Run, type Stair, coverOf, onRun, tiersOf } from './shape';
import { planWound } from './windplan';

export type PlanKind = 'low' | 'mid' | 'top';
/** 선의 쓰임: 보이는 가장자리 · 단면으로 잘린 것 · 가는 선 · 난간 · 걷는 선 · 돌음계단의 재는 줄(가는 쇄선) */
export type Pen = 'edge' | 'cut' | 'thin' | 'rail' | 'path' | 'walk';
export interface Words {
  text: string;
  at: Vec2;
  /** 글이 놓인 방향(라디안). 거꾸로 서면 부르는 쪽이 돌려 세운다 */
  turn: number;
}
export interface Gauge {
  p: Vec2;
  q: Vec2;
  /** 치수선이 지나는 자리와 재는 방향(라디안) */
  at: Vec2;
  turn: number;
  /** <>는 잰 값이다. 앞에 「8 × 280 = 」을 적는다. 비면 잰 값만 */
  each?: { n: number; v: number };
  /** 앞에 적을 말의 열쇠 */
  say?: 'head' | 'walk';
}
export interface Picture {
  lines: { a: Vec2; b: Vec2; pen: Pen }[];
  /** 이어진 선. bows = 점마다 다음 점까지의 볼록(없으면 곧다), shut = 닫힘, head = 끝에 화살표 */
  paths: { pts: Vec2[]; bows?: number[]; pen: Pen; shut?: boolean; head?: boolean }[];
  words: Words[];
  dims: Gauge[];
}

/** 난간이 가장자리에서 안으로 든 만큼 */
export const RAIL = 50;

/** 자르는 데: 몇째 구간의 u에서. 계단이 그보다 낮으면 null */
export function cutOf(s: Stair): { run: 0 | 1; u: number } | null {
  const k = Math.max(1, Math.floor(s.spec.cutAt / s.h + 1e-9));
  if (k >= s.n) return null;
  const run = s.runs[1] && k >= s.runs[1].below ? 1 : 0;
  const r = s.runs[run]!;
  // 참에 걸리면 다음 구간의 첫 디딤판에서 자른다: 참은 어느 층의 것인지 가를 수 없다
  const step = Math.min(r.n - 1, Math.max(1, k - r.below));
  return { run, u: (step - 0.5) * s.g - s.spec.nosing };
}
/** 자른 선: 폭을 비스듬히 지나고 가운데에서 꺾인다. 구간의 좌표(x = u, y = v) */
function tear(s: Stair, u: number): Vec2[] {
  const [w, lean, bite, out] = [s.spec.width, 0.6 * s.g, 0.3 * s.g, 0.06 * s.spec.width];
  const at = (t: number, off = 0): Vec2 => ({ x: u + lean * (2 * t - 1) + off, y: t * w });
  return [at(-out / w), at(0.44), at(0.47, -bite), at(0.53, bite), at(0.56), at(1 + out / w)];
}
/** 자른 선이 v에서 지나는 u */
const tornAt = (line: readonly Vec2[], v: number): number => {
  const i = Math.max(1, line.findIndex((p, k) => k > 0 && v <= p.y));
  const [p, q] = [line[i - 1]!, line[i]!];
  return p.x + ((q.x - p.x) * (v - p.y)) / (q.y - p.y);
};
/** 폭을 가로지르는 단의 선에서 자른 선 앞(u가 작은 쪽)에 남는 토막들 */
function keptAcross(line: readonly Vec2[], u: number, w: number): [number, number][] {
  const at = [0, ...line.slice(1).flatMap((q, i) => ((p) => ((p.x - u) * (q.x - u) < 0 ? [p.y + ((q.y - p.y) * (u - p.x)) / (q.x - p.x)] : []))(line[i]!)).filter((v) => v > 0 && v < w), w];
  return at.slice(1).flatMap((b, i): [number, number][] => (tornAt(line, (at[i]! + b) / 2) > u ? [[at[i]!, b]] : []));
}

/** 걷는 선: 구간의 가운데와 참의 가운데. 첫 코끝에서 마지막 코끝까지 */
function walk(s: Stair): { pts: Vec2[]; runs: { from: number; to: number }[] } {
  const { spec, runs, landing } = s;
  const mid = spec.width / 2;
  const ends = (r: Run): [Vec2, Vec2] => [onRun(r, -spec.nosing, mid), onRun(r, r.long - spec.nosing, mid)];
  const [a, b] = runs.map(ends) as [[Vec2, Vec2], [Vec2, Vec2]?];
  const turn = !b || !landing ? [] : spec.form === 'ell' ? [{ x: b[0].x, y: a[1].y }] : spec.form === 'you' ? [a[1], b[0]].map((p) => ({ x: a[1].x + spec.landing / 2, y: p.y })) : [];
  const pts = [...a, ...turn, ...(b ?? [])];
  return { pts, runs: [{ from: 0, to: 1 }, ...(b ? [{ from: pts.length - 2, to: pts.length - 1 }] : [])] };
}

/** 그 평면에 드는 계단들: 이 층에서 오르는 것과, 아래층에서 올라온 것. level = 가운데층이 아래에서 몇째 오르는 층인지(1부터) */
export function pairOf(whole: Stair, kind: PlanKind, level: number): { s: Stair; below: Stair } {
  const tiers = tiersOf(whole);
  const at = kind === 'low' ? 0 : kind === 'top' ? tiers.length - 1 : Math.min(tiers.length - 1, Math.max(1, Math.floor(level)));
  const s = tiers[at]!.stair;
  const below = kind === 'mid' ? (tiers[at - 1] ?? tiers[at]!).stair : s;
  return { s, below };
}

/** th = 글자 높이(mm). dims가 거짓이면 치수를 빼고 */
export function planOf(whole: Stair, kind: PlanKind, th: number, dims = true, level = 1): Picture {
  if (whole.wind) return planWound(whole, kind, th, dims, level);
  const { s: own, below } = pairOf(whole, kind, level);
  const tornIn = kind === 'mid' ? cutOf(own) : null;
  // 자른 선 너머는 아래층의 단이다: 자른 구간의 끝이나 그다음 구간의 수가 다르다. 단의 선은 참의 가장자리에서 같은 사이로 놓여 겹친다
  const other = tornIn && below !== own ? below : null;
  const s = other ? { ...own, runs: own.runs.map((r, i) => (i || own.runs.length === 1 ? { ...r, n: other.runs[i]!.n, long: other.runs[i]!.long } : r)) } : own;
  /** 자른 첫 구간의 너머에서 아래층의 첫 단이 시작하는 자리 */
  const lower = other && tornIn!.run === 0 && own.runs.length > 1 ? own.runs[0]!.long - other.runs[0]!.long - own.spec.nosing : -Infinity;
  const { spec, runs, g } = s;
  const { width: w, nosing, form, hand } = spec;
  const out: Picture = { lines: [], paths: [], words: [], dims: [] };
  const cut = kind === 'top' ? null : cutOf(own);
  const torn = cut && tear(s, cut.u);
  const cover = kind === 'top' ? coverOf(s) : -Infinity;
  /** 이 층에 보이는 구간: 맨 아래층은 자른 데까지 */
  const shown = runs.slice(0, kind === 'low' && cut ? cut.run + 1 : 2);
  const end = (r: Run): number => r.long - nosing;
  const line = (r: Run, a: [number, number], b: [number, number], pen: Pen): void => void (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6 && out.lines.push({ a: onRun(r, ...a), b: onRun(r, ...b), pen }));
  shown.forEach((r, k) => {
    const ends = kind === 'low' && torn && k === cut!.run ? torn : null;
    // 맨 위층의 바닥이 덮은 단은 보이지 않는다
    const from = k ? -nosing : Math.min(end(r), Math.max(-nosing, cover));
    for (let i = 0; i < r.n; i++) {
      const u = i * g - nosing;
      if (u < from - 1e-6) continue;
      // 자른 선 너머인데 아래층의 첫 단보다 앞이면 이 층의 토막만 남는다
      const tears = ends ?? (!k && u < lower - 1e-6 ? torn : null);
      for (const [a, b] of tears ? keptAcross(tears, u, w) : [[0, w] as const]) line(r, [u, a], [u, b], 'edge');
    }
    // 덮은 바닥의 가장자리
    const steps = (from + nosing) / g;
    if (Math.abs(steps - Math.round(steps)) > 1e-6) line(r, [from, 0], [from, w], 'edge');
    for (const v of [0, w]) line(r, [from, v], [ends ? Math.min(end(r), tornAt(ends, v)) : end(r), v], 'edge');
    if (spec.rail > 0) line(r, [from, w - RAIL], [ends ? Math.min(end(r), tornAt(ends, w - RAIL)) : end(r), w - RAIL], 'rail');
  });
  // 참: 두 구간이 닿지 않는 변
  if (s.landing && shown.length > 1) {
    const [p0, p1, p2, p3] = s.landing as [Vec2, Vec2, Vec2, Vec2];
    const [a, b] = runs as [Run, Run];
    const [inA, inB] = [onRun(a, end(a), w), onRun(b, -nosing, w)];
    const outer = form === 'two' ? [[p0, p1], [p3, p2]] : form === 'ell' ? [[p0, p1, p2], [inA, p3, inB]] : [[p0, p1, p2, p3], [inA, inB]];
    for (const l of outer) l.slice(1).forEach((q, i) => Math.hypot(q.x - l[i]!.x, q.y - l[i]!.y) > 1e-6 && out.lines.push({ a: l[i]!, b: q, pen: 'edge' }));
    if (spec.rail > 0) {
      const [q0, q1] = [onRun(a, end(a), w - RAIL), onRun(b, -nosing, w - RAIL)];
      const mid = form === 'two' ? [] : form === 'you' ? [{ x: q0.x + RAIL, y: q0.y }, { x: q1.x + RAIL, y: q1.y }] : [{ x: q0.x + RAIL, y: q0.y }, { x: q0.x + RAIL, y: q1.y - RAIL * hand }, { x: q1.x, y: q1.y - RAIL * hand }];
      const l = [q0, ...mid, q1];
      l.slice(1).forEach((q, i) => Math.hypot(q.x - l[i]!.x, q.y - l[i]!.y) > 1e-6 && out.lines.push({ a: l[i]!, b: q, pen: 'rail' }));
    }
  }
  // 맨 위층에서 내려다보는 데의 난간
  if (kind === 'top' && spec.rail > 0) line(runs[0]!, [cover - RAIL, 0], [cover - RAIL, w], 'rail');
  if (cut && torn) out.paths.push({ pts: torn.map((p) => onRun(runs[cut.run]!, p.x, p.y)), pen: 'thin' });

  // 걷는 선과 화살표
  const { pts, runs: at } = walk(s);
  /** 자른 선에서 조금 떨어진 자리 */
  const near = (d: number): Vec2 => onRun(runs[cut!.run]!, cut!.u + d, w / 2);
  const back = [...pts].reverse();
  const first = pts[0]!;
  const last = pts.at(-1)!;
  if (kind !== 'top') out.paths.push({ pts: cut ? [...pts.slice(0, at[cut.run]!.from + 1), near(-0.45 * g)] : pts, pen: 'path', head: true });
  if (kind === 'top') out.paths.push({ pts: cover > -nosing ? [...back.slice(0, -1), onRun(runs[0]!, cover, w / 2)] : back, pen: 'path', head: true });
  if (kind === 'mid' && cut) out.paths.push({ pts: [...pts.slice(at[cut.run]!.to).reverse(), near(0.45 * g)], pen: 'path', head: true });
  // 글은 계단 밖, 걷는 쪽의 줄에
  const words = (text: string, p: Vec2, r: Run, away: 1 | -1): void => {
    const d = away * (0.6 * th + 0.4 * th * text.length);
    out.words.push({ text, at: { x: p.x + r.u.x * d, y: p.y + r.u.y * d }, turn: Math.atan2(r.u.y, r.u.x) });
  };
  if (kind !== 'top') words(`UP ${own.n}R`, first, runs[0]!, -1);
  if (kind !== 'low') words(`DN ${below.n}R`, last, runs.at(-1)!, 1);

  if (dims) {
    const row = 4 * th;
    const gauge = (r: Run, a: [number, number], b: [number, number], off: [number, number], each?: Gauge['each']): void => void out.dims.push({ p: onRun(r, ...a), q: onRun(r, ...b), at: onRun(r, ...off), turn: Math.atan2(b[0] === a[0] ? r.v.y : r.u.y, b[0] === a[0] ? r.v.x : r.u.x), ...(each ? { each } : {}) });
    shown.forEach((r, k) => {
      // 자른 구간은 다 보이지 않으므로 맨 아래층에는 적지 않는다
      if (!(kind === 'low' && cut && k === cut.run)) gauge(r, [-nosing, 0], [end(r), 0], [0, -row], { n: r.n - 1, v: g });
    });
    const [a, b] = runs as [Run, Run | undefined];
    const wide = 4.2 * th + 0.8 * th * `UP ${own.n}R`.length;
    // 폭은 글의 바깥에. ㄷ자는 두 구간과 그 사이를 한 줄로 잇는다
    const you = form === 'you' && b && shown.length > 1 ? b : null;
    const far: [number, number] = [Math.min(-nosing, you ? onRun(you, end(you), 0).x : 0) - wide, 0];
    gauge(a, [-nosing, 0], [-nosing, w], far);
    if (you) {
      const turn = Math.atan2(a.v.y, a.v.x);
      const [p, q, r] = [onRun(a, -nosing, w), onRun(you, end(you), w), onRun(you, end(you), 0)];
      out.dims.push({ p: q, q: r, at: onRun(a, ...far), turn });
      // 사이는 좁아 글이 밖으로 밀려난다: 이웃한 폭의 글과 겹치지 않게 한 줄 바깥에
      if (spec.gap > 0) out.dims.push({ p, q, at: onRun(a, far[0] - row, 0), turn });
    }
    if (b && shown.length > 1) {
      const long = form === 'ell' ? Math.max(spec.landing, w) : spec.landing;
      gauge(a, [end(a), 0], [end(a) + long, 0], [0, -row]);
      if (form === 'ell') gauge(b, [-nosing - long, 0], [-nosing, 0], [0, -row]);
      if (form === 'ell') gauge(b, [end(b), 0], [end(b), w], [end(b) + wide, 0]);
    }
  }
  return out;
}
