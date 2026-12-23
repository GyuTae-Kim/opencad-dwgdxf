// @vitest-environment jsdom
/**
 * 775차: 면적의 구석점에서 호 · 길이 · 되돌리기, 부피, 기운 평면의 질량 특성.
 * 답은 손으로 셈한 닫힌 식이다. 앱은 화면 · 엔진만 가짜(tests/polish/fakes)이고 장면과 고르기는 진짜다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { volumeResult } from '../../src/app/measure-result';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { tiltedMass } from '../../src/edit/geom/tiltmass';
import { type Mat, identity, multiply } from '../../src/geom/matrix';
import { packPoly } from '../../src/core/polyverts';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { P, circle, ellipse, line, lw } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const PI = Math.PI;
type Step = string | [number, number];
const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, gl: { getParameter: () => 4096 } } as never;
let serial = 0xb000;
const own = (type: string) => ({ ...entityDefaults(), type, handle: (serial++).toString(16).toUpperCase() });
/** make.ts의 핸들은 새 도면의 핸들과 겹칠 수 있다 */
const mine = (e: Entity): Entity => ({ ...e, handle: (serial++).toString(16).toUpperCase() });
const put = (d: CadDocument, space: string, ...ents: Entity[]) => {
  for (const e of ents) {
    d.blocks.get(space)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
};

function setup(prep: (d: CadDocument) => void): RealApp {
  const h = makeApp((d) => {
    d.header.set('$LUPREC', 6 as never);
    prep(d);
  });
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  h.view.pixelSize = () => 0.02;
  registerCommands(h.app);
  Object.assign(h.app, { osnapOn: false, polarOn: false, otrackOn: false, dynOn: false });
  h.app.edits.syncLayers(h.st);
  for (const sp of [MODEL_SPACE, PAPER_SPACE]) {
    const s = buildSpace(h.doc, sp, { text });
    h.st.addScene(renderer, { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 } as never, sp);
  }
  return h;
}

/** 명령을 입력(글이나 누를 자리)으로 돌리고 나온 결과 줄을 준다 */
async function run(h: RealApp, name: string, ...steps: Step[]): Promise<string[]> {
  const from = h.out().length;
  void h.app.run(name);
  await settle();
  for (const x of steps) {
    if (typeof x === 'string') h.app.submitInput(x);
    else {
      const ev = { pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 } as PointerEvent;
      const p = { x: x[0], y: x[1] };
      h.view.events.move!(p, p, ev);
      h.view.events.click!(p, p, ev);
    }
    await settle();
  }
  if (h.app.busyCommand) h.app.cancel();
  await settle();
  return h.out().slice(from).filter((t) => !/^명령:|^\*|지정(?!하십시오)|선택:/.test(t));
}
const numbers = (t: string) => (t.replace(/[²³a-zA-Z]/g, ' ').match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
/** 소수 여섯 자리까지 맞지 않는 줄만 */
const wrong = (rows: [string, number[], number[]][]) =>
  rows.filter(([, got, want]) => got.length !== want.length || got.some((v, i) => !(Math.abs(v - want[i]!) <= 1e-6 + 1e-12 * Math.abs(want[i]!)))).map(([k, got, want]) => `${k}: ${got} ≠ ${want}`);

afterEach(() => document.body.replaceChildren());

const R3 = 1 / Math.sqrt(3);
/** 평면의 두 축과 원점에서 z가 법선인 변환 */
const frame = (x: number[], y: number[], z: number[], o: number[]): Mat => new Float64Array([0, 1, 2].flatMap((i) => [x[i]!, y[i]!, z[i]!, o[i]!]));

describe('면적의 구석점 뒤', () => {
  it('호와 길이로 두르고 되돌리며, 합계는 넓이가 생긴 뒤부터 받는다', async () => {
    const h = setup(() => {});
    const TABLE: [string, Step[], [number, number]][] = [
      ['합계(T)', [[0, 0], [40, 0], [40, 30], [0, 30], 'T'], [1200, 140]],
      ['되돌리기', [[0, 0], [40, 0], [99, 99], 'U', [40, 30], [0, 30], ''], [1200, 140]],
      ['길이: 앞 변과 같은 쪽', [[0, 0], [30, 0], 'L', '10', [40, 30], [0, 30], ''], [1200, 140]],
      // 두 점 사이의 반원과 지름
      ['호의 두 번째 점', [[0, 0], 'A', 'S', [10, 10], [20, 0], ''], [50 * PI, 10 * PI + 20]],
      ['접하는 호 뒤의 선', [[0, 0], [20, 0], 'A', [20, 10], 'L', [0, 10], 'T'], [200 + 12.5 * PI, 50 + 5 * PI]],
      ['호로 닫기', [[0, 0], [20, 0], 'A', [20, 10], 'L', [0, 10], 'A', 'CL'], [200 + 25 * PI, 40 + 10 * PI]],
      ['호의 중심과 각도', [[10, 0], 'A', 'CE', [0, 0], 'A', '90', 'L', [0, 0], ''], [25 * PI, 5 * PI + 20]],
      ['호를 되돌림', [[0, 0], [40, 0], 'A', [40, 30], 'U', 'L', [40, 30], [0, 30], ''], [1200, 140]],
      ['측량 좌표', [[4123456, 412345], [4123476, 412345], 'A', [4123476, 412355], 'L', [4123456, 412355], ''], [200 + 12.5 * PI, 50 + 5 * PI]],
    ];
    const rows: [string, number[], number[]][] = [];
    for (const [k, steps, want] of TABLE) rows.push([k, numbers((await run(h, 'AREA', ...steps)).at(-1) ?? ''), want]);
    expect(wrong(rows)).toEqual([]);
    // 넓이가 없으면 재지 않는다: 한 점 · 두 점 · 되돌려 두 점이 남은 것
    const few: string[][] = [];
    for (const steps of [[[0, 0], ''], [[0, 0], [9, 0], ''], [[0, 0], [9, 0], [9, 9], 'U', '']] as Step[][]) few.push(await run(h, 'AREA', ...steps));
    expect(few).toEqual(Array(3).fill(['점이 3개 이상 필요합니다.']));
  });

  it('면적 추가와 빼기에서도 호를 받고, 도면에는 두른 모양을 채워 보인다', async () => {
    const h = setup(() => {});
    const out = await run(h, 'AREA', 'A', [0, 0], [40, 0], [40, 30], [0, 30], '', 'S', [10, 10], 'A', 'S', [15, 15], [20, 10], '', 'X');
    expect(wrong([['합계', out.filter((t) => t.startsWith('총 면적')).flatMap(numbers), [1200, 1200 - 12.5 * PI, 1200 - 12.5 * PI]]])).toEqual([]);
    void h.app.run('AREA');
    await settle();
    for (const t of ['0,0', '40,0', 'A']) {
      h.app.submitInput(t);
      await settle();
    }
    const q = { x: 40, y: 30 };
    h.view.events.move!(q, q, { pointerType: 'mouse' } as PointerEvent);
    const shown = h.view.overlay.rubber as { pts: number[]; closed?: boolean; fill?: boolean }[];
    // 접하는 반원(지름 30)의 가장 먼 점은 x = 55
    expect([shown[0]?.closed, shown[0]?.fill, Math.round(Math.max(...(shown[0]?.pts ?? []).filter((_, k) => k % 2 === 0)))]).toEqual([true, true, 55]);
    h.app.cancel();
    await settle();
  });
});

describe('MEASUREGEOM 부피', () => {
  const model = (d: CadDocument) => {
    put(d, MODEL_SPACE, mine(circle(0, 0, 10)), mine(lw([[100, 0], [140, 0], [140, 30], [100, 30]], true)), mine(circle(250, 0, 10, P(0.6, 0, 0.8))));
    d.blocks.set(tableKey('B'), { name: 'B', handle: 'BB', recordHandle: 'BR', basePoint: P(0, 0), flags: 0, entities: [mine(circle(0, 0, 10))] });
    put(d, MODEL_SPACE, { ...own('INSERT'), block: 'B', insert: P(400, 0), scale: P(3, 3, 3), rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as unknown as Entity, { ...own('3DSOLID'), wires: [[P(500, 0), P(520, 0)]] } as unknown as Entity, mine(line(600, 0, 620, 0)));
    const vp = (id: number, scale: number): ViewportEntity => ({ ...newViewport([0, 0, 400, 300], { handle: `F${id}`, id, scale, bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 } }), twistAngle: 0 });
    put(d, PAPER_SPACE, vp(1, 1 / 50), vp(2, 1 / 50));
  };

  it('객체와 구석점의 넓이에 높이를 곱하고, 추가와 빼기로 합계를 낸다', async () => {
    const h = setup(model);
    const TABLE: [string, Step[], number][] = [
      ['원', ['O', [10, 0], '5'], 500 * PI],
      ['아래로 내린 높이도 같은 부피', ['O', [10, 0], '-5'], 500 * PI],
      ['누른 자리에서 잰 높이', ['O', [10, 0], [10, 7]], 700 * PI],
      ['0은 다시 묻는다', ['O', [10, 0], '0', '', '5'], 500 * PI],
      ['구석점', [[0, 0], [40, 0], [40, 30], [0, 30], '', '2.5'], 3000],
      ['호로 두른 밑면', [[0, 0], 'A', 'S', [10, 10], [20, 0], '', '2'], 100 * PI],
      ['3배로 놓은 블록 안', ['O', [430, 0], '2'], 1800 * PI],
    ];
    const rows: [string, number[], number[]][] = [];
    for (const [k, steps, want] of TABLE) rows.push([k, numbers((await run(h, 'MEASUREGEOM', 'V', ...steps)).filter((t) => t.startsWith('부피 =')).at(-1) ?? ''), [want]]);
    const sum = await run(h, 'MEASUREVOLUME', 'A', 'O', [10, 0], '5', [100, 15], '2', '', 'S', 'O', [10, 0], '1', '', 'X');
    rows.push(['합계', sum.filter((t) => t.startsWith('총 부피')).flatMap(numbers), [500 * PI, 500 * PI + 2400, 400 * PI + 2400, 400 * PI + 2400]]);
    // 기운 원은 제 넓이로: 가운데는 돌출 평면의 (250, 0), 평면도에서는 가로로 0.8배
    const lean = h.doc.blocks.get(MODEL_SPACE)!.entities[2]!;
    const m = tiltedMass([lean], identity())!.mass!;
    rows.push(['기운 원', numbers((await run(h, 'MEASUREGEOM', 'V', 'O', [m.box[0]![0], m.centroid.y], '3')).at(-1)!), [300 * PI]]);
    expect(wrong(rows)).toEqual([]);
  });

  it('배치에서 뷰포트로 본 객체는 모형의 넓이와 높이이고, 잴 수 없는 것은 까닭을 말한다', async () => {
    const h = setup(model);
    expect([(await run(h, 'MEASUREGEOM', 'V', 'O', [510, 0])).slice(0, 1), (await run(h, 'MEASUREGEOM', 'V', 'O', [610, 0])).slice(0, 1)]).toEqual([
      ['3D 솔리드의 부피는 이 웹 버전에서 잴 수 없습니다. 밑면이 되는 2D 객체를 고르고 높이를 지정하십시오.'],
      ['면적을 잴 수 없는 객체입니다.'],
    ]);
    h.st.space = PAPER_SPACE;
    h.view.pixelSize = () => 0.001;
    const at: [number, number] = [200 + 140 / 50, 150 + 15 / 50];
    const rows: [string, number[], number[]][] = [
      ['친 높이는 모형의 단위', numbers((await run(h, 'MEASUREGEOM', 'V', 'O', at, '2')).at(-1)!), [2400]],
      ['종이에서 누른 높이는 축척만큼', numbers((await run(h, 'MEASUREGEOM', 'V', 'O', at, [at[0], at[1] + 1])).at(-1)!), [60000]],
    ];
    expect(wrong(rows)).toEqual([]);
  });

  it('결과 카드는 세제곱 단위이고, 합계에는 방금 잰 부피가 붙는다', () => {
    const f = { length: String, angle: String, area: String, unit: ' mm' };
    expect([volumeResult(f, 5), volumeResult({ ...f, unit: '', areaUnit: ' in²' }, 7, 2), volumeResult({ ...f, unit: '' }, 9, null)]).toEqual([
      { kind: 'volume', label: '부피', value: '5 mm³', details: [] },
      { kind: 'volume', label: '총 부피', value: '7 in³', details: [{ k: '부피', v: '2 in³' }] },
      { kind: 'volume', label: '총 부피', value: '9', details: [] },
    ]);
  });
});

describe('기운 평면의 질량 특성', () => {
  const N = P(0.6, 0, 0.8);
  /** 법선 n인 평면의 반지름 r인 원: 상자의 반폭은 r·√(1 − n²) */
  it('면적 · 둘레 · 3D 상자 · 3D 도심이 손셈과 같다', () => {
    const poly3 = (pts: [number, number, number][]) => ({ ...own('POLYLINE'), kind: '3d', flags: 9, elevation: 0, ...packPoly(pts.map((v) => ({ location: P(...v), bulge: 0, startWidth: 0, endWidth: 0, flags: 32 })) as never) }) as unknown as Entity;
    /** 평면 틀 안의 네모 20에서 가운데 10을 뺀 영역 */
    const holed = (m: Mat) => {
      const at = (x: number, y: number) => P(m[0]! * x + m[1]! * y + m[3]!, m[4]! * x + m[5]! * y + m[7]!, m[8]! * x + m[9]! * y + m[11]!);
      const ring = (a: number, s: number) => [at(a, a), at(a + s, a), at(a + s, a + s), at(a, a + s)].map((p, i, l) => [p, l[(i + 1) % 4]!]);
      return { ...own('REGION'), wires: [...ring(0, 20), ...ring(5, 10)] } as unknown as Entity;
    };
    // 법선 (0.6, 0, 0.8)의 OCS: X축 = Z × N = (0, 1, 0), Y축 = N × X = (−0.8, 0, 0.6)
    const disc = [100 * PI, 20 * PI, -8, 8, -10, 10, -6, 6, 0, 0, 0];
    const far = [4123456.75, 412345.5];
    const cube = frame([Math.SQRT1_2, -Math.SQRT1_2, 0], [Math.SQRT1_2 * R3, Math.SQRT1_2 * R3, -2 * Math.SQRT1_2 * R3], [R3, R3, R3], [0, 0, 0]);
    const diamond = holed(cube);
    // 90° 돌리고 (5, 7)로 옮긴 UCS: x' = y − 7, y' = −(x − 5)
    const ucs: Mat = new Float64Array([0, 1, 0, -7, -1, 0, 0, 5, 0, 0, 1, 0]);
    const TABLE: [string, Entity, Mat, number[]][] = [
      ['원', circle(0, 0, 10, N), identity(), disc],
      ['가운데가 (30, 40)인 원', circle(30, 40, 10, N), identity(), [100 * PI, 20 * PI, -40, -24, 20, 40, 18, 30, -32, 30, 24]],
      ['서 있는 원: X의 폭이 없다', circle(0, 0, 10, P(1, 0, 0)), identity(), [100 * PI, 20 * PI, 0, 0, -10, 10, -10, 10, 0, 0, 0]],
      ['3D 폴리선', poly3([[0, 0, 0], [30, 0, 0], [30, 30, 40], [0, 30, 40]]), identity(), [1500, 160, 0, 30, 0, 30, 0, 40, 15, 15, 20]],
      ['측량 좌표의 3D 폴리선', poly3([[far[0]!, far[1]!, 0], [far[0]! + 30, far[1]!, 0], [far[0]! + 30, far[1]! + 30, 40], [far[0]!, far[1]! + 30, 40]]), identity(), [1500, 160, far[0]!, far[0]! + 30, far[1]!, far[1]! + 30, 0, 40, far[0]! + 15, far[1]! + 15, 20]],
      ['타원: 긴 축은 Y, 짧은 축은 기운 쪽', { ...ellipse(1, 2, 0, 10, 0.5), extrusion: N } as Entity, identity(), [50 * PI, 48.442241102738385, 1 - 4, 1 + 4, -8, 12, -3, 3, 1, 2, 0]],
      ['돌리고 옮긴 UCS의 원', circle(0, 0, 10, N), ucs, [100 * PI, 20 * PI, -17, 3, -3, 13, -6, 6, -7, 5, 0]],
    ];
    const flat = (e: Entity, m: Mat) => { const t = tiltedMass([e], m)?.mass; return t ? [t.area, t.perimeter, ...t.box.flat(), t.centroid.x, t.centroid.y, t.centroid.z] : []; };
    const rows = TABLE.map(([k, e, m, want]): [string, number[], number[]] => [k, flat(e, m), want]);
    // 구멍 난 영역: 넓이 300, 둘레 120, 도심은 네모의 가운데
    const got = flat(diamond, identity());
    const mid = [0, 4, 8].map((i) => 10 * (cube[i]! + cube[i + 1]!));
    rows.push(['구멍 난 영역', [...got.slice(0, 2), ...got.slice(8)], [300, 120, ...mid]]);
    expect(wrong(rows)).toEqual([]);
  });

  it('첫 번째로 잴 수 있는 객체의 평면에 있는 것만 함께 재고, XY와 나란하면 맡지 않는다', () => {
    const tilt = (x: number, y: number, z = 0) => ({ ...circle(x, y, 10, N), center: P(x, y, z) }) as Entity;
    const solo = tiltedMass([tilt(0, 0), tilt(100, 0), tilt(50, 0, 3), circle(0, 0, 10), circle(5, 5, 9, P(-0.6, 0, -0.8)), line(0, 0, 5, 5), null], identity())!;
    // 법선이 거꾸로인 원은 같은 평면이다
    expect([solo.apart, solo.unfit, Math.round(solo.mass!.area * 1e6)]).toEqual([2, 2, Math.round((200 + 81) * PI * 1e6)]);
    expect([tiltedMass([circle(0, 0, 10), tilt(0, 0)], identity()), tiltedMass([circle(0, 0, 10, P(0, 0, -1))], identity()), tiltedMass([line(0, 0, 9, 9)], identity()), tiltedMass([], multiply(identity(), identity()))]).toEqual([null, null, null, null]);
  });

  it('MASSPROP은 Z까지 말하고 관성 모멘트는 내지 않는 까닭을 말한다', async () => {
    const h = setup((d) => put(d, MODEL_SPACE, mine(circle(0, 0, 10, N)), mine(circle(100, 0, 10))));
    h.app.setSelection(h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle), 'replace');
    const out = await run(h, 'MASSPROP');
    expect([out[0], out.at(-1), out.some((t) => /관성 모멘트:|회전 반경:|주 모멘트/.test(t))]).toEqual(['처음 고른 객체와 한 평면에 있지 않은 1개는 뺐습니다.', 'XY 평면에 놓이지 않은 객체라 관성 모멘트와 회전 반경은 내지 않습니다.', false]);
    expect(wrong([['값', out.slice(2, -1).flatMap(numbers), [100 * PI, 20 * PI, -8, 8, -10, 10, -6, 6, 0, 0, 0]]])).toEqual([]);
  });
});
