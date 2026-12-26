/**
 * 닫힌 폴리선의 변과 넓이(POINTSET — 803차). 받는 사람이 표만 보고 다시 셈해 볼 수 있게, 넓이와 닫힘의 차는 표에 적은 수로 셈한다. 정한 것이다.
 *  - 넓이: 적은 좌표로 셈한다(좌표법). 둥근 변은 활꼴을 더하거나 뺀다
 *  - 닫힘의 차: 적은 거리와 적은 방위각으로 한 바퀴 돌아 첫 점에서 얼마나 떨어지는지
 *  - 둥근 변: 거리와 방위각은 두 끝을 잇는 것(현)이고, 반지름과 호의 길이를 따로 적는다
 */
import { type Pt, azimuth, fixed, heading, steps } from './frame';

export interface Corner {
  /** 적는 좌표(x = E, y = N) */
  p: Pt;
  /** 다음 귀까지의 볼록 값(폴리선의 bulge). 곧으면 0 */
  bulge: number;
}
export interface Side {
  /** 귀의 자리(목록의 차례) */
  from: number;
  to: number;
  /** 두 끝의 거리와 방위각(초). 두 끝이 한자리면 방위각은 null */
  dist: number;
  sec: number | null;
  arc?: { r: number; len: number; /** 가는 방향의 왼쪽으로 부푼지 */ left: boolean };
}
export interface Border {
  sides: Side[];
  /** 적은 좌표로 셈한 넓이(0.5단위까지 꼭 맞음)와 도면의 넓이. 적는 단위의 제곱 */
  area: number;
  real: number;
  length: number;
  /** 적은 거리와 방위각으로 돌아온 차 */
  miss: number;
  /** 변이 서로 가로지른다: 넓이가 뜻이 없다 */
  crossed: boolean;
}

/** 북을 위로 볼 때 이 차례가 시계 방향인지. 호까지 본다 */
export function isClockwise(l: readonly Corner[]): boolean {
  const o = l[0]!.p;
  return l.reduce((s, { p, bulge }, i) => {
    const q = l[(i + 1) % l.length]!.p;
    return s + ((p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y)) / 2 + (bulge ? segment(Math.hypot(q.x - p.x, q.y - p.y), bulge).area : 0);
  }, 0) < 0;
}
/** at번째 귀에서 시작해 시계 방향(cw)이나 그 반대로 도는 차례로(804차). 거꾸로 돌면 호는 반대로 부푼다 */
export function wayFrom<T extends Corner>(l: readonly T[], at: number, cw: boolean): T[] {
  const n = l.length;
  const back = isClockwise(l) !== cw;
  return l.map((_, i) => {
    const j = back ? (at - i + n) % n : (at + i) % n;
    return back ? { ...l[j]!, bulge: -l[(j - 1 + n) % n]!.bulge || 0 } : l[j]!;
  });
}

/** 볼록 값의 활꼴의 넓이. 왼쪽으로 도는 호(양수)면 양수 */
function segment(chord: number, bulge: number): { area: number; r: number; len: number } {
  const a = 4 * Math.atan(Math.abs(bulge));
  const r = chord / (2 * Math.sin(a / 2));
  return { area: (Math.sign(bulge) * r * r * (a - Math.sin(a))) / 2, r, len: r * a };
}
/** 정수 좌표들의 두 배 넓이. 큰 수에서도 꼭 맞는다 */
const twice = (l: readonly [number, number][]): bigint => l.reduce((s, [x, y], i) => ((q) => s + BigInt(x) * BigInt(q[1]) - BigInt(q[0]) * BigInt(y))(l[(i + 1) % l.length]!), 0n);

/** digits = 좌표와 거리를 적는 자릿수 */
export function borderOf(corners: readonly Corner[], digits: number): Border {
  const n = corners.length;
  const o = corners[0]!.p;
  const at = corners.map(({ p }): [number, number] => [steps(p.x, digits), steps(p.y, digits)]);
  let [bow, length, sx, sy, real] = [0, 0, 0, 0, 0];
  const sides = corners.map(({ p, bulge }, i): Side => {
    const j = (i + 1) % n;
    const q = corners[j]!.p;
    const d = { x: q.x - p.x, y: q.y - p.y };
    const dist = Math.hypot(d.x, d.y);
    const sec = dist > 0 ? azimuth(d) : null;
    real += ((p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y)) / 2;
    if (sec !== null) {
      const [h, w] = [heading(sec), Number(fixed(dist, digits))];
      sx += h.x * w;
      sy += h.y * w;
    }
    if (!bulge || !(dist > 0)) {
      length += dist;
      return { from: i, to: j, dist, sec };
    }
    const s = segment(dist, bulge);
    bow += s.area;
    length += s.len;
    // 왼쪽으로 도는 호(양수)는 가는 방향의 오른쪽으로 부푼다
    return { from: i, to: j, dist, sec, arc: { r: s.r, len: s.len, left: bulge < 0 } };
  });
  const area = Math.abs(Number(twice(at)) / 2 / 10 ** (2 * digits) + bow);
  return { sides, area, real: Math.abs(real + bow), length, miss: Math.hypot(sx, sy), crossed: selfCrossing(corners.map((c) => c.p)) };
}

/** 두 끝을 이은 변끼리 가로지르는지. 이웃한 변은 보지 않는다. 일의 양: 변의 수의 제곱이라 왼쪽부터 훑어 겹치는 것만 본다 */
function selfCrossing(p: readonly Pt[]): boolean {
  const n = p.length;
  const e = p.map((a, i) => ((b) => ({ i, a, b, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }))(p[(i + 1) % n]!)).sort((u, v) => u.x0 - v.x0);
  const side = (a: Pt, b: Pt, c: Pt): number => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  for (let k = 0; k < n; k++) {
    const u = e[k]!;
    for (let m = k + 1; m < n && e[m]!.x0 <= u.x1; m++) {
      const v = e[m]!;
      if (v.y0 > u.y1 || v.y1 < u.y0 || (u.i + 1) % n === v.i || (v.i + 1) % n === u.i) continue;
      if (side(u.a, u.b, v.a) * side(u.a, u.b, v.b) < 0 && side(v.a, v.b, u.a) * side(v.a, v.b, u.b) < 0) return true;
    }
  }
  return false;
}
