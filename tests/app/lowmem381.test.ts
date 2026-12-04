// @vitest-environment jsdom
/**
 * 381차: 메모리 부족 알림 견딤 감사(SKP 269·NC 253·STEP 267차와 같은 주제). 표는 docs/CHANGELOG.md 381차 절.
 * 큰 DWG·DXF를 열거나 편집·플롯·저장하다 기기 메모리가 모자라면 엔진 워커·앱에서 RangeError(「Array buffer allocation failed」·글 길이·Map 크기 넘침)가 난다.
 * 가) 그 실패가 명령행·알림에 영어 원문(「오류: Array buffer allocation failed」·「저장하지 못했습니다: …」)으로 보였다 — 381차가 고침: 사전에 통째로 있는
 *     안내 글 한 줄로(openerror.ts failureLine — 명령(run)·명령 밖(reportFailure)·저장·복구본 내려받기; 엔진 클라이언트는 워커가 잡은 메모리 실패를 code memory로).
 *     틀(「오류: {0}」) 안에 넣으면 번역층이 잡은 값을 옮기지 않아 다른 언어에서 한국어가 남는다 — 그래서 통째 글 한 줄.
 * 나) 새 도면의 첫 장면을 올리다 던지면 워커가 만든 그 문서가 워커에 남았다(381차가 고침 — 그 번호로 닫음). 공간 장면을 바꾸다 던지면 먼저 놓은 옛 장면이
 *     목록에 남았다(381차가 고침 — 놓은 옛 장면을 그 공간에서 빼고, 반쯤 올린 GPU 버퍼도 놓음. 옛 장면을 먼저 놓는 차례는 그대로 — 다시 짓기마다 최고 메모리를
 *     한 벌로; 리드 검토: 새 장면 뒤 놓기는 두 벌이라 되돌림). 편집 뒤 다시 그리기의 그 실패는 잡히지 않은 거부였다
 *     (알림으로). 응답한 적 있는 워커가 글 없이 멈추면 「모듈을 불러오지 못했습니다 — 인터넷 연결」로 알렸다(「작업이 멈췄습니다」+메모리 안내로, 워커는 전처럼 버림).
 * 다) 열기 오류 갈래: 음수·쓰레기 길이(Invalid array length)·호출 쌓기 넘침(깊은 중첩)을 메모리로 알렸다 — 파일 탓으로(DWG 읽기 io/dwg와 같게), 글 길이·Map/Set
 *     크기 넘침은 메모리로.
 * 실제로 큰 메모리를 잡지 않는다 — 가짜 엔진·가짜 렌더러·가짜 주소 만들기가 RangeError를 던진다. 진짜 시작 길(src/editor.ts startEditor — exportfail370 꼴).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { EngineError } from '../../src/app/engine';
import { MEMORY_TEXT, failureLine, isMemoryFailure, openErrorInfo } from '../../src/app/openerror';
import { rawMark } from '../../src/app/filetext';
import { toast } from '../../src/app/ui/dom';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { BoxList } from '../../src/render/displaylist';
import { catalogs } from '../../site/i18n.mjs';
import { settle } from '../polish/real-app';

/** 이미 있는 메모리 안내 원문(openerror.ts HINTS.memory — 다섯 언어 사전에 통째로 있다) */
const MEMORY = '파일이 너무 크거나 기기 메모리가 모자랄 수 있습니다. 다른 탭을 닫고 다시 열거나 컴퓨터에서 여십시오.';
const STOPPED = '도면을 읽던 작업이 멈췄습니다.';

/** 가짜 엔진을 시험마다 조절한다(저장·그리기 실패, 닫은 워커 문서 번호) */
const ctl = vi.hoisted(() => ({ closed: [] as number[], save: null as null | (() => Promise<never>), build: null as null | (() => Promise<unknown>) }));

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(exportfail370 꼴). 저장·그리기는 ctl이 정하면 그것, 닫기는 번호를 적는다
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save() {
      if (ctl.save) return ctl.save();
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    override async build(): Promise<never> {
      if (ctl.build) return (await ctl.build()) as never;
      throw new Error('build');
    }
    override closeDoc(id?: number): void {
      ctl.closed.push(id ?? -1);
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
// 모형 플롯 쪽은 장면으로 그린다 — 가짜 엔진은 장면이 없으니 빈 쪽(exportfail370 꼴 — 쪽 그림 SVG·주소는 진짜 길)
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), modelPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }) }));

// 진짜 공간 장면 바꾸기(나) — 앱 시험은 가짜 화면이라 장면을 짓지 않게 막는다
const realAddScene = DocState.prototype.addScene;

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
const local: (() => void)[] = [];
function stub(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  local.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

/** 다음 주소 만들기가 던질 것(없으면 만든다) */
let urlFail: Error | null = null;
const made: string[] = [];
const revoked = new Set<string>();
const downloads: string[] = [];
const intervals: unknown[] = [];

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
let st: DocState;
let print: MockInstance;
// 도면 글 표시(ft — U+2068·U+2069)는 빼고 본다(날 글자를 쓰지 않는다 — 공용 규칙 15번)
// 447차: 날 오류 글 표시(U+2066 — rawMark)도 뺀다(진짜 명령행은 그 자리를 lang 마디로 — 보이는 글에 표시 없음)
const ISO = new RegExp(`[${String.fromCharCode(0x2066)}${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g');
const lines = () => print.mock.calls.map((c) => String(c[0]).replace(ISO, ''));
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]).replace(ISO, ''));

const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => (d.getAttribute('aria-label') ?? '').startsWith(label)) ?? null;
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
async function press(label: string, text: string): Promise<void> {
  await vi.waitFor(() => expect(dlg(label), `상자 ${label}`).not.toBeNull(), { timeout: 5000 });
  button(dlg(label)!, text)!.click();
}
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
const sampleBytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
const sample = () => sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength) as ArrayBuffer;

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(URL, 'createObjectURL', () => {
    if (urlFail) throw urlFail;
    const u = `blob:t/${made.length + 1}`;
    made.push(u);
    return u;
  });
  patch(URL, 'revokeObjectURL', (u: string) => void revoked.add(u));
  patch(HTMLAnchorElement.prototype, 'click', function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(HTMLCanvasElement.prototype, 'toBlob', (cb: BlobCallback) => cb(null));
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await settle();
  st = (await app.openFile('opencad-sample.dxf', sample(), 'sample'))!;
  expect(st, '견본 도면 열기').toBeTruthy();
  await settle();
  print = vi.spyOn(app.cmd, 'print');
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  print?.mockClear();
  vi.mocked(toast).mockClear();
  downloads.length = 0;
  urlFail = null;
  ctl.save = null;
  ctl.build = null;
  ctl.closed.length = 0;
  unhandled.length = 0;
});

afterEach(async () => {
  closeDialogs();
  app.cancel(true);
  await settle();
  for (const f of local.splice(0).reverse()) f();
  vi.unstubAllGlobals();
  urlFail = null;
  ctl.save = null;
  ctl.build = null;
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect((app as unknown as { running: unknown }).running, '명령이 끝남').toBeNull();
  expect(app.active, '열려 있던 도면 그대로').toBe(st);
});

// ---------------------------------------------------------------------------
// 다) 열기 오류 갈래 — 메모리와 파일 탓을 섞지 않는다(순수 함수 표)
// ---------------------------------------------------------------------------

describe('다) 열기 오류 갈래(openErrorInfo) — 메모리와 파일 탓을 섞지 않는다', () => {
  it.each([
    ['Array buffer allocation failed', 'memory'],
    ['Out of memory', 'memory'],
    ['Data cannot be cloned, out of memory.', 'memory'],
    ['Invalid string length', 'memory'],
    ['Map maximum size exceeded', 'memory'],
    ['Set maximum size exceeded', 'memory'],
    ['Invalid array length', 'internal'],
    ['Maximum call stack size exceeded', 'internal'],
    ['Invalid typed array length: -1', 'internal'],
    ['Invalid array buffer length', 'internal'],
  ] as const)('「%s」 → %s', (detail, code) => {
    const info = openErrorInfo('internal', detail);
    expect(info.code).toBe(code);
    if (code === 'memory') expect(info).toMatchObject({ message: '메모리가 모자라 도면을 열지 못했습니다.', hint: MEMORY });
    // 447차: 엔진의 날 글은 날 글 표시(rawMark)로 — 화면에서 lang="en" 마디
    else expect(info.message).toBe(`파일을 열지 못했습니다: ${rawMark(detail)}`);
  });

  it('메모리 안내 글은 다섯 언어 사전에 통째로 있다(틀 안에 넣지 않아 번역층이 옮긴다)', () => {
    expect(MEMORY_TEXT).toBe(MEMORY);
    for (const l of ['en', 'ja', 'zh-CN', 'de']) expect(catalogs[l]![MEMORY], l).toBeTruthy();
  });

  it('failureLine: 메모리 실패(정규식·엔진 code memory)면 안내 글 한 줄, 아니면 부른 쪽 글', () => {
    const line = (m: string) => `오류: ${m}`;
    expect(failureLine(new RangeError('Array buffer allocation failed'), line)).toBe(MEMORY);
    expect(failureLine(new EngineError('memory', MEMORY), line)).toBe(MEMORY);
    expect(failureLine(new EngineError('worker', 'Uncaught RangeError: Array buffer allocation failed'), line)).toBe(MEMORY);
    // 447차: 부른 쪽 글에 끼우는 날 글은 날 글 표시(rawMark)로
    expect(failureLine(new RangeError('Invalid array length'), line)).toBe(`오류: ${rawMark('Invalid array length')}`);
    expect(failureLine('boom', line)).toBe(`오류: ${rawMark('boom')}`);
    expect(isMemoryFailure(new TypeError('Failed to fetch'))).toBe(false);
    expect(isMemoryFailure(null)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 엔진 클라이언트(진짜 EngineClient — 가짜 Worker, engine-worker-error 꼴)
// ---------------------------------------------------------------------------

class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  posted: unknown[] = [];
  terminated = false;
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: unknown) {
    this.posted.push(m);
  }
  terminate() {
    this.terminated = true;
  }
}
async function realClient() {
  FakeWorker.made = [];
  vi.stubGlobal('Worker', FakeWorker);
  const { EngineClient } = await vi.importActual<typeof import('../../src/app/engine')>('../../src/app/engine');
  return new EngineClient('fonts/');
}
const idOf = (w: FakeWorker) => (w.posted[1] as { id: number }).id;
const reply = (w: FakeWorker, data: unknown) => w.onmessage!({ data } as MessageEvent);

describe('가·나) 엔진 클라이언트 — 워커가 잡은 메모리 실패·글 없이 멈춘 워커', () => {
  it('워커가 잡은 메모리 실패(internal + 「Array buffer allocation failed」)는 code memory·안내 글로 끝낸다(저장·그리기·비교 열기가 그 글을 보인다)', async () => {
    const c = await realClient();
    const p = c.save(3, 'dwg', 'AC1032');
    const w = FakeWorker.made[0]!;
    reply(w, { type: 'error', id: idOf(w), code: 'internal', message: 'Array buffer allocation failed' });
    const e = (await p.catch((x: unknown) => x)) as EngineError;
    expect(e).toBeInstanceOf(Error);
    expect([e.code, e.message]).toEqual(['memory', MEMORY]);
    expect(openErrorInfo(e.code, e.message).message).toBe('메모리가 모자라 도면을 열지 못했습니다.');
  });

  it.each([
    ['internal', 'bad handle'],
    ['internal', 'Invalid array length'],
    ['dwg.corrupt', '손상된 DWG 파일입니다.'],
  ] as const)('대조: 메모리 밖 오류(%s 「%s」)는 받은 그대로', async (code, message) => {
    const c = await realClient();
    const p = c.build(1, '*Model_Space');
    const w = FakeWorker.made[0]!;
    reply(w, { type: 'error', id: idOf(w), code, message });
    const e = (await p.catch((x: unknown) => x)) as EngineError;
    expect([e.code, e.message]).toEqual([code, message]);
  });

  it('응답한 적 있는 워커가 글 없이 멈추면(메모리 부족 등) 「모듈을 불러오지 못했습니다」가 아니라 「작업이 멈췄습니다」+메모리 안내 — 그 워커는 버리고 다음 요청은 새 워커', async () => {
    const c = await realClient();
    const p = c.open('a.dxf', new ArrayBuffer(4));
    const w = FakeWorker.made[0]!;
    reply(w, { type: 'progress', id: idOf(w), stage: 'read', fraction: 0.5 });
    w.onerror!(new Event('error'));
    const e = (await p.catch((x: unknown) => x)) as EngineError;
    expect([e.code, e.message]).toEqual(['worker', STOPPED]);
    expect(openErrorInfo(e.code, e.message).hint).toBe(MEMORY);
    expect(w.terminated).toBe(true);
    void c.open('b.dxf', new ArrayBuffer(4)).catch(() => {});
    expect(FakeWorker.made.length).toBe(2);
  });

  it('대조: 한 번도 응답하지 않은 워커가 글 없이 멈추면(스크립트를 받지 못함) 전처럼 worker_load', async () => {
    const c = await realClient();
    const p = c.open('a.dxf', new ArrayBuffer(4));
    const w = FakeWorker.made[0]!;
    w.onerror!(new Event('error'));
    const e = (await p.catch((x: unknown) => x)) as EngineError;
    expect(e.code).toBe('worker_load');
    expect(w.terminated).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 가) 명령·명령 밖·저장 — 실제 앱
// ---------------------------------------------------------------------------

describe('가) 명령·명령 밖·저장에서 메모리가 모자라면 영어 원문이 아니라 안내 글 한 줄', () => {
  it('PREVIEW: 쪽 그림 주소를 만들다 메모리가 모자라면 「오류: Array buffer …」가 아니라 안내 글 — 상자 없음·명령 끝남, 다시 하면 미리보기가 뜬다', async () => {
    const es = vi.spyOn(app, 'ensureScene').mockResolvedValue(undefined);
    try {
      urlFail = new RangeError('Array buffer allocation failed');
      await app.run('PREVIEW');
      expect(errs()).toEqual([MEMORY]);
      expect(lines().join('\n')).not.toMatch(/allocation|RangeError/);
      expect(dlg('플롯 미리보기')).toBeNull();
      urlFail = null;
      const from = made.length;
      const run = app.run('PREVIEW');
      await vi.waitFor(() => expect(dlg('플롯 미리보기')).not.toBeNull(), { timeout: 5000 });
      await run;
      for (const img of [...dlg('플롯 미리보기')!.querySelectorAll('img')]) img.dispatchEvent(new Event('load'));
      document.querySelector('.dialog-back')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(made.slice(from).filter((u) => !revoked.has(u)), '거두지 않은 미리보기 주소').toEqual([]);
    } finally {
      es.mockRestore();
    }
  });

  it('대조: 메모리 밖 오류는 전처럼 「오류: …」', async () => {
    const es = vi.spyOn(app, 'ensureScene').mockResolvedValue(undefined);
    try {
      urlFail = new TypeError('boom');
      await app.run('PREVIEW');
      expect(errs()).toEqual(['오류: boom']);
    } finally {
      es.mockRestore();
    }
  });

  it('SAVEAS: 엔진이 쓰다 메모리가 모자라면 「저장하지 못했습니다: Array buffer …」가 아니라 안내 글 — 도면은 「저장됨」이 되지 않고, 다시 하면 저장된다', async () => {
    stub(window, 'showSaveFilePicker', undefined);
    st.session.dirty = true;
    ctl.save = async () => {
      throw new EngineError('internal', 'Array buffer allocation failed');
    };
    const run = app.run('SAVEAS');
    await press('다른 이름으로 저장', '저장');
    await run;
    expect(errs()).toEqual([MEMORY]);
    expect(st.session.dirty).toBe(true);
    expect(downloads).toEqual([]);
    ctl.save = null;
    const again = app.run('SAVEAS');
    await press('다른 이름으로 저장', '저장');
    await again;
    expect(downloads).toEqual(['opencad-sample.dxf']);
    expect(st.session.dirty, '다시 하면 저장').toBe(false);
  });

  it('명령 밖 공간 바꾸기(배치 탭): 배치를 그리다 메모리가 모자라면 「오류: Array buffer …」가 아니라 안내 글 — 공간은 모형 그대로', async () => {
    const lay = st.doc.layouts.find((l) => tableKey(l.blockName) !== tableKey(MODEL_SPACE));
    expect(lay, '견본의 배치').toBeTruthy();
    ctl.build = async () => {
      throw new RangeError('Array buffer allocation failed');
    };
    expect(await app.trySetSpace(lay!.blockName)).toBe(false);
    expect(errs()).toEqual([MEMORY]);
    expect(tableKey(st.space)).toBe(tableKey(MODEL_SPACE));
  });
});

// ---------------------------------------------------------------------------
// 나) 반쯤 만든 것이 남지 않고 열려 있던 도면은 그대로
// ---------------------------------------------------------------------------

describe('나) 반쯤 만든 장면·워커 문서가 남지 않고 열려 있던 도면은 그대로', () => {
  it('새 도면의 첫 장면을 올리다 메모리가 모자라면 열기 실패(메모리 글)로 끝나고 워커가 만든 그 문서를 닫는다 — 다시 열면 열린다', async () => {
    const before = app.docs.length;
    vi.mocked(DocState.prototype.addScene).mockImplementationOnce(() => {
      throw new RangeError('Array buffer allocation failed');
    });
    expect(await app.openFile('큰 도면.dxf', sample(), 'local')).toBeNull();
    await settle();
    expect(ctl.closed, '워커가 쥔 그 문서를 닫음').toHaveLength(1);
    expect(app.docs.length).toBe(before);
    expect(errs()).toEqual(['큰 도면.dxf — 메모리가 모자라 도면을 열지 못했습니다.']);
    expect(lines()).toContain(MEMORY);
    const again = await app.openFile('큰 도면.dxf', sample(), 'local');
    expect(again, '다시 열면 열린다').toBeTruthy();
    expect(ctl.closed).toHaveLength(1);
    expect(app.docs.length).toBe(before + 1);
    await app.close(again!, true);
    app.activate(st);
    await settle();
  });

  it('편집 뒤 다시 그리기에서 새 장면을 올리다 메모리가 모자라면 잡히지 않은 거부가 아니라 안내 글 — 도면은 그대로', async () => {
    ctl.build = async () => ({ list: {}, styles: [], layers: [], warnings: [] });
    vi.mocked(DocState.prototype.addScene).mockImplementationOnce(() => {
      throw new RangeError('Array buffer allocation failed');
    });
    await expect(app.edits.rebuild(st, MODEL_SPACE)).resolves.toBeUndefined();
    expect(errs()).toEqual([MEMORY]);
  });

  // 작은 장면 알림(가짜 렌더러에 올릴 표시 목록)
  const sceneMsg = () => ({ list: { minX: 0, minY: 0, maxX: 1, maxY: 1, entities: [] }, styles: [], layers: [], warnings: [] });

  it('편집 뒤 다시 그리기(진짜 addScene)에서 새 장면 만들기가 던지면 먼저 놓은 옛 장면을 그 공간에서 빼고(놓은 버퍼로 그리지 않음) 안내 글 — 반쯤 올린 새 버퍼도 놓는다', async () => {
    const gpus: object[] = [];
    const dispose = vi.fn();
    stub(app.view.renderer, 'upload', () => {
      const g = { n: gpus.length };
      gpus.push(g);
      return g;
    });
    stub(app.view.renderer, 'dispose', dispose);
    const key = tableKey(MODEL_SPACE);
    try {
      realAddScene.call(st, app.view.renderer, sceneMsg() as never, MODEL_SPACE);
      ctl.build = async () => sceneMsg();
      vi.mocked(DocState.prototype.addScene).mockImplementationOnce(realAddScene);
      vi.spyOn(BoxList, 'from').mockImplementationOnce(() => {
        throw new RangeError('Array buffer allocation failed');
      });
      await expect(app.edits.rebuild(st, MODEL_SPACE)).resolves.toBeUndefined();
      expect(st.scenes.has(key), '놓은 옛 장면이 목록에 남지 않음 — 그 공간은 빈다').toBe(false);
      expect(dispose.mock.calls, '옛 장면을 먼저 놓고, 반쯤 올린 새 버퍼도 놓음').toEqual([[gpus[0]], [gpus[1]]]);
      expect(errs()).toEqual([MEMORY]);
    } finally {
      st.scenes.delete(key);
    }
  });

  it('보통 다시 짓기(같은 공간 장면 바꾸기)는 장면 버퍼를 한 번에 한 벌만 쥔다 — 옛 장면을 먼저 놓고 새 장면을 만든다(아주 큰 도면의 최고 메모리)', () => {
    let live = 0;
    let peak = 0;
    const renderer = {
      upload: vi.fn(() => {
        live++;
        peak = Math.max(peak, live);
        return {};
      }),
      dispose: vi.fn(() => void live--),
    };
    const ds = new DocState(99, createNewDocument('metric'), 'u.dxf', 0, 0);
    for (let i = 0; i < 4; i++) realAddScene.call(ds, renderer as never, sceneMsg() as never, MODEL_SPACE);
    expect(ds.scenes.has(tableKey(MODEL_SPACE))).toBe(true);
    expect(peak, '살아 있는 장면 버퍼 최고치').toBe(1);
    expect(live).toBe(1);
  });
});
