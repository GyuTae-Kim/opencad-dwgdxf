/**
 * 관 바닥의 높이 · 흙덮기 · 파는 양(SEWER — 812차). 길이와 높이는 m, 관의 안지름과 두께는 mm, 기울기는 가로 1에 대한 세로다. 넣은 값과만 견주고, 어느 기준에 맞는지와 물이 얼마나 흐르는지는 모른다
 *  - 들어오는 관이 여럿이면 가장 낮은 것에서 이어 간다. 구조물에서 떨어지는 높이를 「들어오는 가장 낮은 관」에서 재는 것은 Civil 3D의 규칙(Pipe Drop Across Structure — 도움말)과 같다
 *  - 지름이 다르면 고른 대로 관의 위(안쪽 윗면)나 바닥을 맞춘다. 관의 위를 맞춰도 들어오는 바닥보다 높아지지는 않게 한다: 물이 거슬러 오르지 못한다
 *  - 단차는 맞춘 높이에서 더 내린다. 처음 맨홀에는 단차가 없다
 *  - 흙덮기는 땅에서 관의 바깥 윗면까지다. 땅은 구간 안에서도 꺾이므로 맨홀 사이의 꺾이는 데를 모두 잰다
 *  - 셈은 반올림하지 않은 값으로 이어 간다. 땅이나 처음 바닥을 몰라 셈할 수 없는 것은 null이고, 그 아래의 것도 모두 모른다
 * 일의 양: 구간과 그 위의 땅의 꺾이는 점
 */
import { type Flow, type Span, crossings } from './net';

/** 구간의 값. null은 정하지 않은 것 */
export interface Pipe {
  /** 안지름과 두께(mm) */
  d: number;
  t: number;
  slope: number | null;
  /** 사람이 넣은 관 바닥의 높이: 위와 아래. 둘 다 넣으면 기울기는 거기서 나온다 */
  up: number | null;
  down: number | null;
}
export interface Hole {
  /** 땅의 높이 */
  ground: number | null;
  drop: number | null;
}
export interface Rule {
  slope: number;
  drop: number;
  /** 지름이 다른 관의 무엇을 맞추는지 */
  match: 'top' | 'low';
  cover: number;
  /** 가장 완만한 기울기와 가장 급한 기울기. 0이면 견주지 않는다 */
  mild: number;
  steep: number;
  /** 가로지르는 관과의 틈 */
  apart: number;
  /** 파는 바닥의 폭, 옆의 기울기(1에 대한 가로), 관 밑에 까는 두께. 폭이 0이면 셈하지 않는다 */
  wide: number;
  side: number;
  bed: number;
}
/** 거리마다의 땅의 높이. 한 자리의 두 점은 턱이다 */
export type Land = readonly { s: number; z: number }[];

export type Fault = 'shallow' | 'back' | 'mild' | 'steep' | 'rise' | 'thin';
export interface Leg {
  span: Span;
  pipe: Pipe;
  /** 실제의 기울기, 위와 아래의 관 바닥 */
  slope: number | null;
  up: number | null;
  down: number | null;
  /** 땅과 흙덮기: 위 · 아래 · 가장 얕은 데 */
  land: Land | null;
  coverUp: number | null;
  coverDown: number | null;
  least: { v: number; s: number } | null;
  /** 파는 깊이의 평균과 가장 깊은 것, 흙의 양(m³) */
  deep: { mean: number; most: number } | null;
  dig: number | null;
  faults: Fault[];
}
export interface Levels {
  legs: Map<number, Leg>;
  /** 맨홀마다 들어오는 가장 낮은 관 바닥과 나가는 관 바닥 */
  holes: Map<number, { low: number | null; out: number | null }>;
}

/** 그 거리의 땅의 높이. 턱이면 last에 따라 뒤나 앞의 것 */
const landAt = (land: Land, s: number, last: boolean): number => {
  for (let i = 1; i < land.length; i++) {
    const [a, b] = [land[i - 1]!, land[i]!];
    if (s > b.s || (s === b.s && last && i + 1 < land.length)) continue;
    return b.s === a.s ? b.z : a.z + ((b.z - a.z) * (s - a.s)) / (b.s - a.s);
  }
  return land.at(-1)!.z;
};
/** 관 바깥의 윗면과 아랫면까지, 안쪽 바닥에서 */
export const topOf = ({ d, t }: Pipe): number => (d + t) / 1000;

/** 사다리꼴로 파는 넓이의 적분: 깊이가 a에서 b로 고르게 바뀌는 길이 l */
function dug(a: number, b: number, l: number, wide: number, side: number): number {
  // 땅 위로 나온 데는 파지 않는다
  if (a <= 0 && b <= 0) return 0;
  if (a < 0) return dug(0, b, (l * b) / (b - a), wide, side);
  if (b < 0) return dug(a, 0, (l * a) / (a - b), wide, side);
  return l * ((wide * (a + b)) / 2 + (side * (a * a + a * b + b * b)) / 3);
}

export function levelsOf(flow: Flow, rule: Rule, holeAt: (n: number) => Hole, pipeAt: (n: number) => Pipe, landOf: (s: Span) => Land | null): Levels {
  const legs = new Map<number, Leg>();
  const holes: Levels['holes'] = new Map();
  for (const n of flow.order) {
    const into = flow.into.get(n)!.map((s) => legs.get(s.a)!);
    const known = into.every((l) => l.down !== null);
    const low = into.length && known ? into.reduce((m, l) => Math.min(m, l.down!), Infinity) : null;
    const span = flow.out.get(n);
    if (!span) {
      holes.set(n, { low, out: null });
      continue;
    }
    const pipe = pipeAt(n);
    const hole = holeAt(n);
    const land = landOf(span);
    /** 넣지 않은 처음 바닥은 가장 얕은 흙덮기에 맞춘다 */
    const start = hole.ground === null ? null : hole.ground - rule.cover - topOf(pipe);
    const crown = into.reduce((m, l) => (l.down === null ? m : Math.min(m, l.down + l.pipe.d / 1000)), Infinity);
    const next = low === null ? null : Math.min(low, rule.match === 'top' ? crown - pipe.d / 1000 : low) - (hole.drop ?? rule.drop);
    const up = pipe.up ?? (into.length ? next : start);
    const grade = pipe.slope ?? rule.slope;
    const down = pipe.down ?? (up === null ? null : up - grade * span.long);
    const slope = up === null || down === null ? null : (up - down) / span.long;
    const leg: Leg = { span, pipe, slope, up, down, land, coverUp: null, coverDown: null, least: null, deep: null, dig: null, faults: [] };
    if (slope !== null && land && land.length > 1) {
      const bottom = (s: number): number => up! - slope * s;
      const cover = land.map((p) => ({ s: p.s, v: p.z - bottom(p.s) - topOf(pipe) }));
      leg.coverUp = landAt(land, 0, true) - up! - topOf(pipe);
      leg.coverDown = landAt(land, span.long, false) - down! - topOf(pipe);
      leg.least = cover.reduce((m, c) => (c.v < m.v - 1e-9 ? c : m));
      if (rule.wide > 0) {
        const h = land.map((p) => ({ s: p.s, h: p.z - bottom(p.s) + pipe.t / 1000 + rule.bed }));
        let [area, dig] = [0, 0];
        h.slice(1).forEach((b, i) => ((a) => ((area += dug(a.h, b.h, b.s - a.s, 1, 0)), (dig += dug(a.h, b.h, b.s - a.s, rule.wide, rule.side))))(h[i]!));
        leg.deep = { mean: area / span.long, most: h.reduce((m, x) => Math.max(m, x.h), 0) };
        leg.dig = dig;
      }
    }
    const EPS = 1e-9;
    if (leg.least && leg.least.v < rule.cover - 1e-6) leg.faults.push('shallow');
    if (slope !== null) {
      if (slope < -EPS) leg.faults.push('back');
      else if (rule.mild > 0 && slope < rule.mild - EPS) leg.faults.push('mild');
      if (rule.steep > 0 && slope > rule.steep + EPS) leg.faults.push('steep');
    }
    if (up !== null && low !== null && up > low + 1e-6) leg.faults.push('rise');
    if (into.some((l) => l.pipe.d > pipe.d + 1e-6)) leg.faults.push('thin');
    legs.set(n, leg);
    holes.set(n, { low, out: up });
  }
  return { legs, holes };
}

/** 가로지르는 두 관의 틈: 위의 관의 바깥 아랫면에서 아래 관의 바깥 윗면까지. 0보다 작으면 겹친다 */
export interface Pass {
  /** 위와 아래의 구간. 높이를 몰라 가를 수 없으면 null이 아닌 두 구간을 차례 없이 */
  over: Leg;
  under: Leg;
  gap: number | null;
  at: { x: number; y: number };
}
export function passes(legs: readonly Leg[]): Pass[] {
  return crossings(legs.map((l) => l.span)).map(({ x, y, s, t, at }) => {
    const [a, b] = [legs[x]!, legs[y]!];
    if (a.up === null || b.up === null || a.slope === null || b.slope === null) return { over: a, under: b, gap: null, at };
    const [za, zb] = [a.up - a.slope * s, b.up - b.slope * t];
    const box = (l: Leg, z: number): [number, number] => [z - l.pipe.t / 1000, z + topOf(l.pipe)];
    const [[la, ha], [lb, hb]] = [box(a, za), box(b, zb)];
    return la - hb >= lb - ha ? { over: a, under: b, gap: la - hb, at } : { over: b, under: a, gap: lb - ha, at };
  });
}
