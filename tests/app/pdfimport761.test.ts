// @vitest-environment jsdom
/**
 * 761차: PDFIMPORT 명령 — 돌린 UCS와 고도, 도면층 · 선종류 · 문자 스타일 만들기, 가져오지 않은 것의 알림, 되돌리기.
 * 쪽을 뽑는 일(extractPdfPage)은 tests/render/pdfvalue761.test.ts가 진짜 PDF로 재므로 여기서는 손으로 적은 쪽을 준다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LineEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { presetPdfImportFile, registerPdfImportCommands } from '../../src/app/pdfimport';
import type { PdfPageData } from '../../src/edit/pdfimport';
import { makeApp, settle } from '../polish/real-app';

const ctl = vi.hoisted(() => ({ page: null as unknown }));
vi.mock('pdfjs-dist', () => ({ OPS: {}, AnnotationMode: {}, GlobalWorkerOptions: {}, getDocument: () => ({}) }));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'pdf.worker.min.mjs' }));
vi.mock('../../src/app/pdfvector', async (orig) => ({ ...(await orig<object>()), pdfPageCount: async () => 1, extractPdfPage: async () => ({ page: ctl.page, pages: 1 }) }));
vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const D = Math.PI / 180;
/** 쪽(1/72인치): (0, 0)에서 오른쪽으로 72, 점선. 글은 (36, 36) */
const PAGE = (): PdfPageData => ({
  originX: 0,
  originY: 0,
  width: 144,
  height: 72,
  shapes: [{ stroke: true, fill: false, strokeRgb: 0, fillRgb: 0, width: 1, dash: [7.2, 3.6], layer: 'Wall', subpaths: [{ x0: 0, y0: 0, segs: [{ k: 'L', x: 72, y: 0 }], closed: false }] }],
  texts: [{ str: 'A', x: 36, y: 36, height: 7.2, rotation: 0, rgb: 0, font: { family: 'Arial', bold: true, italic: false } }],
  skipped: { images: 2, patterns: 1, unreadable: 3, invisible: 0, off: 4, white: 5 },
});

async function importPage(o: { ucs?: number; z?: number } = {}) {
  const h = makeApp((doc) => {
    if (o.z) doc.header.set('$ELEVATION', o.z);
    if (!o.ucs) return;
    doc.header.set('$UCSORG', { x: 0, y: 0, z: 0 });
    doc.header.set('$UCSXDIR', { x: Math.cos(o.ucs * D), y: Math.sin(o.ucs * D), z: 0 });
    doc.header.set('$UCSYDIR', { x: -Math.sin(o.ucs * D), y: Math.cos(o.ucs * D), z: 0 });
  });
  h.app.osnapOn = h.app.polarOn = h.app.otrackOn = false;
  registerPdfImportCommands(h.app);
  ctl.page = PAGE();
  const print = vi.spyOn(h.app.cmd, 'print');
  presetPdfImportFile({ name: 'plan.pdf', size: 9, arrayBuffer: async () => new ArrayBuffer(9) } as unknown as File);
  const run = h.app.run('PDFIMPORT');
  await vi.waitFor(() => expect(document.querySelector('.dialog-back')).not.toBeNull(), { timeout: 4000, interval: 5 });
  const labels = Array.from(document.querySelectorAll('.dialog-back label'), (l) => l.textContent ?? '');
  Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog-back button'))
    .find((b) => b.textContent === '확인')!
    .click();
  await settle();
  h.app.submitInput('100,0');
  await run;
  return { h, labels, lines: print.mock.calls.map((c) => String(c[0])), list: h.doc.blocks.get(MODEL_SPACE)!.entities };
}
const n = (v: number) => +v.toFixed(6) + 0;

describe('761 PDFIMPORT 명령', () => {
  it('돌린 UCS에서 쪽이 UCS의 X축에 나란하고, 고도가 붙는다', async () => {
    const { list } = await importPage({ ucs: 30, z: 5 });
    const [l, t] = list as [LineEntity, TextEntity];
    const c = Math.cos(30 * D);
    const s = Math.sin(30 * D);
    // 삽입점은 UCS의 (100, 0), 선은 UCS의 X축으로 25.4 mm
    expect([l.start, l.end].map((p) => [n(p.x), n(p.y), p.z])).toEqual([
      [n(100 * c), n(100 * s), 5],
      [n(125.4 * c), n(125.4 * s), 5],
    ]);
    // 글은 UCS의 (112.7, 12.7)에 UCS와 나란히
    expect([n(t.insert.x), n(t.insert.y), t.insert.z, n(t.rotation / D), n(t.height)]).toEqual([n(112.7 * c - 12.7 * s), n(112.7 * s + 12.7 * c), 5, 30, 2.54]);
  });
  it('도면층 · 선종류 · 문자 스타일을 만들고, 한 번의 되돌리기로 모두 없앤다', async () => {
    const { h, list } = await importPage();
    const doc = h.doc;
    expect(list.map((e) => [e.type, e.layer])).toEqual([
      ['LINE', 'PDF_Wall'],
      ['TEXT', 'PDF_Text'],
    ]);
    expect(doc.layers.has(tableKey('PDF_Wall'))).toBe(true);
    const lt = doc.linetypes.get(tableKey('PDF_Import'))!;
    expect(lt.elements.map((e) => n(e.length))).toEqual([2.54, -1.27]);
    expect(n(lt.patternLength)).toBe(3.81);
    const style = doc.textStyles.get(tableKey('PDF_Arial Bold'))!;
    expect([style.font, style.fontFamily, style.fontFlags! & 0x2000000]).toEqual(['arial.ttf', 'Arial', 0x2000000]);
    h.st.session.undo();
    expect(doc.blocks.get(MODEL_SPACE)!.entities.length).toBe(0);
    expect([doc.layers.has(tableKey('PDF_Wall')), doc.linetypes.has(tableKey('PDF_Import')), doc.textStyles.has(tableKey('PDF_Arial Bold'))]).toEqual([false, false, false]);
  });
  it('가져오지 않은 것을 종류마다 한 줄로 알린다(없는 종류는 알리지 않는다)', async () => {
    const { lines } = await importPage();
    expect(lines.slice(-6)).toEqual([
      'PDF 1쪽에서 객체 2개를 가져왔습니다(선 1, 폴리선 0, 원·호 0, 스플라인 0, 해치 0, 문자 1).',
      '이미지 2개는 가져오지 않았습니다(벡터와 문자만 가져옵니다).',
      '무늬·음영으로 칠한 것 1개는 가져오지 않았습니다.',
      '글자 코드를 알 수 없는 문자 3개는 가져오지 않았습니다(PDF에 유니코드 정보가 없음).',
      '꺼진 PDF 도면층의 객체 4개는 가져오지 않았습니다.',
      '흰색으로 칠한 것 5개는 가져오지 않았습니다.',
    ]);
  });
});
