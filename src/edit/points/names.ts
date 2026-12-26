/**
 * 점의 차례와 번호(POINTSET — 803차). 모두 정한 것이다.
 *  - 줄마다: 위에서 아래로, 한 줄은 왼쪽에서 오른쪽으로. 가까운 이웃까지 거리의 가운뎃값의 1/4보다 가까운 높이는 한 줄이다: 몇 mm 어긋난 기둥이 줄을 바꾸지 않는다
 *  - 번호는 앞글자마다 따로 이어진다. 있는 번호는 건너뛴다
 */
import type { Pt } from './frame';

export type Order = 'rows' | 'cols' | 'pick';
export const ORDERS: readonly Order[] = ['rows', 'cols', 'pick'];

/** 가까운 이웃까지의 거리의 가운뎃값. 칸으로 나눠 이웃 칸만 본다 */
export function spacing(pts: readonly Pt[]): number {
  if (pts.length < 2) return 0;
  const [x0, y0, x1, y1] = pts.reduce(([a, b, c, d], p) => [Math.min(a, p.x), Math.min(b, p.y), Math.max(c, p.x), Math.max(d, p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const size = Math.max(Math.sqrt(((x1 - x0) * (y1 - y0)) / pts.length), Math.max(x1 - x0, y1 - y0) / pts.length) || 1;
  const cells = new Map<string, number[]>();
  const at = (p: Pt): [number, number] => [Math.floor((p.x - x0) / size), Math.floor((p.y - y0) / size)];
  pts.forEach((p, i) => ((k) => void (cells.get(k)?.push(i) ?? cells.set(k, [i])))(at(p).join()));
  const near = pts.map((p, i) => {
    const [cx, cy] = at(p);
    let best = Infinity;
    for (let r = 1; r <= 3 && best === Infinity; r++)
      for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) for (const j of cells.get(`${x},${y}`) ?? []) if (j !== i) best = Math.min(best, Math.hypot(pts[j]!.x - p.x, pts[j]!.y - p.y) || Infinity);
    return best;
  });
  const l = near.filter(Number.isFinite).sort((a, b) => a - b);
  return l[l.length >> 1] ?? 0;
}

/** 점들의 차례(처음 자리의 번호들). angle = 화면의 가로가 될 방향(UCS) */
export function ordered(pts: readonly Pt[], how: Order, angle = 0): number[] {
  const all = pts.map((_, i) => i);
  if (how === 'pick') return all;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  // u = 한 줄 안의 방향, v = 줄이 늘어나는 방향
  const own = pts.map((p) => ((x, y) => (how === 'rows' ? { u: x, v: -y } : { u: -y, v: x }))(p.x * c + p.y * s, p.y * c - p.x * s));
  const tol = spacing(pts) / 4;
  all.sort((i, j) => own[i]!.v - own[j]!.v || own[i]!.u - own[j]!.u || i - j);
  const out: number[] = [];
  for (let i = 0; i < all.length; ) {
    let j = i + 1;
    // 앞 점과 이어 재어, 조금씩 기운 줄도 한 줄로 본다. 다만 줄의 첫 점에서 두 배 넘게 벗어나면 끊는다
    while (j < all.length && own[all[j]!]!.v - own[all[j - 1]!]!.v <= tol && own[all[j]!]!.v - own[all[i]!]!.v <= 2 * tol) j++;
    for (const k of all.slice(i, j).sort((a, b) => own[a]!.u - own[b]!.u || own[a]!.v - own[b]!.v || a - b)) out.push(k);
    i = j;
  }
  return out;
}

/** 견줄 때의 이름: 전각과 대소문자와 빈칸을 가리지 않는다 */
export const plainName = (s: string): string => s.normalize('NFKC').replace(/\s+/g, '').toUpperCase();
/** 번호의 앞에 채운 0과 이음표까지 가리지 않는 이름 */
export const looseName = (s: string): string => plainName(s).replace(/[-_.]/g, '').replace(/0*(\d+)/g, '$1');

/** 다음 번호들을 준다. used = 이미 쓰는 이름들(plainName), start = 이 앞글자의 첫 번호 */
export function namer(prefix: string, start: number, digits: number, used: Set<string>): () => string {
  let n = start;
  return () => {
    for (;;) {
      const s = `${prefix}${String(n++).padStart(digits, '0')}`;
      if (used.has(plainName(s))) continue;
      used.add(plainName(s));
      return s;
    }
  };
}
/** 그 앞글자로 쓴 번호 가운데 가장 큰 것의 다음. 없으면 or */
export function nextNumber(prefix: string, names: Iterable<string>, or: number): number {
  const head = plainName(prefix);
  let most = -1;
  for (const s of names) {
    const t = plainName(s);
    if (t.startsWith(head) && /^\d{1,12}$/.test(t.slice(head.length))) most = Math.max(most, Number(t.slice(head.length)));
  }
  return most < 0 ? or : Math.max(or, most + 1);
}
