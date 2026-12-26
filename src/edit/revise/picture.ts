/**
 * 구름을 두를 자리의 그림(REVISIONSET — 808차): 구름이 놓일 공간마다 도면의 선과, 배치면 뷰포트로 보이는 모형의 선을 함께 준다. 화면(app/revisepic.ts)이 그 위에 구름의 네모와 번호를 얹는다.
 * 글꼴의 윤곽으로 그리는 글은 들지 않는다. 일의 양은 그 공간들을 그리는 만큼이고, 모형은 도면에 하나만 그린다
 */
import type { CadDocument } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { layoutViewports } from '../../app/paperinfo';
import { type DisplayList, SEG_STRIDE } from '../../render/displaylist';
import type { LayerState, StyleSpec } from '../../render/styles';
import { modelToPaper } from '../viewtools/vpsync';

/** 선들의 묶음: 점 (x, y)는 a·x + c·y + e, b·x + d·y + f에 놓인다. clip = 보이는 네모 */
export interface PictureLines {
  lines: Float32Array;
  to: readonly [a: number, b: number, c: number, d: number, e: number, f: number];
  clip: readonly [x0: number, y0: number, x1: number, y1: number] | null;
}
export interface RevisePicture {
  /** 배치의 이름. 모형은 빈 글 */
  place: string;
  parts: PictureLines[];
}
export type DrawSpace = (doc: CadDocument, space: string) => { list: DisplayList; styles: StyleSpec[]; layers: LayerState[] };

/** 보이는 도면층의 선들. 끝점 넷씩, 첫 점에서 잰 값 */
function linesOf(doc: CadDocument, space: string, draw: DrawSpace): (off: ReadonlySet<string>) => Pick<PictureLines, 'lines'> & { at: [number, number] } {
  const { list, styles, layers } = draw(doc, space);
  const at: [number, number] = [list.chunks[0]?.ox ?? 0, list.chunks[0]?.oy ?? 0];
  return (off) => {
    const gone = styles.map((x) => ((l) => !!l && (!l.on || l.frozen || off.has(tableKey(l.name))))(layers[x.layer]) || x.freezeLayers.some((q) => ((l) => !!l && (l.frozen || off.has(tableKey(l.name))))(layers[q])));
    const all = list.chunks.reduce((n, k) => n + k.segCount + k.tsegCount, 0);
    const out = new Float32Array(4 * all);
    let n = 0;
    for (const k of list.chunks)
      for (const [buf, count] of [[k.segs, k.segCount], [k.tsegs, k.tsegCount]] as const) {
        const [v, u] = [new Float32Array(buf), new Uint32Array(buf)];
        const [dx, dy] = [k.ox - at[0], k.oy - at[1]];
        for (let i = 0; i < count; i++) {
          const o = i * SEG_STRIDE;
          if (gone[u[o + 5]!]) continue;
          out[n++] = v[o]! + dx;
          out[n++] = v[o + 1]! + dy;
          out[n++] = v[o + 2]! + dx;
          out[n++] = v[o + 3]! + dy;
        }
      }
    return { lines: n < out.length ? out.slice(0, n) : out, at };
  };
}

/** places = 구름이 놓인 데의 이름들(모형은 빈 글) */
export function picturesOf(doc: CadDocument, places: readonly string[], draw: DrawSpace): RevisePicture[] {
  let model: ReturnType<typeof linesOf> | null = null;
  /** 뷰포트마다 동결한 도면층이 같으면 같은 선이다 */
  const kept = new Map<string, ReturnType<ReturnType<typeof linesOf>>>();
  const modelLines = (frozen: readonly string[]): ReturnType<ReturnType<typeof linesOf>> => {
    const off = frozen.map((k) => tableKey(k)).sort();
    const key = JSON.stringify(off);
    let own = kept.get(key);
    if (!own) kept.set(key, (own = (model ??= linesOf(doc, MODEL_SPACE, draw))(new Set(off))));
    return own;
  };
  const still = ({ lines, at }: ReturnType<ReturnType<typeof linesOf>>): PictureLines => ({ lines, to: [1, 0, 0, 1, at[0], at[1]], clip: null });
  return [...new Set(places)].flatMap((place): RevisePicture[] => {
    if (!place) return [{ place, parts: [still(modelLines([]))] }];
    const layout = doc.layouts.find((l) => l.name === place);
    if (!layout) return [];
    const parts = [still(linesOf(doc, tableKey(layout.blockName), draw)(new Set()))];
    for (const v of layoutViewports(doc, layout)) {
      if (!v.status || !(v.viewHeight > 0) || Math.abs(v.viewDirection.x) + Math.abs(v.viewDirection.y) > 1e-6 * Math.abs(v.viewDirection.z)) continue;
      const { lines, at } = modelLines(v.frozenLayers);
      const [o, x, y] = [at, [at[0] + 1, at[1]], [at[0], at[1] + 1]].map(([mx, my]) => modelToPaper(v, { x: mx!, y: my! })) as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
      parts.push({ lines, to: [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y], clip: [v.center.x - v.width / 2, v.center.y - v.height / 2, v.center.x + v.width / 2, v.center.y + v.height / 2] });
    }
    return [{ place, parts }];
  });
}
