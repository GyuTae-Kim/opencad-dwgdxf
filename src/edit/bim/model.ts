/** 평면에서 세운 층들(IFCEXPORT — 834차, 바닥판과 여러 층은 835차): 벽 · 뚫린 데 · 방 · 기둥 · 바닥판. 자리와 길이는 모두 mm이고, 기준점을 뺀 도면의 방향 그대로다. 화면도 파일의 꼴도 모른다 */
import type { Vec2 } from '../../core/model';

export type OpenKind = 'door' | 'window' | 'open' | 'unsure';
export interface BimOpen {
  /** 늘 같은 이름표를 지을 글 */
  key: string;
  kind: OpenKind;
  /** 창호표의 부호 */
  mark: string;
  /** 벽의 시작에서 벽을 따라 잰 두 끝과, 바닥에서 잰 밑과 위 */
  u0: number;
  u1: number;
  z0: number;
  z1: number;
}
export interface BimWall {
  key: string;
  /** 벽의 종류: 붙인 이름 · 부호 · 두께와 도면층 */
  name: string;
  /** 벽에 적은 부호 */
  mark: string;
  t: number;
  tall: number;
  /** 가운데 줄의 시작과 벽을 따라가는 쪽(길이 1) */
  at: Vec2;
  e: Vec2;
  /** 벽이 차지한 평면의 조각들. 반시계로 돈다 */
  parts: Vec2[][];
  opens: BimOpen[];
}
export interface BimRoom {
  key: string;
  no: string;
  name: string;
  tall: number;
  ring: Vec2[];
  holes: Vec2[][];
  /** 물량이 말하는 넓이(mm²) */
  area: number;
}
export interface BimPost {
  key: string;
  name: string;
  tall: number;
  /** 둘레. 동그라미면 가운데와 반지름 */
  shape: { ring: Vec2[] } | { c: Vec2; r: number };
}
/** 바닥판 하나(835차): 위가 층의 바닥의 높이이고 두께만큼 아래로 내려간다 */
export interface BimSlab {
  key: string;
  t: number;
  ring: Vec2[];
  /** 계단과 승강로처럼 뚫린 데의 둘레들 */
  holes: Vec2[][];
}
export interface BimStorey {
  key: string;
  name: string;
  /** 바닥의 높이와, 넣었으면 층고 */
  z: number;
  high: number | null;
  walls: BimWall[];
  rooms: BimRoom[];
  posts: BimPost[];
  /** 바닥판의 두께를 넣지 않았으면 없다 */
  slabs?: BimSlab[];
}
export interface BimModel {
  /** 도면의 이름 */
  title: string;
  /** 대지와 건물과 사업의 이름표를 지을 글 */
  key: string;
  /** 도면 단위 하나의 mm */
  mm: number;
  storeys: BimStorey[];
}
export const signedOf = (l: readonly Vec2[]): number => l.reduce((n, p, i) => ((q) => n + (p.x - l[0]!.x) * (q.y - l[0]!.y) - (q.x - l[0]!.x) * (p.y - l[0]!.y))(l[(i + 1) % l.length]!), 0) / 2;
/** 겹친 점을 뺀, 반시계로 도는 둘레 */
export function ringOf(l: readonly Vec2[]): Vec2[] {
  const out = l.filter((p, i) => Math.hypot(p.x - l[(i + 1) % l.length]!.x, p.y - l[(i + 1) % l.length]!.y) > 0.01);
  return signedOf(out) < 0 ? out.reverse() : out;
}
/** 변 하나를 꼭 함께 쓰는 조각들을 한 둘레로 잇는다. 벽을 가른 줄이 입체에 남지 않게 한다. 일의 양: 조각의 수의 제곱 × 변의 수의 제곱(벽 하나에 몇 개다) */
export function joined(parts: readonly (readonly Vec2[])[]): Vec2[][] {
  const same = (p: Vec2, q: Vec2): boolean => Math.hypot(p.x - q.x, p.y - q.y) < 0.02;
  const out = parts.map((p) => ringOf(p)).filter((p) => p.length > 2);
  const pair = (a: readonly Vec2[], b: readonly Vec2[]): Vec2[] | null => {
    for (let i = 0; i < a.length; i++)
      for (let j = 0; j < b.length; j++) {
        if (!same(a[i]!, b[(j + 1) % b.length]!) || !same(a[(i + 1) % a.length]!, b[j]!)) continue;
        // a의 변 (i, i+1) 대신 b를 그 반대쪽으로 돈다
        const ring = [...Array.from({ length: a.length }, (_, k) => a[(i + 1 + k) % a.length]!), ...Array.from({ length: b.length - 2 }, (_, k) => b[(j + 2 + k) % b.length]!)];
        const flat = ring.filter((p, k) => ((q, r) => Math.abs((p.x - q.x) * (r.y - p.y) - (p.y - q.y) * (r.x - p.x)) > 0.02 * Math.hypot(r.x - q.x, r.y - q.y) || (p.x - q.x) * (r.x - p.x) + (p.y - q.y) * (r.y - p.y) < 0)(ring[(k + ring.length - 1) % ring.length]!, ring[(k + 1) % ring.length]!));
        return flat.length > 2 && Math.abs(signedOf(flat) - signedOf(a) - signedOf(b)) < 1 ? flat : null;
      }
    return null;
  };
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < out.length && !again; i++)
      for (let j = i + 1; j < out.length && !again; j++) {
        const one = pair(out[i]!, out[j]!);
        if (!one) continue;
        out.splice(j, 1);
        out[i] = one;
        again = true;
      }
  }
  return out;
}
