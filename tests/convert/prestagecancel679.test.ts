// @vitest-environment jsdom
/**
 * 679차: DWG PDF 변환 쪽 파일이 엔진 요청 전 단계에 있을 때의 「목록 비우기」·「다시 …」(674차 다음 후보 ⓐ).
 * 674차는 비우기·다시 처리가 기다리는 엔진 요청이 있을 때만 워커를 끄게 했다(EngineClient.cancel). PDF 만들기는 엔진에 열기를 보내기 전에
 * 편집기 출력 길 조각을 받고(src/convert/pdf-page.ts lazyWork) 보관한 SHX 글꼴을 읽는다(src/convert/fonts.ts StoredShx.ready — 732차 전 PdfMaker.restoreFonts) — 그때 비우면
 * 끊을 요청이 없어, 전에는 그 단계가 끝난 뒤 버려진 차례의 열기를 그대로 보냈고 차례(src/convert/queue.ts — 한 번에 하나)가 그 변환 끝을 기다려
 * 비운 뒤 넣은 첫 파일이 「기다리는 중」으로 남았다.
 *  가) 진짜 쪽 HTML·진짜 쪽 모듈·진짜 lazyWork·PdfMaker + 붙잡는 가짜 엔진: 앞 단계 중 비우기·다시 처리 → 그 단계가 끝나면 새 차례의 파일만 열기를 보낸다
 *      (열기 기록 「이름:바이트 길이」 — 파일을 읽을 때마다 길이가 1씩 늘어 어느 차례의 열기인지 가른다), 대조: 비우지 않으면 그대로 연다
 *  나) 대조·가드: DWG 버전 변환 쪽의 바이트 읽기는 차례가 이미 거른다(queue.ts run — 읽은 뒤 live). 732차: 버전 변환도 보관한 SHX 글꼴을 읽는 단계가 생겨
 *      그 사이 비우면 PDF처럼 버려진 차례의 변환을 보내지 않는다(queue.ts ConvertQueue)
 *  다) PdfMaker·lazyWork 바로: 앞 단계 중 끊긴 만들기는 엔진 열기 없이 끝나고, 다음 만들기는 받은 조각·읽은 글꼴을 그대로 쓴다
 * 비우기·다시 처리와 넣기는 사용자 동작 둘이라 사이에 settle(0 ms 매크로태스크 — tests/convert/settle.ts)을 둔다.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConvertResult, OpenResult } from '../../src/app/engine';
import { mountConverter } from '../../src/convert/page';
import { PdfMaker, type PdfEngine, type PdfResult } from '../../src/convert/pdf-make';
import { lazyWork, mountPdfConverter, type PdfWork } from '../../src/convert/pdf-page';
import { PdfError, type PdfTarget } from '../../src/convert/pdf-rules';
import { settle } from './settle';

// 보관한 SHX 글꼴 읽기(app/fontstore.ts) — next가 있으면 그것을 기다린다
const fontGate = vi.hoisted(() => ({ next: undefined as Promise<{ name: string; data: Uint8Array }[]> | undefined }));
vi.mock('opencad-site-kit/analytics', () => ({
  beginOpen: () => ({ success: () => undefined, error: () => undefined }),
  trackExport: () => undefined,
}));
vi.mock('../../src/app/fontstore', () => ({ loadFonts: () => fontGate.next ?? Promise.resolve([{ name: 'gothic.shx', data: new Uint8Array([1]) }]) }));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const htmlOf = (page: string) => readFileSync(join(ROOT, page, 'index.html'), 'utf8');
const HTML = { convert: htmlOf('dwg-version-converter'), pdf: htmlOf('dwg-pdf-converter') };
const TARGET: PdfTarget = { range: 'layouts', color: 'drawing' };

interface Gate {
  promise: Promise<void>;
  open: () => void;
}
function gate(): Gate {
  let open!: () => void;
  const promise = new Promise<void>((ok) => (open = ok));
  return { promise, open };
}

/** 엔진에 간 열기·변환(「이름:바이트 길이」), 붙잡은 열기의 실패, 글꼴 넣기 수, 파일 읽기 수 */
let opens: string[] = [];
let held: (() => void)[] = [];
let shx = 0;
let reads = 0;
/** PdfMaker가 쓰는 가짜 엔진: 열기는 붙잡고, 끊기는 붙잡은 열기가 있을 때만 그것을 끝낸다(진짜 EngineClient.cancel과 같은 꼴) */
const engine: PdfEngine = {
  open: (name, data) => {
    opens.push(`${name}:${data.byteLength}`);
    return new Promise<OpenResult>((_ok, no) => void held.push(() => no(new Error('끊김'))));
  },
  build: () => new Promise(() => {}),
  closeDoc: () => {},
  shx: () => void shx++,
  cancel: () => {
    const had = held.length > 0;
    for (const f of held) f();
    held = [];
    return had;
  },
};

let page: { dispose(): void } | undefined;
function setHtml(html: string): HTMLElement {
  document.documentElement.innerHTML = new DOMParser().parseFromString(html, 'text/html').documentElement.innerHTML;
  return document.getElementById('app')!;
}
afterEach(() => {
  page?.dispose();
  page = undefined;
  fontGate.next = undefined;
  opens = [];
  held = [];
  shx = 0;
  reads = 0;
});

/** 파일(jsdom의 File에는 arrayBuffer가 없어 붙인다) — 읽을 때마다 길이가 1씩 는다. wait가 있으면 그것을 기다린 뒤 읽는다 */
const fileOf = (name: string, wait?: Promise<void>) =>
  Object.assign(new File(['1'], name), {
    arrayBuffer: async () => {
      if (wait) await wait;
      return new ArrayBuffer(++reads);
    },
  });

const $ = <E extends HTMLElement>(sel: string) => document.querySelector<E>(sel)!;
const status = () => $('#cv-status').textContent;
const rows = () => [...document.querySelectorAll('#cv-files > li .cv-file-name')].map((e) => e.textContent);
function add(...files: File[]): void {
  const input = $<HTMLInputElement>('#cv-input');
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  input.dispatchEvent(new Event('change'));
}
/** 설정을 다른 것으로 바꾸고 「다시 …」 단추를 누름 */
function rerunWithOther(): void {
  const other = document.querySelector<HTMLInputElement>('input[name="range"]:not(:checked)')!;
  other.checked = true;
  other.dispatchEvent(new Event('change', { bubbles: true }));
  $<HTMLButtonElement>('#cv-rerun').click();
}

type Stage = 'load' | 'fonts';
const STAGES: [what: string, stage: Stage][] = [
  ['조각 받기(lazyWork)', 'load'],
  ['SHX 글꼴 읽기(fonts.ts StoredShx)', 'fonts'],
];
/** PDF 쪽을 붙이고 그 단계를 붙잡는다(돌려준 문을 열면 그 단계가 끝남) */
function start(stage: Stage): Gate {
  const g = gate();
  if (stage === 'fonts') fontGate.next = g.promise.then(() => [{ name: 'gothic.shx', data: new Uint8Array([1]) }]);
  const work: PdfWork = lazyWork(async () => {
    if (stage === 'load') await g.promise;
    return new PdfMaker(engine);
  });
  page = mountPdfConverter(setHtml(HTML.pdf), work);
  return g;
}

describe('679차 가) PDF 변환 쪽 — 엔진 요청 전 단계에서 비우기·다시 처리', () => {
  it.each(STAGES)('%s 중 비움 → 그 단계가 끝나면 넣은 첫 파일만 엔진에 열기를 보낸다(버려진 차례의 열기 0)', async (_what, stage) => {
    const g = start(stage);
    add(fileOf('a.dwg'));
    await settle();
    expect(opens).toEqual([]);
    $<HTMLButtonElement>('#cv-clear').click();
    await settle();
    add(fileOf('b.dwg'));
    await settle();
    g.open();
    await settle();
    await settle();
    expect([opens, rows(), status()]).toEqual([['b.dwg:2'], ['b.dwg'], '파일 1개를 변환합니다.']);
  });

  it.each(STAGES)('%s 중 설정을 바꿔 다시 처리 → 그 단계가 끝나면 새 설정의 차례만 연다', async (_what, stage) => {
    const g = start(stage);
    add(fileOf('a.dwg'));
    await settle();
    rerunWithOther();
    await settle();
    g.open();
    await settle();
    await settle();
    expect([opens, rows()]).toEqual([['a.dwg:2'], ['a.dwg']]);
  });

  it.each(STAGES)('대조: %s 중 비우지 않음 → 그 단계가 끝나면 그 파일을 연다', async (_what, stage) => {
    const g = start(stage);
    add(fileOf('a.dwg'));
    await settle();
    g.open();
    await settle();
    await settle();
    expect([opens, shx]).toEqual([['a.dwg:1'], 1]);
  });
});

describe('679차 나) 대조·가드 — DWG 버전 변환 쪽의 바이트 읽기', () => {
  it('바이트 읽기 중 비움 → 읽기가 끝나도 버려진 차례는 변환에 가지 않고 넣은 첫 파일만 간다(차례가 이미 거름)', async () => {
    const converts: string[] = [];
    page = mountConverter(setHtml(HTML.convert), {
      convert: (name, data) => {
        converts.push(`${name}:${data.byteLength}`);
        return new Promise<ConvertResult>(() => {});
      },
      cancel: () => false,
    });
    const g = gate();
    add(fileOf('a.dwg', g.promise));
    await settle();
    $<HTMLButtonElement>('#cv-clear').click();
    await settle();
    add(fileOf('b.dwg'));
    await settle();
    g.open();
    await settle();
    await settle();
    expect([converts, rows()]).toEqual([['b.dwg:2'], ['b.dwg']]);
  });

  it('732차: 보관한 SHX 글꼴 읽기 중 비움 → 글꼴을 다 읽어도 버려진 차례는 변환에 가지 않고 넣은 첫 파일만 간다(글꼴은 한 번만 넣음)', async () => {
    const converts: string[] = [];
    let sent = 0;
    const g = gate();
    fontGate.next = g.promise.then(() => [{ name: 'gothic.shx', data: new Uint8Array([1]) }]);
    page = mountConverter(setHtml(HTML.convert), {
      convert: (name, data) => {
        converts.push(`${name}:${data.byteLength}`);
        return new Promise<ConvertResult>(() => {});
      },
      cancel: () => false,
      shx: () => void sent++,
    });
    add(fileOf('a.dwg'));
    await settle();
    $<HTMLButtonElement>('#cv-clear').click();
    await settle();
    add(fileOf('b.dwg'));
    await settle();
    g.open();
    await settle();
    await settle();
    expect([converts, rows(), sent]).toEqual([['b.dwg:2'], ['b.dwg'], 1]);
  });
});

describe('679차 다) PdfMaker·lazyWork 바로 — 앞 단계 중 끊기', () => {
  it('PdfMaker: 글꼴 읽기 중 끊음 → 그 만들기는 엔진 열기 없이 끝나고, 다음 만들기는 읽은 글꼴로 곧 연다', async () => {
    const g = gate();
    fontGate.next = g.promise.then(() => [{ name: 'gothic.shx', data: new Uint8Array([1]) }]);
    const maker = new PdfMaker(engine);
    let first: unknown;
    void maker.make(fileOf('a.dwg'), new ArrayBuffer(1), TARGET, () => {}).catch((x: unknown) => (first = x));
    await settle();
    maker.cancel();
    g.open();
    await settle();
    void maker.make(fileOf('b.dwg'), new ArrayBuffer(2), TARGET, () => {}).catch(() => {});
    await settle();
    expect([opens, shx, first instanceof PdfError]).toEqual([['b.dwg:2'], 1, true]);
  });

  it('lazyWork: 조각 받기 중 끊음 → 그 만들기는 받은 PDF 만들기에 넘기지 않고 끝나고, 다음 만들기는 받은 조각을 그대로 쓴다', async () => {
    const g = gate();
    let loads = 0;
    const made: string[] = [];
    const result: PdfResult = { blob: new Blob([new Uint8Array(5)], { type: 'application/pdf' }), name: 'a.pdf', pages: 1, range: 'layouts', notes: [] };
    const work = lazyWork(async () => {
      loads++;
      await g.promise;
      return { make: async (file: File) => (made.push(file.name), result), cancel: () => {} };
    });
    let first: unknown;
    void work.make(fileOf('a.dwg'), new ArrayBuffer(1), TARGET, () => {}).catch((x: unknown) => (first = x));
    await settle();
    work.cancel?.();
    g.open();
    await settle();
    await work.make(fileOf('b.dwg'), new ArrayBuffer(1), TARGET, () => {});
    expect([made, loads, first instanceof PdfError]).toEqual([['b.dwg'], 1, true]);
  });
});
