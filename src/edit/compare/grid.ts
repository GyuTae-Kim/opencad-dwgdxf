/**
 * 허용 오차 격자: 대표점(ax, ay)과 크기(az)로 칸을 나눠, 허용 오차 안의 짝을 이웃 칸까지만 보고 찾는다(O(n²)가 아니다).
 *
 * 칸은 허용 오차의 64배보다 크고, 이웃 칸은 값이 칸 경계에서 허용 오차 안일 때만 본다 — 거의 늘 칸 하나만 본다.
 * 좌표가 커도 칸 번호가 정밀도를 잃지 않게 가장 큰 좌표의 2^-40보다 작게 나누지 않는다.
 */

export interface GridItem {
  key: string;
  ax: number;
  ay: number;
  az: number;
}

export class ToleranceGrid {
  private readonly cell: number;
  private readonly slack: number;

  /** scale = 다루는 값 가운데 가장 큰 절댓값 */
  constructor(tol: number, scale: number) {
    const s = Number.isFinite(scale) ? scale : 1e300;
    // near()가 봐주는 반올림(4ε)과 칸 번호를 셈하는 반올림까지
    this.slack = tol + 16 * Number.EPSILON * s;
    this.cell = Math.max(this.slack * 64, s * 2 ** -40, 1e-300);
  }

  /** 값이 든 칸 번호 */
  cellOf(v: number): number {
    return Number.isFinite(v) ? Math.floor(v / this.cell) : 0;
  }

  /** 허용 오차 안의 값이 들 수 있는 칸 번호들(가운데 먼저) */
  cellsNear(v: number): number[] {
    const c = this.cellOf(v);
    if (!Number.isFinite(v)) return [c];
    const d = v - c * this.cell;
    if (d <= this.slack) return [c, c - 1];
    if (this.cell - d <= this.slack) return [c, c + 1];
    return [c];
  }
}

/** 목록에서 가장 큰 절댓값(유한한 것만) */
function scaleOf(lists: readonly (readonly GridItem[])[]): number {
  let m = 0;
  for (const l of lists)
    for (const s of l)
      for (const v of [s.ax, s.ay, s.az]) {
        const a = Math.abs(v);
        if (a > m && a < Infinity) m = a;
      }
  return m;
}

/**
 * a의 항목마다 same이 참인 b의 항목 하나를 짝짓는다(b의 항목은 한 번만 쓴다). 돌려주는 것은 a[i]의 짝 번호(-1 = 없음).
 * init은 이미 정한 짝(-1 = 아직 없음, 그 자리에서 채운다).
 */
export function pairUp<T extends GridItem>(a: readonly T[], b: readonly T[], tol: number, same: (x: T, y: T) => boolean, init?: Int32Array): Int32Array {
  const pair = init ?? new Int32Array(a.length).fill(-1);
  const used = new Uint8Array(b.length);
  let left = a.length;
  for (const j of pair)
    if (j >= 0) {
      used[j] = 1;
      left--;
    }
  if (!left) return pair;
  const grid = new ToleranceGrid(tol, scaleOf([a, b]));
  const byKey = new Map<string, Map<string, number[]>>();
  for (let j = 0; j < b.length; j++) {
    if (used[j]) continue;
    const s = b[j]!;
    let g = byKey.get(s.key);
    if (!g) byKey.set(s.key, (g = new Map()));
    const ck = `${grid.cellOf(s.ax)},${grid.cellOf(s.ay)},${grid.cellOf(s.az)}`;
    const l = g.get(ck);
    if (l) l.push(j);
    else g.set(ck, [j]);
  }
  /** 칸 하나에서 짝을 찾아 꺼낸다(없으면 -1) */
  const take = (l: number[] | undefined, x: T): number => {
    if (l)
      for (let q = 0; q < l.length; q++) {
        const j = l[q]!;
        if (!same(x, b[j]!)) continue;
        l[q] = l[l.length - 1]!;
        l.pop();
        return j;
      }
    return -1;
  };
  for (let i = 0; i < a.length; i++) {
    if (pair[i]! >= 0) continue;
    const s = a[i]!;
    const g = byKey.get(s.key);
    if (!g) continue;
    let found = -1;
    for (const cx of grid.cellsNear(s.ax))
      for (const cy of grid.cellsNear(s.ay))
        for (const cz of grid.cellsNear(s.az)) if (found < 0) found = take(g.get(`${cx},${cy},${cz}`), s);
    pair[i] = found;
  }
  return pair;
}
