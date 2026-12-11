// @vitest-environment jsdom
/**
 * 698차: 비연관 해치 경계 변 가운데 그립(신축·정점 추가·호로 변환/선으로 변환)과 면을 잃는 편집 거절 — 685차 결정 거리 ⑧(670차 ⓐ) 2부, 리드가 정함.
 * 근거: Autodesk 도움말 「To Reshape a Hatch or Fill」 「a linear segment grip has an option to convert the segment to an arc, or to add a vertex.」;
 * 호 변 그립은 처음 동작이 호 늘이기, 정점 추가·선으로 변환(2010 이후 해치 그립 글) — 이 앱 폴리선 변 가운데 그립 메뉴(신축·정점 추가·호로/선으로 변환)와 같은 꼴.
 * - 전에는 해치에 변 가운데 그립이 없었다(`edit/geom/grips.ts` `hatchGrips`가 중심·꼭짓점 그립만).
 * - 꼭짓점 둘만 남거나 모두 한 직선 위가 되는 편집(정점 제거·선으로 변환)은 AutoCAD 해치 고리 문장이 없어 결정(12-11 — 원칙: 고리가 면을 잃는 편집은
 *   거절하고 알림 — 폴리선 닫힌 꼴 규칙과 같음): 「경계의 넓이가 0입니다.」, 해치는 그대로.
 * - 선 모서리만인 모서리 경로가 호를 얻으면 같은 꼭짓점의 폴리선 경로(볼록도)로 쓴다(꼭짓점 그립 차례 그대로).
 * - 세는 길: 진짜 App(registerModifyCommands + registerGripMenu) — 그립 메뉴 고리의 항목을 골라 GRIPEDIT를 돌린다(697차 틀). 채움은 조회 면적 `hatchArea`.
 * - 대조(고치기 전에도 같음): 곡선 모서리가 섞인 모서리 경로(699차)·연관 해치는 변 가운데 그립 없음.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, HatchEdge, HatchEntity, HatchPath, Layer, Vec2 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { registerGripMenu } from '../../src/app/gripmenu';
import { hatchArea } from '../../src/app/inquiry';
import { bulgeVertices } from '../../src/core/lwpoly';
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

/** 반시계 정사각형 (0,0)→(10,0)→(10,10)→(0,10) — 면적 100 */
const SQUARE: Vec2[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];
/** 반시계 직각 삼각형 — 면적 50 */
const TRIANGLE: Vec2[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
];
const L = (a: Vec2, b: Vec2): HatchEdge => ({ type: 'line', start: { x: a.x, y: a.y }, end: { x: b.x, y: b.y } });

/** poly = 폴리선 경로, edge = 선 모서리만인 모서리 경로, edgeArc = 선·원호·선·선, circle = 볼록도 1인 꼭짓점 둘(지름 10 원) */
type Kind = 'poly' | 'edge' | 'edgeArc' | 'circle';

function pathOf(kind: Kind, pts: Vec2[] = SQUARE): HatchPath {
  if (kind === 'poly') return { flags: 2, polyline: { closed: true, verts: new Float64Array(pts.flatMap((p) => [p.x, p.y, 0])) } };
  if (kind === 'circle') return { flags: 2, polyline: { closed: true, verts: new Float64Array([0, 0, 1, 10, 0, 1]) } };
  if (kind === 'edge') return { flags: 1, edgeData: packEdges(pts.map((p, i) => L(p, pts[(i + 1) % pts.length]!))) };
  const arc: HatchEdge = { type: 'arc', center: { x: 10, y: 5 }, radius: 5, startAngle: 1.5 * Math.PI, endAngle: 0.5 * Math.PI, ccw: true };
  return { flags: 1, edgeData: packEdges([L(SQUARE[0]!, SQUARE[1]!), arc, L(SQUARE[2]!, SQUARE[3]!), L(SQUARE[3]!, SQUARE[0]!)]) };
}

/** 모형 공간에 해치 하나(SOLID). locked면 잠긴 도면층 L 위 */
function scene(kind: Kind, o: { associative?: boolean; locked?: boolean; pts?: Vec2[] } = {}): { h: RealApp; hd: string } {
  const h = makeApp();
  registerModifyCommands(h.app);
  registerGripMenu(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  if (o.locked) {
    const layer: Layer = { ...structuredClone(h.doc.layers.get('0')!), name: 'L', handle: h.st.session.newHandle(), locked: true };
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'L', before: null, after: layer }] });
  }
  const e = {
    type: 'HATCH',
    ...entityDefaults(),
    handle: h.st.session.newHandle(),
    owner: h.doc.blocks.get(MODEL_SPACE)!.recordHandle,
    layer: o.locked ? 'L' : '0',
    patternName: 'SOLID',
    solid: true,
    associative: !!o.associative,
    hatchStyle: 0,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: [pathOf(kind, o.pts)],
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  } as HatchEntity;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return { h, hd: e.handle };
}

const hatchOf = (doc: CadDocument, hd: string) => doc.entityIndex.get(hd) as HatchEntity;

/** 첫 고리의 꼭짓점 글(폴리선 경로 = 꼭짓점(볼록도), 모서리 경로 = 모서리 시작점 — 선이 아니면 종류 이름) */
function ring(e: HatchEntity): string {
  const p = e.paths[0]!;
  if (p.polyline) return bulgeVertices(p.polyline.verts).map((v) => `${v.x},${v.y}${Math.abs(v.bulge) > 1e-12 ? `(${+v.bulge.toFixed(9)})` : ''}`).join(' ');
  return hatchEdges(p)
    .map((ed) => (ed.type === 'line' ? `${ed.start.x},${ed.start.y}` : ed.type))
    .join(' ');
}

/** 선 모서리 경로가 닫혔는지(모서리마다 끝 = 다음 시작) */
function expectClosedLines(e: HatchEntity) {
  const edges = hatchEdges(e.paths[0]!);
  edges.forEach((ed, i) => {
    const nx = edges[(i + 1) % edges.length]!;
    expect(ed.type === 'line' && nx.type === 'line', `모서리 ${i} 선`).toBe(true);
    if (ed.type !== 'line' || nx.type !== 'line') return;
    expect(Math.hypot(ed.end.x - nx.start.x, ed.end.y - nx.start.y), `모서리 ${i} 끝 ↔ ${(i + 1) % edges.length} 시작`).toBeLessThan(1e-9);
  });
}

/** 현 c·높이 s인 활꼴 면적 */
function segArea(c: number, s: number): number {
  const r = (c * c) / 4 / (2 * s) + s / 2;
  const th = 2 * Math.asin(c / 2 / r);
  return ((r * r) / 2) * (th - Math.sin(th));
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

/** 메뉴가 want인지 보고 그 항목을 고른다(점 옵션·신축이면 at을 친다). 명령이 끝날 때까지 */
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
const START = '0,0 10,0 10,10 0,10';
const ARCED = '0,0 10,0(1) 10,10 0,10';
const HALF_DISK = 100 + 12.5 * Math.PI;

describe('698차: 비연관 해치 경계 변 가운데 그립 — 폴리선 변 가운데 그립과 같은 신축·정점 추가·호로/선으로 변환', () => {
  it.each(['poly', 'edge'] as const)('%s 경로 — 그립 목록에 변 가운데 그립(꼭짓점 사이), m0.1 (10,5) 메뉴 = 신축·정점 추가·호로 변환', (kind) => {
    const { h, hd } = scene(kind);
    const gs = gripPoints(hatchOf(h.doc, hd), h.doc);
    expect(gs.map((g) => g.id)).toEqual(['center', 'p0.0', 'm0.0', 'p0.1', 'm0.1', 'p0.2', 'm0.2', 'p0.3', 'm0.3']);
    const m1 = gs.find((g) => g.id === 'm0.1')!;
    expect([m1.point.x, m1.point.y, m1.kind]).toEqual([10, 5, 'mid']);
    expect(menu(h, hd, 'm0.1')?.map((x) => x.label) ?? null).toEqual(LINE_MENU);
  });

  it.each(['poly', 'edge'] as const)('%s 경로 — 호로 변환 (15,5): 볼록도 1, 채움 면적 100 → 100 + 12.5π, 명령 취소 한 번에 되돌림', async (kind) => {
    const { h, hd } = scene(kind);
    await choose(h, hd, 'm0.1', LINE_MENU, '호로 변환', { x: 15, y: 5 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe(ARCED);
    // 선 모서리만인 모서리 경로도 같은 꼭짓점의 폴리선 경로(볼록도)가 된다
    expect(!!e.paths[0]!.polyline && (e.paths[0]!.flags & 2) !== 0).toBe(true);
    expect(e.associative).toBe(false);
    expect(hatchArea(e)).toBeCloseTo(HALF_DISK, 1);
    expect(gripPoints(e, h.doc).find((g) => g.id === 'm0.1')!.point).toEqual({ x: 15, y: 5 });
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START);
    expect(hatchArea(hatchOf(h.doc, hd))).toBeCloseTo(100, 6);
  });

  it.each(['poly', 'edge'] as const)('%s 경로 — 호 변 m0.1 메뉴 = 신축·정점 추가·선으로 변환, 선으로 변환하면 면적 100', async (kind) => {
    const { h, hd } = scene(kind);
    await choose(h, hd, 'm0.1', LINE_MENU, '호로 변환', { x: 15, y: 5 });
    await choose(h, hd, 'm0.1', ARC_MENU, '선으로 변환');
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe(START);
    expect(hatchArea(e)).toBeCloseTo(100, 6);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(ARCED);
  });

  it.each(['poly', 'edge'] as const)('%s 경로 — 변 가운데 그립의 정점 추가 (12,5): 그 변을 나눔, 면적 110', async (kind) => {
    const { h, hd } = scene(kind);
    await choose(h, hd, 'm0.1', LINE_MENU, '정점 추가', { x: 12, y: 5 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 10,0 12,5 10,10 0,10');
    if (kind === 'edge') expectClosedLines(e);
    expect(hatchArea(e)).toBeCloseTo(110, 6);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START);
  });

  it.each(['poly', 'edge'] as const)('%s 경로 — 직선 변 신축 (12,5): 변을 평행 이동, 면적 120', async (kind) => {
    const { h, hd } = scene(kind);
    await choose(h, hd, 'm0.1', LINE_MENU, '신축', { x: 12, y: 5 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 12,0 12,10 0,10');
    if (kind === 'edge') expectClosedLines(e);
    expect(hatchArea(e)).toBeCloseTo(120, 6);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START);
  });

  it('호 변 신축 (13,5): 두 끝을 지킨 채 그 점을 지나는 호(볼록도 0.6)', async () => {
    const { h, hd } = scene('poly');
    await choose(h, hd, 'm0.1', LINE_MENU, '호로 변환', { x: 15, y: 5 });
    await choose(h, hd, 'm0.1', ARC_MENU, '신축', { x: 13, y: 5 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe('0,0 10,0(0.6) 10,10 0,10');
    expect(hatchArea(e)).toBeCloseTo(100 + segArea(10, 3), 1);
  });

  it.each(['poly', 'edge'] as const)('%s 경로 — 호로 변환 뒤 DXF·DWG(AC1015·AC1032) 저장 왕복: 볼록도·면적 그대로', async (kind) => {
    const { h, hd } = scene(kind);
    await choose(h, hd, 'm0.1', LINE_MENU, '호로 변환', { x: 15, y: 5 });
    for (const fmt of ['DXF', 'AC1015', 'AC1032'] as const) {
      const bytes = fmt === 'DXF' ? writeDxf(h.doc).data : writeDwg(h.doc, { version: fmt }).data;
      const back = readCadFile(bytes, fmt === 'DXF' ? 'hatch698.dxf' : 'hatch698.dwg');
      const e = back.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'HATCH') as HatchEntity | undefined;
      expect(e, `${fmt} 해치`).toBeTruthy();
      expect(ring(e!), `${fmt} 꼭짓점`).toBe(ARCED);
      expect(hatchArea(e!), `${fmt} 면적`).toBeCloseTo(HALF_DISK, 1);
    }
  });

  it('잠긴 도면층의 해치 — 변 가운데 그립 메뉴 없음', () => {
    const { h, hd } = scene('poly', { locked: true });
    expect(menu(h, hd, 'm0.1')).toBeNull();
  });
});

describe('698차: 고리가 면을 잃는 편집은 거절 — 결정(12-11 — 원칙)', () => {
  it.each(['poly', 'edge'] as const)('%s 경로 삼각형 — 정점 제거는 「경계의 넓이가 0입니다.」, 해치 그대로', async (kind) => {
    const { h, hd } = scene(kind, { pts: TRIANGLE });
    const before = hatchOf(h.doc, hd);
    expect(hatchArea(before)).toBeCloseTo(50, 6);
    await choose(h, hd, 'p0.1', VERTEX_MENU, '정점 제거');
    expect(hatchOf(h.doc, hd)).toBe(before);
    expect(h.out()).toContain('경계의 넓이가 0입니다.');
  });

  it('꼭짓점 둘인 원(볼록도 1 둘) — 한 호를 선으로는 반원(면적 12.5π), 남은 호를 선으로는 거절', async () => {
    const { h, hd } = scene('circle');
    expect(hatchArea(hatchOf(h.doc, hd))).toBeCloseTo(25 * Math.PI, 1);
    await choose(h, hd, 'm0.0', ARC_MENU, '선으로 변환');
    const half = hatchOf(h.doc, hd);
    expect(ring(half)).toBe('0,0 10,0(1)');
    expect(hatchArea(half)).toBeCloseTo(12.5 * Math.PI, 1);
    await choose(h, hd, 'm0.1', ARC_MENU, '선으로 변환');
    expect(hatchOf(h.doc, hd)).toBe(half);
    expect(h.out()).toContain('경계의 넓이가 0입니다.');
  });
});

describe('698차: 대조 — 변 가운데 그립 없음(고치기 전에도 같음)', () => {
  // 699차: 원호가 섞인 이어진 모서리 경로도 변 가운데 그립이 생김(전에는 `center p0.0 p0.1 p0.2` — 자세한 셈은 tests/app/hatcharc699.test.ts)
  it('원호 모서리가 섞인 모서리 경로 — 699차부터 모서리마다 꼭짓점·변 가운데 그립', () => {
    const { h, hd } = scene('edgeArc');
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).map((g) => g.id)).toEqual(['center', 'p0.0', 'm0.0', 'p0.1', 'm0.1', 'p0.2', 'm0.2', 'p0.3', 'm0.3']);
  });

  it('연관 해치 — 중심 그립 하나뿐', () => {
    const { h, hd } = scene('poly', { associative: true });
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).map((g) => g.id)).toEqual(['center']);
  });
});
