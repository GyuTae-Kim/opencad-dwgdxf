/**
 * 바뀐 자리들을 묶어 구름으로 두르고 번호의 자리를 찾는다(806차). 도면을 모르고, 구름이 바로 서는 좌표(종이나 돌린 UCS)에서 셈한다. 정한 것이다
 *  - 사이가 gather 안이면 한 구름이다. 구름끼리는 닿지 않는다: 두른 네모가 닿으면 합친다
 *  - 호는 네모의 바깥으로 부풀고, 바뀐 것과 네모의 사이는 margin이다
 * 일의 양: 자리의 수에 비례한다. 합치는 일은 왼쪽부터 훑으며 아직 닿을 수 있는 것만 본다
 */
import type { LwVertex, Vec2 } from '../../core/model';
import type { Box } from '../compare/sets';
import { placeTags, takenBy } from '../compare/tags';
import { rimOf } from '../compare/figures';
import { cloudVertices } from '../geom/markup';

export interface Bunch {
  box: Box;
  /** 든 것들(자리의 주인) */
  items: number[];
}
export interface Sizes {
  gather: number;
  margin: number;
  arc: number;
  /** 번호 글자의 높이 */
  size: number;
}
/** 호가 네모 밖으로 나가는 만큼: 110도 호 */
const bulge = (arc: number): number => 0.27 * arc;

const boxOf = (pts: readonly Vec2[]): Box => pts.reduce((b, p) => ({ minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

/** 닿는 것끼리 하나로. gap = 이만큼 안이면 닿은 것이다 */
export function joined(list: readonly Bunch[], gap: number): Bunch[] {
  let now = list.map((b) => ({ box: { ...b.box }, items: [...b.items] }));
  for (let more = true; more; ) {
    more = false;
    now.sort((a, b) => a.box.minX - b.box.minX);
    const out: Bunch[] = [];
    let live: Bunch[] = [];
    for (const b of now) {
      live = live.filter((o) => o.box.maxX + gap >= b.box.minX);
      const hit = live.find((o) => o.box.minY - gap <= b.box.maxY && o.box.maxY + gap >= b.box.minY);
      if (!hit) {
        out.push(b);
        live.push(b);
        continue;
      }
      hit.box = { minX: Math.min(hit.box.minX, b.box.minX), minY: Math.min(hit.box.minY, b.box.minY), maxX: Math.max(hit.box.maxX, b.box.maxX), maxY: Math.max(hit.box.maxY, b.box.maxY) };
      for (const i of b.items) hit.items.push(i);
      more = true;
    }
    now = out;
  }
  return now;
}

/** 자리들을 묶는다. 위에서 아래로, 왼쪽에서 오른쪽으로. merge = 사람이 합친 것(묶은 뒤의 차례) */
export function bunched(regions: readonly { pts: readonly Vec2[]; of: number }[], s: Sizes, merge: readonly (readonly number[])[] = []): Bunch[] {
  const gap = Math.max(s.gather, 2 * (s.margin + bulge(s.arc)));
  const order = (l: Bunch[]): Bunch[] => {
    const tall = l.reduce((m, b) => Math.max(m, b.box.maxY - b.box.minY), 0);
    const out: Bunch[] = [];
    let row: Bunch[] = [];
    const flush = (): void => {
      for (const b of row.sort((a, c) => a.box.minX - c.box.minX)) out.push({ ...b, items: [...new Set(b.items)].sort((x, y) => x - y) });
      row = [];
    };
    for (const b of [...l].sort((a, c) => c.box.maxY - a.box.maxY || a.box.minX - c.box.minX)) {
      if (row.length && row[0]!.box.maxY - b.box.maxY > Math.max(gap, 0.02 * tall)) flush();
      row.push(b);
    }
    flush();
    return out;
  };
  let list = order(joined(regions.map(({ pts, of }) => ({ box: boxOf(pts), items: [of] })), gap));
  const own = merge.map((l) => l.filter((i) => i >= 0 && i < list.length)).filter((l) => l.length > 1);
  if (own.length) {
    const gone = new Set(own.flat());
    const made = own.map((l) => l.slice(1).reduce((m, i) => ({ box: boxOf([m.box, list[i]!.box].flatMap((b) => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }])), items: [...m.items, ...list[i]!.items] }), list[l[0]!]!));
    list = order(joined([...list.filter((_, i) => !gone.has(i)), ...made], gap));
  }
  return list;
}

export interface Cloud extends Bunch {
  verts: LwVertex[];
}
/** 묶음을 두른 구름. 네모의 바깥으로 부푼 호 */
export function cloudsOf(list: readonly Bunch[], s: Sizes): Cloud[] {
  return list.map((b) => {
    const { minX, minY, maxX, maxY } = b.box;
    const m = Math.max(s.margin, (1.5 * s.arc - Math.min(maxX - minX, maxY - minY)) / 2);
    const own = { minX: minX - m, minY: minY - m, maxX: maxX + m, maxY: maxY + m };
    return { ...b, verts: rounded(own, s.arc) };
  });
}
/** 네모의 변마다 같은 호로: 귀에서 귀까지 꼭 나누어, 호가 귀를 가로질러 속의 것을 자르지 않는다 */
function rounded({ minX, minY, maxX, maxY }: Box, arc: number): LwVertex[] {
  const c = [{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }];
  return c.flatMap((p, i) => {
    const q = c[(i + 1) % 4]!;
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    const n = Math.max(1, Math.round(l / arc));
    return cloudVertices([p, q], false, { minArc: l / n, maxArc: l / n }).slice(0, -1);
  });
}

/** 구름마다 번호의 자리(글의 가운데). 구름의 바깥 오른쪽 위에서 시작해, 구름과 글을 피한다. busy = 네모가 가리는 도면의 것의 수 */
export async function tagSpots(list: readonly Cloud[], s: Sizes, busy: (b: Box) => number): Promise<{ x: number; y: number }[]> {
  const figs = list.map((c) => {
    const box = boxOf(c.verts);
    const b = bulge(s.arc);
    const own = { minX: box.minX - b, minY: box.minY - b, maxX: box.maxX + b, maxY: box.maxY + b };
    return { box: own, line: rimOf(own) };
  });
  const tags = await placeTags(list.map((_, i) => ({ no: i + 1, box: figs[i]!.box })), s.size, 0, busy, undefined, takenBy(figs));
  return tags.map(({ x, y }) => ({ x, y }));
}
