// @vitest-environment jsdom
/**
 * DWG 버전 변환 쪽 화면(src/convert/page.ts)을 진짜 쪽 HTML(dwg-version-converter/index.html)에 붙여 가짜 엔진으로 돌린다:
 * 형식 고르기(DXF 버전 칸·다시 변환 단추), 파일 넣기(고르기·끌어 놓기), 파일별 진행·완료·실패, 빠짐 목록, 내려받기, ZIP(같은 이름 나눔),
 * 상태 알림(시작·끝만), 비우기·형식 바꾸기의 초점, 큰 파일 안내.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ConvertResult, EngineError } from '../../src/app/engine';
import { resolvePages } from 'opencad-site-kit/seo/pages';
import metadata from '../../site/metadata.json';
import { pages } from '../../site/pages.mjs';
import { installLocalization } from '../../src/app/i18n';
import { openErrorInfo } from '../../src/app/openerror';
import { type ConverterPage, mountConverter } from '../../src/convert/page';
import { settle } from './settle';
import type { ConvertEngine } from '../../src/convert/queue';
import { BIG_FILE_BYTES } from '../../src/convert/rules';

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
const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../dwg-version-converter/index.html'), 'utf8');

interface Call {
  name: string;
  version: string;
  progress?: (stage: string, f: number) => void;
  resolve: (r: ConvertResult) => void;
  reject: (e: unknown) => void;
}
let calls: Call[] = [];
const engine: ConvertEngine = {
  convert: (name, _data, target, progress) => new Promise((resolve, reject) => void calls.push({ name, version: target.version, progress, resolve, reject })),
};
const result = (warnings: ConvertResult['warnings'] = [], bytes = 4): ConvertResult => ({ data: new Uint8Array(bytes).fill(7), warnings, ms: 1, source: { format: 'dwg', version: 'AC1032', binary: false } });
/** 파일(jsdom의 File에는 arrayBuffer가 없어 붙인다 — 브라우저는 Blob.arrayBuffer) */
const mk = (name: string): File => Object.assign(new File(['1'], name), { arrayBuffer: async () => new ArrayBuffer(1) });

/** 내려받기: 숨은 링크의 이름과 Blob */
const downloads: { name: string; blob: Blob }[] = [];
const blobs = new Map<string, Blob>();
let page: ConverterPage | undefined;
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const radio = (value: string) => $<HTMLInputElement>(`input[name="target"][value="${value}"]`);
const rows = () => [...document.querySelectorAll<HTMLLIElement>('#cv-files > li')];
const rowText = (li: HTMLElement) => li.textContent!.replace(/\s+/g, ' ').trim();

function pickFiles(files: File[]): void {
  const input = $<HTMLInputElement>('#cv-input');
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
}

function choose(value: string): void {
  const r = radio(value);
  r.checked = true;
  r.dispatchEvent(new Event('change', { bubbles: true }));
}

/** ZIP 가운데 목록의 이름들 */
async function zipNames(blob: Blob): Promise<string[]> {
  const b = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(b.buffer);
  const out: string[] = [];
  for (let i = 0; i + 46 <= b.length; i++)
    if (v.getUint32(i, true) === 0x02014b50) {
      const n = v.getUint16(i + 28, true);
      out.push(new TextDecoder().decode(b.subarray(i + 46, i + 46 + n)));
      i += 45 + n;
    }
  return out;
}

beforeEach(() => {
  document.documentElement.innerHTML = new DOMParser().parseFromString(HTML, 'text/html').documentElement.innerHTML;
  calls = [];
  downloads.length = 0;
  analytics.opens.length = 0;
  analytics.exports.length = 0;
  let n = 0;
  // jsdom에는 Blob 주소가 없다 — 이 파일 동안만 두고 되돌린다
  URL.createObjectURL = (b: Blob) => {
    const url = `blob:cv/${++n}`;
    blobs.set(url, b);
    return url;
  };
  URL.revokeObjectURL = (url: string) => void blobs.delete(url);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob: blobs.get(this.getAttribute('href')!)! });
  });
  page = mountConverter(document.getElementById('app')!, engine);
});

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

describe('DWG 버전 변환 쪽 화면', () => {
  it('처음: 파일 고르기를 켜고 결과 칸은 숨김, 상태 칸은 빈 채 붙어 있다 — DXF를 고르면 버전 칸이 보인다', () => {
    expect($<HTMLButtonElement>('#cv-pick').disabled).toBe(false);
    expect($('#cv-results').hidden).toBe(true);
    expect($('#cv-status').getAttribute('role')).toBe('status');
    expect($('#cv-status').textContent).toBe('');
    expect($('#cv-dxf').hidden).toBe(true);
    choose('dxf');
    expect($('#cv-dxf').hidden).toBe(false);
    choose('dwg-AC1015');
    expect($('#cv-dxf').hidden).toBe(true);
    // 목록이 없으면 다시 변환 단추도 없다
    expect($('#cv-rerun-box').hidden).toBe(true);
  });

  it('파일을 넣으면 고른 형식으로 차례로 변환하고, 파일마다 완료·빠짐 목록·실패 안내, 끝에 한 번 알린다', async () => {
    pickFiles([mk('a.dwg'), mk('b.dwg')]);
    await settle();
    expect($('#cv-results').hidden).toBe(false);
    expect($('#cv-results-title').textContent).toBe('AutoCAD 2010 DWG로 변환');
    expect($('#cv-status').textContent).toBe('파일 2개를 변환합니다.');
    expect(rows().map((li) => li.dataset.state)).toEqual(['working', 'waiting']);
    expect(rowText(rows()[1]!)).toContain('기다리는 중');
    const bar = rows()[0]!.querySelector('progress')!;
    expect(bar.getAttribute('aria-labelledby')).toBe(rows()[0]!.querySelector('.cv-file-name')!.id);
    // 714차: 얼마나 걸릴지 모르는 동안(엔진 받기·쓰기)은 값 없는 막대, 「동작 줄이기」면 앞 값 그대로
    expect(bar.hasAttribute('value')).toBe(false);
    calls[0]!.progress!('read', 1);
    expect(bar.getAttribute('value')).toBe('0.85');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }));
    calls[0]!.progress!('write', 0);
    expect(bar.getAttribute('value')).toBe('0.85');
    vi.stubGlobal('matchMedia', undefined);
    calls[0]!.progress!('write', 0);
    expect(bar.hasAttribute('value')).toBe(false);
    vi.unstubAllGlobals();
    expect($<HTMLButtonElement>('#cv-zip').disabled).toBe(true);
    calls[0]!.resolve(
      result([
        { code: 'dwg.write_entity_dropped', message: '쓰지 못한 객체를 뺐습니다.', detail: { types: { MULTILEADER: 2 } } },
        { code: 'entity.mleader_exploded', message: '분해함', count: 1 },
      ]),
    );
    await settle();
    // 파일마다 알리지 않는다(시작·끝만)
    expect($('#cv-status').textContent).toBe('파일 2개를 변환합니다.');
    calls[1]!.reject(new EngineError('dwg.corrupt', '손상'));
    await settle();
    const [done, failed] = rows() as [HTMLLIElement, HTMLLIElement];
    expect(done.dataset.state).toBe('done');
    expect(rowText(done)).toContain('완료');
    expect(done.querySelector('.cv-file-meta')!.textContent).toBe('AutoCAD 2018 DWG → AutoCAD 2010 DWG · 4 B');
    const loss = done.querySelector('details.cv-loss')!;
    expect(loss.querySelector('summary')!.textContent).toBe('빠진 객체 2개 · 바뀐 객체 1개');
    expect([...loss.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['빠짐: 쓰지 못한 객체를 뺐습니다. (2) MULTILEADER', '바뀜: 분해함 (1)']);
    expect(failed.dataset.state).toBe('failed');
    expect(failed.querySelector('.cv-file-error')!.textContent).toBe(openErrorInfo('dwg.corrupt').message);
    expect(failed.querySelector('.cv-file-hint')!.textContent).toBe(openErrorInfo('dwg.corrupt').hint);
    expect(failed.querySelector('button')).toBeNull();
    expect($('#cv-status').textContent).toBe('파일 2개 가운데 1개를 변환했고 1개는 변환하지 못했습니다.');
    expect($<HTMLButtonElement>('#cv-zip').disabled).toBe(false);
    // 방문 통계: 파일마다 열기 하나(확장자만), 실패는 갈래로
    expect(analytics.opens).toEqual([{ format: 'dwg', end: 'success' }, { format: 'dwg', end: 'parse_error' }]);
  });

  it('내려받기는 원래 이름 + 형식 확장자, ZIP은 다 끝난 파일만·같은 이름은 「이름(2)」', async () => {
    choose('dxf');
    const select = $<HTMLSelectElement>('#cv-dxf-version');
    select.value = 'dxf-AC1009';
    select.dispatchEvent(new Event('change'));
    pickFiles([mk('plan.dwg'), mk('PLAN.dxf'), mk('x.dwg')]);
    await settle();
    expect($('#cv-results-title').textContent).toBe('AutoCAD R12 DXF로 변환');
    expect(calls[0]!.version).toBe('AC1009');
    calls[0]!.resolve(result());
    await settle();
    calls[1]!.resolve(result());
    await settle();
    calls[2]!.reject(new EngineError('file.unrecognized', ''));
    await settle();
    const button = rows()[0]!.querySelector<HTMLButtonElement>('.cv-file-action button')!;
    expect(button.textContent).toBe('내려받기');
    expect(button.getAttribute('aria-describedby')).toBe(rows()[0]!.querySelector('.cv-file-name')!.id);
    button.click();
    expect(downloads.map((d) => [d.name, d.blob.type, d.blob.size])).toEqual([['plan.dxf', 'application/dxf', 4]]);
    $<HTMLButtonElement>('#cv-zip').click();
    await settle();
    expect(downloads[1]!.name).toBe('AutoCAD-R12-DXF.zip');
    expect(await zipNames(downloads[1]!.blob)).toEqual(['plan.dxf', 'PLAN(2).dxf']);
    expect($('#cv-status').textContent).toBe('ZIP 파일을 만들었습니다.');
    expect(analytics.exports).toEqual(['dxf', 'dxf']);
    // 내려받기 링크는 문서에 남지 않는다(1초 뒤 뗀다 — 그 사이도 숨김)
    expect([...document.querySelectorAll('a[download]')].every((a) => (a as HTMLElement).hidden)).toBe(true);
  });

  it('다른 형식을 고르면 「다시 변환」이 보이고, 누르면 목록 전체를 새 형식으로 — 초점은 형식 바꾸기 단추로', async () => {
    pickFiles([mk('a.dwg')]);
    await settle();
    calls[0]!.resolve(result());
    await settle();
    expect($('#cv-rerun-box').hidden).toBe(true);
    choose('dwg-AC1018');
    expect($('#cv-rerun-box').hidden).toBe(false);
    // 고르기만 바꿔서는 다시 변환하지 않는다
    expect(calls).toHaveLength(1);
    $<HTMLButtonElement>('#cv-rerun').click();
    await settle();
    expect(calls.map((c) => c.version)).toEqual(['AC1024', 'AC1018']);
    expect($('#cv-results-title').textContent).toBe('AutoCAD 2004 DWG로 변환');
    expect($('#cv-rerun-box').hidden).toBe(true);
    expect(document.activeElement).toBe($('#cv-change'));
    expect(rows()[0]!.dataset.state).toBe('working');
    // 형식 바꾸기: 고른 형식 단추로 초점
    $<HTMLButtonElement>('#cv-change').click();
    expect(document.activeElement).toBe(radio('dwg-AC1018'));
  });

  it('비우기: 결과 칸을 숨기고 알리며 초점은 파일 고르기로, 돌던 변환의 결과는 버린다', async () => {
    pickFiles([mk('a.dwg')]);
    await settle();
    $<HTMLButtonElement>('#cv-clear').click();
    expect($('#cv-results').hidden).toBe(true);
    expect(rows()).toEqual([]);
    expect($('#cv-status').textContent).toBe('목록을 비웠습니다.');
    expect(document.activeElement).toBe($('#cv-pick'));
    calls[0]!.resolve(result());
    await settle();
    expect(rows()).toEqual([]);
  });

  it('쪽 어디에 끌어 놓아도 받고, 큰 파일은 편집기 열기와 같은 글로 미리 알린다', async () => {
    const big = mk('big.dwg');
    Object.defineProperty(big, 'size', { value: BIG_FILE_BYTES + 1 });
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], files: [big] } });
    document.querySelector('.cv-guide')!.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.querySelector('.cv-file-note')!.textContent).toMatch(/^큰 파일\(100(?:\.0)? MB\)이라 여는 데 시간이 걸리고/);
    // 파일이 아닌 끌기(글·링크)는 받지 않는다
    const text = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(text, 'dataTransfer', { value: { types: ['text/plain'], files: [] } });
    document.body.dispatchEvent(text);
    expect(text.defaultPrevented).toBe(false);
  });

  it('다른 언어(?lang=en): 번역층이 결과 칸(빠짐 요약·상태·실패 안내)을 한국어 없이 옮기고, 머리 정보는 앱 뿌리가 아니라 도구 쪽의 그 언어 정보로', async () => {
    history.replaceState(null, '', '/dwg-version-converter/?lang=en');
    // 빌드가 <!-- site-metadata --> 자리에 넣는 머리 정보 중 번역층이 고치는 것(한국어 도구 쪽 값)
    const page = resolvePages(metadata, null, pages)[0]!;
    document.head.insertAdjacentHTML(
      'beforeend',
      `<title translate="no">${page.metadata.title}</title><meta name="description" content="${page.metadata.description}"><link rel="canonical" href="${page.url}">` +
        `<script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'WebApplication', name: 'x' }, { '@type': 'BreadcrumbList', itemListElement: [] }] })}</script>`,
    );
    const root = document.getElementById('app')!;
    const dispose = await installLocalization(root, { page });
    try {
      pickFiles([mk('a.dwg'), mk('b.dwg')]);
      await settle();
      calls[0]!.resolve(
        result([
          // 쓰기 경고 글은 사전에 있는 원문(R12 DXF 쓰기·다중 지시선 분해)
          { code: 'r12.unsupported', message: 'R12에 없는 객체를 쓰지 않았습니다.', count: 2, detail: { items: ['HATCH'] } },
          { code: 'entity.mleader_exploded', message: '이 버전에 없는 MULTILEADER를 선·문자·블록으로 분해했습니다.', count: 11 },
        ]),
      );
      await settle();
      calls[1]!.reject(new EngineError('file.unrecognized', ''));
      await settle();
      const shown = (el: Element): string => {
        const copy = el.cloneNode(true) as Element;
        copy.querySelectorAll('[translate="no"]').forEach((x) => x.remove());
        return copy.textContent ?? '';
      };
      expect(document.documentElement.lang).toBe('en');
      expect(document.querySelector('.cv-loss summary')!.textContent).toBe('2 object(s) dropped · 11 object(s) converted');
      expect(shown($('#cv-results'))).not.toMatch(/[가-힣]/);
      expect(shown($('#cv-status'))).not.toMatch(/[가-힣]/);
      expect(document.title).not.toMatch(/[가-힣]/);
      expect(document.title).toBe('DWG Version Converter — Free Tool to Save to Older AutoCAD Versions | OpenCAD');
      expect(document.querySelector('meta[name="description"]')!.getAttribute('content')).toMatch(/^A free web tool that saves DWG and DXF drawings/);
      expect(document.querySelector('link[rel="canonical"]')!.getAttribute('href')).toBe('https://gyutae-kim.github.io/opencad-dwgdxf/dwg-version-converter/en/');
      const graph = JSON.parse(document.querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'];
      expect(graph[0]).toMatchObject({ name: 'OpenCAD DWG Version Converter', url: 'https://gyutae-kim.github.io/opencad-dwgdxf/dwg-version-converter/en/', inLanguage: 'en' });
      expect(graph[1].itemListElement.at(-1)).toMatchObject({ name: 'DWG version converter' });
      expect(root.querySelector('header .language-control')).not.toBeNull();
    } finally {
      dispose();
      history.replaceState(null, '', '/');
    }
  });

  it('쓰기 실패: 「이 형식으로 저장하지 못했습니다」와 날 글(lang=en, 옮기지 않음), 방문 통계는 열기 성공', async () => {
    pickFiles([mk('a.dwg')]);
    await settle();
    calls[0]!.reject(new EngineError('write', 'table writer failed'));
    await settle();
    const li = rows()[0]!;
    expect(li.querySelector('.cv-file-error')!.textContent).toBe('이 형식으로 저장하지 못했습니다.');
    const raw = li.querySelector<HTMLElement>('.cv-file-raw')!;
    expect([raw.textContent, raw.lang, raw.getAttribute('translate')]).toEqual(['table writer failed', 'en', 'no']);
    expect(analytics.opens[0]!.end).toBe('success');
    expect($('#cv-status').textContent).toBe('파일 1개를 모두 변환하지 못했습니다.');
  });
});
