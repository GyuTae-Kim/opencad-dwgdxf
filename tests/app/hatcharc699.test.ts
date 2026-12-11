// @vitest-environment jsdom
/**
 * 699차: 원호 모서리가 섞인 비연관 해치 모서리 경로의 다기능 그립 — 685차 결정 거리 ⑧ 3부(698차 남은 것 ⓑ), 리드가 정함.
 * 근거: Autodesk 「To Reshape a Hatch or Fill」 「When you select a non-associative hatch, multi-functional grips are displayed on the hatch.」·
 * 「a linear segment grip has an option to convert the segment to an arc, or to add a vertex.」(697·698차) — 원호 모서리는 폴리선 호 변과 같은 길.
 * - 전에는 원호가 섞인 모서리 경로는 꼭짓점 그립이 선 모서리 시작점에만 있었고(원호 시작점 그립 없음) 변 가운데 그립·그립 메뉴가 없었다
 *   (`edit/geom/grips.ts` `hatchLoopVerts`가 선 아닌 모서리가 있으면 null).
 * - 이제 선·원호 모서리만이고 이어진 경로는 모서리마다 시작점(원호는 볼록도)을 고리 꼭짓점으로 보고(698차 한 곳 `hatchLoopVerts`·`setHatchLoopVerts`),
 *   다시 쓸 때 원호 모서리가 있던 모서리 경로는 선·원호 모서리로 쓴다(모서리 종류·나아가는 방향 그대로 — 603차 끌기와 같은 꼴).
 * - 타원·스플라인 모서리: AutoCAD 해치 경계 그립 문장 없음 → 결정(12-11 — 원칙: 그 모서리는 끝점 꼭짓점 그립만 — 모양을 바꾸는 변 그립 0);
 *   이번 차수는 원호까지(타원·스플라인이 섞인 경로는 전처럼 선 시작점 끌기만 — 700차).
 * - 세는 길: 698차 hatchedge698 틀(진짜 App + registerGripMenu — 그립 메뉴 항목을 골라 GRIPEDIT). 채움은 조회 면적 `hatchArea`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, HatchArcEdge, HatchEdge, HatchEntity, HatchPath, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { registerGripMenu } from '../../src/app/gripmenu';
import { hatchArea } from '../../src/app/inquiry';
import { hatchEdges, packEdges } from '../../src/core/hatchedges';
import { gripPoints } from '../../src/edit/geom/grips';
import { writeDwg } from '../../src/io/dwg';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const L = (a: Vec2, b: Vec2): HatchEdge => ({ type: 'line', start: { x: a.x, y: a.y }, end: { x: b.x, y: b.y } });
/** 중심 (10,5)·반지름 5 반원 — 각은 반시계 순서(1.5π → 0.5π), ccw면 (10,0)→(15,5)→(10,10), 아니면 거꾸로 */
const ARC = (ccw: boolean): HatchArcEdge => ({ type: 'arc', center: { x: 10, y: 5 }, radius: 5, startAngle: 1.5 * Math.PI, endAngle: 0.5 * Math.PI, ccw });

/**
 * arc = 반시계 선·원호·선·선((0,0)→(10,0)→호→(10,10)→(0,10)), arcCw = 같은 고리를 시계 방향(선·선·원호 ccw 아님·선),
 * ell = 원호 자리에 타원 모서리((10,0)→(13,5)→(10,10) — 장축 (0,5)·축비 0.6)
 */
type Kind = 'arc' | 'arcCw' | 'ell';

function pathOf(kind: Kind): HatchPath {
  const p = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  if (kind === 'arcCw') return { flags: 1, edgeData: packEdges([L(p[0]!, p[3]!), L(p[3]!, p[2]!), ARC(false), L(p[1]!, p[0]!)]) };
  const mid: HatchEdge =
    kind === 'arc' ? ARC(true) : { type: 'ellipse', center: { x: 10, y: 5 }, majorAxis: { x: 0, y: 5 }, ratio: 0.6, startAngle: Math.PI, endAngle: 2 * Math.PI, ccw: true };
  return { flags: 1, edgeData: packEdges([L(p[0]!, p[1]!), mid, L(p[2]!, p[3]!), L(p[3]!, p[0]!)]) };
}

/** 모형 공간에 비연관 해치 하나(SOLID) */
function scene(kind: Kind, associative = false): { h: RealApp; hd: string } {
  const h = makeApp();
  registerModifyCommands(h.app);
  registerGripMenu(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const e = {
    type: 'HATCH',
    ...entityDefaults(),
    handle: h.st.session.newHandle(),
    owner: h.doc.blocks.get(MODEL_SPACE)!.recordHandle,
    patternName: 'SOLID',
    solid: true,
    associative,
    hatchStyle: 0,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: [pathOf(kind)],
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  } as HatchEntity;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return { h, hd: e.handle };
}

const hatchOf = (doc: CadDocument, hd: string) => doc.entityIndex.get(hd) as HatchEntity;

const near = (p: Vec2, q: Vec2, eps = 1e-9) => Math.hypot(p.x - q.x, p.y - q.y) < eps;

/** 모서리가 나아가는 방향의 두 끝 — 원호 각은 반시계 순서, ccw가 아니면 끝각에서 시작각으로(bpoly.ts hatchEdgePiece) */
function ends(ed: HatchEdge): [Vec2, Vec2] {
  if (ed.type === 'line') return [ed.start, ed.end];
  if (ed.type !== 'arc') throw new Error('선·원호 모서리만');
  const at = (a: number): Vec2 => ({ x: ed.center.x + ed.radius * Math.cos(a), y: ed.center.y + ed.radius * Math.sin(a) });
  return ed.ccw ? [at(ed.startAngle), at(ed.endAngle)] : [at(ed.endAngle), at(ed.startAngle)];
}

/** 모서리 경로 글 — 모서리마다 종류와 나아가는 시작점(원호는 `arc±`(ccw)), 모서리 경로가 닫혔는지 함께 본다 */
function ring(e: HatchEntity): string {
  const p = e.paths[0]!;
  expect(p.polyline, '모서리 경로 그대로').toBeUndefined();
  const edges = hatchEdges(p);
  edges.forEach((ed, i) => {
    const nx = edges[(i + 1) % edges.length]!;
    expect(near(ends(ed)[1], ends(nx)[0], 1e-6), `모서리 ${i} 끝 ↔ ${(i + 1) % edges.length} 시작`).toBe(true);
  });
  const f = (v: number) => +v.toFixed(6);
  return edges
    .map((ed) => {
      const s = ends(ed)[0];
      return `${ed.type === 'arc' ? (ed.ccw ? 'arc+' : 'arc-') : ''}${f(s.x)},${f(s.y)}`;
    })
    .join(' ');
}

/** 그 그립의 다기능 그립 메뉴 항목(App.gripMenuProviders 'grip-options'). 없으면 null */
function menu(h: RealApp, hd: string, id: string) {
  const e = hatchOf(h.doc, hd);
  const g = gripPoints(e, h.doc).find((q) => q.id === id);
  expect(g, `그립 ${id}`).toBeTruthy();
  h.st.selection.add(hd);
  const prov = h.app.gripMenuProviders.find((p) => p.name === 'grip-options');
  expect(prov, '그립 메뉴 고리').toBeTruthy();
  return prov!.items({ handle: hd, id, point: { x: g!.point.x, y: g!.point.y } }, e, h.st);
}

/** 메뉴가 want인지 보고 그 항목을 고른다(신축·점 옵션이면 at을 친다). 명령이 끝날 때까지 */
async function choose(h: RealApp, hd: string, id: string, want: string[], label: string, at?: Vec2) {
  const items = menu(h, hd, id);
  expect(items?.map((x) => x.label) ?? null, `${id} 메뉴`).toEqual(want);
  const item = items!.find((x) => x.label === label)!;
  void item.run();
  await settle();
  if (at) {
    expect(!!h.app.pendingInput, '점 물음').toBe(true);
    h.app.submitInput(`${at.x},${at.y}`);
    await settle();
  }
  expect(!!h.app.pendingInput, '명령 끝').toBe(false);
}

const LINE_MENU = ['신축', '정점 추가', '호로 변환'];
const ARC_MENU = ['신축', '정점 추가', '선으로 변환'];
const VERTEX_MENU = ['신축', '정점 추가', '정점 제거'];
const START = '0,0 arc+10,0 10,10 0,10';
const HALF_DISK = 100 + 12.5 * Math.PI;
const IDS = ['center', 'p0.0', 'm0.0', 'p0.1', 'm0.1', 'p0.2', 'm0.2', 'p0.3', 'm0.3'];

describe('699차: 원호 모서리가 섞인 비연관 해치 모서리 경로 — 폴리선 호 변과 같은 다기능 그립', () => {
  it('그립 목록 — 모서리마다 꼭짓점 그립(원호 시작 (10,0) 포함)과 변 가운데 그립, 원호 변 가운데 (15,5)', () => {
    const { h, hd } = scene('arc');
    expect(hatchArea(hatchOf(h.doc, hd))).toBeCloseTo(HALF_DISK, 1);
    const gs = gripPoints(hatchOf(h.doc, hd), h.doc);
    expect(gs.map((g) => g.id)).toEqual(IDS);
    const p1 = gs.find((g) => g.id === 'p0.1')!;
    expect([p1.point.x, p1.point.y, p1.kind]).toEqual([10, 0, 'vertex']);
    const m1 = gs.find((g) => g.id === 'm0.1')!;
    expect(near(m1.point, { x: 15, y: 5 }, 1e-9) && m1.kind === 'mid', `m0.1 ${JSON.stringify(m1)}`).toBe(true);
  });

  it('원호 변 m0.1 메뉴 = 신축·정점 추가·선으로 변환 — 선으로 변환하면 면적 100, 모서리 경로(선 넷), 명령 취소 한 번에 되돌림', async () => {
    const { h, hd } = scene('arc');
    await choose(h, hd, 'm0.1', ARC_MENU, '선으로 변환');
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 10,0 10,10 0,10');
    expect(e.associative).toBe(false);
    expect(hatchArea(e)).toBeCloseTo(100, 6);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START);
    expect(hatchArea(hatchOf(h.doc, hd))).toBeCloseTo(HALF_DISK, 1);
  });

  it('선 변 m0.0 호로 변환 (5,-5): 아래 반원이 더해져 면적 100 + 25π, 원호 모서리 둘의 모서리 경로', async () => {
    const { h, hd } = scene('arc');
    await choose(h, hd, 'm0.0', LINE_MENU, '호로 변환', { x: 5, y: -5 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('arc+0,0 arc+10,0 10,10 0,10');
    expect(hatchArea(e)).toBeCloseTo(100 + 25 * Math.PI, 1);
  });

  it('원호 시작 꼭짓점 p0.1 (10,0) 메뉴 = 신축·정점 추가·정점 제거 — 신축 (12,0): 원호 볼록도 그대로, 면적 110 + 13π, 명령 취소 한 번', async () => {
    const { h, hd } = scene('arc');
    await choose(h, hd, 'p0.1', VERTEX_MENU, '신축', { x: 12, y: 0 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 arc+12,0 10,10 0,10');
    const arc = hatchEdges(e.paths[0]!)[1] as HatchArcEdge;
    // 현 (12,0)–(10,10) 위 반원(볼록도 1 그대로): 반지름 = 현/2
    expect(arc.radius).toBeCloseTo(Math.hypot(2, 10) / 2, 9);
    expect(hatchArea(e)).toBeCloseTo(110 + 13 * Math.PI, 1);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START);
  });

  it('원호 변 정점 추가 (15,5)는 호를 둘로(같은 원 위) — 면적 그대로', async () => {
    const { h, hd } = scene('arc');
    await choose(h, hd, 'm0.1', ARC_MENU, '정점 추가', { x: 15, y: 5 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 arc+10,0 arc+15,5 10,10 0,10');
    expect(hatchArea(e)).toBeCloseTo(HALF_DISK, 1);
  });

  it('시계 방향 경로(원호 ccw 아님) — 원호 변 m0.2 (15,5) 선으로 변환: 면적 100, 선 넷', async () => {
    const { h, hd } = scene('arcCw');
    const gs = gripPoints(hatchOf(h.doc, hd), h.doc);
    expect(gs.map((g) => g.id)).toEqual(IDS);
    expect(near(gs.find((g) => g.id === 'm0.2')!.point, { x: 15, y: 5 }, 1e-9)).toBe(true);
    expect(ring(hatchOf(h.doc, hd))).toBe('0,0 0,10 arc-10,10 10,0');
    await choose(h, hd, 'm0.2', ARC_MENU, '선으로 변환');
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 0,10 10,10 10,0');
    expect(hatchArea(e)).toBeCloseTo(100, 6);
  });

  it('선 변 호로 변환 뒤 DXF·DWG(AC1015·AC1032) 저장 왕복: 모서리 경로·면적 그대로', async () => {
    const { h, hd } = scene('arc');
    await choose(h, hd, 'm0.0', LINE_MENU, '호로 변환', { x: 5, y: -5 });
    for (const fmt of ['DXF', 'AC1015', 'AC1032'] as const) {
      const bytes = fmt === 'DXF' ? writeDxf(h.doc).data : writeDwg(h.doc, { version: fmt }).data;
      const back = readCadFile(bytes, fmt === 'DXF' ? 'hatch699.dxf' : 'hatch699.dwg');
      const e = back.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'HATCH') as HatchEntity | undefined;
      expect(e, `${fmt} 해치`).toBeTruthy();
      expect(ring(e!), `${fmt} 모서리`).toBe('arc+0,0 arc+10,0 10,10 0,10');
      expect(hatchArea(e!), `${fmt} 면적`).toBeCloseTo(100 + 25 * Math.PI, 1);
    }
  });
});

describe('699차: 대조(고치기 전에도 같음)', () => {
  it('타원 모서리가 섞인 경로 — 결정(12-11 — 원칙: 끝점 꼭짓점 그립만): 변 그립·메뉴 없음(700차부터 꼭짓점 그립은 모서리마다 — hatchcurve700)', () => {
    const { h, hd } = scene('ell');
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).map((g) => g.id)).toEqual(['center', 'p0.0', 'p0.1', 'p0.2', 'p0.3']);
    expect(menu(h, hd, 'p0.1')).toBeNull();
  });

  it('연관 해치 — 중심 그립 하나뿐', () => {
    const { h, hd } = scene('arc', true);
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).map((g) => g.id)).toEqual(['center']);
  });
});
