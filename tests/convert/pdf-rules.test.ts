/**
 * DWG PDF 변환 쪽의 순수 규칙(src/convert/pdf-rules.ts)과 페이지 설정 → 출력 색·선가중치(app/plotpages.ts setupPlotSettings):
 * 설정 값·이름, 그릴 배치(탭 순서·빈 배치 빼기), 모형 범위 용지, 알림, 실패 안내. 페이지 설정 규칙은 편집기 PLOT 대화상자가 그 배치로 채우는 값과 견준다.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { EngineError } from '../../src/app/engine';
import { openErrorInfo } from '../../src/app/openerror';
import { initialPlotForm, plotSettingsOfForm } from '../../src/app/plot';
import { setupPlotSettings } from '../../src/app/plotpages';
import type { PageForm } from '../../src/app/pagesetup-ui';
import { MODEL_SPACE, type PlotSettings as PageSetup, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { readCadFile } from '../../src/io/index';
import {
  COLOR_LABEL,
  DEFAULT_PDF,
  NOTE_FALLBACK,
  NOTE_FONT,
  NOTE_IMAGE,
  NOTE_XREF,
  PdfError,
  RANGE_LABEL,
  modelPaper,
  pdfFailure,
  pdfNotes,
  pdfTarget,
  pdfZipName,
  usesOutsideFiles,
} from '../../src/convert/pdf-rules';
import { appRootUrl, outputName } from '../../src/convert/rules';
import { layoutHasDrawing } from '../../src/app/scene';
import { drawnLayouts } from '../../src/convert/pdf-make';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url));
const SAMPLE = readCadFile(new Uint8Array(read('public/samples/opencad-sample.dxf')), 'opencad-sample.dxf');
const HTML = new JSDOM(read('dwg-pdf-converter/index.html').toString('utf8')).window.document as Document;

describe('DWG PDF 변환 설정·이름', () => {
  it('쪽 HTML의 고르기 단추가 설정 값과 같고 처음 고른 것은 배치 모두·도면 설정 그대로', () => {
    const values = (name: string) => [...HTML.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].map((r) => [r.value, r.hasAttribute('checked')]);
    expect(values('range')).toEqual([
      ['layouts', true],
      ['model', false],
    ]);
    expect(values('color')).toEqual([
      ['drawing', true],
      ['mono', false],
    ]);
    expect(DEFAULT_PDF).toEqual({ range: 'layouts', color: 'drawing' });
    // 카드 이름은 결과 칸 제목에 쓰는 이름과 같은 원문(사전 열쇠 하나)
    const cards = [...HTML.querySelectorAll('.cv-option b')].map((b) => b.textContent);
    expect(cards).toEqual([RANGE_LABEL.layouts, RANGE_LABEL.model, COLOR_LABEL.drawing, COLOR_LABEL.mono]);
  });

  it('모르는 값은 처음 값, 저장 이름은 원래 이름 + .pdf, ZIP 이름은 설정마다', () => {
    expect(pdfTarget('model', 'mono')).toEqual({ range: 'model', color: 'mono' });
    expect(pdfTarget('x', undefined)).toEqual(DEFAULT_PDF);
    expect(outputName('평면도.DWG', 'pdf')).toBe('평면도.pdf');
    expect(outputName('a.b.dxf ', 'pdf')).toBe('a.b.pdf');
    expect(outputName('.dwg', 'pdf')).toBe('drawing.pdf');
    expect([pdfZipName(DEFAULT_PDF), pdfZipName({ range: 'model', color: 'mono' }), pdfZipName({ range: 'layouts', color: 'mono' })]).toEqual(['DWG-PDF.zip', 'DWG-PDF-model-mono.zip', 'DWG-PDF-mono.zip']);
  });

  it('앱 뿌리 주소(글꼴·편집기): PDF 변환 쪽 경로 앞까지, 언어 쪽·인자를 지난다', () => {
    expect(appRootUrl('https://gyutae-kim.github.io/opencad-dwgdxf/dwg-pdf-converter/en/?x=1#a', 'dwg-pdf-converter/')).toBe('https://gyutae-kim.github.io/opencad-dwgdxf/');
    expect(appRootUrl('http://localhost:5173/dwg-pdf-converter/', 'dwg-pdf-converter/')).toBe('http://localhost:5173/');
  });
});

describe('그릴 배치와 모형 범위 용지', () => {
  it('예제 도면: 빈 Layout1은 빼고 그림이 있는 「A3 도면」만(탭 순서)', () => {
    const names = drawnLayouts(SAMPLE, true).map((l) => l.name);
    expect(names).toEqual(['A3 도면']);
    expect(SAMPLE.layouts.map((l) => l.name)).toContain('Layout1');
    // 뷰포트만 있는 배치는 모형에 그림이 있을 때만 그림이 있는 배치
    const doc = createNewDocument('metric');
    const lay = doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!;
    expect(layoutHasDrawing(doc, lay, true)).toBe(false);
    doc.blocks.get(tableKey(lay.blockName))!.entities.push({ ...entityDefaults(), handle: 'F001', type: 'LINE', start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } } as never);
    expect(layoutHasDrawing(doc, lay, false)).toBe(true);
  });

  it('여러 배치는 탭 순서대로', () => {
    const doc = readCadFile(new Uint8Array(read('public/samples/opencad-sample.dxf')), 's.dxf');
    const [a] = drawnLayouts(doc, true);
    const empty = doc.layouts.find((l) => l.name === 'Layout1')!;
    doc.blocks.get(tableKey(empty.blockName))!.entities.push({ ...entityDefaults(), handle: 'F002', type: 'LINE', start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } } as never);
    expect(drawnLayouts(doc, true).map((l) => l.name)).toEqual(['Layout1', a!.name]);
    empty.tabOrder = 9;
    expect(drawnLayouts(doc, true).map((l) => l.name)).toEqual([a!.name, 'Layout1']);
  });

  it('모형 범위 용지: 미터 도면 A3·인치 도면 Tabloid, 넓으면 가로·높으면 세로(그림 없음은 가로)', () => {
    expect(modelPaper(true, { minX: 0, minY: 0, maxX: 100, maxY: 50 })).toEqual({ paper: 'A3', landscape: true });
    expect(modelPaper(false, { minX: 0, minY: 0, maxX: 10, maxY: 50 })).toEqual({ paper: 'TABLOID', landscape: false });
    expect(modelPaper(true, null)).toEqual({ paper: 'A3', landscape: true });
  });
});

describe('알림과 실패 안내', () => {
  it('알림: 모형 범위로 대신함·외부 참조·이미지 자리·글꼴 — 해당할 때만, 이 차례로', () => {
    expect(pdfNotes(false, [], false)).toEqual([]);
    expect(pdfNotes(true, [{ code: 'font.unavailable' }, { code: 'xref.not_loaded' }, { code: 'entity.unsupported' }], true)).toEqual([NOTE_FALLBACK, NOTE_XREF, NOTE_IMAGE, NOTE_FONT]);
    expect(usesOutsideFiles(SAMPLE)).toBe(false);
    const doc = createNewDocument('metric');
    doc.blocks.get(MODEL_SPACE)!.entities.push({ ...entityDefaults(), handle: 'F003', type: 'PDFUNDERLAY' } as never);
    expect(usesOutsideFiles(doc)).toBe(true);
  });

  it('읽기 실패는 편집기 열기와 같은 안내(방문 통계 열기 실패), 읽은 뒤는 빈 그림·메모리·PDF 실패(열기 성공)', () => {
    const read = pdfFailure(new PdfError('dwg.corrupt', '손상', false));
    expect([read.info.message, read.opened, read.kind]).toEqual([openErrorInfo('dwg.corrupt').message, false, 'parse_error']);
    expect(pdfFailure(new PdfError('file.empty', '', false)).kind).toBe('empty');
    expect(pdfFailure(new PdfError('file.unrecognized', '', false)).kind).toBe('unsupported');
    // PdfError가 아닌 것(만들기 길 밖에서 던짐)은 내부 오류 — 열기 실패 안내
    expect(pdfFailure(new EngineError('file.unrecognized', '')).info.code).toBe('internal');
    const empty = pdfFailure(new PdfError('pdf.empty', '', true));
    expect([empty.info.message, empty.opened, empty.detail]).toEqual(['PDF로 만들 그림이 없습니다.', true, '']);
    expect(pdfFailure(new PdfError('pdf', 'Array buffer allocation failed', true)).info).toEqual(openErrorInfo('memory'));
    expect(pdfFailure(new PdfError('memory', 'x', true)).info).toEqual(openErrorInfo('memory'));
    const fail = pdfFailure(new PdfError('pdf', ' bad page ', true));
    expect([fail.info.message, fail.detail, fail.opened]).toEqual(['PDF를 만들지 못했습니다.', 'bad page', true]);
    expect(pdfFailure(new PdfError('pdf', 'undefined', true)).detail).toBe('');
  });
});

describe('페이지 설정 → 출력 색·선가중치(도면 설정 그대로)', () => {
  /** 편집기 PLOT: 그 배치의 페이지 설정으로 채운 대화상자(이전 플롯 없음) → 출력 설정 */
  const defaults: PageForm = { paper: 'A3', landscape: true, upsideDown: false, styleSheet: 'monochrome.ctb', area: 'layout', scale: 'fit', offsetX: 0, offsetY: 0, centered: true, lineweights: true, scaleLineweights: false, paperUnits: 'mm', plotTransparency: false, paperspaceLast: false };
  const editor = (p: PageSetup) => {
    const s = plotSettingsOfForm(initialPlotForm({ ...SAMPLE.layouts[1]!, plot: p }, false, undefined, defaults).form, false, true, 'pdf', 1, true);
    return { plotStyle: s.plotStyle, ctb: s.ctb, lineweights: s.lineweights, paperspaceLast: s.paperspaceLast };
  };

  it('배치의 플롯 스타일 표·선가중치 비트·도면 공간 나중 비트가 편집기 PLOT과 같다', () => {
    const base = SAMPLE.layouts.find((l) => l.name === 'A3 도면')!.plot;
    for (const [styleSheet, flags] of [
      ['', 672],
      ['', 0],
      ['monochrome.ctb', 128],
      ['Grayscale.ctb', 32],
      ['acad.ctb', 512 | 128],
      ['Screening 50%.ctb', 4],
    ] as const) {
      const p = { ...base, styleSheet, flags };
      expect(setupPlotSettings(p), `${styleSheet} ${flags}`).toEqual(editor(p));
    }
  });

  it('흑백은 플롯 스타일 표 대신 mono(선가중치·그리는 차례는 페이지 설정대로), 페이지 설정이 없으면 색 그대로·선가중치 켬', () => {
    const base = SAMPLE.layouts.find((l) => l.name === 'A3 도면')!.plot;
    expect(setupPlotSettings({ ...base, styleSheet: 'acad.ctb', flags: 512 }, true)).toEqual({ plotStyle: 'mono', ctb: undefined, lineweights: false, paperspaceLast: true });
    const unset = { ...base, pageSetupName: '', paperWidth: 0, paperHeight: 0, styleSheet: 'monochrome.ctb', flags: 0 };
    expect(setupPlotSettings(unset)).toEqual({ plotStyle: 'color', ctb: undefined, lineweights: true, paperspaceLast: false });
    expect(setupPlotSettings(undefined, true)).toEqual({ plotStyle: 'mono', ctb: undefined, lineweights: true, paperspaceLast: false });
  });
});
