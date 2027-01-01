/**
 * 평면에서 기둥의 단면을 그린 꼴 찾기(STEELQTY — 831차): 닫힌 폴리선 · 블록 · 낱선을 이은 H와 네모 · 동그라미 · 채운 해치. mm로만 본다. 정한 것이다
 *  - 두 쪽이 모두 60 ~ 1,600 mm인 것만. 닫힌 폴리선은 그린 꼴 그대로여서 H의 약한 쪽으로 붙는 보는 웨브까지, 센 쪽으로 붙는 보는 플랜지까지다. 블록과 낱선은 그 볼록한 겉이다
 *  - 도면층이나 블록의 이름이 기둥이라고 말하는 것은 부호가 없어도 기둥이다
 * 일의 양: 선의 수
 */
import type { Vec2 } from '../../core/model';
import { Grid, far } from '../runs/plane';
import { hullOf } from '../wallqty/poly';
import type { Shape } from './plan';

const [SMALL, LARGE, TOUCH] = [60, 1600, 3];
export interface Piece {
  a: Vec2;
  b: Vec2;
  layer: string;
  /** 담은 블록들의 이름, 안쪽부터 */
  names: readonly string[];
  /** 맨 위 객체부터의 길 */
  on: readonly string[] | null;
}
const sizeOf = (p: readonly Vec2[]): [number, number] => {
  const b = p.reduce((m, q) => [Math.min(m[0], q.x), Math.min(m[1], q.y), Math.max(m[2], q.x), Math.max(m[3], q.y)] as [number, number, number, number], [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number]);
  return [b[2] - b[0], b[3] - b[1]];
};
const fits = (p: readonly Vec2[]): boolean => ((d) => Math.min(...d) >= SMALL && Math.max(...d) <= LARGE * Math.SQRT2)(sizeOf(p));
const heart = (p: readonly Vec2[]): Vec2 => ((h) => ((l) => ({ x: h.reduce((n, q, i) => n + (q.x + h[(i + 1) % h.length]!.x) * far(q, h[(i + 1) % h.length]!), 0) / (2 * l), y: h.reduce((n, q, i) => n + (q.y + h[(i + 1) % h.length]!.y) * far(q, h[(i + 1) % h.length]!), 0) / (2 * l) }))(h.reduce((n, q, i) => n + far(q, h[(i + 1) % h.length]!), 0) || 1))(hullOf(p));

export function shapesIn(strokes: readonly Piece[], rounds: readonly { ring: Vec2[]; layer: string; names: readonly string[]; on: string }[], isPost: (layer: string) => boolean): Shape[] {
  const out: Shape[] = [];
  const sure = (x: { layer: string; names: readonly string[] }): boolean => isPost(x.layer) || x.names.some(isPost);
  const put = (ring: Vec2[], of: readonly { layer: string; names: readonly string[] }[], on: string[]): void => void (fits(ring) && out.push({ ring, c: heart(ring), sure: of.some(sure), layer: of[0]!.layer, on }));
  const by = new Map<string, Piece[]>();
  for (const s of strokes) if (s.on) ((k) => ((l) => (l ? void l.push(s) : void by.set(k, [s])))(by.get(k)))(s.on.join('/'));
  const loose: Piece[] = [];
  const blocks = new Map<string, Piece[]>();
  /** 블록 하나의 것을 함께 본다 */
  for (const [k, l] of by) {
    if (l[0]!.names.length) ((up) => ((m) => (m ? void m.push(...l) : void blocks.set(up, [...l])))(blocks.get(up)))(k.slice(0, k.lastIndexOf('/')));
    else if (l.length < 3) loose.push(...l);
    else {
      const closed = far(l[0]!.a, l.at(-1)!.b) <= TOUCH && l.every((s, i) => !i || far(s.a, l[i - 1]!.b) <= TOUCH);
      if (closed) put(l.map((s) => s.a), l, [k]);
      else loose.push(...l);
    }
  }
  for (const [, l] of blocks) put(hullOf(l.flatMap((s) => [s.a, s.b])), l, [...new Set(l.map((s) => s.on!.join('/')))]);
  // 낱선을 이은 것: 기둥의 도면층에서만. 짧은 선이 이어져 한 덩이를 이룬다
  const own = loose.filter((s) => isPost(s.layer) && far(s.a, s.b) <= LARGE);
  const ends = new Grid<number>(50);
  own.forEach((s, i) => (ends.put(i, s.a, s.a), ends.put(i, s.b, s.b)));
  const seen = new Set<number>();
  own.forEach((_, first) => {
    if (seen.has(first)) return;
    seen.add(first);
    const list = [first];
    for (let i = 0; i < list.length; i++) for (const p of [own[list[i]!]!.a, own[list[i]!]!.b]) for (const j of ends.near(p, p)) if (!seen.has(j) && [own[j]!.a, own[j]!.b].some((q) => far(p, q) <= TOUCH)) (seen.add(j), list.push(j));
    if (list.length >= 3) ((l) => put(hullOf(l.flatMap((s) => [s.a, s.b])), l, [...new Set(l.map((s) => s.on!.join('/')))]))(list.map((i) => own[i]!));
  });
  for (const r of rounds) put(r.ring, [r], r.on ? [r.on] : []);
  return out;
}
