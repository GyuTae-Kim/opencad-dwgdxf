/**
 * 603차: 연관 아닌 모서리 경로 해치(파일에서 읽은 꼴 — 선·원호·선·선)의 꼭짓점 그립을 끌 때, 그 꼭짓점이 앞 원호 모서리의 끝이면
 * 원호 끝이 따라오지 않아 해치 고리가 끊기던 꼴(602차 결정 거리 E — 리드가 정함).
 * - edit/geom/grips.ts hatchGrip의 모서리 경로 갈래는 선 모서리 시작점을 옮기고, 앞 모서리가 선일 때만 그 끝을 함께 옮겼다.
 * - 이제 앞 모서리가 원호이고 그 끝(나아가는 방향의 끝 — ccw가 아니면 시작각 쪽)이 끄는 꼭짓점이면 그 끝도 옮기고 볼록도는 그대로 둔다
 *   (같은 함수 폴리선 경로 갈래·LWPOLYLINE 꼭짓점 그립과 같은 규칙 — stretch.ts stretchArcEdge의 keepBulge).
 * - 견줌: 같은 경계 LWPOLYLINE을 함께 골라 같은 그립으로 끈 그림(볼록도 그대로)과 해치 원호 모서리, 고리가 닫혔는지(모서리 끝 = 다음 시작).
 * - 대조(고치기 전에도 같음): 앞 모서리가 선인 꼭짓점 그립·폴리선 경로 해치 그립·연관 해치 중심 그립·그립 목록 id 차례.
 * - 세는 길: tests/grips/gripedit 틀 — 앱처럼 고른 객체마다 그 점의 그립을 핫 그립으로 주고 진짜 GRIPEDIT를 돌린다(602차 셈 초안 틀).
 */
import { describe, expect, it } from 'vitest';
import type { Entity, HatchEdge, HatchEntity, LwPolylineEntity, Vec2 } from '../../src/core/model';
import { entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { bulgeVertices, lwVertices } from '../../src/core/lwpoly';
import { hatchEdges, packEdges } from '../../src/core/hatchedges';
import { bulgeArc } from '../../src/geom/curves';
import { detectBoundary } from '../../src/edit/hatch/boundary';
import { gripPoints } from '../../src/edit/geom/grips';
import { makeHarness } from '../cmds2/harness';
import { lw } from '../edit/make';

const TAU = Math.PI * 2;
const norm = (a: number) => ((a % TAU) + TAU) % TAU;

function harness() {
  const h = makeHarness();
  registerModifyCommands(h.app);
  return h;
}
type H = ReturnType<typeof harness>;

const hatch = (paths: HatchEntity['paths'], associative: boolean): HatchEntity =>
  ({
    type: 'HATCH',
    ...entityDefaults(),
    handle: 'H1',
    patternName: 'SOLID',
    solid: true,
    associative,
    hatchStyle: 0,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths,
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  }) as HatchEntity;

const near = (p: Vec2, q: Vec2, eps = 1e-9) => Math.hypot(p.x - q.x, p.y - q.y) < eps;

/** 앱처럼: 고른 객체마다 그 점의 그립을 핫 그립으로 */
function hotAt(h: H, handles: string[], at: Vec2) {
  const items: { handle: string; id: string; point: Vec2 }[] = [];
  for (const hd of handles) {
    h.st.selection.add(hd);
    const e = h.doc.entityIndex.get(hd)!;
    for (const g of gripPoints(e, h.doc)) if (near(g.point, at)) items.push({ handle: hd, id: g.id, point: { x: g.point.x, y: g.point.y } });
  }
  (h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items };
  return items;
}

const drag = (h: H, to: Vec2) => h.run('GRIPEDIT', [{ click: [to.x, to.y] }]);
const hatchOf = (h: H) => h.doc.entityIndex.get('H1') as HatchEntity;
const edgesOf = (h: H) => hatchEdges(hatchOf(h).paths[0]!);
const ringVerts = (h: H) => lwVertices(h.doc.entityIndex.get('P1') as LwPolylineEntity);

interface Circ {
  c: Vec2;
  r: number;
  ends: [Vec2, Vec2];
}

function sameArc(a: Circ, b: Circ, what: string) {
  expect(a.c.x, `${what} 중심 x`).toBeCloseTo(b.c.x, 9);
  expect(a.c.y, `${what} 중심 y`).toBeCloseTo(b.c.y, 9);
  expect(a.r, `${what} 반지름`).toBeCloseTo(b.r, 9);
  const same = (near(a.ends[0], b.ends[0]) && near(a.ends[1], b.ends[1])) || (near(a.ends[0], b.ends[1]) && near(a.ends[1], b.ends[0]));
  expect(same, `${what} 두 끝 ${JSON.stringify(a.ends)} ↔ ${JSON.stringify(b.ends)}`).toBe(true);
}

/** 폴리선 꼭짓점 목록에서 볼록 조각들의 호(그리기 꼴 bulgeArc) */
function bulgeArcs(vs: { x: number; y: number; bulge: number }[]): Circ[] {
  const out: Circ[] = [];
  vs.forEach((a, i) => {
    if (Math.abs(a.bulge) <= 1e-9) return;
    const b = vs[(i + 1) % vs.length]!;
    const g = bulgeArc(a.x, a.y, b.x, b.y, a.bulge)!;
    out.push({ c: { x: g.cx, y: g.cy }, r: g.r, ends: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }] });
  });
  return out;
}

/** 모서리가 나아가는 방향의 두 끝 — 원호 각은 시작에서 끝까지 반시계, ccw가 아니면 끝각에서 시작각으로(bpoly.ts hatchEdgePiece) */
const edgeEnds = (ed: HatchEdge): [Vec2, Vec2] => {
  if (ed.type === 'line') return [ed.start, ed.end];
  if (ed.type !== 'arc') throw new Error('선·원호 모서리만');
  const at = (a: number): Vec2 => ({ x: ed.center.x + ed.radius * Math.cos(a), y: ed.center.y + ed.radius * Math.sin(a) });
  return ed.ccw ? [at(ed.startAngle), at(ed.endAngle)] : [at(ed.endAngle), at(ed.startAngle)];
};

/** 고리가 닫혔는지 — 모서리마다 끝 = 다음 모서리 시작(마지막 끝 = 첫 시작 포함) */
function expectClosed(edges: HatchEdge[]) {
  edges.forEach((ed, i) => {
    const j = (i + 1) % edges.length;
    const a = edgeEnds(ed)[1];
    const b = edgeEnds(edges[j]!)[0];
    expect(near(a, b), `모서리 ${i} 끝 ${JSON.stringify(a)} ↔ ${j} 시작 ${JSON.stringify(b)}`).toBe(true);
  });
}

function arcEdge(edges: HatchEdge[]): Circ {
  const ed = edges.find((x) => x.type === 'arc');
  expect(ed, '원호 모서리').toBeTruthy();
  if (!ed || ed.type !== 'arc') throw new Error('원호 모서리 없음');
  return { c: ed.center, r: ed.radius, ends: edgeEnds(ed) };
}

// ---------------------------------------------------------------------------
// 장면 — 볼록도 0.5 조각((10,0)→(10,10) — 중심 (6.25,5)·반지름 6.25)이 든 닫힌 고리
// ---------------------------------------------------------------------------

/** 반시계 고리 (0,0)→(10,0)→호→(10,10)→(0,10) */
const RING = [
  { x: 0, y: 0, bulge: 0 },
  { x: 10, y: 0, bulge: 0.5 },
  { x: 10, y: 10, bulge: 0 },
  { x: 0, y: 10, bulge: 0 },
];
/** 같은 고리를 시계 방향으로 (0,0)→(0,10)→(10,10)→호(볼록도 -0.5)→(10,0) */
const RING_CW = [
  { x: 0, y: 0, bulge: 0 },
  { x: 0, y: 10, bulge: 0 },
  { x: 10, y: 10, bulge: -0.5 },
  { x: 10, y: 0, bulge: 0 },
];

const G = bulgeArc(10, 0, 10, 10, 0.5)!;
const ARC = (ccw: boolean): HatchEdge => ({
  type: 'arc',
  center: { x: G.cx, y: G.cy },
  radius: G.r,
  startAngle: norm(G.a0),
  endAngle: norm(G.a0 + G.sweep),
  ccw,
});
const L = (x0: number, y0: number, x1: number, y1: number): HatchEdge => ({ type: 'line', start: { x: x0, y: y0 }, end: { x: x1, y: y1 } });

/**
 * 닫힌 LWPOLYLINE P1과 해치 H1 — 'edge'는 파일에서 읽은 꼴 모서리 경로(선·원호·선·선, 원호 ccw),
 * 'edgeCw'는 같은 고리를 시계 방향으로 도는 모서리 경로(선·선·원호 ccw 아님·선), 'poly'는 점 찍기 폴리선 경로
 */
function scene(kind: 'edge' | 'edgeCw' | 'poly', associative = false) {
  const h = harness();
  const ring = kind === 'edgeCw' ? RING_CW : RING;
  const pl = { ...lw(ring.map((v) => [v.x, v.y, v.bulge])), closed: true, handle: 'P1' } as Entity;
  h.add(pl);
  if (kind === 'poly') {
    const found = detectBoundary(h.doc, [pl], { x: 5, y: 5 });
    expect(found, '점 찍기 경계').not.toBeNull();
    const paths = found!.paths.map((p) => {
      const q = { ...p };
      delete q.sources;
      return q;
    });
    h.add(hatch(paths, associative));
    return h;
  }
  const edges =
    kind === 'edge'
      ? [L(0, 0, 10, 0), ARC(true), L(10, 10, 0, 10), L(0, 10, 0, 0)]
      : [L(0, 0, 0, 10), L(0, 10, 10, 10), ARC(false), L(10, 0, 0, 0)];
  h.add(hatch([{ flags: 1, edgeData: packEdges(edges) }], associative));
  return h;
}

// ---------------------------------------------------------------------------

describe('603차: 모서리 경로 해치의 꼭짓점 그립 — 앞 원호 모서리 끝이 따라와 고리가 닫힌 채', () => {
  // 699차: 원호가 섞인 이어진 모서리 경로는 모서리마다 시작점(원호 시작 포함) 꼭짓점 그립과 변 가운데 그립(전에는 선 모서리 시작점만 p0.0~p0.2)
  it('⓪ 그립 목록 id 차례(699차 — 모서리마다 시작점·변 가운데, 중심이 맨 앞)', () => {
    const ids = ['center', 'p0.0', 'm0.0', 'p0.1', 'm0.1', 'p0.2', 'm0.2', 'p0.3', 'm0.3'];
    const vertexPoints = (gs: ReturnType<typeof gripPoints>) => gs.filter((g) => g.id[0] === 'p').map((g) => [g.point.x, g.point.y]);
    const a = scene('edge');
    expectClosed(edgesOf(a));
    const ga = gripPoints(hatchOf(a), a.doc);
    expect(ga.map((g) => g.id)).toEqual(ids);
    expect(vertexPoints(ga)).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
    const b = scene('edgeCw');
    expectClosed(edgesOf(b));
    const gb = gripPoints(hatchOf(b), b.doc);
    expect(gb.map((g) => g.id)).toEqual(ids);
    expect(vertexPoints(gb)).toEqual([
      [0, 0],
      [0, 10],
      [10, 10],
      [10, 0],
    ]);
  });

  it('E 반시계 모서리 경로 — 원호 끝 = 다음 선 시작 (10,10)을 (11,12)로: 고리가 닫히고 원호 모서리가 폴리선 호(볼록도 그대로)와 같음', async () => {
    const h = scene('edge');
    const items = hotAt(h, ['P1', 'H1'], { x: 10, y: 10 });
    expect(items.map((g) => g.handle).sort()).toEqual(['H1', 'P1']);
    await drag(h, { x: 11, y: 12 });
    expect(near(ringVerts(h)[2]!, { x: 11, y: 12 }), '폴리선 꼭짓점 2').toBe(true);
    const edges = edgesOf(h);
    expect(edges.map((e) => e.type)).toEqual(['line', 'arc', 'line', 'line']);
    expectClosed(edges);
    const pa = bulgeArcs(ringVerts(h));
    expect(pa).toHaveLength(1);
    sameArc(arcEdge(edges), pa[0]!, '해치 원호 모서리 ↔ 폴리선 호');
    expect((edges[1] as Extract<HatchEdge, { type: 'arc' }>).ccw, '나아가는 방향 그대로').toBe(true);
  });

  it('E 시계 모서리 경로(원호 ccw 아님) — 원호 끝 = 다음 선 시작 (10,0)을 (11,-1)로: 고리가 닫히고 원호 모서리가 폴리선 호와 같음', async () => {
    const h = scene('edgeCw');
    const items = hotAt(h, ['P1', 'H1'], { x: 10, y: 0 });
    expect(items.map((g) => g.handle).sort()).toEqual(['H1', 'P1']);
    await drag(h, { x: 11, y: -1 });
    expect(near(ringVerts(h)[3]!, { x: 11, y: -1 }), '폴리선 꼭짓점 3').toBe(true);
    const edges = edgesOf(h);
    expect(edges.map((e) => e.type)).toEqual(['line', 'line', 'arc', 'line']);
    expectClosed(edges);
    const pa = bulgeArcs(ringVerts(h));
    expect(pa).toHaveLength(1);
    sameArc(arcEdge(edges), pa[0]!, '해치 원호 모서리 ↔ 폴리선 호');
    expect((edges[2] as Extract<HatchEdge, { type: 'arc' }>).ccw, '나아가는 방향 그대로').toBe(false);
  });

  it('대조 — 앞 모서리가 선인 꼭짓점 (0,10)을 (-1,11)로: 앞 선 끝이 따라오고 원호는 그대로', async () => {
    const h = scene('edge');
    const before = arcEdge(edgesOf(h));
    const items = hotAt(h, ['P1', 'H1'], { x: 0, y: 10 });
    expect(items.map((g) => g.handle).sort()).toEqual(['H1', 'P1']);
    await drag(h, { x: -1, y: 11 });
    const v3 = ringVerts(h)[3]!;
    expect(near(v3, { x: -1, y: 11 }), '폴리선 꼭짓점 3').toBe(true);
    const edges = edgesOf(h);
    expectClosed(edges);
    expect(near(edgeEnds(edges[2]!)[1], v3), '앞 선 끝').toBe(true);
    expect(near(edgeEnds(edges[3]!)[0], v3), '끈 선 시작').toBe(true);
    sameArc(arcEdge(edges), before, '원호 모서리 그대로');
  });

  it('대조 — 폴리선 경로 해치: 꼭짓점 (10,10)을 (11,12)로 — 해치·폴리선 모두 볼록도 그대로', async () => {
    const h = scene('poly');
    const items = hotAt(h, ['P1', 'H1'], { x: 10, y: 10 });
    expect(items.map((g) => g.handle).sort()).toEqual(['H1', 'P1']);
    await drag(h, { x: 11, y: 12 });
    const pa = bulgeArcs(ringVerts(h));
    const ha = bulgeArcs(bulgeVertices(hatchOf(h).paths[0]!.polyline!.verts));
    expect(pa).toHaveLength(1);
    expect(ha).toHaveLength(1);
    sameArc(ha[0]!, pa[0]!, '해치 호 ↔ 폴리선 호');
  });

  it('대조 — 연관 해치는 중심 그립 하나: (5,5)를 (8,9)로 끌면 모서리 경로가 통째로 (3,4) 옮김', async () => {
    const h = scene('edge', true);
    expect(gripPoints(hatchOf(h), h.doc).map((g) => g.id)).toEqual(['center']);
    const before = edgesOf(h).map(edgeEnds);
    const items = hotAt(h, ['H1'], { x: 5, y: 5 });
    expect(items.map((g) => g.id)).toEqual(['center']);
    await drag(h, { x: 8, y: 9 });
    const edges = edgesOf(h);
    expectClosed(edges);
    edges.map(edgeEnds).forEach((ends, i) => {
      ends.forEach((q, k) => {
        const p = before[i]![k]!;
        expect(near(q, { x: p.x + 3, y: p.y + 4 }), `모서리 ${i} 끝 ${k}`).toBe(true);
      });
    });
  });
});
