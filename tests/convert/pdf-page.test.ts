// @vitest-environment jsdom
/**
 * DWG PDF 변환 쪽 화면(src/convert/pdf-page.ts — 공통 몸 tool.ts)을 진짜 쪽 HTML(dwg-pdf-converter/index.html)에 붙여 가짜 PDF 만들기로 돌린다:
 * 출력 범위·색 고르기(다시 변환 단추), 결과 칸 제목, 파일 줄의 「n쪽 · 크기」·알림·실패 안내, 내려받기·ZIP 이름, 방문 통계(pdf), 다른 언어로 옮긴 결과 칸.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureI18n } from 'opencad-site-kit/i18n/core';
import { resolvePages } from 'opencad-site-kit/seo/pages';
import metadata from '../../site/metadata.json';
import { pages } from '../../site/pages.mjs';
import { installLocalization } from '../../src/app/i18n';
import { openErrorInfo } from '../../src/app/openerror';
import type { PdfResult } from '../../src/convert/pdf-make';
import { type PdfPage, type PdfWork, lazyWork, mountPdfConverter } from '../../src/convert/pdf-page';
import { DEFAULT_PDF, NOTE_FALLBACK, NOTE_FONT, PdfError, type PdfTarget, pdfFailure } from '../../src/convert/pdf-rules';
import { settle } from './settle';

const analytics = vi.hoisted(() => ({ opens: [] as { format: string; end?: string }[], exports: [] as string[] }));
vi.mock('opencad-site-kit/analytics', () => ({
  beginOpen: (_input: string, format: string) => {
    const open: { format: string; end?: string } = { format };
    analytics.opens.push(open);
    return { success: () => (open.end = 'success'), error: (code: string) => (open.end = code) };
  },
  trackExport: (format: string) => void analytics.exports.push(format),
}));

// jsdom 환경의 URL은 file: 주소를 readFileSync에 넘길 수 없어 경로로 읽는다
const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../dwg-pdf-converter/index.html'), 'utf8');

interface Call {
  name: string;
  target: PdfTarget;
  resolve: (r: PdfResult) => void;
  reject: (e: unknown) => void;
}
let calls: Call[] = [];
const maker: PdfWork = { make: (file, _data, target) => new Promise((resolve, reject) => void calls.push({ name: file.name, target, resolve, reject })) };
const result = (name: string, pages = 3, notes: string[] = []): PdfResult => ({ blob: new Blob([new Uint8Array(5)], { type: 'application/pdf' }), name, pages, range: 'layouts', notes });
/** 파일(jsdom의 File에는 arrayBuffer가 없어 붙인다) */
const mk = (name: string): File => Object.assign(new File(['1'], name), { arrayBuffer: async () => new ArrayBuffer(1) });

const downloads: { name: string; blob: Blob }[] = [];
const blobs = new Map<string, Blob>();
let page: PdfPage | undefined;
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const rows = () => [...document.querySelectorAll<HTMLLIElement>('#cv-files > li')];
const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();

function pickFiles(files: File[]): void {
  const input = $<HTMLInputElement>('#cv-input');
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
}

function choose(name: string, value: string): void {
  const r = $<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
  r.checked = true;
  r.dispatchEvent(new Event('change', { bubbles: true }));
}

const objectUrl = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
// jsdom의 Blob에는 arrayBuffer가 없다(ZIP이 결과 Blob을 읽는다) — FileReader로 이 파일 동안만
const blobBuffer = Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer');
if (!blobBuffer)
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as ArrayBuffer);
      r.onerror = () => reject(r.error);
      r.readAsArrayBuffer(this);
    });
  };

beforeEach(() => {
  document.documentElement.innerHTML = new DOMParser().parseFromString(HTML, 'text/html').documentElement.innerHTML;
  calls = [];
  downloads.length = 0;
  analytics.opens.length = 0;
  analytics.exports.length = 0;
  let n = 0;
  // jsdom에는 Blob 주소가 없다 — 이 파일 동안만 두고 되돌린다
  URL.createObjectURL = (b: Blob) => {
    const url = `blob:pdf/${++n}`;
    blobs.set(url, b);
    return url;
  };
  URL.revokeObjectURL = (url: string) => void blobs.delete(url);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob: blobs.get(this.getAttribute('href')!)! });
  });
  page = mountPdfConverter(document.getElementById('app')!, maker);
});

afterEach(() => {
  page?.dispose();
  page = undefined;
  vi.restoreAllMocks();
});
afterAll(() => {
  URL.createObjectURL = objectUrl.create;
  URL.revokeObjectURL = objectUrl.revoke;
  if (!blobBuffer) delete (Blob.prototype as { arrayBuffer?: unknown }).arrayBuffer;
});

describe('DWG PDF 변환 쪽 화면', () => {
  it('파일마다 PDF: 처음 고른 설정(배치 모두·도면 설정 그대로)으로 차례로, 결과 줄은 「n쪽 · 크기」와 알림, 끝에 한 번 알린다', async () => {
    expect($<HTMLButtonElement>('#cv-pick').disabled).toBe(false);
    expect($('#cv-results').hidden).toBe(true);
    pickFiles([mk('평면도.dwg'), mk('b.dxf')]);
    await settle();
    expect(calls.map((c) => [c.name, c.target])).toEqual([['평면도.dwg', { range: 'layouts', color: 'drawing' }]]);
    expect(text($('#cv-results-title'))).toBe('PDF로 변환 — 배치 모두 · 도면 설정 그대로');
    expect($('#cv-status').textContent).toBe('파일 2개를 변환합니다.');
    calls[0]!.resolve(result('평면도.pdf', 3, [NOTE_FALLBACK, NOTE_FONT]));
    await settle();
    calls[1]!.reject(new PdfError('pdf.empty', '', true));
    await settle();
    const [done, failed] = rows() as [HTMLLIElement, HTMLLIElement];
    expect(done.dataset.state).toBe('done');
    expect(text(done.querySelector('.cv-file-meta')!)).toBe('3쪽 · 5 B');
    expect(done.querySelector('.cv-file-meta [translate="no"]')!.textContent).toBe('5 B');
    expect([...done.querySelectorAll('.cv-file-note')].map((p) => p.textContent)).toEqual([NOTE_FALLBACK, NOTE_FONT]);
    expect(failed.querySelector('.cv-file-error')!.textContent).toBe('PDF로 만들 그림이 없습니다.');
    expect($('#cv-status').textContent).toBe('파일 2개 가운데 1개를 변환했고 1개는 변환하지 못했습니다.');
    // 방문 통계: 읽은 뒤 그림이 없는 것도 열기는 성공
    expect(analytics.opens).toEqual([{ format: 'dwg', end: 'success' }, { format: 'dxf', end: 'success' }]);
    // 내려받기·ZIP
    done.querySelector<HTMLButtonElement>('.cv-file-action button')!.click();
    expect(downloads.map((d) => [d.name, d.blob.type])).toEqual([['평면도.pdf', 'application/pdf']]);
    $<HTMLButtonElement>('#cv-zip').click();
    await settle();
    expect(downloads[1]!.name).toBe('DWG-PDF.zip');
    expect(analytics.exports).toEqual(['pdf', 'pdf']);
  });

  it('읽기 실패는 편집기 열기와 같은 안내(방문 통계 열기 실패), PDF 실패는 날 글을 따로', async () => {
    pickFiles([mk('a.dwg'), mk('b.dwg')]);
    await settle();
    calls[0]!.reject(new PdfError('dwg.corrupt', '손상', false));
    await settle();
    calls[1]!.reject(new PdfError('pdf', 'page writer failed', true));
    await settle();
    const [a, b] = rows() as [HTMLLIElement, HTMLLIElement];
    expect(a.querySelector('.cv-file-error')!.textContent).toBe(openErrorInfo('dwg.corrupt').message);
    expect(b.querySelector('.cv-file-error')!.textContent).toBe('PDF를 만들지 못했습니다.');
    expect(b.querySelector<HTMLElement>('.cv-file-raw')!.textContent).toBe('page writer failed');
    expect(analytics.opens.map((o) => o.end)).toEqual(['parse_error', 'success']);
    expect($('#cv-status').textContent).toBe('파일 2개를 모두 변환하지 못했습니다.');
  });

  it('범위·색을 바꾸면 「이 설정으로 다시 변환」이 보이고, 누르면 목록 전체를 새 설정으로 — 초점은 설정 바꾸기 단추, 그 단추는 고른 범위로', async () => {
    pickFiles([mk('a.dwg')]);
    await settle();
    calls[0]!.resolve(result('a.pdf'));
    await settle();
    expect($('#cv-rerun-box').hidden).toBe(true);
    choose('color', 'mono');
    expect($('#cv-rerun-box').hidden).toBe(false);
    choose('color', 'drawing');
    expect($('#cv-rerun-box').hidden).toBe(true);
    choose('range', 'model');
    choose('color', 'mono');
    expect(calls).toHaveLength(1);
    $<HTMLButtonElement>('#cv-rerun').click();
    await settle();
    expect(calls[1]!.target).toEqual({ range: 'model', color: 'mono' });
    expect(text($('#cv-results-title'))).toBe('PDF로 변환 — 모형 범위 · 흑백');
    expect(document.activeElement).toBe($('#cv-change'));
    $<HTMLButtonElement>('#cv-change').click();
    expect(document.activeElement).toBe($('input[name="range"][value="model"]'));
    calls[1]!.resolve(result('a.pdf', 1));
    await settle();
    $<HTMLButtonElement>('#cv-zip').click();
    await settle();
    expect(downloads.at(-1)!.name).toBe('DWG-PDF-model-mono.zip');
  });

  it('PDF 만들기 조각은 처음 부를 때 받고, 받지 못하면 그 파일은 모듈을 불러오지 못했다는 안내(읽기 실패) — 다음 파일에서 다시 받는다', async () => {
    let loads = 0;
    const work = lazyWork(async () => {
      if (++loads === 1) throw new Error('Failed to fetch dynamically imported module: pdf-make.js');
      return maker;
    });
    expect(loads).toBe(0);
    const failed = await work.make(mk('a.dwg'), new ArrayBuffer(1), DEFAULT_PDF, () => {}).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(PdfError);
    const f = pdfFailure(failed);
    expect([f.info, f.opened, f.detail]).toEqual([openErrorInfo('worker_load'), false, '']);
    const done = work.make(mk('b.dwg'), new ArrayBuffer(1), DEFAULT_PDF, () => {});
    await settle();
    calls[0]!.resolve(result('b.pdf'));
    expect((await done).name).toBe('b.pdf');
    void work.make(mk('c.dwg'), new ArrayBuffer(1), DEFAULT_PDF, () => {});
    await settle();
    expect([loads, calls.map((c) => c.name)]).toEqual([2, ['b.dwg', 'c.dwg']]);
  });

  it('다른 언어(?lang=en): 결과 칸(제목·쪽 수·알림·상태)을 한국어 없이 옮기고, 머리 정보는 PDF 변환 쪽의 그 언어 정보로', async () => {
    history.replaceState(null, '', '/dwg-pdf-converter/?lang=en');
    const info = resolvePages(metadata, null, pages).find((p) => p.path === 'dwg-pdf-converter/')!;
    // 주소 규칙의 도구 쪽 뿌리: 빌드는 쪽 목록(site/pages.mjs)으로 넘기고(tools/site.mjs defineSite), 앱 번역층은 공용 설정(OPENCAD_SITE.routes)에서
    // 받는다 — 이 쪽이 공용 설정에 들기 전(site-kit #31)이라 빌드와 같은 뿌리를 넘긴다(같은 사이트 정보면 앞 규칙에 더해진다)
    configureI18n({ metadata, pageRoots: pages.map((p) => new URL(p.path, metadata.url).pathname) });
    document.head.insertAdjacentHTML('beforeend', `<title translate="no">${info.metadata.title}</title><meta name="description" content="${info.metadata.description}"><link rel="canonical" href="${info.url}">`);
    const dispose = await installLocalization(document.getElementById('app')!, { page: info });
    try {
      pickFiles([mk('a.dwg'), mk('b.dwg')]);
      await settle();
      calls[0]!.resolve(result('a.pdf', 2, [NOTE_FALLBACK]));
      await settle();
      calls[1]!.reject(new PdfError('pdf', 'x', true));
      await settle();
      const shown = (el: Element): string => {
        const copy = el.cloneNode(true) as Element;
        copy.querySelectorAll('[translate="no"]').forEach((x) => x.remove());
        return copy.textContent ?? '';
      };
      expect(document.documentElement.lang).toBe('en');
      expect(shown($('#cv-results'))).not.toMatch(/[가-힣]/);
      expect(shown($('#cv-status'))).not.toMatch(/[가-힣]/);
      expect(document.title).toBe('DWG to PDF Converter — Convert CAD Drawings to PDF for Free | OpenCAD');
      expect(document.querySelector('link[rel="canonical"]')!.getAttribute('href')).toBe('https://gyutae-kim.github.io/opencad-dwgdxf/dwg-pdf-converter/en/');
    } finally {
      dispose();
      history.replaceState(null, '', '/');
    }
  });
});
