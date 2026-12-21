// @vitest-environment jsdom
/**
 * 674차: 변환 쪽(DWG 버전 변환·DWG PDF 변환 — 공통 몸 src/convert/tool.ts)의 「목록 비우기」·「다시 …」가 돌던 엔진 일을 멈추는지(665차 다음 후보 ⓐ).
 * 엔진은 워커에서 메시지를 하나씩 끝까지 처리해 일 하나만 멈출 메시지가 없다 — 끊는 길은 그 워커를 끄는 것(EngineClient.cancel — 다음 요청이 새 워커를 띄움).
 * 전에는 비우기가 차례 번호만 올려(src/convert/queue.ts clear) 비운 뒤 넣은 첫 파일이 앞 파일 변환이 끝날 때까지 「기다리는 중」이었다.
 *  가) 진짜 쪽 HTML·진짜 쪽 모듈 + 끊을 수 있는 가짜 엔진(665차 clearadd665 틀): 비운 뒤 넣은 파일·다시 처리가 앞 일 끝을 기다리지 않고 곧 돈다,
 *      끊긴 앞 일의 실패는 새 목록 줄·끝 알림·경고 칸에 섞이지 않는다(665차 가드 그대로)
 *  나) 진짜 EngineClient + 가짜 Worker(engine-worker-error 틀): 기다리던 요청이 있을 때만 워커를 끄고 그 요청을 끝낸다, 다음 요청은 새 워커로,
 *      끈 워커의 늦은 응답은 새 요청에 닿지 않는다(449차 가드), 대조: 기다리는 요청이 없으면 워커를 그대로 둔다
 *  다) 진짜 PdfMaker + 가짜 엔진: 워커를 끈 뒤 다음 파일에 보관한 SHX 글꼴을 새 워커에 다시 넣는다(대조: 끄지 않았으면 다시 넣지 않음), lazyWork가 끊기를 넘긴다.
 *      732차: 버전 변환 차례(ConvertQueue)도 같은 글꼴 넣기(src/convert/fonts.ts)
 * 비우기·다시 처리와 넣기는 사용자 동작 둘이라 사이에 settle(0 ms 매크로태스크 — tests/convert/settle.ts)을 둔다.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ConvertResult, EngineClient, EngineError, type OpenResult } from '../../src/app/engine';
import { mountConverter } from '../../src/convert/page';
import { PdfMaker, type PdfEngine, type PdfResult } from '../../src/convert/pdf-make';
import { lazyWork, mountPdfConverter } from '../../src/convert/pdf-page';
import { ConvertQueue } from '../../src/convert/queue';
import { DEFAULT_TARGET, targetOf } from '../../src/convert/rules';
import { settle } from './settle';

vi.mock('opencad-site-kit/analytics', () => ({
  beginOpen: () => ({ success: () => undefined, error: () => undefined }),
  trackExport: () => undefined,
}));
// 보관한 SHX 글꼴 하나(편집기에서 불러 둔 것 — app/fontstore.ts)
vi.mock('../../src/app/fontstore', () => ({ loadFonts: async () => [{ name: 'gothic.shx', data: new Uint8Array([1, 2, 3]) }] }));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const htmlOf = (page: string) => readFileSync(join(ROOT, page, 'index.html'), 'utf8');
const HTML = { convert: htmlOf('dwg-version-converter'), pdf: htmlOf('dwg-pdf-converter') };

/** 가짜 엔진이 붙잡은 일(이름 차례) — done/fail로 늦게 끝낸다. 끊기(cancel)는 끝나지 않은 일을 모두 실패로 끝낸다 */
interface Pending {
  name: string;
  done: () => void;
  fail: () => void;
}
let pending: Pending[] = [];
let cancels = 0;
const hold = <R>(name: string, make: () => R) => new Promise<R>((ok, no) => void pending.push({ name, done: () => ok(make()), fail: () => no(new Error('끊김')) }));
const cancel = () => {
  cancels++;
  for (const p of pending) p.fail();
  return true;
};
const convertResult = (): ConvertResult => ({ data: new Uint8Array(4).fill(7), warnings: [], ms: 1, source: { format: 'dwg', version: 'AC1032', binary: false } });
const pdfResult = (name: string): PdfResult => ({ blob: new Blob([new Uint8Array(5)], { type: 'application/pdf' }), name, pages: 1, range: 'layouts', notes: [] });

type Page = 'convert' | 'pdf';
let page: { dispose(): void } | undefined;
function mount(which: Page): void {
  document.documentElement.innerHTML = new DOMParser().parseFromString(HTML[which], 'text/html').documentElement.innerHTML;
  pending = [];
  cancels = 0;
  const root = document.getElementById('app')!;
  page =
    which === 'convert'
      ? mountConverter(root, { convert: (name) => hold(name, convertResult), cancel })
      : mountPdfConverter(root, { make: (file) => hold(file.name, () => pdfResult(file.name.replace(/\.dwg$/, '.pdf'))), cancel });
}
afterEach(() => {
  page?.dispose();
  page = undefined;
  vi.unstubAllGlobals();
  FakeWorker.made = [];
});

/** 파일(jsdom의 File에는 arrayBuffer가 없어 붙인다) */
const fileOf = (name: string) => Object.assign(new File(['1'], name), { arrayBuffer: async () => new ArrayBuffer(1) });

const $ = <E extends HTMLElement>(sel: string) => document.querySelector<E>(sel)!;
const status = () => $('#cv-status').textContent;
const rows = () => [...document.querySelectorAll('#cv-files > li .cv-file-name')].map((e) => e.textContent);
const errors = () => document.querySelectorAll('.cv-err, .cv-file-error').length;
function add(...files: File[]): void {
  const input = $<HTMLInputElement>('#cv-input');
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  input.dispatchEvent(new Event('change'));
}
/** 붙잡은 일 가운데 끝나지 않은 마지막 것을 끝냄 */
async function finishLast(name: string): Promise<void> {
  const p = pending.filter((x) => x.name === name).at(-1)!;
  p.done();
  await settle();
}
/** 설정을 다른 것으로 바꾸고 「다시 …」 단추를 누름 */
function rerunWithOther(): void {
  const other = document.querySelector<HTMLInputElement>('input[name="target"]:not(:checked), input[name="range"]:not(:checked)')!;
  other.checked = true;
  other.dispatchEvent(new Event('change', { bubbles: true }));
  $<HTMLButtonElement>('#cv-rerun').click();
}

const PAGES: [what: string, which: Page][] = [
  ['DWG 버전 변환', 'convert'],
  ['DWG PDF 변환', 'pdf'],
];

describe('674차 가) 변환 쪽 비우기·다시 처리가 돌던 엔진 일을 끊음', () => {
  it.each(PAGES)('%s · 엔진이 앞 파일을 변환하는 중에 비움 → 넣은 첫 파일이 앞 파일 끝을 기다리지 않고 곧 돈다', async (_what, which) => {
    mount(which);
    add(fileOf('a.dwg'));
    await settle();
    expect(pending.map((p) => p.name)).toEqual(['a.dwg']);
    $<HTMLButtonElement>('#cv-clear').click();
    await settle();
    add(fileOf('b.dwg'));
    await settle();
    // 앞 파일(a)을 끝내지 않았는데 b가 엔진에 갔다 — 비우기가 앞 일을 한 번 끊었다
    expect([pending.map((p) => p.name), cancels]).toEqual([['a.dwg', 'b.dwg'], 1]);
    expect(status()).toBe('파일 1개를 변환합니다.');
    await finishLast('b.dwg');
    // 끊긴 앞 일의 실패는 새 목록에 섞이지 않는다(665차 가드)
    expect([rows(), status(), $('#cv-alert').textContent, errors()]).toEqual([['b.dwg'], '파일 1개를 모두 변환했습니다.', '', 0]);
  });

  it.each(PAGES)('%s · 앞 파일을 변환하는 중에 설정을 바꿔 다시 처리 → 앞 일을 끊고 곧 새 설정으로', async (_what, which) => {
    mount(which);
    add(fileOf('a.dwg'));
    await settle();
    rerunWithOther();
    await settle();
    // 첫 일을 끝내지 않았는데 같은 파일이 새 설정으로 다시 엔진에 갔다
    expect([pending.map((p) => p.name), cancels]).toEqual([['a.dwg', 'a.dwg'], 1]);
    await finishLast('a.dwg');
    expect([rows(), status(), $('#cv-alert').textContent, errors()]).toEqual([['a.dwg'], '파일 1개를 모두 변환했습니다.', '', 0]);
  });
});

/** 가짜 Worker(engine-worker-error 틀) — 보낸 것을 적고 응답은 시험이 손으로 */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onmessageerror: ((ev: Event) => void) | null = null;
  posted: { type: string; id?: number }[] = [];
  terminated = false;
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: { type: string; id?: number }) {
    this.posted.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  /** 변환 끝 응답 */
  reply(id: number) {
    this.onmessage!({ data: { type: 'converted', id, data: new ArrayBuffer(2), warnings: [], ms: 1, source: { format: 'dwg', version: 'AC1032', binary: false } } } as MessageEvent);
  }
}
const target = { format: 'dwg' as const, version: 'AC1032' };

describe('674차 나) EngineClient.cancel — 워커 끄기', () => {
  it('변환을 기다리는 중: 워커를 끄고 그 요청을 끝냄 → 다음 변환은 새 워커(init부터)로, 끈 워커의 늦은 응답은 새 요청에 닿지 않음', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const p = c.convert('a.dwg', new ArrayBuffer(4), target);
    const w = FakeWorker.made[0]!;
    expect(c.cancel()).toBe(true);
    expect(w.terminated).toBe(true);
    const e = await p.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(EngineError);
    let second: ConvertResult | undefined;
    void c.convert('b.dwg', new ArrayBuffer(4), target).then((r) => (second = r));
    expect(FakeWorker.made.length).toBe(2);
    const w2 = FakeWorker.made[1]!;
    expect(w2.posted.map((m) => m.type)).toEqual(['init', 'convert']);
    // 끈 워커가 늦게 앞 요청(1)·새 요청 번호(2)로 답해도 버린다
    w.reply(1);
    w.reply(2);
    await settle();
    expect(second).toBeUndefined();
    w2.reply(w2.posted[1]!.id!);
    await settle();
    expect(second?.data.length).toBe(2);
  });

  it('대조: 기다리는 요청이 없으면(변환이 끝난 뒤 비우기) 워커를 그대로 둔다', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const p = c.convert('a.dwg', new ArrayBuffer(4), target);
    const w = FakeWorker.made[0]!;
    w.reply(w.posted[1]!.id!);
    await p;
    expect(c.cancel()).toBe(false);
    expect([w.terminated, FakeWorker.made.length]).toEqual([false, 1]);
  });
});

/** PdfMaker가 쓰는 가짜 엔진: 열기는 붙잡고, 글꼴 넣기를 세고, 끊기는 붙잡은 열기를 끝낸다(stops — 워커를 껐는가) */
function pdfEngine(stops: boolean) {
  const shx: number[] = [];
  const engine: PdfEngine = {
    open: (name) => hold<OpenResult>(name, () => ({}) as OpenResult),
    build: () => new Promise(() => {}),
    closeDoc: () => {},
    shx: (files) => void shx.push(files.length),
    cancel: () => {
      for (const p of pending) p.fail();
      return stops;
    },
  };
  return { engine, shx };
}

describe('674차 다) PDF 만들기 — 워커를 끈 뒤 보관한 SHX 글꼴 다시 넣기', () => {
  it('열기를 기다리는 중 끊음 → 다음 파일은 글꼴을 새 워커에 다시 넣는다', async () => {
    pending = [];
    const { engine, shx } = pdfEngine(true);
    const maker = new PdfMaker(engine);
    const first = maker.make(fileOf('a.dwg'), new ArrayBuffer(1), { range: 'layouts', color: 'drawing' }, () => {}).catch((x: unknown) => x);
    await settle();
    expect(shx).toEqual([1]);
    maker.cancel();
    expect(await first).toBeInstanceOf(Error);
    void maker.make(fileOf('b.dwg'), new ArrayBuffer(1), { range: 'layouts', color: 'drawing' }, () => {}).catch(() => {});
    await settle();
    expect([shx, pending.map((p) => p.name)]).toEqual([[1, 1], ['a.dwg', 'b.dwg']]);
  });

  it('대조: 엔진이 워커를 끄지 않았으면(돌던 일 없음) 글꼴을 다시 넣지 않는다', async () => {
    pending = [];
    const { engine, shx } = pdfEngine(false);
    const maker = new PdfMaker(engine);
    void maker.make(fileOf('a.dwg'), new ArrayBuffer(1), { range: 'layouts', color: 'drawing' }, () => {}).catch(() => {});
    await settle();
    maker.cancel();
    void maker.make(fileOf('b.dwg'), new ArrayBuffer(1), { range: 'layouts', color: 'drawing' }, () => {}).catch(() => {});
    await settle();
    expect(shx).toEqual([1]);
  });

  it('732차 버전 변환 차례도 — 변환을 기다리는 중 끊어 워커를 껐으면 다음 파일은 보관한 글꼴을 새 워커에 다시 넣는다(대조: 끄지 않았으면 다시 넣지 않음)', async () => {
    for (const stops of [true, false]) {
      pending = [];
      const shx: number[] = [];
      const cancel = () => {
        for (const p of pending) p.fail();
        return stops;
      };
      const q = new ConvertQueue({ convert: (name) => hold(name, convertResult), shx: (files) => void shx.push(files.length), cancel }, targetOf(DEFAULT_TARGET)!);
      q.add([fileOf('a.dwg')]);
      await settle();
      expect(shx).toEqual([1]);
      q.clear();
      q.cancel();
      q.add([fileOf('b.dwg')]);
      await settle();
      expect([shx, pending.map((p) => p.name)], stops ? '워커를 끔' : '워커를 둠').toEqual([stops ? [1, 1] : [1], ['a.dwg', 'b.dwg']]);
    }
  });

  it('lazyWork: 받기 전 끊기는 아무것도 안 함, 받은 뒤에는 받은 PDF 만들기에 넘김', async () => {
    let inner = 0;
    const work = lazyWork(async () => ({ make: async () => pdfResult('a.pdf'), cancel: () => void inner++ }));
    work.cancel?.();
    expect(inner).toBe(0);
    await work.make(fileOf('a.dwg'), new ArrayBuffer(1), { range: 'layouts', color: 'drawing' }, () => {});
    work.cancel?.();
    expect(inner).toBe(1);
  });
});
