/** 상자가 많을 때의 나무(784차 — overlaps.ts · inner.ts). pdfsnap.ts의 나무를 나눠 짓고, 사이마다 쉰다 */
import { type BoxTree, FAN, boxTree } from './pdfsnap';

export type Rest = () => Promise<unknown>;
export type Box = { minX: number; minY: number; maxX: number; maxY: number };

/** 나무 하나에 담는 상자의 수: 짓는 동안 쉬지 못하므로 많으면 나눠 짓는다 */
const LUMP = 8192;
export interface Lump {
  tree: BoxTree;
  ids: ArrayLike<number>;
  /** 마디마다 그 아래에서 가장 긴 것의 길이 */
  most: Float64Array;
}
/** 상자들의 나무. 세로의 차례로 나눠 담아, 가늘게 누운 상자를 찾을 때 한두 나무만 내려간다 */
export async function plant(ids: ArrayLike<number>, boxOf: (id: number) => Box, longOf: (id: number) => number, rest: Rest): Promise<Lump[]> {
  const n = ids.length;
  let order: ArrayLike<number> = ids;
  if (n > LUMP) {
    const mid = new Float64Array(n);
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      if (!(i & 1023)) await rest();
      const b = boxOf(ids[i]!);
      mid[i] = (b.minY + b.maxY) / 2;
      lo = Math.min(lo, mid[i]!);
      hi = Math.max(hi, mid[i]!);
    }
    const rows = 4 * Math.ceil(n / LUMP) * 64;
    const rowOf = (i: number): number => (hi > lo ? Math.min(rows - 1, Math.floor(((mid[i]! - lo) / (hi - lo)) * rows)) : 0);
    const at = new Int32Array(rows + 1);
    for (let i = 0; i < n; i++) at[rowOf(i) + 1]!++;
    for (let k = 0; k < rows; k++) at[k + 1]! += at[k]!;
    const put = new Int32Array(n);
    for (let i = 0; i < n; i++) put[at[rowOf(i)]!++] = ids[i]!;
    order = put;
  }
  const out: Lump[] = [];
  for (let k = 0; k < n; k += LUMP) {
    await rest();
    const own = Array.prototype.slice.call(order, k, k + LUMP) as number[];
    const tree = boxTree(own.length, (z) => boxOf(own[z]!));
    const { levels, order: leaf } = tree;
    const most = new Float64Array(levels.at(-1)!);
    leaf.forEach((z, i) => (most[i] = longOf(own[z]!)));
    for (let l = 1; l + 1 < levels.length; l++) for (let i = levels[l - 1]!; i < levels[l]!; i++) {
      const up = levels[l]! + Math.floor((i - levels[l - 1]!) / FAN);
      most[up] = Math.max(most[up]!, most[i]!);
    }
    out.push({ ids: own, tree, most });
  }
  return out;
}
const stack = new Int32Array(FAN * 32);
/** 네모에 닿는, 길이가 least 이상인 것마다 부른다. on이 참을 돌려주면 그친다(pdfsnap.ts climb과 같은 길. 토막마다 물으므로 배열을 만들지 않는다) */
export function visit(lumps: readonly Lump[], x0: number, y0: number, x1: number, y1: number, least: number, on: (id: number) => boolean): void {
  for (const { tree, ids, most } of lumps) {
    const { levels, boxes, order } = tree;
    let [top, l] = [0, levels.length - 2];
    if (l < 0) continue;
    stack[top++] = levels[l]!;
    stack[top++] = l;
    while (top) {
      l = stack[--top]!;
      const i = stack[--top]!;
      const o = i * 4;
      if (boxes[o]! > x1 || boxes[o + 2]! < x0 || boxes[o + 1]! > y1 || boxes[o + 3]! < y0 || most[i]! < least) continue;
      if (!l) {
        if (on(ids[order[i]!]!)) return;
        continue;
      }
      const from = levels[l - 1]! + (i - levels[l]!) * FAN;
      for (let j = Math.min(from + FAN, levels[l]!) - 1; j >= from; j--) {
        stack[top++] = j;
        stack[top++] = l - 1;
      }
    }
  }
}
