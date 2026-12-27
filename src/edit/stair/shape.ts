/**
 * 계단의 셈(STAIR — 811차). 화면과 도면을 모르고 mm로만 본다. 순정 AutoCAD에는 계단 명령이 없다. 갈래는 AutoCAD Architecture의 계단(층고와 챌판 수에서 높이를 셈하고, 자르는 높이에 가장 가까운 디딤판의
 * 가운데를 자름 — 도움말)을 보고 정했고, 나머지 규칙은 모두 정한 것이다
 *  - 챌판은 층고를 꼭 채운다: 높이는 층고 ÷ 챌판 수 그대로이고 반올림하지 않는다. 수는 넣은 가장 높은 값을 넘지 않는 가장 적은 것
 *  - 디딤판은 구간마다 챌판보다 하나 적다. 마지막 챌판을 오르면 참이나 위층의 바닥이다
 *  - 디딤판의 너비는 코끝에서 코끝까지다(코는 들지 않는다). 걸음의 식 2 × 챌판 + 디딤판도 이 너비로 셈한다. 참의 길이도 코끝의 선에서 잰다: 평면에 보이는 선이다
 *  - 계단판의 두께는 기운 아랫면에 직각으로 잰다. 머리 위의 높이는 코끝에서 바로 위의 아랫면까지 세로로 잰다
 *  - 넣은 값과만 견준다. 어느 법에 맞는지는 모른다
 *  - 돌음계단과 나선(814차)은 재는 줄을 따라 편 곧은 계단 하나로 셈하고(단면 · 표 · 머리 위), 평면만 wind.ts가 낸다
 */
import type { Vec2 } from '../../core/model';
import { Wind, isWound, leastWinders } from './wind';

/** 곧은 것 · 가운데 참이 있는 곧은 것 · 참에서 꺾는 ㄱ자 · 되돌아오는 ㄷ자, 꺾이는 데를 부채꼴 단으로 도는 ㄱ자 · ㄷ자 · 나선(814차) */
export type Form = 'one' | 'two' | 'ell' | 'you' | 'wel' | 'wyu' | 'spi';
export const FORMS: readonly Form[] = ['one', 'two', 'ell', 'you', 'wel', 'wyu', 'spi'];
/** 참이 있는 꼴 */
export const hasLanding = (f: Form): boolean => f === 'two' || f === 'ell' || f === 'you';

export interface StairSpec {
  /** 층고 · 폭 */
  rise: number;
  width: number;
  /** 챌판의 가장 높은 값, 디딤판의 가장 좁은 값 */
  maxRiser: number;
  minTread: number;
  /** 사람이 정한 챌판의 수와 디딤판의 너비. 0이면 셈한다 */
  risers: number;
  tread: number;
  form: Form;
  /** 첫 구간의 챌판 수. 0이면 반 */
  first: number;
  /** 참의 길이, ㄷ자의 두 구간 사이 */
  landing: number;
  gap: number;
  /** 꺾는 쪽: 1 왼쪽, -1 오른쪽. 난간도 그쪽에 놓인다 */
  hand: 1 | -1;
  nosing: number;
  /** 계단판과 참의 두께, 층 바닥의 두께 */
  waist: number;
  slab: number;
  /** 난간의 높이(코끝에서). 0이면 그리지 않는다 */
  rail: number;
  /** 오르는 층의 수: 같은 계단이 위로 이어진다 */
  floors: number;
  /** 맨 위층의 바닥이 첫 구간 위로 덮은 길이(첫 코끝의 선에서) */
  cover: number;
  /** 머리 위에 비워 둘 높이. 0이면 견주지 않는다 */
  head: number;
  /** 평면을 자르는 높이 */
  cutAt: number;
  /** 단면에서 자르는 구간(ㄷ자) */
  cutRun: 1 | 2;
  /** 걸음(2 × 챌판 + 디딤판)의 범위 */
  paceLow: number;
  paceHigh: number;
  /** 찍은 자리에 맞춰 넣은 것이면 그 자리의 길이와 폭. 아니면 0: 값을 고친 뒤 넘치는지 본다 */
  roomLong: number;
  roomWide: number;
  /** 층마다의 층고(아래층부터 — 812차). 비면 모든 층이 rise다 */
  rises: readonly number[];
  /** 돌음계단(814차): 돌면서 오르는 디딤판의 수(0이면 ㄱ자 3 · ㄷ자 6), 안쪽에서 재는 줄까지, 안쪽 기둥의 크기(나선은 지름), 안쪽 끝의 가장 좁은 폭(0이면 견주지 않는다), 나선이 도는 각(도. 0이면 디딤판의 너비에서) */
  wind: number;
  walk: number;
  post: number;
  narrow: number;
  sweep: number;
}
export const FIRST_STAIR: StairSpec = { rise: 3000, width: 1200, maxRiser: 180, minTread: 260, risers: 0, tread: 0, form: 'you', first: 0, landing: 1200, gap: 100, hand: 1, nosing: 0, waist: 150, slab: 200, rail: 900, floors: 1, cover: 0, head: 2100, cutAt: 1200, cutRun: 1, paceLow: 580, paceHigh: 650, roomLong: 0, roomWide: 0, rises: [], wind: 0, walk: 300, post: 100, narrow: 50, sweep: 0 };

/** 곧게 오르는 구간 하나. 구간의 좌표: u는 오르는 쪽으로 첫 챌판에서부터, v는 바깥(0)에서 꺾는 쪽(폭)으로 */
export interface Run {
  /** 챌판의 수와, 이 구간 앞까지 오른 챌판의 수 */
  n: number;
  below: number;
  /** u = v = 0인 자리와 두 방향(평면의 좌표) */
  at: Vec2;
  u: Vec2;
  v: Vec2;
  /** 첫 챌판에서 마지막 챌판까지 */
  long: number;
}
export interface Stair {
  spec: StairSpec;
  /** 챌판의 수와 높이, 디딤판의 너비 */
  n: number;
  h: number;
  g: number;
  runs: Run[];
  /** 참의 네 귀(평면의 좌표). 곧은 것에는 없다 */
  landing: Vec2[] | null;
  /** 참을 지나는 길이(가운데 선) */
  cross: number;
  /** 평면에서 차지하는 네모: 첫 챌판의 앞면이 x = 0이고 첫 코끝은 -nosing이다 */
  size: { x0: number; x1: number; y0: number; y1: number };
  /** 기운 각(라디안)과, 계단판의 세로 두께 */
  slope: number;
  thick: number;
  /** 돌음계단과 나선의 평면. runs는 재는 줄을 따라 편 구간 하나다 */
  wind: Wind | null;
}

/** 넣은 가장 높은 값을 넘지 않는 가장 적은 챌판의 수. 참에서 꺾이는 것은 구간마다 둘부터 */
export const leastRisers = ({ rise, maxRiser, form }: Pick<StairSpec, 'rise' | 'maxRiser' | 'form'>): number => Math.max(hasLanding(form) ? 4 : 2, Math.ceil(rise / maxRiser - 1e-9));
/** 챌판의 수: 사람이 정한 것, 아니면 가장 적은 것 */
const risersOf = (s: StairSpec): number => Math.max(hasLanding(s.form) ? 4 : 2, Math.floor(s.risers) || leastRisers(s));
/** 나선에서 도는 각을 정했으면 디딤판의 너비가 거기서 나온다: 디딤판은 챌판보다 하나 적다 */
export const treadOf = (s: StairSpec): number => (s.form === 'spi' && s.sweep > 0 ? ((s.sweep * Math.PI) / 180 / (risersOf(s) - 1)) * (s.post / 2 + Math.min(s.walk, s.width)) : s.tread || s.minTread);
/** 돌면서 오르는 디딤판의 수: 넣은 수. 재는 줄에서 구석을 다 돌지 못하면 드는 수. 나선은 모두 돈다 */
const windersOf = (s: StairSpec, g: number): number => (s.form === 'spi' ? 1 : Math.max(leastWinders(s.form as 'wel', Math.min(s.walk, s.width), s.form === 'wyu' ? s.gap : 0, g), Math.floor(s.wind) || (s.form === 'wel' ? 3 : 6)));
/** 층고가 다른 층에도 같은 디딤판을 쓰게: 나선이 도는 각은 층마다 달라진다 */
const evenTread = (s: StairSpec): StairSpec => (s.form === 'spi' && s.sweep > 0 ? { ...s, tread: treadOf(s), sweep: 0 } : s);

/** 맨 아래층의 계단. 층고가 층마다 다르면 나머지 층은 tiersOf가 낸다 */
export function stairOf(from: StairSpec): Stair {
  const low = from.rises[0];
  // 맨 아래층의 층고가 rise가 아니면 사람이 정한 챌판의 수는 이 층의 것이 아니다
  if (low !== undefined && low !== from.rise) return { ...stairOf({ ...evenTread(from), rise: low, rises: [], risers: 0, first: 0 }), spec: from };
  const spec = from;
  const { rise, width: w, form, landing, gap, hand, nosing } = spec;
  const g = treadOf(spec);
  if (isWound(form)) {
    // 구석을 다 돌 만큼은 단이 있어야 한다
    const n = Math.max(risersOf(spec), windersOf(spec, g) + 1);
    const [wind, slope] = [new Wind(form, spec, n, g, windersOf(spec, g)), Math.atan2(rise / n, g)];
    return { spec, n, h: rise / n, g, runs: [{ n, below: 0, at: { x: 0, y: 0 }, u: { x: 1, y: 0 }, v: { x: 0, y: hand }, long: wind.long }], landing: null, cross: 0, size: wind.size(), slope, thick: spec.waist / Math.cos(slope), wind };
  }
  const n = risersOf(spec);
  const h = rise / n;
  const n1 = form === 'one' ? n : Math.min(n - 2, Math.max(2, Math.floor(spec.first) || Math.ceil(n / 2)));
  const n2 = n - n1;
  const x1 = (n1 - 1) * g;
  /** 참의 가장자리: 첫 구간의 마지막 코끝 */
  const edge = x1 - nosing;
  // 오른쪽으로 꺾는 것은 왼쪽 것을 거울에 비춘 것이다
  const p = (x: number, y: number): Vec2 => ({ x, y: y * hand || 0 });
  const run = (count: number, below: number, at: Vec2, u: Vec2, v: Vec2): Run => ({ n: count, below, at, u, v, long: (count - 1) * g });
  const runs = [run(n1, 0, p(0, 0), { x: 1, y: 0 }, p(0, 1))];
  let area: Vec2[] | null = null;
  let [cross, deep] = [0, 0];
  if (form === 'two') {
    area = [p(edge, 0), p(edge + landing, 0), p(edge + landing, w), p(edge, w)];
    cross = landing;
    runs.push(run(n2, n1, p(x1 + landing, 0), { x: 1, y: 0 }, p(0, 1)));
  } else if (form === 'ell') {
    // 참은 두 구간의 폭이 다 드는 네모다
    deep = Math.max(landing, w);
    area = [p(edge, 0), p(edge + deep, 0), p(edge + deep, deep), p(edge, deep)];
    cross = 2 * deep - w;
    runs.push(run(n2, n1, p(edge + deep, deep + nosing), p(0, 1), { x: -1, y: 0 }));
  } else if (form === 'you') {
    area = [p(edge, 0), p(edge + landing, 0), p(edge + landing, 2 * w + gap), p(edge, 2 * w + gap)];
    cross = landing;
    // 두 구간의 코끝의 선이 한 줄에 놓인다
    runs.push(run(n2, n1, p(edge - nosing, 2 * w + gap), { x: -1, y: 0 }, p(0, -1)));
  }
  const all = [...(area ?? []), ...runs.flatMap((r) => [-nosing, r.long - nosing].flatMap((u) => [0, w].map((v) => onRun(r, u, v))))];
  const size = all.reduce((b, q) => ({ x0: Math.min(b.x0, q.x), x1: Math.max(b.x1, q.x), y0: Math.min(b.y0, q.y), y1: Math.max(b.y1, q.y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
  const slope = Math.atan2(h, g);
  return { spec, n, h, g, runs, landing: area, cross, size, slope, thick: spec.waist / Math.cos(slope), wind: null };
}
/** 층 하나의 계단: 그 층의 바닥의 높이와, 맨 아래층의 첫 챌판에서 이 층의 첫 챌판까지 옮긴 만큼 */
export interface Tier {
  stair: Stair;
  z: number;
  dx: number;
}
export const mixedRises = ({ rises, rise }: StairSpec): boolean => rises.some((v) => v !== rise);
/**
 * 층마다의 계단(812차). 층고가 모두 같으면 같은 계단이 되풀이된다. 다르면 층마다 챌판의 수를 따로 셈하고(사람이 정한 수는 층고가 rise인 층에만), 디딤판의 너비는 같다
 * 참이 있는 꼴은 참이 층마다 한 줄에 놓이고 첫 단의 자리가 달라진다: 계단실의 벽은 층마다 같다. 돌음계단은 꺾이는 구석이 그렇다. 참이 없는 곧은 계단과 나선은 첫 단이 한 줄에 놓인다
 */
export function tiersOf(s: Stair): Tier[] {
  const { spec } = s;
  if (!mixedRises(spec)) return Array.from({ length: spec.floors }, (_, k) => ({ stair: s, z: k * spec.rise, dx: 0 }));
  let z = 0;
  const made = new Map<number, Stair>();
  const edge = (t: Stair): number => (spec.form === 'one' || spec.form === 'spi' ? 0 : t.wind ? t.wind.x : t.runs[0]!.long);
  const all = spec.rises.map((rise) => {
    let stair = made.get(rise);
    if (!stair) made.set(rise, (stair = stairOf({ ...evenTread(spec), rise, rises: [], floors: 1, ...(rise === spec.rise ? {} : { risers: 0, first: 0 }) })));
    const at = { stair, z, dx: 0 };
    z += rise;
    return at;
  });
  return all.map((t) => ({ ...t, dx: edge(all[0]!.stair) - edge(t.stair) }));
}
/** 모든 층을 겹친 평면의 네모 */
export function sizeOf(s: Stair): Stair['size'] {
  return tiersOf(s).reduce((b, { stair: { size: q }, dx }) => ({ x0: Math.min(b.x0, q.x0 + dx), x1: Math.max(b.x1, q.x1 + dx), y0: Math.min(b.y0, q.y0), y1: Math.max(b.y1, q.y1) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
}
/** 오르는 높이의 합 */
export const heightOf = ({ spec }: Stair): number => (mixedRises(spec) ? spec.rises.reduce((n, v) => n + v, 0) : spec.floors * spec.rise);
export const onRun = ({ at, u, v }: Run, a: number, b: number): Vec2 => ({ x: at.x + u.x * a + v.x * b, y: at.y + u.y * a + v.y * b });
/** 디딤판의 수: 구간마다 챌판보다 하나 적다 */
export const treadsOf = (s: Stair): number => s.runs.reduce((n, r) => n + r.n - 1, 0);
/** 걸음의 식 */
export const paceOf = ({ h, g }: Stair): number => 2 * h + g;

/** 넣은 값과 어긋난 것 */
export type Fault = 'riser' | 'tread' | 'pace' | 'head' | 'landing' | 'room' | 'narrow' | 'wind' | 'post';
/** 돌면서 오르는 디딤판의 안쪽 끝 가운데 가장 좁은 것 */
export const narrowest = (s: Stair): number => (s.wind ? s.wind.treads().reduce((m, t) => Math.min(m, t.inner), Infinity) : Infinity);
/** 찍은 자리를 넘친 길이. 자리를 모르거나 들면 0 */
export const overRoom = (s: Stair): number => (({ spec }, size) => (spec.roomLong > 0 && spec.roomWide > 0 ? Math.max(0, size.x1 - size.x0 - spec.roomLong, size.y1 - size.y0 - spec.roomWide) : 0))(s, sizeOf(s));
/** 층 하나의 셈이 넣은 값과 어긋난 것 */
const faultsAt = ({ spec, h, g }: Stair): Fault[] => ((pace) => [
  ...(h > spec.maxRiser + 1e-6 ? (['riser'] as const) : []),
  ...(g < spec.minTread - 1e-6 ? (['tread'] as const) : []),
  ...(pace < spec.paceLow - 1e-6 || pace > spec.paceHigh + 1e-6 ? (['pace'] as const) : []),
])(2 * h + g);
/** 그렇게 어긋난 첫 층(0부터) */
export const faultyTier = (s: Stair, fault: Fault): number => Math.max(0, tiersOf(s).findIndex((t) => faultsAt(t.stair).includes(fault)));
export function faultsOf(s: Stair, head = headroom(s)): Fault[] {
  const { spec } = s;
  const each = new Set(tiersOf(s).flatMap((t) => faultsAt(t.stair)));
  return [
    ...(['riser', 'tread', 'pace'] as const).filter((f) => each.has(f)),
    ...(spec.head > 0 && head && head.d < spec.head - 1e-6 ? (['head'] as const) : []),
    ...(overRoom(s) > 0.5 ? (['room'] as const) : []),
    // ㄱ자의 참은 폭보다 짧을 수 없어 폭으로 보았다
    ...(spec.form === 'ell' && spec.landing < spec.width ? (['landing'] as const) : []),
    // 재는 줄에서 구석을 다 돌지 못하는 수를 넣었으면 드는 수로 보았다
    ...(s.wind && spec.form !== 'spi' && spec.wind > 0 && Math.floor(spec.wind) !== s.wind.k ? (['wind'] as const) : []),
    // 네모난 기둥의 구석이 재는 줄까지 나왔다
    ...(s.wind && spec.form !== 'spi' && spec.post / Math.SQRT2 >= s.wind.a - 1e-6 ? (['post'] as const) : []),
    ...(s.wind && spec.narrow > 0 && narrowest(s) < spec.narrow - 1e-6 ? (['narrow'] as const) : []),
  ];
}

// --- 옆에서 본 꼴 ----------------------------------------------------------------------

/**
 * 한 줄(ㄷ자는 구간마다 한 줄, 나머지는 펼쳐서 한 줄)의 한 층을 옆에서 본 윗면과 아랫면. s는 가로, z는 이 층의 바닥에서. 둘 다 오르는 차례이고, ㄷ자의 둘째 줄은 s가 줄어든다
 * floor = 맨 아래층: 바닥이 계단 밑으로 이어져 계단판의 아랫면이 바닥에서 끝난다
 */
export interface Lane {
  top: Vec2[];
  under: Vec2[];
  /** 코끝들: 난간과 머리 위를 재는 자리 */
  tips: Vec2[];
}
/** 바닥이 계단 밖으로 이어져 보이는 길이 */
export const stub = ({ spec }: Stair): number => Math.max(600, 0.75 * spec.width);
/** 맨 위층의 바닥이 첫 구간 위에서 끝나는 자리(첫 챌판에서 잰 것). 덮지 않으면 첫 코끝의 선이다. 첫 구간을 넘지 않는다 */
export const coverOf = ({ spec, runs, wind, g }: Stair): number => Math.min(spec.cover, wind && spec.form !== 'spi' ? wind.before * g : runs[0]!.long) - spec.nosing;
/** ㄷ자의 둘째 구간의 첫 챌판과 마지막 챌판의 가로 자리 */
const second = ({ runs }: Stair): [number, number] => ((r) => [r.at.x, r.at.x - r.long])(runs[1]!);
/** 옆에서 본 가로의 두 끝: 바닥의 끝까지 */
export function sideSpan(s: Stair): [number, number] {
  const { spec, runs, cross } = s;
  const [a, b] = [runs[0]!.long, runs[1]?.long ?? 0];
  return spec.form === 'you' ? [Math.min(0, second(s)[1]) - stub(s), a - spec.nosing + spec.landing] : [-stub(s), a + cross + b + stub(s)];
}
/** span = 바닥이 이어지는 두 끝(이 층의 첫 챌판에서 잰 것) */
export function laneOf(s: Stair, which: 1 | 2, floor: boolean, [left, right] = sideSpan(s)): Lane {
  const { spec, h, g, n, runs, cross, thick } = s;
  const { nosing, waist, slab, form } = spec;
  const rise = n * h;
  const [a, b] = [runs[0]!, runs[1]];
  const k = h / g;
  const top: Vec2[] = [];
  const under: Vec2[] = [];
  const tips: Vec2[] = [];
  const put = (l: Vec2[], x: number, y: number): void => void ((q) => (q && Math.abs(q.x - x) < 1e-9 && Math.abs(q.y - y) < 1e-9) || l.push({ x, y }))(l.at(-1));
  /** 구간 하나: 첫 챌판의 자리 x0, 오르는 쪽 d(1 · -1). z0 = 그 구간이 서는 바닥의 높이와 그 바닥의 두께(null이면 땅), z1 쪽도 */
  const climb = (r: Run, x0: number, d: 1 | -1, low: number | null, high: number, end: number): void => {
    const z0 = r.below * h;
    for (let i = 1; i <= r.n; i++) {
      const x = x0 + d * (i - 1) * g;
      put(top, x, z0 + (i - 1) * h);
      put(top, x - d * nosing, z0 + i * h);
      tips.push({ x: x - d * nosing, y: z0 + i * h });
    }
    // 아랫면: 안쪽 귀들을 이은 선에서 직각으로 두께만큼 내린 선. u = 첫 챌판에서 잰 길이
    const soffit = (u: number): number => z0 + k * u - thick;
    if (low === null) put(under, x0 + d * (thick / k), z0);
    else {
      const u = (thick - low) / k;
      // 바닥이 계단판보다 두꺼우면 바닥의 옆면이 드러난다
      if (u < 0) (put(under, x0, z0 - low), put(under, x0, soffit(0)));
      else put(under, x0 + d * u, z0 - low);
    }
    const [z1, last] = [z0 + r.n * h, r.long];
    const u = (r.n * h - high + thick) / k;
    if (u < last) (put(under, x0 + d * last, soffit(last)), put(under, x0 + d * last, z1 - high));
    else if (u > end) (put(under, x0 + d * end, soffit(end)), put(under, x0 + d * end, z1 - high));
    else put(under, x0 + d * u, z1 - high);
  };
  const x1 = a.long;
  if (which === 1) {
    put(top, left, 0);
    if (!floor) put(under, left, -slab);
    climb(a, 0, 1, floor ? null : slab, b ? waist : slab, form === 'you' ? right : b ? Infinity : right);
    if (b && form !== 'you') climb(b, x1 + cross, 1, waist, slab, right - x1 - cross);
    put(top, right, b && form === 'you' ? b.below * h : rise);
    put(under, right, b && form === 'you' ? b.below * h - waist : rise - slab);
  } else if (b) {
    put(top, right, b.below * h);
    put(under, right, b.below * h - waist);
    climb(b, second(s)[0], -1, waist, slab, second(s)[0] - left);
    put(top, left, rise);
    put(under, left, rise - slab);
  }
  return { top, under, tips };
}

/** 모든 층을 겹쳐 본 가로의 두 끝 */
export const spanOf = (s: Stair): [number, number] => tiersOf(s).reduce<[number, number]>(([a, b], t) => (([l, r]) => [Math.min(a, l + t.dx), Math.max(b, r + t.dx)])(sideSpan(t.stair)), [Infinity, -Infinity]);
const shift = (l: readonly Vec2[], dx: number, z: number): Vec2[] => (dx || z ? l.map((p) => ({ x: p.x + dx, y: p.y + z })) : [...l]);
/** 그 층의 줄을 맨 아래층의 첫 챌판에서 잰 자리로 */
export function laneAt(s: Stair, { stair, z, dx }: Tier, which: 1 | 2, floor: boolean): Lane {
  const [l, r] = spanOf(s);
  const own = laneOf(stair, which, floor, [l - dx, r - dx]);
  return { top: shift(own.top, dx, z), under: shift(own.under, dx, z), tips: shift(own.tips, dx, z) };
}

/** 머리 위의 가장 낮은 데. d = 세로로 잰 높이, x · z = 옆에서 본 자리(맨 아래층의 바닥에서), lane = ㄷ자의 줄 */
export interface Head {
  d: number;
  x: number;
  z: number;
  lane: 1 | 2;
  /** 위에 있는 것: 같은 계단의 위층, 또는 맨 위층의 바닥 */
  by: 'stair' | 'slab';
}
const EPS = 1e-6;
/** 꺾은선이 그 자리에서 갖는 값들(세로로 선 데서는 둘 넘게) */
function valuesAt(line: readonly Vec2[], x: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1]!, line[i]!];
    if (Math.min(p.x, q.x) > x || Math.max(p.x, q.x) < x) continue;
    if (p.x === q.x) out.push(p.y, q.y);
    else out.push(p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x));
  }
  return out;
}
/** 코끝과 위의 아랫면이 꺾이는 자리마다 잰다: 둘 다 곧은 토막이라 가장 낮은 데가 거기에 있다. 바닥 위(계단 밖)는 보지 않는다 */
export function headroom(s: Stair): Head | null {
  const { spec } = s;
  const { slab, form, nosing } = spec;
  const tiers = tiersOf(s);
  const same = !mixedRises(spec);
  let best: Head | null = null;
  const round = s.wind?.round ?? 0;
  const look = (x: number, z: number, over: number, lane: 1 | 2, by: Head['by']): void => {
    const d = over - z;
    if (!best || d < best.d - 1e-9) best = { d, x, z, lane, by };
  };
  if (round) return spiralHead(s, tiers, round);
  for (const lane of (form === 'you' ? [1, 2] : [1]) as (1 | 2)[])
    for (const [k, tier] of tiers.entries()) {
      const last = k === tiers.length - 1;
      // 층고가 모두 같으면 어느 층에서나 같다: 맨 아래층과 맨 위층만 본다
      if (same && k && !last) continue;
      const { stair, dx } = tier;
      const { top } = laneAt(s, tier, lane, false);
      // 걷는 데: 첫 코끝에서 마지막 챌판까지
      const span = sideSpan(stair);
      const [from, to] = (lane === 1 ? [-nosing, form === 'you' ? span[1] : span[1] - stub(stair)] : [second(stair)[1], span[1]]).map((v) => v + dx) as [number, number];
      /** 꺾이는 자리의 바로 앞과 바로 뒤에서: 세로로 선 데의 두 쪽을 섞지 않는다 */
      const beside = (xs: readonly number[]): number[] => xs.flatMap((x) => [x - EPS, x + EPS]).filter((x) => x > from && x < to);
      if (!last) {
        const { under } = laneAt(s, tiers[k + 1]!, lane, false);
        for (const x of beside([...top, ...under].map((p) => p.x))) look(x, Math.max(...valuesAt(top, x)), Math.min(...valuesAt(under, x)), lane, 'stair');
      }
      // 맨 위층의 바닥은 첫 구간 위로 cover만큼 나와 있다
      const cover = coverOf(stair) + dx;
      if (last && lane === 1 && spec.cover > 0) for (const x of beside([cover, ...top.map((p) => p.x)])) if (x < cover) look(x, Math.max(...valuesAt(top, x)), heightOf(s) - slab, lane, 'slab');
    }
  return best;
}

/**
 * 나선의 머리 위: 편 단면에서 한 바퀴(재는 줄의 길이)만큼 옮긴 것이 바로 위에 있다. 같은 층의 돌아 올라온 단, 위층의 단, 맨 위층의 바닥을 모두 본다
 * 위층들은 모두 같은 자리에서 시작한다: 이 층의 단을 다 덮는 층이 나오면 그보다 위층은 더 낮을 수 없다
 * 일의 양: 층의 수 × 바퀴의 수 × 단의 수의 제곱
 */
function spiralHead(s: Stair, tiers: readonly Tier[], round: number): Head | null {
  const { nosing, cover, slab } = s.spec;
  let best: Head | null = null;
  const look = (tops: readonly Vec2[], lo: number, hi: number, xs: readonly number[], over: (x: number) => number, by: Head['by']): void => {
    // 겹치는 데가 디딤판 하나보다 좁으면 꺾이는 자리가 없다: 두 끝도 본다
    for (const x of [...tops.map((p) => p.x), ...xs, lo, hi].flatMap((v) => [v - EPS, v + EPS])) {
      if (x <= lo + EPS / 2 || x >= hi - EPS / 2) continue;
      const z = Math.max(...valuesAt(tops, x));
      const d = over(x) - z;
      if (!best || d < best.d - 1e-9) best = { d, x, z, lane: 1, by };
    }
  };
  const same = !mixedRises(s.spec);
  for (const [k, low] of tiers.entries()) {
    // 걷는 데는 마지막 코끝까지다: 그 너머는 위층의 바닥이다
    const end = low.stair.runs[0]!.long - nosing;
    const { top } = laneAt(s, low, 1, false);
    // 층고가 모두 같으면 맨 아래층에서만 위를 본다. 맨 위층은 바닥을 보아야 한다
    if (!same || !k)
      for (let j = k; j < tiers.length; j++) {
        const high = tiers[j]!;
        const { under } = laneAt(s, high, 1, false);
        const far = high.stair.runs[0]!.long - nosing;
        for (let q = j === k ? 1 : -Math.ceil(end / round); q * round < far + nosing; q++) {
          const move = under.map((p) => ({ x: p.x - q * round, y: p.y }));
          look(top, Math.max(-nosing, -nosing - q * round), Math.min(end, far - q * round), move.map((p) => p.x), (x) => Math.min(...valuesAt(move, x)), 'stair');
        }
        if (j > k && far >= Math.min(round - nosing, end) - 1e-6) break;
      }
    if (k === tiers.length - 1 && cover > 0)
      for (let q = 0; q * round < end + nosing; q++) {
        const to = q * round + coverOf(low.stair);
        look(top, q * round - nosing, Math.min(end, to), [to], () => heightOf(s) - slab, 'slab');
      }
  }
  return best;
}

// --- 자리에 드는 꼴 ----------------------------------------------------------------------

export interface Fit {
  spec: StairSpec;
  stair: Stair;
  faults: Fault[];
  /** 오르는 쪽과 옆으로 남는 길이 */
  left: [number, number];
}
/** 5 mm씩 내린다: 도면에 적는 디딤판의 너비 */
const floor5 = (v: number): number => Math.floor(v / 5 + 1e-9) * 5;
/**
 * 네모(오르는 쪽으로 long, 옆으로 wide)에 드는 꼴들. 꼴마다 챌판의 수를 넷까지 늘려 보고, 디딤판은 드는 가장 넓은 것으로 하되 걸음의 범위를 넘지 않게 한다. 넣은 가장 좁은 값보다 좁아지면 들지 않는 것이다
 * 폭은 넣은 값보다 좁지 않게 자리를 채운다. 넣은 값의 1.5배를 넘으면 넣은 값 그대로 두고 남긴다. ㄱ자는 넣은 값 그대로다
 */
export function fitsIn(long: number, wide: number, from: StairSpec): Fit[] {
  const out: Fit[] = [];
  // 층마다 층고가 다르면 단이 가장 많은 층이 드는지 본다. 그 층의 챌판 수는 셈한 것 그대로 둔다
  const mixed = mixedRises(from);
  const rise = mixed ? from.rises.reduce((m, v) => Math.max(m, v), 0) : from.rise;
  for (const form of ['one', 'two', 'ell', 'you'] as const) {
    const base: StairSpec = { ...from, form, first: 0, risers: 0, tread: 0, roomLong: long, roomWide: wide };
    const all = form === 'you' ? (wide - from.gap) / 2 : wide;
    if (all < from.width - 1e-6) continue;
    const width = form === 'ell' || all > 1.5 * from.width ? from.width : all;
    const least = leastRisers({ ...base, rise });
    for (let n = least; n < least + (mixed ? 1 : 4); n++) {
      const most = from.paceHigh - (2 * rise) / n;
      let got: { g: number; first: number } | null = null;
      const deep = Math.max(from.landing, width);
      // 나누는 데: ㄷ자와 곧은 것은 반, ㄱ자는 두 변에 맞게
      for (const first of form === 'ell' && !mixed ? Array.from({ length: n - 3 }, (_, i) => i + 2) : [form === 'one' ? n : Math.ceil(n / 2)]) {
        const room = form === 'one' ? long / (n - 1) : form === 'two' ? (long - from.landing) / (n - 2) : form === 'you' ? (long - from.landing) / (first - 1) : Math.min((long - deep) / (first - 1), (wide - deep) / (n - first - 1));
        if (room < from.minTread - 1e-6) continue;
        const g = Math.max(from.minTread, Math.min(floor5(room), floor5(most)));
        const even = (x: number): number => Math.abs(x - n / 2);
        if (!got || g > got.g || (g === got.g && even(first) < even(got.first))) got = { g, first };
      }
      if (!got) continue;
      const spec: StairSpec = { ...base, width, tread: got.g, ...(mixed ? {} : { risers: n, first: form === 'one' ? 0 : got.first }) };
      const stair = stairOf(spec);
      const { x1, x0, y0, y1 } = sizeOf(stair);
      out.push({ spec, stair, faults: faultsOf(stair), left: [long - (x1 - x0), wide - (y1 - y0)] });
    }
  }
  return out.sort((a, b) => a.faults.length - b.faults.length);
}

/**
 * 네모에 드는 돌음계단(814차): 돌면서 오르는 단은 넣은 수(없으면 ㄱ자 3 · ㄷ자 6). 챌판의 수를 넷까지 늘려 보며 곧은 데를 두 변에 맞게 나누고, 디딤판은 드는 가장 넓은 것으로 하되 걸음의 범위를 넘지 않게 한다
 * 재는 줄이 구석을 도는 길이는 디딤판과 상관없으므로, 바깥의 길이에서 디딤판의 너비를 바로 낸다. 나선은 자리에 맞춰 놓지 않는다
 */
export function woundIn(long: number, wide: number, from: StairSpec): Fit[] {
  const out = (['wel', 'wyu'] as const).flatMap((form) => {
    const all = form === 'wyu' ? (wide - from.gap) / 2 : wide;
    if (all < from.width - 1e-6) return [];
    if (form === 'wel' || all > 1.5 * from.width) return woundAt(form, from.width, long, wide, from);
    // 돌음계단은 폭을 넓히면 꺾이는 데도 깊어진다: 자리를 채운 폭으로 들지 않으면 넣은 폭으로
    const full = woundAt(form, all, long, wide, from);
    return full.length ? full : woundAt(form, from.width, long, wide, from);
  });
  return out.sort((p, q) => p.faults.length - q.faults.length);
}
function woundAt(form: 'wel' | 'wyu', width: number, long: number, wide: number, from: StairSpec): Fit[] {
  const out: Fit[] = [];
  const mixed = mixedRises(from);
  const rise = mixed ? from.rises.reduce((m, v) => Math.max(m, v), 0) : from.rise;
  const wind = from.form === form && from.wind ? Math.floor(from.wind) : form === 'wel' ? 3 : 6;
  const base: StairSpec = { ...from, form, first: 0, risers: 0, tread: 0, wind, roomLong: long, roomWide: wide };
  const a = Math.min(from.walk, width);
  const turn = form === 'wel' ? (Math.PI / 2) * a : Math.PI * a + from.gap;
  const least = Math.max(wind + 1, leastRisers({ ...base, rise }));
  for (let n = least; n < least + (mixed ? 1 : 4); n++) {
    const [most, rest] = [from.paceHigh - (2 * rise) / n, n - 1 - wind];
    let got: { g: number; before: number } | null = null;
    for (const before of mixed ? [Math.ceil(rest / 2)] : Array.from({ length: rest + 1 }, (_, i) => i)) {
      const after = rest - before;
      const x = (long - width + turn / 2) / (before + wind / 2);
      const y = form === 'wel' ? (wide - width + turn / 2) / (after + wind / 2) : (long - width + turn / 2) / (after + wind / 2);
      const room = Math.min(x, y);
      if (room < from.minTread - 1e-6) continue;
      const g = Math.max(from.minTread, Math.min(floor5(room), floor5(most)));
      const even = (v: number): number => Math.abs(v - rest / 2);
      if (!got || g > got.g || (g === got.g && even(before) < even(got.before))) got = { g, before };
    }
    if (!got || leastWinders(form, a, from.gap, got.g) > wind) continue;
    const spec: StairSpec = { ...base, width, tread: got.g, ...(mixed ? {} : { risers: n, first: got.before + 1 }) };
    const stair = stairOf(spec);
    const { x1, x0, y0, y1 } = sizeOf(stair);
    const left: [number, number] = [long - (x1 - x0), wide - (y1 - y0)];
    if (left[0] < -1e-6 || left[1] < -1e-6) continue;
    out.push({ spec, stair, faults: faultsOf(stair), left });
  }
  return out;
}
