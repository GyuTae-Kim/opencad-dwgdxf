// @vitest-environment jsdom
/**
 * 370차: 내보내기·복사·저장 실패 견딤 감사(STEP 257·SKP 259차와 같은 주제 — 369차 저장소 실패의 짝). 표는 docs/CHANGELOG.md 370차 절.
 * 사용자가 저장(파일로)·그림 내보내기·플롯(미리보기·인쇄)·복사·붙여넣기·전체 화면을 했는데 브라우저가 거절하거나 실패해도
 * (가) 잡히지 않은 예외·거부 0, (나) 알아볼 글(이미 있는 실패 원문 — 사용자가 취소한 저장 창은 조용히), (다) 명령이 끝나고 다시 할 수 있음,
 * (라) 저장에 실패하면 도면은 「저장됨」이 되지 않음, (마) 만든 임시 주소(createObjectURL)는 거둔다(어떻게 닫든·실패 길 포함).
 * 진짜 시작 길(src/editor.ts startEditor — 셸·명령행·모든 명령, listeners364 꼴)에서 견본 도면을 열고 명령·단추를 해 본다.
 * 369차가 남긴 것: AUTOSAVENOW가 자동 저장에 실패해도 「없습니다」라고 하던 것·새 판 바꾸기가 까닭 없이 새로 고치지 않던 것 — 새 원문 하나(다섯 언어).
 * 가짜(저장 창·클립보드·전체 화면·캔버스·주소·IndexedDB)는 시험마다 세우고 끝에 원래 서술자로 돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { closeMenu, toast } from '../../src/app/ui/dom';
import { commandLineMenu } from '../../src/app/ctxmenu';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { applyUpdate } from '../../src/app/pwa-app';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기와 그림 내보내기(PNGOUT 등)가 쓰는 GL 캔버스만 더한다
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
  // 워커 대신 DXF 읽기로 문서를 돌려주고, 저장은 작은 DXF 바이트(SAVEAS·자동 저장이 쓴다 — storage369 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 대화 상자·메뉴는 진짜, 알림(toast)만 가짜(알림 글을 본다)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 새 판 바꾸기(applyUpdate)는 진짜, 서비스 워커 등록·주소 인자만 가짜
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
// 모형 플롯 쪽은 장면으로 그린다 — 가짜 엔진은 장면이 없으니 빈 쪽(용지만)을 돌려준다(쪽 그림 SVG·주소는 진짜 길)
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), modelPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }) }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
/** 이 시험이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
/** 시험 하나 동안만(afterEach에서 원래대로) */
const local: (() => void)[] = [];
function stub(o: object, name: string, value: unknown, getter = false): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, getter ? { configurable: true, get: value as () => unknown } : { configurable: true, writable: true, value });
  local.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

/** 만든 임시 주소·거둔 주소·내려받은 파일 이름 */
const made: string[] = [];
const revoked = new Set<string>();
const downloads: string[] = [];
let urlFails = false;
const intervals: unknown[] = [];

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
let st: DocState;
let print: MockInstance;
const lines = () => print.mock.calls.map((c) => String(c[0]));
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]));
const toasts = () => vi.mocked(toast).mock.calls.map((c): [string, unknown] => [String(c[0]), c[1]]);

const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => (d.getAttribute('aria-label') ?? '').startsWith(label)) ?? null;
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
/** 그 이름의 상자가 뜨면 그 단추를 누른다 */
async function press(label: string, text: string): Promise<void> {
  await vi.waitFor(() => expect(dlg(label), `상자 ${label}`).not.toBeNull(), { timeout: 5000 });
  button(dlg(label)!, text)!.click();
}
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
/** 클립보드(navigator.clipboard): undefined면 없음(보안 문맥이 아님·iframe) */
const clipboard = (v: unknown) => stub(navigator, 'clipboard', () => v, true);
const denied = () => Promise.reject(new DOMException('Document is not focused.', 'NotAllowedError'));

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  // 주소: 만든 것·거둔 것을 센다(jsdom에는 없다)
  patch(URL, 'createObjectURL', () => {
    if (urlFails) throw new RangeError('Out of memory');
    const u = `blob:t/${made.length + 1}`;
    made.push(u);
    return u;
  });
  patch(URL, 'revokeObjectURL', (u: string) => void revoked.add(u));
  patch(HTMLAnchorElement.prototype, 'click', function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  patch(window, 'print', vi.fn());
  // 캔버스: 2D 문맥 없음(JPEG·BMP), toBlob은 null(캔버스가 휴대폰 한도보다 큼 — PNG)
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(HTMLCanvasElement.prototype, 'toBlob', (cb: BlobCallback) => cb(null));
  // 자동 저장 시계는 끝에 거둔다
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
  // 가짜 화면에는 GL이 없다 — 장면은 짓지 않는다(listeners364 꼴)
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await settle();
  const bytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  st = (await app.openFile('opencad-sample.dxf', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'sample'))!;
  expect(st, '견본 도면 열기').toBeTruthy();
  await settle();
  // 플롯은 장면이 없어도 지금 화면 범위로 쪽을 만든다(가짜 엔진은 그리기를 하지 않는다)
  vi.spyOn(app, 'ensureScene').mockResolvedValue(undefined);
  print = vi.spyOn(app.cmd, 'print');
});

afterAll(async () => {
  // 내려받기가 1초 뒤 거두는 주소까지 기다린 뒤 가짜를 돌린다(조건 기다림 — 공용 규칙 13번)
  await vi.waitFor(() => expect(made.filter((u) => !revoked.has(u)), '거두지 않은 임시 주소').toEqual([]), { timeout: 4000 });
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  print.mockClear();
  vi.mocked(toast).mockClear();
  downloads.length = 0;
  urlFails = false;
  unhandled.length = 0;
});

afterEach(async () => {
  closeMenu();
  activeEditor()?.cancel();
  closeDialogs();
  app.cancel(true);
  await settle();
  for (const f of local.splice(0).reverse()) f();
  urlFails = false;
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect((app as unknown as { running: unknown }).running, '명령이 끝남').toBeNull();
});

// ---------------------------------------------------------------------------
// 가) 저장 — 저장 창·고른 파일에 쓰기·내려받기
// ---------------------------------------------------------------------------

type Picker = (o: unknown) => Promise<unknown>;
const handle = (w: { create?: () => Promise<never>; write?: () => Promise<never> }) => ({
  name: 'picked.dxf',
  createWritable: w.create ?? (async () => ({ write: w.write ?? (async () => {}), close: async () => {} })),
});

describe('가) 저장(SAVEAS·QSAVE) — 실패하면 까닭을 알리고 도면은 「저장됨」이 되지 않는다', () => {
  beforeEach(() => {
    st.session.dirty = true;
  });
  async function saveAs(picker: Picker | undefined): Promise<void> {
    stub(window, 'showSaveFilePicker', picker);
    const run = app.run('SAVEAS');
    await press('다른 이름으로 저장', '저장');
    await run;
  }

  it('저장 창이 SecurityError(다른 사이트에 넣은 iframe — 창을 띄울 수 없음)면 「취소」가 아니라 까닭을 알리고 내려받기로 저장한다', async () => {
    await saveAs(async () => {
      throw new DOMException("Cross origin sub frames aren't allowed to show a file picker.", 'SecurityError');
    });
    expect(lines()).not.toContain('저장을 취소했습니다.');
    expect(errs().some((l) => l.startsWith('파일에 쓰지 못해 내려받기로 저장합니다: '))).toBe(true);
    expect(downloads).toEqual(['opencad-sample.dxf']);
    expect(st.session.dirty, '내려받았으니 저장됨').toBe(false);
  });

  it('저장 창이 NotAllowedError(사용자 활성화 없음)여도 같다', async () => {
    await saveAs(async () => {
      throw new DOMException('Must be handling a user gesture to show a file picker.', 'NotAllowedError');
    });
    expect(downloads).toEqual(['opencad-sample.dxf']);
    expect(st.session.dirty).toBe(false);
  });

  it('대조: 사용자가 저장 창을 닫으면(AbortError) 조용히 취소 — 실패 알림·내려받기 없음, 도면은 바뀐 채', async () => {
    await saveAs(async () => {
      throw new DOMException('The user aborted a request.', 'AbortError');
    });
    expect(lines()).toContain('저장을 취소했습니다.');
    expect(errs()).toEqual([]);
    expect(downloads).toEqual([]);
    expect(st.session.dirty).toBe(true);
  });

  it.each([
    ['createWritable이 NotAllowedError(권한을 잃음)', { create: () => denied() as Promise<never> }],
    ['write가 QuotaExceededError(디스크 가득 참)', { write: () => Promise.reject(new DOMException('The quota has been exceeded.', 'QuotaExceededError')) as Promise<never> }],
  ] as const)('대조: 고른 파일에 쓰기 — %s → 까닭을 알리고 내려받기로 저장', async (_n, w) => {
    await saveAs(async () => handle(w));
    expect(errs().some((l) => l.startsWith('파일에 쓰지 못해 내려받기로 저장합니다: '))).toBe(true);
    expect(downloads).toEqual(['picked.dxf']);
    expect(st.session.dirty).toBe(false);
  });

  it('대조: 내려받기 주소를 만들지 못하면(메모리) 명령 오류로 알리고 도면은 「저장됨」이 되지 않는다 — 다시 저장할 수 있다', async () => {
    // 명령 오류는 App.run이 console.error로도 남긴다(설계) — 이 시험이 일부러 낸 메모리 실패 한 번을 받아 단언한다(454차: 받지 않아 CI 로그에 12줄)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    urlFails = true;
    try {
      await saveAs(undefined);
      expect(logged.mock.calls.map((c) => (c[0] instanceof Error ? `${c[0].name}: ${c[0].message}` : String(c[0])))).toEqual(['RangeError: Out of memory']);
    } finally {
      logged.mockRestore();
    }
    // 381차: 메모리 실패(RangeError Out of memory)는 영어 원문 「오류: Out of memory」가 아니라 이미 있는 안내 글 한 줄(openerror.ts failureLine)
    expect(errs()).toContain('파일이 너무 크거나 기기 메모리가 모자랄 수 있습니다. 다른 탭을 닫고 다시 열거나 컴퓨터에서 여십시오.');
    expect(lines().some((l) => l.includes('형식으로 저장했습니다'))).toBe(false);
    expect(st.session.dirty).toBe(true);
    urlFails = false;
    await saveAs(undefined);
    expect(st.session.dirty, '다시 하면 저장').toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 나) 그림 내보내기·플롯
// ---------------------------------------------------------------------------

describe('나) 그림 내보내기(PNGOUT·JPGOUT·BMPOUT)·플롯(미리보기·인쇄)', () => {
  it.each(['PNGOUT', 'JPGOUT', 'BMPOUT'])('%s: 캔버스가 그림을 내주지 않으면(toBlob null·2D 문맥 없음) 알리고 끝난다 — 성공 글·내려받기 없음', async (name) => {
    await app.run(name);
    expect(errs()).toEqual(['그림을 만들지 못했습니다']);
    expect(lines().some((l) => l.startsWith('지금 화면을'))).toBe(false);
    expect(downloads).toEqual([]);
  });

  it('PREVIEW: 미리보기 상자를 Esc로 닫아도 쪽 그림 주소를 거둔다(그림을 읽은 뒤)', async () => {
    const from = made.length;
    const run = app.run('PREVIEW');
    await vi.waitFor(() => expect(dlg('플롯 미리보기')).not.toBeNull(), { timeout: 5000 });
    await run;
    const imgs = [...dlg('플롯 미리보기')!.querySelectorAll('img')];
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) img.dispatchEvent(new Event('load'));
    document.querySelector('.dialog-back')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(dlg('플롯 미리보기')).toBeNull();
    const mine = made.slice(from);
    expect(mine.length).toBe(imgs.length);
    expect(mine.filter((u) => !revoked.has(u)), '거두지 않은 미리보기 주소').toEqual([]);
  });

  it('PLOT 브라우저 인쇄: 쪽 그림을 읽지 못해도(error) 인쇄 창으로 넘어가고 명령이 끝난다 — 인쇄 뒤 주소를 거둔다', async () => {
    const from = made.length;
    const run = app.run('PLOT');
    await vi.waitFor(() => expect(dlg('플롯')).not.toBeNull(), { timeout: 5000 });
    const device = dlg('플롯')!.querySelector<HTMLSelectElement>('select[aria-label="프린터/플로터 이름"]')!;
    device.value = 'print';
    device.dispatchEvent(new Event('change', { bubbles: true }));
    button(dlg('플롯')!, '확인')!.click();
    try {
      await vi.waitFor(() => expect(document.querySelector('#mgr-print img')).not.toBeNull(), { timeout: 5000 });
      for (const img of document.querySelectorAll('#mgr-print img')) img.dispatchEvent(new Event('error'));
      await vi.waitFor(() => expect(lines()).toContain('브라우저 인쇄 창에 1쪽을 보냈습니다.'), { timeout: 2000 });
      await run;
      expect(window.print).toHaveBeenCalled();
      window.dispatchEvent(new Event('afterprint'));
      expect(document.querySelector('#mgr-print')).toBeNull();
      expect(made.slice(from).filter((u) => !revoked.has(u))).toEqual([]);
    } finally {
      // 고치기 전에는 그림 읽기를 끝없이 기다린다 — 남은 인쇄 영역을 치운다
      document.querySelector('#mgr-print')?.remove();
      for (const u of made.slice(from)) revoked.add(u);
    }
  });
});

// ---------------------------------------------------------------------------
// 다) 복사·붙여넣기
// ---------------------------------------------------------------------------

describe('다) 복사·붙여넣기 — 클립보드가 없거나(보안 문맥 아님·iframe) 거절해도 알린다', () => {
  async function dimCompareCopy(): Promise<void> {
    void app.run('DIMSTYLE');
    await vi.waitFor(() => expect(button(document, '비교...')).not.toBeNull(), { timeout: 5000 });
    button(document, '비교...')!.click();
    await press('치수 스타일 비교', '클립보드로 복사');
    await settle();
  }

  it('치수 스타일 비교 「클립보드로 복사」: 클립보드가 없으면 알린다', async () => {
    clipboard(undefined);
    await dimCompareCopy();
    expect(toasts()).toContainEqual(['이 브라우저에서는 클립보드에 쓸 수 없습니다.', 'warn']);
  });

  it('치수 스타일 비교 「클립보드로 복사」: 거절(NotAllowedError)이면 알린다', async () => {
    clipboard({ writeText: denied });
    await dimCompareCopy();
    expect(toasts()).toContainEqual(['클립보드에 쓰지 못했습니다.', 'warn']);
  });

  /** 글 편집기를 열고 바로 가기 메뉴의 항목을 고른다 */
  async function editorMenu(...labels: string[]): Promise<HTMLElement> {
    if (!activeEditor()) void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'abc', height: 2.5, style: 'Standard' });
    await vi.waitFor(() => expect(document.querySelector('.te-box')).not.toBeNull(), { timeout: 5000 });
    const box = document.querySelector<HTMLElement>('.te-box')!;
    for (const l of labels) {
      box.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
      const item = [...document.querySelectorAll<HTMLButtonElement>('.menu [role="menuitem"]')].find((b) => (b.textContent ?? '').startsWith(l));
      expect(item, `메뉴 ${l}`).toBeTruthy();
      item!.click();
      await settle();
    }
    return box;
  }

  it('글 편집기 「붙여넣기」: 클립보드가 없으면 알린다(전에는 아무 글 없음)', async () => {
    clipboard(undefined);
    await editorMenu('붙여넣기');
    expect(errs()).toContain('브라우저가 클립보드 읽기를 허용하지 않습니다. Ctrl+V로 붙여넣으십시오.');
  });

  it('글 편집기 「붙여넣기」: 읽기 함수가 없으면(readText 없음) 던지지 않고 알린다', async () => {
    clipboard({});
    await editorMenu('붙여넣기');
    expect(errs()).toContain('브라우저가 클립보드 읽기를 허용하지 않습니다. Ctrl+V로 붙여넣으십시오.');
  });

  it('글 편집기 「잘라내기」: 클립보드가 없으면 글을 지우지 않고 알린다(전에는 클립보드에 넣지 못한 글을 지움)', async () => {
    clipboard(undefined);
    const box = await editorMenu('모두 선택', '잘라내기');
    expect(box.textContent).toContain('abc');
    expect(errs()).toContain('이 브라우저에서는 클립보드에 쓸 수 없습니다.');
  });

  it('글 편집기 「복사」: 거절(NotAllowedError)이면 알린다', async () => {
    clipboard({ writeText: denied });
    await editorMenu('모두 선택', '복사');
    expect(errs()).toContain('클립보드에 쓰지 못했습니다.');
  });

  it('대조: 명령행 메뉴 「기록 복사」는 클립보드가 없거나 거절하면 알린다(ctxmenu.ts)', async () => {
    clipboard(undefined);
    commandLineMenu(app, () => '기록', '').find((i) => i.label === '기록 복사')!.run!();
    clipboard({ writeText: denied });
    commandLineMenu(app, () => '기록', '').find((i) => i.label === '기록 복사')!.run!();
    await settle();
    expect(toasts()).toEqual([
      ['이 브라우저에서는 클립보드에 쓸 수 없습니다.', 'warn'],
      ['클립보드에 쓰지 못했습니다.', 'warn'],
    ]);
  });

  it('대조: PASTESPEC은 시스템 클립보드를 읽을 수 없으면 그 까닭을 알린다(blkcmds-misc.ts)', async () => {
    clipboard(undefined);
    await app.run('PASTESPEC');
    expect(errs()).toEqual(['클립보드에 붙여 넣을 내용이 없습니다. (시스템 클립보드: 이 브라우저에서는 시스템 클립보드를 읽을 수 없습니다.)']);
  });
});

// ---------------------------------------------------------------------------
// 라) 전체 화면
// ---------------------------------------------------------------------------

describe('라) 전체 화면(FULLSCREEN) — 못 쓰거나 거절해도', () => {
  const el = () => document.documentElement;
  it('requestFullscreen이 없으면(iPhone Safari) 알린다 — 전에는 아무 글 없음', async () => {
    stub(el(), 'requestFullscreen', undefined);
    await app.run('FULLSCREEN');
    expect(toasts()).toEqual([['전체 화면을 쓸 수 없습니다.', 'warn']]);
  });

  it('대조: 들어가기를 거절하면 알린다', async () => {
    stub(el(), 'requestFullscreen', () => Promise.reject(new TypeError('Permissions check failed')));
    await app.run('FULLSCREEN');
    await settle();
    expect(toasts()).toEqual([['전체 화면을 쓸 수 없습니다.', 'warn']]);
  });

  it('나가기(exitFullscreen)를 거절해도 잡히지 않은 거부가 없다', async () => {
    stub(document, 'fullscreenElement', () => el(), true);
    stub(document, 'exitFullscreen', () => Promise.reject(new TypeError('Document not active')));
    await app.run('FULLSCREEN');
    await settle();
  });
});

// ---------------------------------------------------------------------------
// 마) 자동 저장 실패 알림(369차가 남긴 것) — 새 원문
// ---------------------------------------------------------------------------

const AUTOSAVE_FAILED = '자동 저장하지 못했습니다(이 브라우저 저장소가 가득 찼거나 막혔습니다). 도면을 파일로 저장하십시오.';

describe('마) 자동 저장·새 판 바꾸기·도면 복구 관리자', () => {
  beforeEach(() => {
    st.session.dirty = true;
    st.gen++;
  });
  /** IndexedDB(jsdom에는 없다 — 없으면 자동 저장이 조용히 건너뛴다) */
  const idb = (v: unknown) => stub(globalThis, 'indexedDB', v);

  it('AUTOSAVENOW: 자동 저장하지 못하면(이 브라우저 저장소를 못 씀) 「바뀐 도면이 없습니다」가 아니라 실패를 알린다', async () => {
    idb(undefined);
    await app.run('AUTOSAVENOW');
    expect(lines()).not.toContain('자동 저장할 바뀐 도면이 없습니다.');
    expect(errs()).toEqual([AUTOSAVE_FAILED]);
    expect(st.session.dirty, '편집 그대로').toBe(true);
  });

  it('대조: 저장소가 되면 자동 저장했다고 알리고, 같은 세대를 다시 하면 「없습니다」', async () => {
    idb(createFakeIndexedDB().indexedDB);
    await app.run('AUTOSAVENOW');
    expect(lines()).toContain('바뀐 도면 1개를 이 브라우저에 자동 저장했습니다.');
    print.mockClear();
    await app.run('AUTOSAVENOW');
    expect(lines()).toContain('자동 저장할 바뀐 도면이 없습니다.');
    expect(errs()).toEqual([]);
  });

  it('새 판 바꾸기: 자동 저장본을 남기지 못해 새로 고치지 않으면 그 까닭을 알린다', async () => {
    idb(undefined);
    const apply = vi.fn();
    const p = applyUpdate(app, apply);
    await press('새 버전으로 바꾸기', '자동 저장하고 새로 고침');
    expect(await p).toBe(false);
    expect(apply).not.toHaveBeenCalled();
    expect(toasts()).toContainEqual([AUTOSAVE_FAILED, 'warn']);
  });

  it('도면 복구 관리자 「내려받기」: 주소를 만들지 못하면(메모리) 단추 처리기 밖으로 던지지 않고 알린다', async () => {
    const fake = createFakeIndexedDB();
    const entry = { id: 'zzother-1', name: 'kept.dxf', format: 'dxf', version: 'AC1032', savedAt: 5, size: 6, data: new Uint8Array([48, 10, 69, 79, 70, 10]) };
    fake.dbs.set('opencad-recovery', { version: 1, stores: new Map([['docs', { keyPath: 'id', rows: new Map<unknown, unknown>([[entry.id, entry]]) }]]) });
    idb(fake.indexedDB);
    void app.run('DRAWINGRECOVERY');
    await vi.waitFor(() => expect(button(document, '내려받기')).not.toBeNull(), { timeout: 5000 });
    urlFails = true;
    button(document, '내려받기')!.click();
    await settle();
    expect(downloads).toEqual([]);
    // 381차: 메모리 실패는 「저장하지 못했습니다: Out of memory」(영어 원문)가 아니라 이미 있는 안내 글 한 줄
    expect(toasts()).toContainEqual(['파일이 너무 크거나 기기 메모리가 모자랄 수 있습니다. 다른 탭을 닫고 다시 열거나 컴퓨터에서 여십시오.', 'error']);
    urlFails = false;
    button(document, '내려받기')!.click();
    expect(downloads, '다시 누르면 내려받는다').toEqual(['kept_recover.dxf']);
  });
});
