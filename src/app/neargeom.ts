/**
 * 객체의 그림에서 네모 둘레의 선분과 삼각형만 찾는다(775차).
 *
 * 블록 참조의 그림은 안쪽 객체를 모두 편 선분 목록 하나다. 전에는 커서를 움직일 때마다 그 목록을 처음부터 끝까지 훑어, 평면도를 통째로 넣은 블록 위에서는
 * 고르기 · 강조 · 스냅이 저마다 블록의 선분 수만큼 걸렸다. 이제 목록마다 상자 나무(773차 — snap-block.ts climb)를 한 번 지어 두고 커서 둘레의 가지로만
 * 내려간다. 고른 답은 전과 같다: 나무는 무엇을 볼지만 정하고, 거리와 만남은 전과 같은 선분에서 같은 차례로 셈한다
 */
import { type BoxTree, boxTree } from '../edit/pdfsnap';
import type { BoxList } from '../render/displaylist';
import type { Rect } from './endless';
import { climb } from './snap-block';
import type { OverlayGeom } from './view';

/** 본 상자와 선분 · 삼각형의 수(시험이 본다) */
export interface NearWork {
  boxes: number;
  pieces: number;
}

/** 이보다 적은 목록은 나무 없이 그대로 훑는다 */
const FEW = 64;

/** 목록의 나무와 가장 큰 좌표. 목록은 지은 뒤 바뀌지 않는다(형상을 다시 지으면 새 목록이다) */
const known = new WeakMap<readonly number[], { tree: BoxTree; far: number }>();

/** 점 step/2개씩 이은 목록의 나무 */
function treeOf(v: readonly number[], step: number): { tree: BoxTree; far: number } {
  let k = known.get(v);
  if (k) return k;
  let far = 0;
  const tree = boxTree(Math.floor(v.length / step), (i) => {
    const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (let o = i * step; o < (i + 1) * step; o += 2) {
      const [x, y] = [v[o]!, v[o + 1]!];
      b.minX = Math.min(b.minX, x);
      b.minY = Math.min(b.minY, y);
      b.maxX = Math.max(b.maxX, x);
      b.maxY = Math.max(b.maxY, y);
      far = Math.max(far, Math.abs(x), Math.abs(y));
    }
    return b;
  });
  known.set(v, (k = { tree, far }));
  return k;
}

/** 네모에 닿을 수 있는 것의 번호(차례대로). 모두면 null */
function touching(v: readonly number[], step: number, r: Rect, work?: NearWork): number[] | null {
  const n = Math.floor(v.length / step);
  if (n <= FEW) {
    if (work) work.pieces += n;
    return null;
  }
  const { tree, far } = treeOf(v, step);
  // 셈의 반올림과, 선 위에 있다고 보는 거리(edit/geom/selpoly.ts onSeg)만큼 넉넉히
  const pad = 4e-9 * Math.max(1, far, Math.abs(r[0]), Math.abs(r[1]), Math.abs(r[2]), Math.abs(r[3]));
  const [x0, y0, x1, y1] = [r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad];
  const top = tree.boxes.length - 4;
  if (tree.boxes[top]! >= x0 && tree.boxes[top + 1]! >= y0 && tree.boxes[top + 2]! <= x1 && tree.boxes[top + 3]! <= y1) {
    if (work) work.pieces += n;
    return null;
  }
  const ids = climb(
    tree,
    (a, b, c, d) => {
      if (work) work.boxes++;
      // 수가 아닌 좌표가 든 것은 닿는 것으로 본다
      return !(a > x1 || c < x0 || b > y1 || d < y0);
    },
    Infinity,
  )!;
  if (work) work.pieces += ids.length;
  return ids.sort((a, b) => a - b);
}

function take(v: readonly number[], step: number, ids: readonly number[]): number[] {
  const out: number[] = [];
  for (const i of ids) for (let o = i * step; o < (i + 1) * step; o++) out.push(v[o]!);
  return out;
}

/** 그림에서 네모 r에 닿을 수 있는 선분과 삼각형만(차례와 값은 그대로). 좁힐 것이 없으면 g 그대로. 끝없는 선은 그대로 둔다 */
export function nearOnly(g: OverlayGeom, r: Rect, work?: NearWork): OverlayGeom {
  const segs = touching(g.segs, 4, r, work);
  const tris = g.tris ? touching(g.tris, 6, r, work) : null;
  if (!segs && !tris) return g;
  const out: OverlayGeom = { ...g, segs: segs ? take(g.segs, 4, segs) : g.segs };
  if (tris) out.tris = take(g.tris!, 6, tris);
  if (segs && g.seen !== undefined) out.seen = 4 * segs.filter((i) => i * 4 < g.seen!).length;
  return out;
}

const lists = new WeakMap<BoxList, { rev: number; tree: BoxTree }>();

/** 객체 상자 목록에서 네모와 겹치는 상자의 번호(그리는 차례) */
export function boxesNear(list: BoxList, r: Rect, work?: NearWork): number[] {
  const b = list.bounds;
  const hit = (x0: number, y0: number, x1: number, y1: number): boolean => {
    if (work) work.boxes++;
    return !(x1 < r[0] || x0 > r[2] || y1 < r[1] || y0 > r[3]);
  };
  if (list.length <= FEW) {
    const out: number[] = [];
    for (let i = 0; i < list.length; i++) if (hit(b[i * 4]!, b[i * 4 + 1]!, b[i * 4 + 2]!, b[i * 4 + 3]!)) out.push(i);
    return out;
  }
  let k = lists.get(list);
  if (k?.rev !== list.rev) lists.set(list, (k = { rev: list.rev, tree: boxTree(list.length, (i) => ({ minX: b[i * 4]!, minY: b[i * 4 + 1]!, maxX: b[i * 4 + 2]!, maxY: b[i * 4 + 3]! })) }));
  return climb(k.tree, hit, Infinity)!.sort((x, y) => x - y);
}
