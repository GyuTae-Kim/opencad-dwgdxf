/**
 * 753차: PDF에 적힌 좌표(mm, 용지 왼쪽 아래가 원점)를 손으로 센 값과 견준다. 표는 docs/CHANGELOG.md 753차 절.
 * 고친 것 — 비틀린 뷰포트는 비틀림 각도만큼 시계 반대 방향으로 돌고 뷰 중심도 그 회전으로 푼다(전에는 반대), 「범위」 플롯은 가장자리 선의 두께를
 * 자르지 않는다(전에는 반만 남고, 가로선 하나뿐이면 자르기 높이가 0이라 아무것도 나오지 않았다). 나머지는 전부터 맞던 값이다.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { DocState } from '../../src/app/docstate';
import { EditSession } from '../../src/edit/session';
import { PT_PER_MM, pdfContent } from '../../src/app/export';
import { type PlotSettings, plotPages } from '../../src/app/plot';
import { viewportClipOps } from '../../src/app/vpclip';
import { affRotate } from '../../src/edit/geom/math';
import { transformEntity } from '../../src/edit/geom/transform';

const fakeRenderer = { upload: () => ({}), dispose: () => {} } as never;
let seq = 0x4000;
const H = () => (seq++).toString(16).toUpperCase();
const ent = (e: Record<string, unknown>): Entity => ({ ...entityDefaults(), handle: H(), ...e }) as unknown as Entity;
const P = (x: number, y: number) => ({ x, y, z: 0 });
const line = (x0: number, y0: number, x1: number, y1: number, o: Record<string, unknown> = {}) => ent({ type: 'LINE', start: P(x0, y0), end: P(x1, y1), ...o });
const vport = (o: Record<string, unknown> = {}) => ent({ type: 'VIEWPORT', layer: 'VP', paperSpace: true, center: P(200, 150), width: 200, height: 100, status: 2, id: 2, viewCenter: { x: 1000, y: 500 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 1, y: 1 }, gridSpacing: { x: 1, y: 1 }, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: P(0, 0), lensLength: 50, frontClip: 0, backClip: 0, viewHeight: 5000, snapAngle: 0, twistAngle: 0, circleSides: 100, flags: 32864, frozenLayers: [], renderMode: 0, ucsPerViewport: false, ...o });
const base: PlotSettings = { what: 'layout', paper: 'A3', landscape: true, scale: '1:1', plotStyle: 'color', lineweights: true, format: 'pdf', margin: 5, centered: true, offset: { x: 0, y: 0 }, paperUnits: 'mm' };
const A30 = Math.PI / 6;

/** PDF 내용의 선(mm)과 자르기 사각형 [왼쪽, 아래, 폭, 높이] */
async function plot(model: Entity[], paper: Entity[], s: Partial<PlotSettings> = {}, tweak: (d: CadDocument) => void = () => {}, edit: (st: DocState) => void = () => {}) {
  const doc = createNewDocument('metric');
  const lay = doc.layouts.find((l) => l.blockName.toUpperCase() === PAPER_SPACE)!;
  Object.assign(lay.plot, { paperName: 'ISO_full_bleed_A3_(420.00_x_297.00_MM)', paperWidth: 420, paperHeight: 297, rotation: 0, paperUnits: 1, margins: [0, 0, 0, 0], scaleNumerator: 1, scaleDenominator: 1, plotType: 5 });
  lay.limitsMin = { x: 0, y: 0 };
  lay.limitsMax = { x: 420, y: 297 };
  for (const n of ['A', 'VP']) doc.layers.set(n, { ...doc.layers.get('0')!, name: n, handle: H() });
  // 뷰포트 틀은 플롯하지 않는 도면층에
  doc.layers.get('VP')!.plot = false;
  tweak(doc);
  doc.blocks.get(MODEL_SPACE)!.entities.push(...model);
  doc.blocks.get(PAPER_SPACE)!.entities = [vport({ id: 1, center: P(210, 148.5), width: 420, height: 297, viewCenter: { x: 210, y: 148.5 }, viewHeight: 297 }), ...paper];
  const st = new DocState(1, doc, 't.dwg', 0, 0);
  st.session = new EditSession(doc, () => {});
  edit(st);
  for (const space of [MODEL_SPACE, PAPER_SPACE]) {
    const b = buildSpace(doc, space, { text: new TextEngine(null) });
    st.addScene(fakeRenderer, { list: b.list, styles: b.styles.specs, layers: b.layers, layerIndex: [...b.layerIndex], warnings: b.warnings, ms: 0 }, space);
  }
  const set = { ...base, ...s };
  if (set.what === 'layout') st.space = PAPER_SPACE;
  const app = { edits: { flush: async () => {} }, ensureScene: async () => {}, engine: {}, docs: [st], view: { renderer: fakeRenderer, requestRender() {}, visibleWorld: () => [0, 0, 100, 50] } } as never;
  const [page] = await plotPages(app, st, set, PT_PER_MM);
  const mm = (v: string) => Math.round((Number(v) / PT_PER_MM) * 100) / 100 + 0;
  const lines: number[][] = [];
  const width: number[] = [];
  const clips: number[][] = [];
  /** 다각형 자르기의 꼭짓점 */
  const poly: number[][][] = [];
  let path: number[][] = [];
  let w = 0;
  for (const l of pdfContent(page!).split('\n')) {
    const pen = /^[\d. ]+ RG ([\d.]+) w$/.exec(l);
    const seg = /^(\S+) (\S+) m (\S+) (\S+) l$/.exec(l);
    const clip = /^(\S+) (\S+) (\S+) (\S+) re W n$/.exec(l);
    const node = /^(\S+) (\S+) ([ml])$/.exec(l);
    if (node?.[3] === 'm') path = [];
    if (node) path.push([mm(node[1]!), mm(node[2]!)]);
    if (l === 'h W n') poly.push(path);
    if (pen) w = mm(pen[1]!);
    else if (seg) {
      lines.push(seg.slice(1).map(mm));
      width.push(w);
    } else if (clip) clips.push(clip.slice(1).map(mm));
  }
  return { size: [mm(String(page!.width)), mm(String(page!.height))], lines, width, clips, poly };
}
const near = (got: number[], want: number[], d = 0.011) => {
  expect(got).toHaveLength(want.length);
  got.forEach((v, i) => expect(Math.abs(v - want[i]!), `${got.join(' ')} ≠ ${want.join(' ')}`).toBeLessThan(d));
};

describe('배치 뷰포트의 값(1:50, 200 × 100 mm, 가운데 (200, 150))', () => {
  it('모형 2,000은 40 mm, 뷰 중심 (1000, 500)이 뷰포트 가운데', async () => {
    const r = await plot([line(0, 500, 2000, 500)], [vport()]);
    expect(r.size).toEqual([420, 297]);
    near(r.lines[0]!, [180, 150, 220, 150]);
    near(r.clips[0]!, [100, 100, 200, 100]);
  });

  it('비틀림 30도: 모형의 가로선이 종이에서 +30도로 서고, DCS 뷰 중심이 가리키는 모형 점이 가운데에 온다(전에는 −30도에 다른 자리)', async () => {
    const c = Math.cos(A30);
    // 모형 (1000, 500)의 DCS 좌표 = 비틀림만큼 돌린 값
    const viewCenter = { x: 1000 * c - 500 * 0.5, y: 1000 * 0.5 + 500 * c };
    const r = await plot([line(0, 500, 2000, 500)], [vport({ twistAngle: A30, viewCenter })]);
    near(r.lines[0]!, [200 - 20 * c, 140, 200 + 20 * c, 160]);
  });

  it('뷰 대상 점이 있으면 뷰 중심은 그 점에서 — 대상 (1000, 500), 중심 (0, 0), 비틀림 −90도', async () => {
    const r = await plot([line(1000, 500, 2000, 500)], [vport({ twistAngle: -Math.PI / 2, viewCenter: { x: 0, y: 0 }, viewTarget: P(1000, 500) })]);
    near(r.lines[0]!, [200, 150, 200, 130]);
  });

  it('뷰포트에서 얼린 도면층은 그 뷰포트에서만 빠진다', async () => {
    const r = await plot([line(900, 700, 1100, 700, { layer: 'A' })], [vport({ id: 2, center: P(100, 150), width: 100, frozenLayers: ['A'] }), vport({ id: 3, center: P(300, 150), width: 100 })]);
    expect(r.lines).toHaveLength(1);
    near(r.lines[0]!, [298, 154, 302, 154]);
  });
});

describe('선종류 무늬(754차): 종이의 선 100 mm, 대시 10 · 틈 5', () => {
  it.each([
    [1, 1, [[50, 60], [65, 75], [80, 90], [95, 105], [110, 120], [125, 135], [140, 150]]],
    // LTSCALE 2: 대시 20 · 틈 10, 주기 셋에 남는 10을 나눠 양 끝 대시 15
    [2, 1, [[50, 65], [75, 95], [105, 125], [135, 150]]],
    // LTSCALE 2 × 객체 0.5 = 1
    [2, 0.5, [[50, 60], [65, 75], [80, 90], [95, 105], [110, 120], [125, 135], [140, 150]]],
  ] as [number, number, number[][]][])('LTSCALE %d × 객체 축척 %d', async (lts, own, want) => {
    const el = (length: number) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } });
    const r = await plot([], [line(50, 50, 150, 50, { linetype: 'D', ltscale: own })], {}, (d) => {
      d.header.set('$LTSCALE', lts);
      d.linetypes.set('D', { name: 'D', handle: H(), flags: 0, description: '', patternLength: 15, elements: [el(10), el(-5)] });
    });
    expect(r.lines).toHaveLength(want.length);
    r.lines.forEach((l, i) => near(l, [want[i]![0]!, 50, want[i]![1]!, 50]));
  });
});

describe('플롯 영역과 자리', () => {
  it('범위 플롯은 가장자리 선의 두께를 자르지 않는다: 두께 0.7이면 자르기가 사방 0.35 mm 넓다(전에는 선 가운데서 잘림)', async () => {
    const box = [line(0, 0, 1000, 0, { lineweight: 70 }), line(0, 0, 0, 500)];
    const r = await plot(box, [], { what: 'extents', scale: 'fit', paper: 'A4', landscape: false });
    expect(r.size).toEqual([210, 297]);
    near(r.lines[0]!, [5, 98.5, 205, 98.5]);
    near(r.clips[0]!, [4.65, 98.15, 200.7, 100.7], 0.021);
    // 윈도우는 고른 사각형 그대로 자른다
    const w = await plot(box, [], { what: 'window', window: [0, 0, 1000, 500], scale: 'fit', paper: 'A4', landscape: false });
    near(w.clips[0]!, [5, 98.5, 200, 100], 0.021);
  });

  it('가로선 하나뿐인 배치의 범위 플롯: 자르기 높이가 0이 아니다(전에는 0이라 빈 쪽)', async () => {
    const r = await plot([], [line(50, 50, 150, 50)], { area: 'extents' });
    near(r.lines[0]!, [160, 148.5, 260, 148.5]);
    expect(r.clips[0]![3]).toBeGreaterThan(0.2);
  });

  it('1:2와 간격띄우기 (10, 20): 선 100은 (10, 20)에서 50 mm, 가운데면 (43.5, 30.75)에서', async () => {
    const a = await plot([], [line(0, 0, 100, 0)], { scale: '1:2', paper: 'A4', centered: false, offset: { x: 10, y: 20 } });
    near(a.lines[0]!, [10, 20, 60, 20]);
    const b = await plot([], [line(0, 0, 100, 0)], { scale: '1:2', paper: 'A4' });
    near(b.lines[0]!, [43.5, 30.75, 93.5, 30.75]);
  });

  it('선 두께: 도면층 0.5·객체 0.7, 선가중치 축척을 켜면 1:2에서 반', async () => {
    const two = () => [line(0, 1, 10, 1, { layer: 'A' }), line(0, 2, 10, 2, { lineweight: 70 })];
    const heavy = (d: CadDocument) => {
      d.layers.get('A')!.lineweight = 50;
    };
    expect((await plot([], two(), {}, heavy)).width).toEqual([0.5, 0.7]);
    expect((await plot([], two(), { scale: '1:2', paper: 'A4', scaleLineweights: true }, heavy)).width).toEqual([0.25, 0.35]);
  });
});

describe('비스듬히 돌린 뷰포트(755차)', () => {
  it('ROTATE 30도로 돌린 200 × 100은 돌아간 네모에서 잘린다', async () => {
    const vp = vport();
    const turn = (st: DocState) => {
      const after = transformEntity(vp, affRotate(A30, { x: 200, y: 150 }), st.doc).replace![0]!;
      st.session.commit(viewportClipOps(st, { label: 'ROTATE', ops: [{ kind: 'modify', block: PAPER_SPACE, before: vp, after }] }));
    };
    // 가운데를 지나는 모형의 긴 가로선: 틀의 긴 쪽 반 100 mm를 30도로
    const r = await plot([line(-20000, 500, 20000, 500)], [vp], {}, undefined, turn);
    near(r.lines[0]!, [200 - 420 * Math.cos(A30), 150 - 210, 200 + 380 * Math.cos(A30), 150 + 190]);
    const want = [[-100, -50], [100, -50], [100, 50], [-100, 50]].map(([x, y]) => [200 + x! * Math.cos(A30) - y! * Math.sin(A30), 150 + x! * Math.sin(A30) + y! * Math.cos(A30)]);
    expect(want[0]!.map((v) => Math.round(v * 10) / 10)).toEqual([138.4, 56.7]);
    expect(r.poly).toHaveLength(1);
    want.forEach((q, i) => near(r.poly[0]![i]!, q));
  });
});
