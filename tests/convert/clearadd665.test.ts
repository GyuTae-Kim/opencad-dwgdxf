// @vitest-environment jsdom
/**
 * 665차: 변환 쪽(DWG 버전 변환·DWG PDF 변환 — 공통 몸 src/convert/tool.ts addFiles)의 「목록 비우기」 바로 뒤에 넣은 파일의 상태 글을
 * 진짜 쪽 HTML·진짜 쪽 모듈과 가짜 엔진으로 센다(STEP 487차에서 온 꼴). DWG 변환 쪽의 비우기는 엔진·PDF 만들기를 멈추지 않는다
 * (src/convert/queue.ts clear — 차례 번호 round만 올림): 비울 때 돌던 파일은 바이트 읽기·변환이 끝날 때까지 차례(FileQueue.busy)를 쥔다.
 * 지킬 것: 빈 목록에 넣은 파일은 「파일 N개를 변환합니다.」(「더 넣었습니다」는 돌고 있는 목록에 더할 때만 — 대조), 늦게 끝난 앞 파일의
 * 결과·실패는 새 목록 줄·끝 알림·경고 칸에 섞이지 않는다(차례 번호가 버린다 — 가드).
 * 비우기와 넣기는 사용자 동작 둘이라 사이에 settle(0 ms 매크로태스크 — tests/convert/settle.ts)을 둔다.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConvertResult } from '../../src/app/engine';
import { mountConverter } from '../../src/convert/page';
import type { PdfResult } from '../../src/convert/pdf-make';
import { mountPdfConverter } from '../../src/convert/pdf-page';
import { settle } from './settle';

vi.mock('opencad-site-kit/analytics', () => ({
  beginOpen: () => ({ success: () => undefined, error: () => undefined }),
  trackExport: () => undefined,
}));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const htmlOf = (page: string) => readFileSync(join(ROOT, page, 'index.html'), 'utf8');
const HTML = { convert: htmlOf('dwg-version-converter'), pdf: htmlOf('dwg-pdf-converter') };

/** 가짜 엔진이 붙잡은 일(이름 차례) — done/fail로 늦게 끝낸다 */
interface Pending {
  name: string;
  done: () => void;
  fail: () => void;
}
let pending: Pending[] = [];
const hold = <R>(name: string, make: () => R) => new Promise<R>((ok, no) => void pending.push({ name, done: () => ok(make()), fail: () => no(new Error('늦은 실패')) }));
const convertResult = (): ConvertResult => ({ data: new Uint8Array(4).fill(7), warnings: [], ms: 1, source: { format: 'dwg', version: 'AC1032', binary: false } });
const pdfResult = (name: string): PdfResult => ({ blob: new Blob([new Uint8Array(5)], { type: 'application/pdf' }), name, pages: 1, range: 'layouts', notes: [] });

type Page = 'convert' | 'pdf';
let page: { dispose(): void } | undefined;
function mount(which: Page): void {
  document.documentElement.innerHTML = new DOMParser().parseFromString(HTML[which], 'text/html').documentElement.innerHTML;
  pending = [];
  const root = document.getElementById('app')!;
  page =
    which === 'convert'
      ? mountConverter(root, { convert: (name) => hold(name, convertResult) })
      : mountPdfConverter(root, { make: (file) => hold(file.name, () => pdfResult(file.name.replace(/\.dwg$/, '.pdf'))) });
}
afterEach(() => {
  page?.dispose();
  page = undefined;
});

/** 파일(jsdom의 File에는 arrayBuffer가 없어 붙인다). held면 open()까지 바이트 읽기가 끝나지 않는다 */
function fileOf(name: string, held = false) {
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  const file = Object.assign(new File(['1'], name), {
    arrayBuffer: async () => {
      if (held) await gate;
      return new ArrayBuffer(1);
    },
  });
  return { file, open };
}

const $ = <E extends HTMLElement>(sel: string) => document.querySelector<E>(sel)!;
const status = () => $('#cv-status').textContent;
const rows = () => [...document.querySelectorAll('#cv-files > li .cv-file-name')].map((e) => e.textContent);
function add(...files: File[]): void {
  const input = $<HTMLInputElement>('#cv-input');
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  input.dispatchEvent(new Event('change'));
}
const clear = () => $<HTMLButtonElement>('#cv-clear').click();
/** 붙잡은 일 하나를 늦게 끝냄(ok — 결과, 아니면 실패) */
async function finish(name: string, ok: boolean): Promise<void> {
  const p = pending.find((x) => x.name === name)!;
  if (ok) p.done();
  else p.fail();
  await settle();
}

const PAGES: [what: string, which: Page][] = [
  ['DWG 버전 변환', 'convert'],
  ['DWG PDF 변환', 'pdf'],
];
/** 쪽 × 앞 파일이 멈춘 단계(변환 — 엔진에 넘김 / 바이트 읽기 — 엔진에 아직 안 넘김) */
const STATUS: [what: string, which: Page, held: boolean][] = PAGES.flatMap(([what, which]): [string, Page, boolean][] => [
  [`${what} · 엔진이 앞 파일을 변환하는 중`, which, false],
  [`${what} · 앞 파일 바이트를 읽는 중`, which, true],
]);
/** 쪽 × 늦게 온 것(결과·실패) */
const LATE: [what: string, which: Page, ok: boolean][] = PAGES.flatMap(([what, which]): [string, Page, boolean][] => [
  [`${what} · 앞 파일 결과가 늦게 옴`, which, true],
  [`${what} · 앞 파일 실패가 늦게 옴`, which, false],
]);

describe('665차 변환 쪽 「목록 비우기」 바로 뒤 넣기 — 상태 글', () => {
  it.each(STATUS)('%s에 비움 → 다음 동작으로 파일 하나 넣기: 「파일 1개를 변환합니다.」(빈 목록에 「더」 0)', async (_what, which, held) => {
    mount(which);
    const a = fileOf('a.dwg', held);
    add(a.file);
    await settle();
    expect(pending.map((p) => p.name)).toEqual(held ? [] : ['a.dwg']);
    clear();
    expect(status()).toBe('목록을 비웠습니다.');
    await settle();
    add(fileOf('b.dwg').file);
    expect(status()).toBe('파일 1개를 변환합니다.');
    expect(rows()).toEqual(['b.dwg']);
    // 앞 파일을 풀어 새 목록이 끝까지 돈다(바이트 읽기에서 멈춘 앞 파일은 엔진에 넘기지 않는다)
    if (held) {
      a.open();
      await settle();
    } else await finish('a.dwg', true);
    expect(pending.map((p) => p.name)).toEqual(held ? ['b.dwg'] : ['a.dwg', 'b.dwg']);
    await finish('b.dwg', true);
    expect(status()).toBe('파일 1개를 모두 변환했습니다.');
    expect(rows()).toEqual(['b.dwg']);
  });

  it.each(PAGES)('%s · 대조: 비우지 않고 도는 동안 더 넣기 — 「파일 1개를 더 넣었습니다.」(돌고 있는 목록)', async (_what, which) => {
    mount(which);
    add(fileOf('a.dwg').file);
    await settle();
    add(fileOf('b.dwg').file);
    expect(status()).toBe('파일 1개를 더 넣었습니다.');
    expect(rows()).toEqual(['a.dwg', 'b.dwg']);
  });

  it.each(PAGES)('%s · 대조: 앞 파일이 다 끝난 뒤 비우고 넣기 — 「파일 1개를 변환합니다.」', async (_what, which) => {
    mount(which);
    add(fileOf('a.dwg').file);
    await settle();
    await finish('a.dwg', true);
    expect(status()).toBe('파일 1개를 모두 변환했습니다.');
    clear();
    await settle();
    add(fileOf('b.dwg').file);
    expect(status()).toBe('파일 1개를 변환합니다.');
    expect(rows()).toEqual(['b.dwg']);
  });
});

describe('665차 변환 쪽 「목록 비우기」 뒤 늦게 끝난 앞 파일 — 새 목록에 섞이지 않음(가드)', () => {
  it.each(LATE)('%s: 새 목록 줄은 b.dwg 하나·끝 알림은 새 수·경고 칸 빔', async (_what, which, ok) => {
    mount(which);
    add(fileOf('a.dwg').file);
    await settle();
    clear();
    await settle();
    add(fileOf('b.dwg').file);
    await finish('a.dwg', ok);
    expect(rows()).toEqual(['b.dwg']);
    expect([document.querySelectorAll('.cv-ok').length, document.querySelectorAll('.cv-err, .cv-file-error').length]).toEqual([0, 0]);
    await finish('b.dwg', true);
    expect(rows()).toEqual(['b.dwg']);
    expect(status()).toBe('파일 1개를 모두 변환했습니다.');
    expect($('#cv-alert').textContent).toBe('');
    expect([document.querySelectorAll('.cv-ok').length, document.querySelectorAll('.cv-err, .cv-file-error').length]).toEqual([1, 0]);
  });
});
