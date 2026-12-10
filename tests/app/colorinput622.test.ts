/**
 * 622차: 명령행 트루컬러(빨강,초록,파랑) 입력 — 친 「255,0,0」이 점으로 읽히는 색 물음(621차 다음 후보 ②·542차가 본 CHPROP 줄).
 * - 541차는 COLOR 트루컬러(T) 뒤 물음만 글 입력(rawText)으로 고쳤다. 같은 R,G,B 물음이 다른 명령에 남았다(진짜 App 입력 길로 셈):
 *   CHPROP·CHANGE 특성(P) 색(트루컬러(T)·색상표(CO) 키워드 없음 — 친 R,G,B는 점으로 읽혀 기본값 BYLAYER로 덮음),
 *   -LAYER 색 T·-HATCH 색 T(askColor)(점 → 「255,0」 → 오류 글), -LAYERSTATE 편집 색 T(점이면 말없이 같은 물음).
 * - 근거: Autodesk CHPROP·-COLOR·-LAYER 도움말의 색 「Truecolor」 → 「Red, Green, Blue:」(0~255 정수 셋을 쉼표로).
 *   CHPROP 색 물음의 오류 글(「… 또는 빨강,초록,파랑 값을 입력하십시오」)과 parseColorInput(「r,g,b」)은 그 물음에 친 R,G,B를 받는 꼴이다.
 * - 대조: COLOR T(541차 — 전에도 통과). 가드: 도면층 상태의 `rgb: l.color.rgb ?? 0`(render/styles.ts layerStates·app/edits.ts) —
 *   ACI만 있는 도면층의 그리기 색은 그 ACI 색(resolveStyles가 hasRgb를 먼저 봄 — 검정 0 아님).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Entity, MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerPropCommands } from '../../src/app/propcmds';
import { registerDashLayerCommand } from '../../src/app/layercmd';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerLayerStateCommands } from '../../src/app/layerstate';
import { findLayerState } from '../../src/edit/layerstate/store';
import { type LayerState, type ResolveOptions, type StyleSpec, StyleTable, hiddenStyleSpec, layerStates, resolveStyles } from '../../src/render/styles';
import { line } from '../edit/make';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => vi.unstubAllGlobals());

function setup(addLayer = false): { h: RealApp; ln: Entity } {
  const ln = { ...line(0, 0, 10, 0), color: { aci: 3 } } as Entity;
  const h = makeApp((doc) => {
    doc.blocks.get(MODEL_SPACE)!.entities.push(ln);
    doc.entityIndex.set(ln.handle, ln);
    if (addLayer) {
      const z = doc.layers.get(tableKey('0'))!;
      doc.layers.set(tableKey('R'), { ...structuredClone(z), name: 'R', handle: 'FF0', color: { aci: 1 } });
    }
  });
  registerPropCommands(h.app);
  registerDashLayerCommand(h.app);
  registerDashHatchCommands(h.app);
  registerLayerStateCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return { h, ln };
}

async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}

const colorOf = (h: RealApp, handle: string) => h.doc.entityIndex.get(handle)!.color;
const RED = 0xff0000;

describe('CHPROP·CHANGE 특성(P) 색 — 트루컬러(T)와 친 빨강,초록,파랑', () => {
  it('CHPROP 색 → T → 「255,0,0」 = 트루컬러 빨강(색 번호 칸은 가장 가까운 1)', async () => {
    const { h, ln } = setup();
    h.app.setSelection([ln.handle]);
    await feed(h, 'CHPROP', ['C', 'T', '255,0,0', '']);
    expect(colorOf(h, ln.handle)).toEqual({ aci: 1, rgb: RED });
  });

  it('CHPROP 색에 바로 친 「255,0,0」 = 트루컬러 빨강(기본값 BYLAYER로 덮지 않음)', async () => {
    const { h, ln } = setup();
    h.app.setSelection([ln.handle]);
    await feed(h, 'CHPROP', ['C', '255,0,0', '']);
    expect(colorOf(h, ln.handle)).toEqual({ aci: 1, rgb: RED });
  });

  it('CHANGE 특성(P) 색 → T → 「0,0,255」 = 트루컬러 파랑', async () => {
    const { h, ln } = setup();
    h.app.setSelection([ln.handle]);
    await feed(h, 'CHANGE', ['P', 'C', 'T', '0,0,255', '']);
    expect(colorOf(h, ln.handle)).toEqual({ aci: 5, rgb: 0x0000ff });
  });

  it('가드 — CHPROP 색 번호 「2」·Enter(기본값 BYLAYER)는 전처럼', async () => {
    const { h, ln } = setup();
    h.app.setSelection([ln.handle]);
    await feed(h, 'CHPROP', ['C', '2', '']);
    expect(colorOf(h, ln.handle)).toEqual({ aci: 2 });
    h.app.setSelection([ln.handle]);
    await feed(h, 'CHPROP', ['C', '', '']);
    expect(colorOf(h, ln.handle)).toEqual({ aci: 256 });
  });
});

describe('트루컬러(T) 뒤 「빨강, 초록, 파랑」 물음 — -LAYER·-HATCH·-LAYERSTATE', () => {
  it('-LAYER 색 → T → 「255,0,0」 → 도면층 0 = 트루컬러 빨강', async () => {
    const { h } = setup();
    await feed(h, '-LAYER', ['C', 'T', '255,0,0', '0', '']);
    expect(h.doc.layers.get(tableKey('0'))!.color.rgb).toBe(RED);
  });

  it('-HATCH 색상(CO) → T → 「255,0,0」 = 해치 색(다시 물으면 기본값 <255,0,0>, 오류 글 없음)', async () => {
    const { h } = setup();
    // 색 다음 물음은 해치 배경색(Enter = 없음), 그 뒤 옵션 물음에서 색상(CO)을 다시 고르면 기본값에 고른 색이 보인다
    await feed(h, '-HATCH', ['CO', 'T', '255,0,0', '', 'CO']);
    expect(h.out().filter((s) => s.includes('0~255 사이 값 세 개'))).toEqual([]);
    expect(h.cmd.prompt).toContain('<255,0,0>');
  });

  it('-LAYERSTATE 편집 색 → T → 「255,0,0」 → 상태 안 도면층 0 = 트루컬러 빨강', async () => {
    const { h } = setup();
    await feed(h, '-LAYERSTATE', ['S', 'E1', '', '']);
    await feed(h, '-LAYERSTATE', ['E', 'E1', 'C', 'T', '255,0,0', '0', '', '']);
    const s = findLayerState(h.doc, 'E1')!.state;
    expect(s.layers.find((l) => l.name === '0')!.color.rgb).toBe(RED);
  });

  it('가드 — -LAYER·-LAYERSTATE 편집 색 번호 「3」은 전처럼(틀 확인)', async () => {
    const { h } = setup();
    await feed(h, '-LAYER', ['C', '3', '0', '']);
    expect(h.doc.layers.get(tableKey('0'))!.color).toEqual({ aci: 3 });
    await feed(h, '-LAYERSTATE', ['S', 'E1', '', '']);
    await feed(h, '-LAYERSTATE', ['E', 'E1', 'C', '2', '0', '', '']);
    expect(findLayerState(h.doc, 'E1')!.state.layers.find((l) => l.name === '0')!.color).toEqual({ aci: 2 });
  });

  it('대조 — COLOR → T → 「255,0,0」 = $CECOLOR 1(541·542차 — 전에도 같음)', async () => {
    const { h } = setup();
    await feed(h, 'COLOR', ['T', '255,0,0']);
    expect(h.doc.header.get('$CECOLOR')).toBe(1);
  });
});

/** 스타일 하나의 그리기 색(resolveStyles 출력 앞 세 칸) */
function drawn(states: readonly LayerState[], spec: Partial<StyleSpec>): number[] {
  const t = new StyleTable();
  const i = t.intern({ ...hiddenStyleSpec(), flags: 0, ...spec });
  return Array.from(resolveStyles(t, states, { darkBackground: true, backgroundRgb: 0 } as ResolveOptions).subarray(i * 8, i * 8 + 3));
}

describe('가드 — 도면층 상태 `rgb ?? 0`(ACI만 있는 도면층)의 그리기 색', () => {
  it('render/styles.ts layerStates: ACI 1 도면층 = ACI 1 색, 검정 아님', () => {
    const { h } = setup(true);
    const { states, indexOf } = layerStates(h.doc);
    const i = indexOf.get(tableKey('R'))!;
    expect(states[i]).toMatchObject({ rgb: 0, aci: 1, hasRgb: false });
    const byLayer = drawn(states, { colorKind: 2, color: i, layer: i });
    expect(byLayer).toEqual(drawn(states, { colorKind: 1, color: 1, layer: i }));
    expect(byLayer).not.toEqual(drawn(states, { colorKind: 0, color: 0, layer: i }));
  });

  it('app/edits.ts 도면층 상태: 진짜 -LAYER 색 1 뒤 도면층 0 = ACI 1 색, 검정 아님', async () => {
    const { h } = setup();
    await feed(h, '-LAYER', ['C', '1', '0', '']);
    // 틀 확인: 같은 -LAYER 색 물음에 번호는 전에도 받는다(R,G,B 꼴만 갈림)
    expect(h.doc.layers.get(tableKey('0'))!.color).toEqual({ aci: 1 });
    // 화면 상태 맞추기(edits.ts syncLayers — 이 틀에서는 확정 뒤에도 st.layers가 비어 있어 그 함수를 바로 부름)
    h.app.edits.syncLayers(h.st);
    const ls = [...(h.st.layers as Map<string, LayerState>).values()];
    const k = ls.findIndex((l) => l.name === '0');
    expect(ls[k]).toMatchObject({ rgb: 0, aci: 1, hasRgb: false });
    const byLayer = drawn(ls, { colorKind: 2, color: k, layer: k });
    expect(byLayer).toEqual(drawn(ls, { colorKind: 1, color: 1, layer: k }));
    expect(byLayer).not.toEqual(drawn(ls, { colorKind: 0, color: 0, layer: k }));
  });
});
