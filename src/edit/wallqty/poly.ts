/** 볼록한 다각형의 자르기와 빼기(벽의 물량 — 816차). 모두 반시계로 도는 볼록한 것이고 mm다. 일의 양: 조각의 수 × 변의 수 */
import type { Vec2 } from '../../core/model';
import { cross, sub } from '../runs/plane';

export type Poly = Vec2[];
export const areaOf = (p: readonly Vec2[]): number => p.reduce((n, a, i) => n + cross(a, p[(i + 1) % p.length]!), 0) / 2;
/** 이보다 작은 조각은 셈의 끝자리에서 나온 것이다(mm²) */
const CRUMB = 1;

/** a에서 b로 가는 선의 왼쪽만. 볼록하지 않은 고리에 써도 넓이는 맞다 */
export function leftOf(p: readonly Vec2[], a: Vec2, b: Vec2): Poly {
  const d = sub(b, a);
  const out: Poly = [];
  for (let i = 0; i < p.length; i++) {
    const [u, v] = [p[i]!, p[(i + 1) % p.length]!];
    const [s, t] = [cross(d, sub(u, a)), cross(d, sub(v, a))];
    if (s >= 0) out.push(u);
    if ((s > 0 && t < 0) || (s < 0 && t > 0)) ((k) => out.push({ x: u.x + (v.x - u.x) * k, y: u.y + (v.y - u.y) * k }))(s / (s - t));
  }
  return out;
}
/** 두 볼록한 것이 겹친 데 */
export const meetOf = (p: readonly Vec2[], by: readonly Vec2[]): Poly => by.reduce<Poly>((q, a, i) => (q.length ? leftOf(q, a, by[(i + 1) % by.length]!) : q), [...p]);
/** 조각들에서 by를 뺀 나머지. by의 변마다 바깥쪽을 떼어 낸다 */
export function cutAway(list: readonly Poly[], by: readonly Vec2[]): Poly[] {
  return list.flatMap((p) => {
    if (areaOf(meetOf(p, by)) < CRUMB) return [p];
    const out: Poly[] = [];
    let rest = p;
    for (let i = 0; i < by.length && rest.length; i++) {
      const [a, b] = [by[i]!, by[(i + 1) % by.length]!];
      const off = leftOf(rest, b, a);
      if (areaOf(off) >= CRUMB) out.push(off);
      rest = leftOf(rest, a, b);
    }
    return out;
  });
}
/** 점들을 두른 볼록한 껍질(반시계) */
export function hullOf(pts: readonly Vec2[]): Poly {
  const s = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (l: readonly Vec2[]): Poly => {
    const out: Poly = [];
    for (const p of l) {
      while (out.length > 1 && cross(sub(out.at(-1)!, out.at(-2)!), sub(p, out.at(-1)!)) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return s.length < 3 ? s : [...half(s), ...half(s.reverse())];
}
export const inPoly = (p: Vec2, by: readonly Vec2[], slack = 0): boolean => by.every((a, i) => ((d) => cross(d, sub(p, a)) >= -slack * Math.hypot(d.x, d.y))(sub(by[(i + 1) % by.length]!, a)));
/** 볼록한 것의 속에 든 선분. 닿지 않으면 빈 것 */
export function meetLine(a: Vec2, b: Vec2, by: readonly Vec2[]): Vec2[] {
  let [t0, t1] = [0, 1];
  const d = sub(b, a);
  for (let i = 0; i < by.length; i++) {
    const [p, q] = [by[i]!, by[(i + 1) % by.length]!];
    const [s, k] = [cross(sub(q, p), sub(a, p)), cross(sub(q, p), d)];
    if (k > 0) t0 = Math.max(t0, -s / k);
    else if (k < 0) t1 = Math.min(t1, -s / k);
    else if (s < 0) return [];
  }
  return t0 < t1 ? [t0, t1].map((t) => ({ x: a.x + d.x * t, y: a.y + d.y * t })) : [];
}
/** 동그라미와 넓이가 같은 여러모꼴. 안에 그린 꺾은선은 넓이가 모자란다(823차) */
export const evenRound = (c: Vec2, r: number, n = 48): Poly => ((k) => Array.from({ length: n }, (_, i) => ((t) => ({ x: c.x + k * Math.cos(t), y: c.y + k * Math.sin(t) }))((2 * Math.PI * i) / n)))(r * Math.sqrt((2 * Math.PI) / n / Math.sin((2 * Math.PI) / n)));
