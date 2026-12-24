/**
 * 블록 안에서 커서 둘레에 오는 객체만 찾는다(773차).
 *
 * 전에는 블록 참조마다 안쪽 객체를 모두 펼쳤고, 그래서 객체가 400개를 넘는 블록은 삽입점 말고는 끝점도 중간점도 잡히지 않았다(교차점 · 근처점은 곡선이
 * 아니라 화면의 꺾은선 위였다). 도면 하나를 통째로 넣은 블록이 흔히 그렇다.
 *
 * 블록 정의마다 객체의 상자를 나무로 한 번 묶어 두고(블록 좌표 — 여러 번 넣은 블록도 하나다), 참조의 변환으로 놓아 커서 둘레의 네모에 닿는 가지로만
 * 내려간다. 고른 객체의 점과 조각은 전과 같은 셈으로 구하므로 나무는 무엇을 볼지만 정한다: 상자는 그 객체의 스냅점과 곡선을 모두 덮고, 넉넉한 쪽이다.
 * 도면층 · 속성의 표시 · 자르기는 상자에 넣지 않는다(끄고 켜도 나무는 그대로다). 블록이 바뀌면 나무를 다시 짓는다(core/blockstamp.ts)
 *
 * 무엇을 나무에 넣을지는 Sort가 정한다: 객체 스냅의 점과 곡선, 재는 명령의 해치와 영역(measurepick.ts), 숨긴 자르기 테두리(pick.ts) — 775차,
 * 방 이름을 찾는 글자(roomtext.ts) — 777차
 */
import { blockStamp } from '../core/blockstamp';
import type { BlockDef, CadDocument, Entity, InsertEntity } from '../core/model';
import { tableKey } from '../core/model';
import { pieceBox } from '../edit/geom/curve';
import type { Box } from '../edit/geom/math';
import { entityPath } from '../edit/geom/path';
import { type BoxTree, FAN, boxTree } from '../edit/pdfsnap';
import { type Mat, apply, identity, multiply, rotationZ, scaling, translation, withOcs } from '../geom/matrix';
import { ENDLESS, type Lattice, everyCell, latticeOf, reaches } from './minsert';
import { defPoints } from './snap-points';
import type { RawSnap } from './snap';
import type { Pt } from './view';

/** 커서 둘레 */
export interface Look {
  /** 블록이 놓인 좌표의 커서 자리: 다중 삽입 안에서는 둘레에 오는 칸만큼 되돌린 자리들이다. null이면 자리로 가리지 않는다(칸이 너무 많다) */
  at: readonly Pt[] | null;
  reach: number;
  /** 견준 상자의 수(시험이 본다) */
  work?: { boxes: number };
}

/** [x0, y0, z0, x1, y1, z1] */
export type Box3 = [number, number, number, number, number, number];

/** 나무에 넣는 것: 블록 참조가 아닌 객체의 상자(블록 좌표). 넣지 않을 것은 undefined, 자리로 가릴 수 없는 것은 null */
export interface Sort {
  box(e: Entity, doc: CadDocument): Box3 | null | undefined;
  /** 블록 참조 자신의 것(삽입점과 속성, 자르기 경계)을 상자에 */
  own?(b: Box3, doc: CadDocument, e: InsertEntity): void;
  known: WeakMap<CadDocument, { stamp: number; blocks: Map<BlockDef, Kids | null> }>;
}

interface Kids {
  /** 셈할 때의 객체 목록과 그 길이 */
  list: readonly Entity[];
  length: number;
  /** 상자가 있는 객체의 나무와 그 번호. 스냅할 것이 없는 객체(해치 · 이미지 …)는 들지 않는다 */
  tree: BoxTree;
  ids: number[];
  /** 자리와 상관없이 늘 보는 객체: 끝없는 선과 그것을 담은 참조, 자기 자신을 담은 참조 */
  always: number[];
  /** 나무에 든 것을 모두 덮는 상자 */
  box: Box3;
  /** 밑그림과, 밑그림이 안쪽 어디든 든 참조(snap-underlay.ts) */
  sheets: number[];
}

/** 이보다 깊이 겹친 참조의 상자는 셈하지 않는다(늘 본다). 스냅은 세 겹까지만 들어간다 */
const DEEP = 16;
/** 칸만큼 되돌린 자리가 이보다 많으면 안쪽 블록은 자리로 가리지 않는다 */
const SPOTS = 64;

export const none = (): Box3 => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
export function grow(b: Box3, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
  // 수가 아닌 좌표가 하나라도 있으면 상자가 수가 아니게 되어 늘 본다
  b[0] = Math.min(b[0], x - rx);
  b[1] = Math.min(b[1], y - ry);
  b[2] = Math.min(b[2], z - rz);
  b[3] = Math.max(b[3], x + rx);
  b[4] = Math.max(b[4], y + ry);
  b[5] = Math.max(b[5], z + rz);
}

/** 블록 참조의 변환: 블록 좌표 → 담은 좌표. om = 담은 좌표와 돌출까지의 변환 */
export function blockMatrix(e: InsertEntity, om: Mat, b: BlockDef): Mat {
  const local = multiply(translation(e.insert.x, e.insert.y, e.insert.z), multiply(rotationZ(e.rotation), scaling(e.scale.x || 1, e.scale.y || 1, e.scale.z || 1)));
  return multiply(om, multiply(local, translation(-b.basePoint.x, -b.basePoint.y, -b.basePoint.z)));
}

/** 객체의 정의점을 상자에 */
function growPoints(b: Box3, o: Entity): void {
  const pts: RawSnap[] = [];
  defPoints(o, identity(), pts);
  for (const p of pts) grow(b, p.x, p.y, p.z!);
}

/** 상자가 비었으면 undefined, 수가 아니면 null */
export const boxed = (b: Box3): Box3 | null | undefined => (b[0] === Infinity && b[3] === -Infinity ? undefined : b.every(Number.isFinite) ? b : null);

/** 블록 참조(다중 삽입의 모든 칸)에 든 것을 모두 덮는 상자. 없으면 undefined, 자리로 가릴 수 없으면 null */
export function insertBox(doc: CadDocument, e: InsertEntity, sort: Sort, depth = 0): Box3 | null | undefined {
  const b = none();
  const om = withOcs(identity(), e.extrusion);
  sort.own?.(b, doc, e);
  const def = doc.blocks.get(tableKey(e.block));
  const kids = def && kidsOf(doc, def, depth + 1, sort);
  if (kids === null || kids?.always.length) return null;
  if (kids?.ids.length) {
    const bm = blockMatrix(e, om, def!);
    const [x0, y0, z0, x1, y1, z1] = kids.box;
    for (const x of [x0, x1])
      for (const y of [y0, y1])
        for (const z of [z0, z1]) {
          const p = apply(bm, x, y, z);
          grow(b, p.x, p.y, p.z);
        }
  }
  const g = latticeOf(e, om);
  if (g)
    for (const [n, { x, y, z }] of [[g.cols - 1, g.col], [g.rows - 1, g.row]] as const)
      [x, y, z].forEach((v, i) => {
        b[i]! += Math.min(0, n * v);
        b[i + 3]! += Math.max(0, n * v);
      });
  return boxed(b);
}

/** 객체의 정의점과 곡선을 모두 덮는 상자. 없으면 undefined, 자리로 가릴 수 없으면 null */
function snapBox(e: Entity): Box3 | null | undefined {
  const b = none();
  const m = identity();
  const points = (o: Entity): void => growPoints(b, o);
  switch (e.type) {
    case 'XLINE':
    case 'RAY':
      return null;
    case 'LINE':
      grow(b, e.start.x, e.start.y, e.start.z);
      grow(b, e.end.x, e.end.y, e.end.z);
      break;
    case 'CIRCLE':
    case 'ARC': {
      // 온 원의 상자에 중심 · 사분점 · 끝점이 모두 든다
      if (!(e.radius > 0)) return undefined;
      const o = withOcs(m, e.extrusion);
      const c = apply(o, e.center.x, e.center.y, e.center.z);
      grow(b, c.x, c.y, c.z, e.radius * Math.hypot(o[0]!, o[1]!), e.radius * Math.hypot(o[4]!, o[5]!), e.radius * Math.hypot(o[8]!, o[9]!));
      break;
    }
    case 'ELLIPSE': {
      // 긴 축과 짧은 축은 서로 수직이라, 어느 방향으로도 긴 반지름보다 멀리 나가지 않는다
      const r = Math.hypot(e.majorAxis.x, e.majorAxis.y, e.majorAxis.z) * Math.max(1, e.ratio * Math.hypot(e.extrusion?.x ?? 0, e.extrusion?.y ?? 0, e.extrusion?.z ?? 1));
      if (!(e.ratio > 0) || r < 1e-12) return undefined;
      grow(b, e.center.x, e.center.y, e.center.z, r, r, r);
      break;
    }
    case 'LWPOLYLINE':
    case 'POLYLINE':
    case 'SPLINE': {
      points(e);
      if (e.type === 'SPLINE' || (e.type === 'POLYLINE' && e.kind !== '2d')) {
        // 스플라인은 조정점의 볼록 껍질 안에 있다
        for (const pc of entityPath(e, true)?.pieces ?? []) if (pc.k === 'nurbs') for (const q of pc.n.ctrl) grow(b, q.x, q.y, q.z);
        break;
      }
      const o = withOcs(m, e.extrusion);
      const path = entityPath({ ...e, extrusion: undefined });
      for (const pc of path?.pieces ?? []) {
        if (pc.k === 'line') continue;
        const r = pieceBox(pc);
        for (const [x, y] of [[r.minX, r.minY], [r.maxX, r.minY], [r.maxX, r.maxY], [r.minX, r.maxY]] as const) {
          const p = apply(o, x, y, path!.z);
          grow(b, p.x, p.y, p.z);
        }
      }
      break;
    }
    default:
      points(e);
  }
  return boxed(b);
}

/** 객체 스냅의 나무 */
const SNAPS: Sort = {
  box: snapBox,
  own(b, _, e) {
    const at = apply(withOcs(identity(), e.extrusion), e.insert.x, e.insert.y, e.insert.z);
    grow(b, at.x, at.y, at.z);
    for (const a of e.attribs) growPoints(b, a);
  },
  known: new WeakMap(),
};

/** 블록의 상자 나무. 셈하는 중이거나(자기 자신을 담은 블록) 너무 깊으면 null */
function kidsOf(doc: CadDocument, b: BlockDef, depth: number, sort: Sort): Kids | null {
  const stamp = blockStamp(doc);
  let own = sort.known.get(doc);
  if (own?.stamp !== stamp) sort.known.set(doc, (own = { stamp, blocks: new Map() }));
  const old = own.blocks.get(b);
  if (old === null || (old && old.list === b.entities && old.length === b.entities.length)) return old;
  if (depth > DEEP) return null;
  own.blocks.set(b, null);
  const kids: Kids = { list: b.entities, length: b.entities.length, tree: boxTree(0, () => ENDLESS), ids: [], always: [], box: none(), sheets: [] };
  const flat: number[] = [];
  b.entities.forEach((e, i) => {
    const x = e.type === 'INSERT' ? insertBox(doc, e, sort, depth) : sort.box(e, doc);
    if (x === null) kids.always.push(i);
    else if (x) {
      kids.ids.push(i);
      flat.push(x[0], x[1], x[3], x[4]);
      grow(kids.box, x[0], x[1], x[2]);
      grow(kids.box, x[3], x[4], x[5]);
    }
    if (e.type === 'PDFUNDERLAY') kids.sheets.push(i);
    if (e.type !== 'INSERT') return;
    const def = doc.blocks.get(tableKey(e.block));
    const inner = def && kidsOf(doc, def, depth + 1, sort);
    if (inner === null || inner?.sheets.length) kids.sheets.push(i);
  });
  kids.tree = boxTree(kids.ids.length, (i) => ({ minX: flat[i * 4]!, minY: flat[i * 4 + 1]!, maxX: flat[i * 4 + 2]!, maxY: flat[i * 4 + 3]! }));
  own.blocks.set(b, kids);
  return kids;
}

/** 블록에서 밑그림에 이르는 객체의 번호 */
export const sheetsOf = (doc: CadDocument, b: BlockDef): readonly number[] => kidsOf(doc, b, 0, SNAPS)?.sheets ?? [];

/** 네모(블록 좌표 [x0, y0, x1, y1]과 높이 z0 ~ z1)를 변환 m으로 놓은 것을 덮는 도면의 네모 */
function placedBox(m: Mat, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): Box {
  const [x, y, z, rx, ry, rz] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
  const [a, b, c, d, e, f, g, h] = [m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6]!, m[7]!];
  const [px, py] = [a * x + b * y + c * z + d, e * x + f * y + g * z + h];
  // 반올림: 견주는 값에 든 가장 큰 수의 자릿수만큼
  const near = 1e-12;
  const [wx, wy] = [
    Math.abs(a) * rx + Math.abs(b) * ry + Math.abs(c) * rz + near * (Math.abs(a * x) + Math.abs(b * y) + Math.abs(c * z) + Math.abs(d)),
    Math.abs(e) * rx + Math.abs(f) * ry + Math.abs(g) * rz + near * (Math.abs(e * x) + Math.abs(f * y) + Math.abs(g * z) + Math.abs(h)),
  ];
  return { minX: px - wx, minY: py - wy, maxX: px + wx, maxY: py + wy };
}

/** 네모가 커서 둘레에 닿는지. 수가 아니면 닿는 것으로 본다 */
const touches = (b: Box, at: readonly Pt[], reach: number): boolean => at.some((p) => !(b.minX > p.x + reach || b.maxX < p.x - reach || b.minY > p.y + reach || b.maxY < p.y - reach));

/** 나무에서 hit인 가지로만 내려가 만난 것. limit개를 넘으면 null */
export function climb(tree: BoxTree, hit: (x0: number, y0: number, x1: number, y1: number) => boolean, limit: number): number[] | null {
  const { levels, boxes, order } = tree;
  const top = levels.length - 2;
  const out: number[] = [];
  if (top < 0) return out;
  const stack: [number, number][] = [[top, levels[top]!]];
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [l, i] = next;
    if (!hit(boxes[i * 4]!, boxes[i * 4 + 1]!, boxes[i * 4 + 2]!, boxes[i * 4 + 3]!)) continue;
    if (!l) {
      if (out.push(order[i]!) > limit) return null;
      continue;
    }
    const from = levels[l - 1]! + (i - levels[l]!) * FAN;
    for (let j = Math.min(from + FAN, levels[l]!) - 1; j >= from; j--) stack.push([l - 1, j]);
  }
  return out;
}

/**
 * 블록 b(변환 bm, 다중 삽입이면 칸 나눔 grid)의 객체 가운데 커서 둘레에 닿을 수 있는 것의 번호(그리는 차례)와, 그 안으로 들어갈 때의 커서 둘레.
 * limit개를 넘으면 둘레를 좁혀 커서에 가까운 것만 보고 cut을 켠다: 객체가 아무리 많아도 하나도 잡지 못하는 일이 없게
 */
export function kidsNear(doc: CadDocument, b: BlockDef, bm: Mat, grid: Lattice | null, look: Look, limit: number, sort = SNAPS): { ids: readonly number[]; look: Look; cut: boolean } {
  const kids = kidsOf(doc, b, 0, sort);
  if (!kids) return { ids: b.entities.map((_, i) => i), look: { ...look, at: null }, cut: false };
  const { ids, always, tree, box } = kids;
  const place = (x0: number, y0: number, x1: number, y1: number): Box => placedBox(bm, x0, y0, x1, y1, box[2], box[5]);
  const { at, work } = look;
  let got: number[] | null = null;
  let cut = false;
  for (let k = 0, r = look.reach; k < 20 && !got; k++, r /= 2) {
    got = climb(
      tree,
      (x0, y0, x1, y1) => {
        if (work) work.boxes++;
        if (!at) return true;
        const near = place(x0, y0, x1, y1);
        return grid ? at.some((p) => reaches(grid, near, p, r)) : touches(near, at, r);
      },
      limit,
    );
    cut ||= !got;
    if (!at) break;
  }
  const near = (got ?? []).map((i) => ids[i]!);
  for (const i of always) near.push(i);
  near.sort((x, y) => x - y);
  if (!grid || !at) return { ids: near, look, cut };
  // 안쪽 블록은 첫 칸의 좌표에서 본다: 둘레에 오는 칸만큼 커서를 되돌린다
  const whole = always.length || !ids.length ? ENDLESS : place(box[0], box[1], box[3], box[4]);
  const spots: Pt[] = [];
  for (const p of at) {
    const steps = everyCell(grid, whole, p, look.reach);
    if (!steps || spots.length + steps.length > SPOTS) return { ids: near, look: { ...look, at: null }, cut };
    for (const s of steps) spots.push({ x: p.x - s.x, y: p.y - s.y });
  }
  return { ids: near, look: { ...look, at: spots }, cut };
}
