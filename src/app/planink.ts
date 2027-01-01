/**
 * 평면에서 읽을 것을 모은다(802차): 보이는 선과 굽은 선, 글, 벽을 채운 해치를 도면층 · 블록의 이름 · 이을 객체와 함께. 블록과 이은 외부 참조 안의 것도 든다. 끄거나 동결한 도면층의 것과
 * 잘려 보이지 않는 것은 빠진다(snap-app.ts lookPieces와 같은 길). 축선 고르기(LAYOUTSET)와 평면 치수(PLANDIM)가 함께 쓴다
 */
import { leaderVertices } from '../core/flat3';
import type { CadDocument, Entity, LeaderEntity, MLeaderEntity } from '../core/model';
import { tableKey } from '../core/model';
import { hatchPathPieces } from '../edit/geom/bpoly';
import { flattenPiece, pieceAt, pieceLength, pieceSize } from '../edit/geom/curve';
import { TAU } from '../edit/geom/math';
import { affinePiece } from '../edit/geom/placed';
import { isBasisMark } from '../edit/basis/mark';
import { colorKey } from '../edit/express/cdorder';
import { isCircuitMark, isElevMark, isTileMark } from '../edit/elev/name';
import { elementPolylines } from '../edit/mline/geom';
import { placeOf } from '../edit/nested';
import type { Bend, Fill, Ink, Label, Stroke } from '../edit/plandim/axes';
import { boxGap } from '../edit/runs/plane';
import { type Mat, applyXY, identity } from '../geom/matrix';
import type { Rect } from './endless';
import { plainText } from './inquiry';
import { type LayersNow, type Picker, seenLayer } from './pick';
import { textsIn } from './roomtext';
import { type EntityPiece, PlacedLong, type WallTest, lookPieces, seenOn, trailPath } from './snap-app';
import type { Pt } from './view';

/** 한 객체에서 펼치는 안쪽 객체의 수. 평면 하나를 통째로 든 참조도 다 읽는다 */
const PARTS = 4_000_000;
const EVERY: WallTest = { layer: () => true, broken: true, tell: true };
const LOOKS: WallTest = { ...EVERY, look: true };

/** 네모에 닿는 것을 모은다. mm = 도면 단위 하나의 mm. more = 선마다의 색과 선종류, 글마다의 줄과 지시선의 끝까지(805차 — 배관 · 배선 수량) */
export function inkOf(doc: CadDocument, picker: Picker, rect: Rect, mm: number, left: (e: Entity) => boolean = isBasisMark, more = false): Ink {
  // 앱이 넣은 전개도는 어느 셈에서도 평면이 아니다(819차)
  const skip = (e: Entity): boolean => isElevMark(e) || isTileMark(e) || isCircuitMark(e) || left(e);
  const [strokes, bends, fills]: [Stroke[], Bend[], Fill[]] = [[], [], []];
  const long = new PlacedLong();
  const inside = (p: Pt): boolean => p.x >= rect[0] && p.x <= rect[2] && p.y >= rect[1] && p.y <= rect[3];
  const blocks = new Map<string, string>();
  const blockOf = (h: string): string => {
    let n = blocks.get(h);
    if (n === undefined) blocks.set(h, (n = ((e) => (e?.type === 'INSERT' ? e.block : ''))(doc.entityIndex.get(h))));
    return n;
  };
  const namesOf = (x: EntityPiece): string[] => {
    const out: string[] = [];
    for (let t = x.trail; t; t = t.up) out.push(blockOf(t.h));
    return [...out, blockOf(x.handle)].filter(Boolean);
  };
  const take = (x: EntityPiece, on: readonly string[] | null): void => {
    const { pc } = x;
    const base = { layer: x.on ?? '0', names: namesOf(x), ...(x.look ? { look: x.look } : {}) };
    if (pc.k === 'line') {
      if (pc.inf0 || pc.inf1) return;
      // 자른 참조의 선은 보이는 토막만
      const [a, b] = [pc.a, pc.b];
      if (!seenOn(x, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) || (!inside(a) && !inside(b) && !inside({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }))) return;
      strokes.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ...base, dashed: !!x.dashed, on });
      return;
    }
    const mid = pieceAt(pc, 0.5);
    const full = (pc.k === 'arc' && Math.abs(pc.sw) >= TAU - 1e-6) || (pc.k === 'ell' && Math.abs(pc.dt) >= TAU - 1e-6);
    // 온 동그라미는 가운데로 본다: 모형의 범위는 꺾은선으로 펴서 셈한 것이라, 맨 끝에 놓인 축 이름표의 끝점은 조금 밖이다
    if (!seenOn(x, mid) || !inside(full && (pc.k === 'arc' || pc.k === 'ell') ? pc.c : mid)) return;
    const pts = flattenPiece(pc, pieceSize(pc) / 200).map(({ x: px, y: py }) => ({ x: px, y: py }));
    const [c, r] = pc.k === 'arc' ? [pc.c, pc.r] : pc.k === 'ell' ? [pc.c, Math.hypot(pc.u.x, pc.u.y)] : [mid, 0];
    bends.push({ c, r, a: pts[0]!, b: pts.at(-1)!, pts, long: pieceLength(pc), full, ...(pc.k === 'ell' ? { axes: [pc.u, pc.v] as const } : {}), ...(more ? { pc } : {}), ...base, on });
  };
  /** 해치와 여러 줄: 조각으로 나오지 않는 것 */
  const odd = (own: CadDocument, e: Entity, m: Mat, layer: string, layers: LayersNow, named: (k: string) => string, names: string[], on: string[] | null, depth: number): void => {
    if (e.type === 'INSERT') {
      const def = own.blocks.get(tableKey(e.block));
      if (!def || depth >= 3) return;
      const at = placeOf(e, def, m);
      for (const c of def.entities) {
        if (c.type !== 'INSERT' && c.type !== 'HATCH' && c.type !== 'MLINE') continue;
        const l = seenLayer(c, layer, layers);
        if (l !== null) odd(own, c, at, l, layers, named, [e.block, ...names], on && [...on, c.handle], depth + 1);
      }
      return;
    }
    const to = (p: Pt): Pt => applyXY(m, p.x, p.y);
    if (e.type === 'HATCH') {
      if (e.extrusion && !(e.extrusion.z > 0.999)) return;
      // 행렬의 값을 그대로 쓴다(808차): 점 셋의 차로 구하면 측량 좌표의 블록을 돌려 놓은 해치가 몇 단위씩 비켜났다
      const affine: [number, number, number, number, number, number] = [m[0]!, m[4]!, m[1]!, m[5]!, m[3]!, m[7]!];
      for (const path of e.paths) {
        const pcs = hatchPathPieces(path).map((pc) => affinePiece(pc, affine));
        const ring = pcs.flatMap((pc) => flattenPiece(pc, pieceSize(pc) / 100).slice(0, -1).map(({ x, y }) => ({ x, y })));
        if (ring.length > 2 && ring.some(inside)) fills.push({ ring, layer: named(layer), names, ...(more ? { on, pat: e.solid ? 'SOLID' : e.patternName, look: `${e.solid ? '' : Number((e.patternScale ?? 1).toPrecision(3))}|${e.color.rgb === undefined && (e.color.aci === 256 || e.color.aci === 0) ? '' : colorKey(e.color)}`, pcs } : {}) });
      }
    } else if (e.type === 'MLINE')
      for (let k = 0; k < e.elementCount; k++)
        for (const line of elementPolylines(e, k))
          for (let i = 1; i < line.length; i++) {
            const [a, b] = [to(line[i - 1]!), to(line[i]!)];
            if (inside(a) || inside(b)) strokes.push({ a, b, layer: named(layer), names, dashed: false, on: null });
          }
  };
  const hull = [rect[0], rect[1], rect[2], rect[3]] as const;
  const leads: (LeaderEntity | MLeaderEntity)[] = [];
  for (const h of picker.touching([[...rect] as Rect])) {
    const e = picker.entity(h);
    if (more && e && !skip(e) && (e.type === 'LEADER' || e.type === 'MULTILEADER') && seenLayer(e, '0', picker.layers) !== null) leads.push(e);
    if (!e || skip(e) || e.type === 'DIMENSION' || e.type === 'LEADER' || e.type === 'MULTILEADER') continue;
    const own = lookPieces(doc, picker, e, { at: null, reach: 0 }, hull, { left: PARTS, cut: false }, long, more ? LOOKS : EVERY);
    for (const x of own.items) take(x, trailPath(x.handle, x.trail));
    // 다중 삽입은 칸마다. 안쪽의 다중 삽입까지는 펴지 않는다
    for (const { grid, items } of own.cells)
      for (let i = 0; i < grid.cols; i++)
        for (let j = 0; j < grid.rows; j++) {
          const by = { x: i * grid.col.x + j * grid.row.x, y: i * grid.col.y + j * grid.row.y };
          for (const x of items) take({ ...x, pc: affinePiece(x.pc, [1, 0, 0, 1, by.x, by.y]) }, i || j ? null : trailPath(x.handle, x.trail));
        }
    if (e.type === 'INSERT' || e.type === 'HATCH' || e.type === 'MLINE') {
      const layer = seenLayer(e, '0', picker.layers);
      if (layer !== null) odd(doc, e, identity(), layer, picker.layers, (k) => k, [], [h], 0);
      if (e.type === 'INSERT') for (const p of picker.xrefs?.parts(h, hull) ?? []) ((l) => l !== null && odd(p.doc, p.e, p.m, l, p.layers, p.named ?? ((k) => k), [e.block], null, 1))(seenLayer(p.e, layer ?? '0', p.layers));
    }
  }
  const tops: string[] = [];
  const labels = textsIn(doc, picker, { minX: rect[0], minY: rect[1], maxX: rect[2], maxY: rect[3] }).flatMap((t): Label[] => {
    const top = doc.entityIndex.get(t.top);
    const text = t.lines.join(' ').trim();
    if (!text || (top && skip(top))) return [];
    tops.push(t.top);
    return [{ text, c: t.c, h: t.h, corners: t.corners, ...(more ? { lines: t.lines, top: t.top } : {}) }];
  });
  // 지시선 객체의 끝. 글을 잇지 않은 옛 지시선은 꼬리에서 가장 가까운 글의 것이다
  const tips = new Map<number, Pt[]>();
  for (const e of leads) {
    if (e.type === 'LEADER') {
      const v = leaderVertices(e);
      const [head, tail] = [v[0], v.at(-1)];
      if (!head || !tail || v.length < 2) continue;
      let i = e.annotation ? tops.indexOf(e.annotation) : -1;
      if (i < 0) labels.reduce((best, l, k) => ((d) => (d <= 1.5 * l.h && d < best ? ((i = k), d) : best))(boxGap(l.corners, tail, tail)), Infinity);
      if (i >= 0) tips.set(i, [...(tips.get(i) ?? []), { x: head.x, y: head.y }]);
      continue;
    }
    const { text: t, contentBase: c, textHeight, leaders } = e.context;
    const lines = t ? plainText(t.text).split('\n') : (e.blockAttributes ?? []).map((a) => a.text);
    const ends = leaders.flatMap((l) => l.lines.flatMap((x) => (x.vertices[0] ? [{ x: x.vertices[0].x, y: x.vertices[0].y }] : [])));
    const text = lines.join(' ').trim();
    const h = t?.height || textHeight;
    if (text && ends.length) tips.set(labels.push({ text, c: { x: c.x, y: c.y }, h, corners: [], lines }) - 1, ends);
  }
  for (const [i, l] of tips) labels[i] = { ...labels[i]!, tips: l };
  return { strokes, bends, labels, fills, mm };
}
