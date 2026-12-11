// @vitest-environment jsdom
/**
 * 697차: 비연관 해치 경계 꼭짓점의 다기능 그립(신축·정점 추가·정점 제거) — 685차 결정 거리 ⑧(670차 ⓐ), 리드가 정함.
 * 근거: Autodesk 도움말 「To Reshape a Hatch or Fill」 「When you select a non-associative hatch, multi-functional grips are displayed on the
 * hatch.」·「a grip menu displays several edit options based on the type of grip.」; 꼭짓점 그립은 꼭짓점 옮기기와 Remove(정점 제거),
 * 꼭짓점 그립의 정점 추가는 그 꼭짓점의 「down-stream」(다음 꼭짓점과의 사이) — 이 앱 폴리선 꼭짓점 그립 메뉴(신축·정점 추가·정점 제거)와 같은 꼴.
 * - 전에는 해치 꼭짓점 그립에 메뉴가 없었다(`app/gripmenu.ts` `gripOptions`에 해치 갈래가 없어 신축만 — 끌기만 됨).
 * - 세는 길: 진짜 App(registerModifyCommands + registerGripMenu) — 그립 메뉴 고리(App.gripMenuProviders)의 항목을 골라 GRIPEDIT 옵션을 돌린다
 *   (메뉴에서 고른 것과 같다). 채움은 조회 면적(`hatchArea` — 그리기와 같은 `hatchLoops`)으로, 명령 취소는 편집 세션 되돌리기 한 번으로 센다.
 * - 대조(고치기 전에도 같음): 곡선 모서리가 섞인 모서리 경로(변 그립·호 꼭짓점 규칙은 698차)·연관 해치(중심 그립 하나)·잠긴 도면층은 메뉴 없음.
 * - 변 가운데 그립(정점 추가·호로·선으로 바꾸기)은 698차.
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
const L = (a: Vec2, b: Vec2): HatchEdge => ({ type: 'line', start: { x: a.x, y: a.y }, end: { x: b.x, y: b.y } });

/** poly = 폴리선 경로, edge = 선 모서리만인 모서리 경로(점 찍기·다른 프로그램 꼴), edgeArc = 선·원호·선·선(원호 (10,0)→(10,10) 바깥으로 볼록) */
type Kind = 'poly' | 'edge' | 'edgeArc';

function pathOf(kind: Kind): HatchPath {
  if (kind === 'poly') return { flags: 2, polyline: { closed: true, verts: new Float64Array(SQUARE.flatMap((p) => [p.x, p.y, 0])) } };
  if (kind === 'edge') return { flags: 1, edgeData: packEdges(SQUARE.map((p, i) => L(p, SQUARE[(i + 1) % SQUARE.length]!))) };
  const arc: HatchEdge = { type: 'arc', center: { x: 10, y: 5 }, radius: 5, startAngle: 1.5 * Math.PI, endAngle: 0.5 * Math.PI, ccw: true };
  return { flags: 1, edgeData: packEdges([L(SQUARE[0]!, SQUARE[1]!), arc, L(SQUARE[2]!, SQUARE[3]!), L(SQUARE[3]!, SQUARE[0]!)]) };
}

/** 모형 공간에 해치 하나(SOLID). locked면 잠긴 도면층 L 위 */
function scene(kind: Kind, o: { associative?: boolean; locked?: boolean } = {}): { h: RealApp; hd: string } {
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
    paths: [pathOf(kind)],
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  } as HatchEntity;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return { h, hd: e.handle };
}

const hatchOf = (doc: CadDocument, hd: string) => doc.entityIndex.get(hd) as HatchEntity;

/** 첫 고리의 꼭짓점 글(폴리선 경로 = 꼭짓점, 모서리 경로 = 모서리 시작점 — 선이 아니면 종류 이름) */
function ring(e: HatchEntity): string {
  const p = e.paths[0]!;
  if (p.polyline) return bulgeVertices(p.polyline.verts).map((v) => `${v.x},${v.y}${Math.abs(v.bulge) > 1e-12 ? `(${v.bulge})` : ''}`).join(' ');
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

/** 그 그립의 다기능 그립 메뉴 항목(App.gripMenuProviders 'grip-options' — 커서를 올리거나 오른쪽 클릭한 것과 같다). 없으면 null */
function menu(h: RealApp, hd: string, id: string) {
  const e = hatchOf(h.doc, hd);
  const g = gripPoints(e, h.doc).find((q) => q.id === id);
  expect(g, `그립 ${id}`).toBeTruthy();
  h.st.selection.add(hd);
  const prov = h.app.gripMenuProviders.find((p) => p.name === 'grip-options');
  expect(prov, '그립 메뉴 고리').toBeTruthy();
  return prov!.items({ handle: hd, id, point: { x: g!.point.x, y: g!.point.y } }, e, h.st);
}

/** 메뉴에서 그 항목을 고르고(점 옵션이면 at을 친다) 명령이 끝날 때까지 */
async function choose(h: RealApp, hd: string, id: string, label: string, at?: Vec2) {
  const items = menu(h, hd, id);
  expect(items?.map((x) => x.label) ?? null, `${id} 메뉴`).toEqual(['신축', '정점 추가', '정점 제거']);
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

const ADDED = '0,0 10,0 12,5 10,10 0,10';
const REMOVED = '0,0 10,10 0,10';
const START = '0,0 10,0 10,10 0,10';

describe('697차: 비연관 해치 경계 꼭짓점 그립 메뉴 — 폴리선 꼭짓점과 같은 신축·정점 추가·정점 제거', () => {
  it.each(['poly', 'edge'] as const)('%s 경로 — 꼭짓점 p0.1 (10,0)의 메뉴', (kind) => {
    const { h, hd } = scene(kind);
    expect(ring(hatchOf(h.doc, hd))).toBe(START);
    expect(menu(h, hd, 'p0.1')?.map((x) => x.label) ?? null).toEqual(['신축', '정점 추가', '정점 제거']);
  });

  it.each(['poly', 'edge'] as const)('%s 경로 — 정점 추가 (12,5): 다음 꼭짓점과의 사이에 꼭짓점, 채움 면적 100 → 110, 명령 취소 한 번에 되돌림', async (kind) => {
    const { h, hd } = scene(kind);
    expect(hatchArea(hatchOf(h.doc, hd))).toBeCloseTo(100, 6);
    await choose(h, hd, 'p0.1', '정점 추가', { x: 12, y: 5 });
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe(ADDED);
    if (kind === 'edge') expectClosedLines(e);
    expect(e.associative).toBe(false);
    expect(hatchArea(e)).toBeCloseTo(110, 6);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START);
    expect(hatchArea(hatchOf(h.doc, hd))).toBeCloseTo(100, 6);
  });

  it.each(['poly', 'edge'] as const)('%s 경로 — 정점 제거: 꼭짓점 셋, 채움 면적 100 → 50, 명령 취소 한 번에 되돌림', async (kind) => {
    const { h, hd } = scene(kind);
    await choose(h, hd, 'p0.1', '정점 제거');
    const e = hatchOf(h.doc, hd);
    expect(ring(e)).toBe(REMOVED);
    if (kind === 'edge') expectClosedLines(e);
    expect(hatchArea(e)).toBeCloseTo(50, 6);
    h.st.session.undo();
    expect(ring(hatchOf(h.doc, hd))).toBe(START);
  });

  it.each(['poly', 'edge'] as const)('%s 경로 — 정점 추가 뒤 DXF·DWG(AC1015·AC1032) 저장 왕복: 꼭짓점·면적 그대로', async (kind) => {
    const { h, hd } = scene(kind);
    await choose(h, hd, 'p0.1', '정점 추가', { x: 12, y: 5 });
    for (const fmt of ['DXF', 'AC1015', 'AC1032'] as const) {
      const bytes = fmt === 'DXF' ? writeDxf(h.doc).data : writeDwg(h.doc, { version: fmt }).data;
      const back = readCadFile(bytes, fmt === 'DXF' ? 'hatch697.dxf' : 'hatch697.dwg');
      const e = back.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'HATCH') as HatchEntity | undefined;
      expect(e, `${fmt} 해치`).toBeTruthy();
      expect(ring(e!), `${fmt} 꼭짓점`).toBe(ADDED);
      expect(hatchArea(e!), `${fmt} 면적`).toBeCloseTo(110, 6);
    }
  });
});

describe('697차: 대조 — 메뉴 없음(고치기 전에도 같음)', () => {
  // 699차: 원호가 섞인 이어진 모서리 경로도 꼭짓점 그립 메뉴가 생김 — 꼭짓점 그립은 모서리마다 시작점이라 (10,10)은 p0.2(전에는 선 시작점만이라
  // p0.1이 (10,10), 메뉴 null — 자세한 셈은 tests/app/hatcharc699.test.ts)
  it('원호 모서리가 섞인 모서리 경로의 꼭짓점 (10,10) — 699차부터 폴리선 꼭짓점과 같은 메뉴', () => {
    const { h, hd } = scene('edgeArc');
    expect(ring(hatchOf(h.doc, hd))).toBe('0,0 arc 10,10 0,10');
    expect(menu(h, hd, 'p0.2')?.map((x) => x.label) ?? null).toEqual(['신축', '정점 추가', '정점 제거']);
  });

  it('연관 해치 — 중심 그립 하나뿐, 메뉴 없음', () => {
    const { h, hd } = scene('poly', { associative: true });
    expect(gripPoints(hatchOf(h.doc, hd), h.doc).map((g) => g.id)).toEqual(['center']);
    expect(menu(h, hd, 'center')).toBeNull();
  });

  it('잠긴 도면층의 해치 — 메뉴 없음', () => {
    const { h, hd } = scene('poly', { locked: true });
    expect(menu(h, hd, 'p0.1')).toBeNull();
  });
});
