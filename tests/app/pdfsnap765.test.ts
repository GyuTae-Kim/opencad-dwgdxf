// @vitest-environment jsdom
/**
 * 765차: PDF 밑그림의 객체 스냅이 앱에서 도는 길 — 스냅이 처음 필요할 때 한 번 읽기, 읽는 동안과 읽은 뒤, PDFOSNAP · UOSNAP, 끈 PDF 도면층,
 * 다시 이은 파일, 도면층 상태, 블록 · 외부 참조 · 뷰포트 안, 바꾸고 되돌리기를 잇달아 섞은 것.
 * 쪽을 읽는 일은 손으로 적은 쪽을 주는 것으로 바꿔 끼운다(진짜 PDF는 tests/render/pdfsnap765.test.ts). 장면은 진짜 빌더로 짓는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { pdfSnapReader } from '../../src/app/pdfsnaps';
import { expandXrefBounds, linkPdfFiles } from '../../src/app/refs';
import { viewportXf } from '../../src/app/scene';
import { scriptVars } from '../../src/app/script';
import { findSnaps } from '../../src/app/snap';
import { browserSysvar, setSysvarText } from '../../src/app/sysvars';
import { prefSet } from '../../src/app/mgr-ui';
import type { CommandContext, PointResult } from '../../src/app/app';
import type { SnapKind } from '../../src/app/view';
import { viewportSnaps } from '../../src/app/vpsnap';
import type { CadDocument, Entity, InsertEntity, UnderlayEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { type PdfSnapGeo, pdfSnapGeo } from '../../src/edit/pdfsnap';
import { applyOps, modifyOp } from '../../src/edit/session';
import { setXclipOps } from '../../src/edit/xclip';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import type { PdfSnapAsk } from '../../src/worker/pdfsnap.worker';
import { type RealApp, makeApp, settle } from '../polish/real-app';

const picked = vi.hoisted(() => ({ file: null as File | null }));
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => ({ pdf: {}, close: async () => {} }),
  rasterPage: async () => ({ bitmap: { width: 1, height: 1, close() {} }, width: 4, height: 3 }),
  pdfLayers: async () => [],
}));
vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/blkcmds-io', async (orig) => ({ ...(await orig<object>()), pickOneFile: async () => picked.file }));

const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, setImage() {}, hideEntities() {}, gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 } } as never;

/** 파일의 내용: 도면층마다 선 하나(인치). off면 PDF에서 처음부터 숨은 도면층 */
type Sheet = Record<string, { at: [number, number, number, number]; off?: boolean }>;
const fileOf = (name: string, sheet: Sheet = {}): File => {
  const f = new File([JSON.stringify(sheet)], name);
  Object.defineProperty(f, 'arrayBuffer', { value: async () => new TextEncoder().encode(JSON.stringify(sheet)).buffer });
  return f;
};
const asks: { page: number; hidden?: string[] }[] = [];
/** 읽기를 붙잡아 두면 여기서 푼다 */
let gate: { wait: Promise<void>; open: () => void } | null = null;
const hold = () => {
  let open = () => {};
  const wait = new Promise<void>((r) => (open = r));
  gate = { wait, open };
};
async function readSheet(a: PdfSnapAsk): Promise<PdfSnapGeo> {
  asks.push({ page: a.page, ...(a.hidden ? { hidden: a.hidden } : {}) });
  await gate?.wait;
  const sheet = JSON.parse(new TextDecoder().decode(a.data)) as Sheet;
  const seen = Object.entries(sheet).filter(([id, l]) => (a.hidden ? !a.hidden.includes(id) : !l.off));
  return pdfSnapGeo({
    originX: 0,
    originY: 0,
    width: 288,
    height: 216,
    shapes: seen.map(([, l]) => ({ stroke: true, fill: false, strokeRgb: 0, fillRgb: 0, width: 1, subpaths: [{ x0: l.at[0] * 72, y0: l.at[1] * 72, segs: [{ k: 'L' as const, x: l.at[2] * 72, y: l.at[3] * 72 }], closed: false }] })),
    texts: [],
    skipped: { images: 0, patterns: 0, unreadable: 0, invisible: 0, off: 0, white: 0 },
  });
}

let serial = 0xb000;
const H = () => (serial++).toString(16).toUpperCase();
const underlay = (o: Partial<UnderlayEntity> = {}): UnderlayEntity => ({
  ...entityDefaults(),
  type: 'PDFUNDERLAY',
  handle: H(),
  definition: 'D765',
  insert: { x: 0, y: 0, z: 0 },
  scale: { x: 50, y: 50, z: 50 },
  rotation: 0,
  flags: 2,
  contrast: 100,
  fade: 0,
  clipBoundary: [],
  ...o,
});
function put(d: CadDocument, ...ents: Entity[]): void {
  for (const e of ents) {
    d.blocks.get(MODEL_SPACE)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
}
const withPdf = (d: CadDocument, ...ents: Entity[]): CadDocument => {
  d.objects.set('D765', { type: 'PDFDEFINITION', handle: 'D765', fileName: 'C:\\plans\\Sheet.pdf', name: '1' } as never);
  put(d, ...ents);
  return d;
};

const files = new Map<string, CadDocument>();
const msgOf = (h: RealApp, doc: CadDocument, space = MODEL_SPACE) => {
  const s = buildSpace(doc, space, { text, pdfPages: h.app.pdfPages });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};
/** 워커가 하는 다시 그리기 */
function redraw(h: RealApp): void {
  h.app.edits.syncLayers(h.st);
  h.st.addScene(renderer, msgOf(h, h.doc) as never, MODEL_SPACE);
  expandXrefBounds(h.app, h.st);
  h.app.resetPicker(h.st, MODEL_SPACE);
}
/** 도면을 짓고 sheet를 잇는다 */
async function setup(sheet: Sheet, ...ents: Entity[]): Promise<RealApp> {
  const h = makeApp((d) => void withPdf(d, ...ents));
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  let id = 50;
  const docs = new Map<number, CadDocument>([[1, h.doc]]);
  Object.assign(h.app.engine, {
    images: () => {},
    open: async (name: string) => {
      const doc = files.get(name.toLowerCase())!;
      docs.set(++id, doc);
      return { docId: id, doc, model: msgOf(h, doc) };
    },
    build: async (d: number, sp: string) => msgOf(h, docs.get(d)!, sp),
  });
  h.app.polarOn = h.app.otrackOn = h.app.dynOn = false;
  h.app.osnapOn = true;
  h.app.snapModes.clear();
  h.app.snapModes.add('end');
  await linkPdfFiles(h.app, [fileOf('Sheet.pdf', sheet)]);
  redraw(h);
  return h;
}
const ends = (h: RealApp, x: number, y: number) => findSnaps(h.doc, h.app.pickerFor(h.st, MODEL_SPACE)!, { x, y }, 5, new Set<SnapKind>(['end'])).map((s) => [s.x, s.y].map((v) => +v.toFixed(6) + 0));
/** 읽기가 끝난 뒤의 끝점 */
const endsRead = async (h: RealApp, x: number, y: number) => {
  ends(h, x, y);
  await settle();
  return ends(h, x, y);
};
/** 점을 묻고 그 물음을 돌려준다 */
function ask(h: RealApp): Promise<PointResult> {
  let got: Promise<PointResult> | undefined;
  h.app.register({ name: 'ZZ765', title: '시험', run: async (ctx: CommandContext) => void (await (got = ctx.getPoint('점 지정:'))) });
  void h.app.run('ZZ765');
  return got!;
}
const move = (h: RealApp, x: number, y: number) => (h.view.events.move as (...a: unknown[]) => void)({ x, y }, { x, y }, { pointerType: 'mouse', shiftKey: false } as PointerEvent);

const real = pdfSnapReader.read;
beforeEach(() => {
  asks.length = 0;
  gate = null;
  files.clear();
  pdfSnapReader.read = readSheet;
  for (const n of ['UOSNAP', 'PDFOSNAP']) prefSet(`opencad.sysvar.${n}`, null);
});
afterEach(() => {
  pdfSnapReader.read = real;
  for (const n of ['UOSNAP', 'PDFOSNAP']) prefSet(`opencad.sysvar.${n}`, null);
  scriptVars.CMDDIA = 1;
  picked.file = null;
  document.body.replaceChildren();
});

const WALL: Sheet = { Wall: { at: [1, 1, 3, 2] } };

describe('765 읽는 때', () => {
  it('점을 묻기 시작할 때 보이는 쪽을 한 번만 읽고, 읽는 동안은 스냅이 없으며, 다 읽으면 멈춘 커서에 뜬다', async () => {
    hold();
    const h = await setup(WALL, underlay());
    expect(asks).toEqual([]);
    const point = ask(h);
    await settle();
    expect(asks).toEqual([{ page: 1 }]);
    move(h, 52, 51);
    expect(h.app.view.overlay.snap).toBeNull();
    gate!.open();
    await settle();
    expect(h.app.view.overlay.snap).toMatchObject({ kind: 'end', p: { x: 50, y: 50 } });
    for (let i = 0; i < 20; i++) move(h, 148 + i / 10, 99);
    expect(h.app.view.overlay.snap!.p).toEqual({ x: 150, y: 100 });
    expect(asks.length).toBe(1);
    h.app.cancel();
    await point.catch(() => null);
  });

  it('화면 밖의 쪽은 커서가 닿을 때까지 읽지 않고, 스냅을 끄면 묻지도 않는다', async () => {
    const h = await setup(WALL, underlay({ insert: { x: 5000, y: 0, z: 0 } }));
    const p = ask(h);
    await settle();
    expect(asks).toEqual([]);
    expect(await endsRead(h, 5051, 51)).toEqual([[5050, 50]]);
    expect(asks.length).toBe(1);
    h.app.cancel();
    await p.catch(() => null);
    const g = await setup(WALL, underlay());
    g.app.osnapOn = false;
    const q = ask(g);
    await settle();
    move(g, 52, 51);
    expect(asks.length).toBe(1);
    g.app.cancel();
    await q.catch(() => null);
  });

  it('선이 없는 쪽(스캔한 그림)과 읽지 못한 쪽은 조용히 비어 있고 다시 읽지 않는다', async () => {
    const h = await setup({}, underlay());
    expect(await endsRead(h, 51, 51)).toEqual([]);
    pdfSnapReader.read = async (a) => {
      await readSheet(a);
      throw new Error('깨진 PDF');
    };
    const g = await setup(WALL, underlay());
    for (let i = 0; i < 3; i++) expect(await endsRead(g, 51, 51)).toEqual([]);
    expect(asks.length).toBe(2);
    expect(g.out()).toEqual([]);
  });

  it('같은 이름의 파일을 다시 이으면 새로 읽는다', async () => {
    const h = await setup(WALL, underlay());
    expect(await endsRead(h, 51, 51)).toEqual([[50, 50]]);
    await linkPdfFiles(h.app, [fileOf('sheet.PDF', { Wall: { at: [1.04, 1, 3, 2] } })]);
    redraw(h);
    expect(await endsRead(h, 51, 51)).toEqual([[52, 50]]);
    expect(asks.length).toBe(2);
  });
});

describe('765 읽는 사이에 바꾸기', () => {
  it('읽는 사이 같은 이름의 파일을 다시 이으면 늦게 온 옛 결과를 쓰지 않는다', async () => {
    hold();
    const h = await setup(WALL, underlay());
    ends(h, 51, 51);
    await linkPdfFiles(h.app, [fileOf('Sheet.pdf', { Wall: { at: [1.04, 1, 3, 2] } })]);
    redraw(h);
    ends(h, 51, 51);
    expect(asks.length).toBe(1);
    gate!.open();
    await settle();
    expect(asks.length).toBe(2);
    expect(ends(h, 51, 51)).toEqual([[52, 50]]);
  });
});

describe('765 PDFOSNAP · UOSNAP', () => {
  it('처음 값은 둘 다 1. UOSNAP 0은 끔, 1은 켬, 2는 PDFOSNAP을 따르고, 어긋나게 바꾼 PDFOSNAP은 UOSNAP을 2로 만든다', async () => {
    const h = await setup(WALL, underlay());
    const on = async () => (await endsRead(h, 51, 51)).length > 0;
    const now = () => [browserSysvar('UOSNAP'), browserSysvar('PDFOSNAP')];
    expect([now(), await on()]).toEqual([[1, 1], true]);
    setSysvarText(h.app, 'UOSNAP', '0');
    expect([now(), await on()]).toEqual([[0, 1], false]);
    setSysvarText(h.app, 'PDFOSNAP', '1');
    expect([now(), await on()]).toEqual([[2, 1], true]);
    setSysvarText(h.app, 'PDFOSNAP', '0');
    expect([now(), await on()]).toEqual([[2, 0], false]);
    setSysvarText(h.app, 'UOSNAP', '1');
    expect([now(), await on()]).toEqual([[1, 0], true]);
    setSysvarText(h.app, 'PDFOSNAP', '0');
    expect([now(), await on()]).toEqual([[2, 0], false]);
    expect(setSysvarText(h.app, 'UOSNAP', '3')).toBe('0과(와) 2 사이의 정수가 필요합니다.');
  });
});

describe('765 보이는 것에만', () => {
  it('끈 PDF 도면층은 참조마다 따로: 한 참조에서 꺼도 다른 참조에는 남는다', async () => {
    const h = await setup({ Wall: { at: [1, 1, 3, 2] }, Door: { at: [1, 2, 3, 2.5], off: true } }, underlay(), underlay({ insert: { x: 1000, y: 0, z: 0 }, layerOff: ['Wall'] }));
    await linkPdfFiles(h.app, []);
    // 끈 참조의 그림은 제 열쇠로
    h.app.pdfPages.set('pdf:sheet.pdf#1!Wall', [4, 3]);
    redraw(h);
    expect([await endsRead(h, 51, 51), await endsRead(h, 51, 101), await endsRead(h, 1051, 51), await endsRead(h, 1051, 101)]).toEqual([[[50, 50]], [], [], [[1050, 100]]]);
    expect(asks).toEqual([{ page: 1 }, { page: 1, hidden: ['Wall'] }]);
  });

  it('끄거나 얼린 도면층의 밑그림, 블록 안의 얼린 도면층에는 없다', async () => {
    const h = await setup(WALL, underlay({ layer: 'L1' }));
    const L = { ...h.doc.layers.get('0')!, name: 'L1' };
    const set = (o: object) => {
      h.doc.layers.set('L1', { ...L, ...o });
      redraw(h);
    };
    set({});
    expect(await endsRead(h, 51, 51)).toEqual([[50, 50]]);
    for (const o of [{ off: true }, { frozen: true }]) {
      set(o);
      expect(await endsRead(h, 51, 51)).toEqual([]);
    }
    const g = await setup(WALL);
    g.doc.layers.set('L1', { ...L });
    g.doc.blocks.set('B', { name: 'B', handle: H(), recordHandle: H(), basePoint: { x: 10, y: 0, z: 0 }, flags: 0, entities: [underlay({ layer: 'L1' })] } as never);
    put(g.doc, insertOf('B', 110, 0));
    redraw(g);
    expect(await endsRead(g, 151, 51)).toEqual([[150, 50]]);
    g.doc.layers.set('L1', { ...L, frozen: true });
    redraw(g);
    expect(await endsRead(g, 151, 51)).toEqual([]);
  });

  it('블록에 건 XCLIP 밖에는 없다', async () => {
    const h = await setup(WALL);
    h.doc.blocks.set('B', { name: 'B', handle: H(), recordHandle: H(), basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [underlay()] } as never);
    const e = insertOf('B', 0, 0);
    put(h.doc, e);
    applyOps(h.doc, setXclipOps(h.doc, e, MODEL_SPACE, [{ x: 20, y: 20 }, { x: 100, y: 120 }], () => h.st.session.newHandle()));
    redraw(h);
    expect([await endsRead(h, 51, 51), await endsRead(h, 151, 101)]).toEqual([[[50, 50]], []]);
  });

  it('이은 외부 참조 안의 밑그림: 참조에 건 자르기까지', async () => {
    scriptVars.CMDDIA = 0;
    const h = await setup(WALL, underlay({ insert: { x: 3000, y: 0, z: 0 } }));
    registerBlkXrefCommands(h.app);
    files.set('p.dxf', withPdf(createNewDocument('metric'), underlay()));
    picked.file = fileOf('p.dxf');
    const p = h.app.run('XATTACH');
    await settle();
    // 삽입점 (200, 100), 배율 2, 회전 90도: (x, y) → (200 − 2y, 100 + 2x)
    for (const t of ['200,100', '2', '90']) {
      h.app.submitInput(t);
      await settle();
    }
    await p;
    redraw(h);
    expect(await endsRead(h, 101, 201)).toEqual([[100, 200]]);
    expect(await endsRead(h, 1, 401)).toEqual([[0, 400]]);
    const e = h.doc.blocks.get(MODEL_SPACE)!.entities.at(-1) as InsertEntity;
    applyOps(h.doc, setXclipOps(h.doc, e, MODEL_SPACE, [{ x: 50, y: 150 }, { x: 150, y: 250 }], () => h.st.session.newHandle()));
    redraw(h);
    expect([await endsRead(h, 101, 201), await endsRead(h, 1, 401)]).toEqual([[[100, 200]], []]);
  });

  it('배치의 뷰포트로 보이는 모형의 밑그림(종이 좌표로)', async () => {
    const h = await setup(WALL, underlay());
    // 1:10, 종이 (100, 100)에 모형 (0, 0)
    const vp = { ...entityDefaults(), type: 'VIEWPORT', handle: 'V1', center: { x: 100, y: 100, z: 0 }, width: 80, height: 60, id: 2, status: 1, viewCenter: { x: 0, y: 0 }, viewHeight: 600, viewTarget: { x: 0, y: 0, z: 0 }, viewDirection: { x: 0, y: 0, z: 1 }, twistAngle: 0, statusFlags: 0, frozenLayers: [] } as unknown as ViewportEntity;
    const at = (o: { frozen?: string[] } = {}) => {
      const vx = { ...viewportXf(h.doc, vp), ...(o.frozen ? { frozen: new Set(o.frozen) } : {}) };
      return viewportSnaps(h.doc, [vx], h.app.pickerFor(h.st, MODEL_SPACE)!, h.st.layers, { x: 105.1, y: 105.1 }, 0.5, new Set<SnapKind>(['end']), null, new Map()).map((s) => [+s.x.toFixed(6), +s.y.toFixed(6), s.viewport!.model]);
    };
    at();
    await settle();
    expect(at()).toEqual([[105, 105, { x: 50, y: 50 }]]);
    expect(at({ frozen: ['0'] })).toEqual([]);
  });
});

describe('765 잇달아 바꾸기', () => {
  it('배율 · 자리 · 자르기 · 숨김 · 끈 도면층 · 다시 잇기 · 되돌리기를 섞어도 늘 지금 보이는 자리다', async () => {
    let seed = 765;
    const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    let sheet: Sheet = { A: { at: [1, 1, 3, 2] }, B: { at: [1, 2.5, 3, 2.8] } };
    const h = await setup(sheet, underlay());
    const me = () => h.doc.blocks.get(MODEL_SPACE)!.entities.find((e): e is UnderlayEntity => e.type === 'PDFUNDERLAY')!;
    const edit = (o: Partial<UnderlayEntity>) => h.st.session.commit({ label: '시험', ops: [modifyOp(MODEL_SPACE, me(), { ...me(), ...o })] });
    let seen = 0;
    let compared = 0;
    for (let i = 0; i < 80; i++) {
      const k = Math.floor(r() * 8);
      if (k === 0) edit({ scale: { x: 20 + 40 * r(), y: 20 + 40 * r(), z: 1 } });
      else if (k === 1) edit({ insert: { x: 400 * r(), y: 400 * r(), z: 0 }, rotation: Math.floor(r() * 4) * (Math.PI / 2) });
      else if (k === 2) edit({ clipBoundary: [{ x: 0.5 + r(), y: 0.5 + r() }, { x: 2 + 2 * r(), y: 1.8 + r() }], flags: 3 | (r() < 0.5 ? 16 : 0) });
      else if (k === 3) edit({ clipBoundary: [], flags: r() < 0.2 ? 0 : 2 });
      else if (k === 4) edit({ layerOff: r() < 0.5 ? ['A'] : undefined });
      else if (k === 5) h.st.session.undo();
      else if (k === 6) h.st.session.redo();
      else {
        sheet = { A: { at: [1 + 0.4 * r(), 1, 3, 2] }, B: { at: [1, 2.5, 3, 2.8] } };
        await linkPdfFiles(h.app, [fileOf('Sheet.pdf', sheet)]);
      }
      const e = me();
      if (e.layerOff) h.app.pdfPages.set('pdf:sheet.pdf#1!A', [4, 3]);
      redraw(h);
      const lay = { x: e.insert.x, y: e.insert.y, c: Math.cos(e.rotation), s: Math.sin(e.rotation) };
      for (const [id, l] of Object.entries(sheet))
        for (const [u, v] of [[l.at[0], l.at[1]], [l.at[2], l.at[3]]] as [number, number][]) {
          const [px, py] = [u * e.scale.x, v * e.scale.y];
          const w = [lay.x + lay.c * px - lay.s * py, lay.y + lay.s * px + lay.c * py] as const;
          const [a, b] = e.clipBoundary;
          const inside = !a || !b || (u > Math.min(a.x, b.x) && u < Math.max(a.x, b.x) && v > Math.min(a.y, b.y) && v < Math.max(a.y, b.y));
          const shown = (e.flags & 2) !== 0 && !e.layerOff?.includes(id) && (!(e.flags & 1) || !a || inside !== ((e.flags & 16) !== 0));
          const got = await endsRead(h, w[0] + 0.7, w[1] - 0.6);
          compared++;
          if (shown) seen++;
          expect(got, `${i}번째 ${id} (${u}, ${v})`).toEqual(shown ? [w.map((q) => +q.toFixed(6) + 0)] : []);
        }
    }
    expect(compared).toBe(320);
    expect(seen).toBeGreaterThan(80);
  });
});

function insertOf(block: string, x: number, y: number): InsertEntity {
  return { ...entityDefaults(), type: 'INSERT', handle: H(), block, insert: { x, y, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] };
}
