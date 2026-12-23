// @vitest-environment jsdom
/**
 * 766차: 앱에서 이미지 파일을 이은 뒤 고르기와 스냅이 화면을 따라가는지(잇기 · IMAGEFRAME · 되돌리기 · 다시 실행 · 옮기기), 그리고 다중 삽입의 둘째 칸부터가
 * 명령 중의 커서와 배치의 뷰포트에서도 잡히는지. 장면은 진짜 빌더로 짓는다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommandContext, PointResult } from '../../src/app/app';
import { linkImageFiles } from '../../src/app/refs';
import { viewportXf } from '../../src/app/scene';
import { findSnaps } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import { viewportSnaps } from '../../src/app/vpsnap';
import type { CadDocument, Entity, ImageEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { frameSettingOps } from '../../src/edit/framevars';
import { modifyOp } from '../../src/edit/session';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, setImage() {}, hideEntities() {}, gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 } } as never;
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** 워커가 하는 다시 그리기 */
function redraw(h: RealApp): void {
  const s = buildSpace(h.doc, MODEL_SPACE, { text, images: h.app.imageKeys, pdfPages: h.app.pdfPages });
  h.app.edits.syncLayers(h.st);
  h.st.addScene(renderer, { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 } as never, MODEL_SPACE);
  h.app.resetPicker(h.st, MODEL_SPACE);
}
function setup(...ents: Entity[]): RealApp {
  const h = makeApp((d: CadDocument) => {
    d.objects.set('I766', { type: 'IMAGEDEF', handle: 'I766', fileName: 'C:\\pics\\Photo.png' } as never);
    d.blocks.set('B', { name: 'B', handle: 'B1', recordHandle: 'B2', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [{ ...entityDefaults(), type: 'LINE', handle: 'B3', start: { x: 0, y: 0, z: 0 }, end: { x: 20, y: 0, z: 0 } }] } as never);
    for (const e of ents) {
      d.blocks.get(MODEL_SPACE)!.entities.push(e);
      d.entityIndex.set(e.handle, e);
    }
  });
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  Object.assign(h.app.engine, { images: () => {} });
  h.app.polarOn = h.app.otrackOn = h.app.dynOn = false;
  h.app.osnapOn = true;
  h.app.snapModes.clear();
  h.app.snapModes.add('end');
  redraw(h);
  return h;
}
/** (100, 100)에서 40 × 30 */
const photo = (): Entity =>
  ({ ...entityDefaults(), type: 'IMAGE', handle: 'E766', imageDef: 'I766', insert: { x: 100, y: 100, z: 0 }, uVector: { x: 1, y: 0, z: 0 }, vVector: { x: 0, y: 1, z: 0 }, imageSize: { x: 40, y: 30 }, displayFlags: 7, clipping: false, brightness: 50, contrast: 50, fade: 0, clipBoundaryType: 1, clipBoundary: [] }) as unknown as Entity;
const grid = (): Entity =>
  ({ ...entityDefaults(), type: 'INSERT', handle: 'M766', block: 'B', insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 3, rowCount: 2, columnSpacing: 50, rowSpacing: 40, attribs: [] }) as unknown as Entity;

describe('766 이은 이미지', () => {
  it('대각선은 파일을 잇기 전에만 잡히고, IMAGEFRAME을 바꾸고 되돌려도 늘 지금 보이는 선에만 잡힌다', async () => {
    const h = setup(photo());
    const near = (kind: SnapKind, x: number, y: number) => findSnaps(h.doc, h.app.picker()!, { x, y }, 1, new Set([kind])).length;
    /** [대각선이 만나는 점, 대각선 위 근처점, 대각선 눌러 고르기, 테두리 근처점, 테두리 눌러 고르기] */
    const state = (dx = 0) => [near('int', 120.3 + dx, 115), near('nea', 110 + dx, 107.6), h.app.picker()!.pick(110 + dx, 107.6, 1), near('nea', 100.2 + dx, 117), h.app.picker()!.pick(100.2 + dx, 117, 1)];
    expect(state()).toEqual([1, 1, 'E766', 1, 'E766']);
    vi.stubGlobal('createImageBitmap', async () => ({ width: 40, height: 30, close() {} }));
    expect((await linkImageFiles(h.app, [new File([new Uint8Array(8)], 'photo.PNG', { type: 'image/png' })])).linked).toEqual(['photo.PNG']);
    redraw(h);
    const framed = [0, 0, null, 1, 'E766'];
    const hidden = [0, 0, null, 0, 'E766'];
    expect(state()).toEqual(framed);
    h.st.session.commit({ label: '시험', ops: frameSettingOps(h.doc, 'image', 0, () => h.st.session.newHandle())! });
    redraw(h);
    expect(state()).toEqual(hidden);
    const e = () => h.doc.entityIndex.get('E766') as ImageEntity;
    h.st.session.commit({ label: '시험', ops: [modifyOp(MODEL_SPACE, e(), { ...e(), insert: { x: 300, y: 100, z: 0 } })] });
    redraw(h);
    expect(state(200)).toEqual(hidden);
    expect(state()).toEqual([0, 0, null, 0, null]);
    h.st.session.undo();
    redraw(h);
    expect(state()).toEqual(hidden);
    h.st.session.undo();
    redraw(h);
    expect(state()).toEqual(framed);
    h.st.session.redo();
    redraw(h);
    expect(state()).toEqual(hidden);
  });

  it('숨긴 테두리는 고르면 강조에 보인다', async () => {
    const h = setup(photo());
    h.app.imageKeys.add('photo.png');
    h.st.session.commit({ label: '시험', ops: frameSettingOps(h.doc, 'image', 0, () => h.st.session.newHandle())! });
    redraw(h);
    h.app.setSelection(['E766']);
    await settle();
    const lit = h.app.view.overlay.selection.flatMap((g) => g.segs);
    expect(lit.length).toBe(16);
    expect([Math.min(...lit), Math.max(...lit)]).toEqual([100, 140]);
  });
});

describe('766 다중 삽입의 둘째 칸부터', () => {
  it('명령이 점을 물을 때 커서 아래 칸의 끝점에 표식이 뜬다', async () => {
    const h = setup(grid());
    let got: Promise<PointResult> | undefined;
    h.app.register({ name: 'ZZ766', title: '시험', run: async (ctx: CommandContext) => void (await (got = ctx.getPoint('점 지정:'))) });
    void h.app.run('ZZ766');
    await settle();
    for (const [x, y] of [[0, 0], [70, 0], [120, 40]] as const) {
      (h.view.events.move as (...a: unknown[]) => void)({ x: x + 1, y: y + 1 }, { x: x + 1, y: y + 1 }, { pointerType: 'mouse', shiftKey: false } as PointerEvent);
      expect(h.app.view.overlay.snap).toMatchObject({ kind: 'end', p: { x, y } });
    }
    h.app.cancel();
    await got!.catch(() => null);
  });

  it('배치의 뷰포트로 보이는 칸에도 잡힌다(종이 좌표로)', () => {
    const h = setup(grid());
    // 1:10, 종이 (100, 100)에 모형 (0, 0)
    const vp = { ...entityDefaults(), type: 'VIEWPORT', handle: 'V1', center: { x: 100, y: 100, z: 0 }, width: 80, height: 60, id: 2, status: 1, viewCenter: { x: 0, y: 0 }, viewHeight: 600, viewTarget: { x: 0, y: 0, z: 0 }, viewDirection: { x: 0, y: 0, z: 1 }, twistAngle: 0, flags: 0, frozenLayers: [] } as unknown as ViewportEntity;
    const s = viewportSnaps(h.doc, [viewportXf(h.doc, vp)], h.app.pickerFor(h.st, MODEL_SPACE)!, h.st.layers, { x: 112.05, y: 104.05 }, 0.5, new Set<SnapKind>(['end']), null, new Map());
    expect(s.map((q) => [+q.x.toFixed(6), +q.y.toFixed(6), q.viewport!.model])).toEqual([[112, 104, { x: 120, y: 40 }]]);
  });
});
