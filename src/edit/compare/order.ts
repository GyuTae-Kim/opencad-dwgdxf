/**
 * 그리는 차례만 바뀐 것(808차): 모양도 특성도 같은데, 가리는 것(채운 해치 · 가림막 · 그림 · 바탕을 채운 문자 · 굵은 폴리선, 그것이 든 블록)과의 위아래가 뒤집혀 화면과 종이가
 * 달라진 객체를 찾는다. AutoCAD의 도면 비교는 말하지 않는다. 정한 것이다
 *  - 겹친 것이 없으면 차례가 달라도 같은 그림이라 말하지 않는다. 겹쳤는지는 상자로 본다
 *  - 움직인 것은 되도록 적게 본다: 앞뒤에서 차례가 그대로인 가장 긴 줄에 들지 않은 것들이다
 *  - 블록의 정의 안에서 차례가 바뀐 것은 보지 않는다
 * 일의 양: 가리는 것이 없으면 객체의 수, 있으면 정렬 한 번과 움직인 것마다 겹친 것의 수
 */
import type { CadDocument, Entity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { drawOrder } from '../draworder';
import { entityBounds } from '../geom/query';
import { boxTree, climb } from '../pdfsnap';
import type { Change } from './changes';
import type { CompareResult } from './match';

export interface Matched {
  onlyBefore: readonly string[];
  onlyAfter: readonly string[];
  /** 번호가 달라도 같다고 한 것 [앞, 뒤] */
  renamed: readonly (readonly [string, string])[];
}
/** 비교 결과(뒤가 현재 도면)를 앞뒤로 */
export const matched = (r: Pick<CompareResult, 'onlyCurrent' | 'onlyCompare' | 'renamed'>): Matched => ({ onlyBefore: r.onlyCompare, onlyAfter: r.onlyCurrent, renamed: r.renamed.map(([a, b]) => [b, a] as const) });

/** 뒤의 것을 가리는지 */
function hider(doc: CadDocument): (e: Entity) => boolean {
  const blocks = new Map<string, boolean>();
  const own = (e: Entity): boolean => {
    if (e.type === 'HATCH' || e.type === 'MPOLYGON') return e.solid;
    if (e.type === 'SOLID' || e.type === 'TRACE' || e.type === 'WIPEOUT' || e.type === 'IMAGE') return true;
    if (e.type === 'MTEXT') return (e.backgroundFlags & 3) > 0;
    if (e.type === 'LWPOLYLINE') return e.constantWidth > 0;
    if (e.type !== 'INSERT') return false;
    const k = tableKey(e.block);
    let v = blocks.get(k);
    if (v === undefined) {
      blocks.set(k, false);
      blocks.set(k, (v = !!doc.blocks.get(k)?.entities.some(own)));
    }
    return v;
  };
  return own;
}

/** 늘어나기만 하는 가장 긴 줄에 들지 않은 자리들 */
function strays(seq: readonly number[]): number[] {
  const tails: number[] = [];
  const back = new Int32Array(seq.length);
  seq.forEach((v, i) => {
    let [lo, hi] = [0, tails.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (seq[tails[mid]!]! < v) lo = mid + 1;
      else hi = mid;
    }
    back[i] = lo ? tails[lo - 1]! : -1;
    tails[lo] = i;
  });
  const keep = new Set<number>();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = back[i]!) keep.add(i);
  return seq.flatMap((_, i) => (keep.has(i) ? [] : [i]));
}

/** 두 도면은 견줄 공간을 모형 자리에 놓은 것이다(viewdiff.ts spaceAsModel) */
export function orderChanges(before: CadDocument, after: CadDocument, m: Matched, hidden?: (layer: string) => boolean): Change[] {
  const [was, now] = [before.blocks.get(MODEL_SPACE), after.blocks.get(MODEL_SPACE)];
  if (!was || !now) return [];
  const hides = hider(after);
  if (!now.entities.some(hides)) return [];
  const [goneB, goneA, name] = [new Set(m.onlyBefore), new Set(m.onlyAfter), new Map(m.renamed.map(([b, a]) => [a, b]))];
  const at = new Map<string, number>();
  const old = drawOrder(before, was.name, was.entities);
  old.forEach((e, i) => goneB.has(e.handle) || at.set(e.handle, i));
  const list: { e: Entity; was: number }[] = [];
  for (const e of drawOrder(after, now.name, now.entities)) {
    if (goneA.has(e.handle) || e.type === 'VIEWPORT' || hidden?.(e.layer)) continue;
    const i = at.get(name.get(e.handle) ?? e.handle);
    if (i !== undefined && old[i]!.type === e.type) list.push({ e, was: i });
  }
  if (list.every((x, i) => !i || list[i - 1]!.was < x.was)) return [];
  const seen = list.flatMap((x) => ((box) => (box && Number.isFinite(box.minX + box.minY + box.maxX + box.maxY) ? [{ ...x, box }] : []))(entityBounds(x.e, after)));
  const tree = boxTree(seen.length, (i) => seen[i]!.box);
  return strays(seen.map((x) => x.was)).flatMap((i): Change[] => {
    const own = seen[i]!;
    const b = own.box;
    const cover = hides(own.e);
    const hit = climb(tree, (x0, y0, x1, y1) => x0 < b.maxX && x1 > b.minX && y0 < b.maxY && y1 > b.minY, Infinity)!.filter((j) => j !== i && i < j !== own.was < seen[j]!.was && (cover || hides(seen[j]!.e)));
    if (!hit.length) return [];
    // 뒤집힌 것들보다 앞에 왔는지
    const up = hit.filter((j) => j < i).length * 2 >= hit.length;
    return [{ kinds: ['order'], details: [{ kind: 'order', label: up ? '앞으로 옴' : '뒤로 감' }], before: old[own.was]!, after: own.e, motion: null, bunch: -1 }];
  });
}
