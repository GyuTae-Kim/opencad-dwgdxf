// @vitest-environment jsdom
/**
 * 372차: 연타·재진입 견딤 감사(NC 244·STEP 259·SKP 261차와 같은 주제) + 371차가 남긴 공간 바꾸기 실패 길. 표는 docs/CHANGELOG.md 372차 절.
 * 오래 걸리는(await가 있는) 일을 시작하는 탭·단추·메뉴를 빠르게 두 번 하거나, 끝나기 전에 같은 일·다른 일을 또 시작해도
 * (가) 잡히지 않은 예외·거부 0, (나) 같은 일을 두 번 하지 않거나 마지막 것이 이긴다(탭 둘·대화 상자 둘·섞인 화면 없음),
 * (다) 바쁨 막·여는 중 상자가 남지 않는다, (라) 초점이 갈 곳이 있다.
 * 진짜 시작 길(src/editor.ts startEditor — urlinput371 꼴), 가짜 화면·글꼴. 가짜 엔진의 공간 그리기(build)는 시험이 붙잡아 두고 손으로 끝내거나
 * 실패시킨다(이미 있는 엔진 오류 원문). 가짜(fetch·그리기 틀·IndexedDB·시계 등)는 끝에 원래 서술자로, 주소는 '/'로 돌린다.
 * 373차(372차 보고 (3)(4)(1)): 공간을 그리는 사이 그 도면 닫기(마), 필드 모듈 받기 실패(라 끝), 도면 열기 둘 겹치기(마) — 가짜 엔진의 열기도 붙잡는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { CancelError, type App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { EngineError } from '../../src/app/engine';
import { LoadPreview } from '../../src/app/loadpreview';
import { activeEditor, openTextEditor, type TextEditor } from '../../src/app/textedit/editor';
import { toast } from '../../src/app/ui/dom';
import { Shell } from '../../src/app/ui/shell';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { withHyperlink } from '../../src/edit/hyperlink';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 공간 그리기·도면 열기를 시험이 정한다(없으면 곧바로 끝남). fieldFail이면 필드 대화 상자 약속이 조각 받기 실패 글로 거부(373차) */
const ctl = vi.hoisted(() => ({
  build: null as null | ((space: string) => Promise<unknown>),
  open: null as null | ((onPart?: (part: unknown, view: unknown) => void) => Promise<void>),
  fieldFail: false,
  /** 브라우저가 나눠 받은 조각을 받지 못할 때의 글(오프라인 첫 쓰기) */
  chunkFail: 'Failed to fetch dynamically imported module: /assets/fieldcmds.js',
}));

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기가 쓰는 GL 캔버스만 더한다(exportfail370 꼴)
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
  // 워커 대신 DXF 읽기로 문서를 돌려주고, 공간 그리기는 시험이 붙잡는다
  class HeldEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer, _progress?: unknown, onPart?: (part: unknown, view: unknown) => void) {
      // 373차: 시험이 열기를 붙잡아 두고 미리 보기 조각을 보낸다
      if (ctl.open) await ctl.open(onPart);
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    override build(_docId?: number, space?: string): Promise<never> {
      return (ctl.build ? ctl.build(String(space)) : Promise.resolve({})) as Promise<never>;
    }
    // 시작 길(참조 편집 저장 지킴)이 감싸는 저장 — 작은 DXF 바이트
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: HeldEngine };
});
// 필드 대화 상자 약속을 조각 받기 실패 글로 거부한다(373차 — 필드 넣기·편집의 같은 try 안 await. 이미 받은 모듈의 동적 가져오기 자체를
// 실패시키려면 모듈 캐시를 흔들어야 해 다른 시험에 샐 수 있다)
vi.mock('../../src/app/fieldcmds', async (orig) => {
  const real = await orig<typeof import('../../src/app/fieldcmds')>();
  return {
    ...real,
    fieldDialog: (...a: Parameters<typeof real.fieldDialog>) => (ctl.fieldFail ? Promise.reject(new TypeError(ctl.chunkFail)) : real.fieldDialog(...a)),
  };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 알림은 진짜(화면 글 마디)를 감싸 부른 글도 센다
vi.mock('../../src/app/ui/dom', async (orig) => {
  const real = await orig<typeof import('../../src/app/ui/dom')>();
  return { ...real, toast: vi.fn(real.toast) };
});
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const intervals: unknown[] = [];
const frames: FrameRequestCallback[] = [];
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.length; i++) for (const f of frames.splice(0)) f(0);
}
const offline = async (): Promise<unknown> => {
  throw new TypeError('Failed to fetch');
};
let respond: (url: string) => Promise<unknown> = offline;
const fetchMock = vi.fn((u: unknown) => respond(String(u)));
const ok = (bytes: ArrayBuffer) => async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes.slice(0) });

const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

/** 붙잡아 둔 공간 그리기(시험이 끝내거나 실패시킨다) */
type Held = { space: string; resolve: () => void; reject: (e: unknown) => void };
const held: Held[] = [];
const hold = () => {
  ctl.build = (space) => new Promise((resolve, reject) => void held.push({ space, resolve: () => resolve({}), reject }));
};
/** 이미 있는 엔진 오류(워커가 멈춤 — engine.ts STOPPED) */
const STOPPED = '도면을 읽던 작업이 멈췄습니다.';
const broken = () => new EngineError('worker', STOPPED);
const failing = () => {
  ctl.build = async () => {
    throw broken();
  };
};
/** 명령 안에서 실패했을 때와 같은 줄(app.ts run의 catch — 사전 틀 「오류: {0}」) */
const FAIL_LINE = `오류: ${STOPPED}`;

let app: App;
let shell: Shell;
let st1: DocState;
let st2: DocState;
let A: { key: string; name: string };
let B: { key: string; name: string };
let print: MockInstance;
let zoom: MockInstance;
let setState: MockInstance;
let run: MockInstance;
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]));
const busy = () => (shell as unknown as { busy: HTMLElement }).busy;
const startScreen = () => (shell as unknown as { start: HTMLElement }).start;
const refreshRecent = () => (shell as unknown as { refreshRecent(): Promise<void> }).refreshRecent();
const tab = (key: string) => document.querySelector<HTMLButtonElement>(`.layouttab[data-layout="${key}"]`)!;
const activeTab = () => document.querySelector<HTMLElement>('.layouttab.active')?.dataset.layout;
const dialogs = () => document.querySelectorAll('.dialog-back').length;
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
/** 대화 상자를 「취소」로 닫는다(기다리던 쪽이 끝나게) */
async function cancelDialogs(): Promise<void> {
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog-back footer button'))) if (b.textContent === '취소') b.click();
  await settle();
  closeDialogs();
}
/** 이 시험이 연 도면을 닫는다 */
async function closeFrom(n: number): Promise<void> {
  for (const d of app.docs.slice(n)) await app.close(d, true);
  await settle();
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', fetchMock);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  patch(globalThis, 'cancelAnimationFrame', () => {});
  // 가짜 화면에는 GL이 없다 — 장면은 짓지 않는다(listeners364 꼴). 그래서 공간을 바꿀 때마다 그리기를 부른다
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  // 실패를 알리는 길이 남기는 콘솔 글은 조용히
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  await settle();
  print = vi.spyOn(app.cmd, 'print');
  zoom = vi.spyOn(app.view, 'zoomRect');
  setState = vi.spyOn(app.view, 'setState');
  run = vi.spyOn(app, 'run');
  st2 = (await app.openFile('opencad-sample.dxf', sample.slice(0), 'sample'))!;
  st1 = (await app.openFile('opencad-sample.dxf', sample.slice(0), 'sample'))!;
  expect(st1 && st2, '견본 도면 둘').toBeTruthy();
  await settle();
  const paper = st1.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).map((l) => ({ key: tableKey(l.blockName), name: l.name }));
  expect(paper.length, '견본 도면의 배치(둘 이상)').toBeGreaterThanOrEqual(2);
  [A, B] = [paper[0]!, paper[1]!];
});

afterAll(async () => {
  ctl.build = null;
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  flushFrames();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  ctl.build = null;
  held.length = 0;
  print.mockClear();
  zoom.mockClear();
  setState.mockClear();
  run.mockClear();
  fetchMock.mockClear();
  vi.mocked(toast).mockClear();
  respond = offline;
  unhandled.length = 0;
});

afterEach(async () => {
  await settle();
  flushFrames();
  closeDialogs();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect(busy().hidden, '바쁨 막·여는 중 상자가 남지 않음').toBe(true);
  // 다음 시험은 첫 도면의 모형에서
  ctl.build = null;
  history.replaceState(null, '', '/');
  if (app.active !== st1) app.activate(st1);
  if (st1.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
  await settle();
});

// ---------------------------------------------------------------------------
// 가) 공간 바꾸기 — 그 배치 그리기(엔진 build)에 실패해도(371차 보고 (2)): 명령 밖 다섯 자리
// ---------------------------------------------------------------------------

describe('가) 공간 바꾸기가 그리기에 실패해도 거부가 흐르지 않고 「오류: …」로 알리며 공간·탭은 그대로', () => {
  it('배치 탭 누르기(shell 1702): 공간·고른 탭 그대로, 초점은 누른 탭에', async () => {
    failing();
    const b = tab(A.key);
    b.focus();
    b.click();
    await settle();
    expect(st1.space).toBe(MODEL_SPACE);
    expect(activeTab()).toBe(MODEL_SPACE);
    expect(errs()).toEqual([FAIL_LINE]);
    expect(document.activeElement).toBe(b);
  });

  it('Ctrl+PageDown 배치 넘기기(app 3552 cycleLayout)', async () => {
    failing();
    app.cycleLayout(1);
    await settle();
    expect(st1.space).toBe(MODEL_SPACE);
    expect(errs()).toEqual([FAIL_LINE]);
  });

  it('배치 탭 오른쪽 메뉴 「페이지 설정…」(shell 1716 go): 그 배치로 바꾸지 못하면 명령을 돌리지 않는다', async () => {
    failing();
    tab(A.key).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 400 }));
    const item = [...document.querySelectorAll<HTMLElement>('.menu [role="menuitem"]')].find((m) => (m.textContent ?? '').startsWith('페이지 설정'));
    expect(item, '메뉴 항목').toBeTruthy();
    item!.click();
    await settle();
    expect(run.mock.calls.map((c) => c[0])).not.toContain('PAGESETUP');
    expect(st1.space).toBe(MODEL_SPACE);
    expect(errs()).toEqual([FAIL_LINE]);
  });

  it('보기 링크 hashchange가 가리킨 배치(viewlink-app 48): 확대·「적용했습니다」 없이 기본 보기 그대로', async () => {
    failing();
    history.replaceState(history.state, '', `/#view=c:0,0;s:10,10;lay:${encodeURIComponent(A.name)}`);
    window.dispatchEvent(new Event('hashchange'));
    await settle();
    expect(st1.space).toBe(MODEL_SPACE);
    expect(zoom).not.toHaveBeenCalled();
    expect(errs()).toEqual([FAIL_LINE]);
    expect(vi.mocked(toast).mock.calls.map((c) => String(c[0]))).not.toContain('주소의 보기(가운데·배율·배치 탭)를 적용했습니다.');
  });

  it('Ctrl+클릭 하이퍼링크의 배치 위치(hyperlink 83 → 44)', async () => {
    failing();
    const [h, e] = [...st1.doc.entityIndex].find(([, x]) => !!x.handle)!;
    const before = e.xdata;
    e.xdata = withHyperlink(e.xdata, { url: '', description: '', location: A.name });
    try {
      expect(app.linkClick, '하이퍼링크 연결').toBeTruthy();
      expect(app.linkClick!(h)).toBe(true);
      await settle();
    } finally {
      e.xdata = before;
    }
    expect(st1.space).toBe(MODEL_SPACE);
    expect(errs()).toEqual([FAIL_LINE]);
  });
});

// ---------------------------------------------------------------------------
// 나) 공간 바꾸기 겹침 — 그리는 사이 또 바꾸면 마지막 것이 이긴다
// ---------------------------------------------------------------------------

describe('나) 그리는 사이 또 바꾸면 마지막 것이 이긴다(늦게 끝난 앞 바꾸기는 버림)', () => {
  it('탭 A를 그리는 사이 탭 B: B가 먼저 끝나고 A가 늦게 끝나도 B(전에는 A가 덮음)', async () => {
    hold();
    tab(A.key).click();
    tab(B.key).click();
    expect(held.map((x) => x.space)).toEqual([A.key, B.key]);
    held[1]!.resolve();
    await settle();
    held[0]!.resolve();
    await settle();
    expect(st1.space).toBe(B.key);
    expect(activeTab()).toBe(B.key);
    expect(errs()).toEqual([]);
  });

  it('탭 A를 그리는 사이 지금 공간(모형) 탭: 모형 그대로(전에는 A로 바뀜)', async () => {
    hold();
    tab(A.key).click();
    tab(MODEL_SPACE).click();
    held[0]!.resolve();
    await settle();
    expect(st1.space).toBe(MODEL_SPACE);
    expect(activeTab()).toBe(MODEL_SPACE);
  });

  it('탭 A를 그리는 사이 다른 도면 탭: 늦게 끝난 A가 화면을 앞 도면으로 바꾸지 않는다(전에는 화면만 앞 도면 — 섞임)', async () => {
    hold();
    tab(A.key).click();
    app.activate(st2);
    setState.mockClear();
    held[0]!.resolve();
    await settle();
    expect(setState).not.toHaveBeenCalled();
    expect(app.active).toBe(st2);
    expect(st1.space).toBe(MODEL_SPACE);
  });

  it('A를 그리는 사이 B로 바뀌고 A가 늦게 실패: 버린 바꾸기의 실패는 알리지 않는다', async () => {
    hold();
    tab(A.key).click();
    tab(B.key).click();
    held[1]!.resolve();
    await settle();
    held[0]!.reject(broken());
    await settle();
    expect(st1.space).toBe(B.key);
    expect(errs()).toEqual([]);
  });

  it('대조: 같은 탭 두 번 — 그리기 하나를 함께 기다려 한 번 바뀐다', async () => {
    hold();
    const b = tab(A.key);
    b.click();
    b.click();
    expect(held).toHaveLength(1);
    held[0]!.resolve();
    await settle();
    expect(st1.space).toBe(A.key);
    expect(errs()).toEqual([]);
  });

  it('대조: Ctrl+PageDown 두 번(그리는 사이) — 한 칸(둘째도 바뀌기 전 공간에서 다음을 센다)', async () => {
    hold();
    const keys = st1.layouts.map((l) => tableKey(l.blockName));
    const next = keys[(keys.indexOf(MODEL_SPACE) + 1) % keys.length]!;
    app.cycleLayout(1);
    app.cycleLayout(1);
    expect(held).toHaveLength(1);
    held[0]!.resolve();
    await settle();
    expect(st1.space).toBe(next);
  });

  it('대조: 그리기가 끝나면 그 배치로 바뀌고 초점은 새로 그린 그 탭에', async () => {
    const b = tab(A.key);
    b.focus();
    b.click();
    await settle();
    expect(st1.space).toBe(A.key);
    expect(activeTab()).toBe(A.key);
    expect(document.activeElement).toBe(tab(A.key));
  });
});

// ---------------------------------------------------------------------------
// 다) 같은 단추 두 번 — 예제 도면·최근 문서(받기·읽기는 여는 중 상자 앞이라 막이 없다)
// ---------------------------------------------------------------------------

describe('다) 예제 도면·최근 문서를 두 번 눌러도 탭 하나', () => {
  it('예제 도면 열기 두 번: 받기 한 번·탭 하나(전에는 받기 둘·예제 탭 둘)', async () => {
    respond = ok(sample);
    const n = app.docs.length;
    const btn = [...startScreen().querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').includes('예제 도면 열기'))!;
    btn.click();
    btn.click();
    await vi.waitFor(() => expect(app.docs.length).toBeGreaterThan(n), { timeout: 5000 });
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(app.docs.length).toBe(n + 1);
    await closeFrom(n);
  });

  it('최근 문서 한 줄 두 번 누르기: 읽기 하나·탭 하나(전에는 같은 도면 탭 둘)', async () => {
    expect(await shell.recent.add('plan-372.dxf', sample.slice(0))).toBe(true);
    await refreshRecent();
    const open = [...document.querySelectorAll<HTMLButtonElement>('.recent-open')].find((b) => (b.textContent ?? '').includes('plan-372.dxf'))!;
    expect(open, '최근 문서 줄').toBeTruthy();
    const n = app.docs.length;
    open.click();
    open.click();
    await vi.waitFor(() => expect(app.docs.length).toBeGreaterThan(n), { timeout: 5000 });
    await settle();
    expect(app.docs.length).toBe(n + 1);
    await closeFrom(n);
  });

  it('대조: 최근 목록을 겹쳐 그려도 한 벌(늦게 끝난 앞 그리기는 버림 — recentSeq)', async () => {
    type Entry = { id: string; name: string; size: number; time: number };
    const lists: ((v: Entry[]) => void)[] = [];
    const spy = vi.spyOn(shell.recent, 'list').mockImplementation(() => new Promise<Entry[]>((r) => void lists.push(r)));
    try {
      const first = refreshRecent();
      const second = refreshRecent();
      lists[1]!([{ id: 'b.dxf:1', name: 'b.dxf', size: 1, time: 2 }]);
      await second;
      lists[0]!([
        { id: 'a.dxf:1', name: 'a.dxf', size: 1, time: 3 },
        { id: 'b.dxf:1', name: 'b.dxf', size: 1, time: 2 },
      ]);
      await first;
      expect([...document.querySelectorAll('.recent-row .recent-name')].map((e) => e.textContent)).toEqual(['b.dxf']);
    } finally {
      spy.mockRestore();
    }
    await refreshRecent();
  });
});

// ---------------------------------------------------------------------------
// 라) 글 편집기 — 필드·스택 대화 상자(필드 모듈을 받는 사이 또 누르기)
// ---------------------------------------------------------------------------

describe('라) 글 편집기의 필드·스택 대화 상자는 하나만', () => {
  let ed: TextEditor;
  let fieldAt = -1;
  let stackAt = -1;

  beforeAll(async () => {
    void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'A %<\\AcVar Date>% \\S1/2;', height: 2.5, style: 'Standard', fields: true });
    await vi.waitFor(() => expect(document.querySelector('.te-box')).not.toBeNull(), { timeout: 5000 });
    ed = activeEditor()!;
    const at = (sel: string) => (ed as unknown as { atomOffset(el: Element): number }).atomOffset(document.querySelector(sel)!);
    fieldAt = at('.te-field');
    stackAt = at('.te-stack');
  });

  it('필드 넣기 두 번(Ctrl+F·필드 단추 두 번): 필드 대화 상자 하나(전에는 둘 — 필드 둘)', async () => {
    void ed.insertField();
    void ed.insertField();
    await vi.waitFor(() => expect(dialogs()).toBeGreaterThan(0), { timeout: 5000 });
    await settle();
    expect(dialogs()).toBe(1);
    await cancelDialogs();
  });

  it('필드 편집 두 번(필드 칩 두 번 누르기 둘): 하나', async () => {
    void ed.editField(fieldAt);
    void ed.editField(fieldAt);
    await vi.waitFor(() => expect(dialogs()).toBeGreaterThan(0), { timeout: 5000 });
    await settle();
    expect(dialogs()).toBe(1);
    await cancelDialogs();
  });

  it('필드 대화 상자를 받는 사이 스택 특성: 엇갈려 둘이 뜨지 않는다', async () => {
    void ed.insertField();
    void ed.stackProps(stackAt);
    await vi.waitFor(() => expect(dialogs()).toBeGreaterThan(0), { timeout: 5000 });
    await settle();
    expect(dialogs()).toBe(1);
    await cancelDialogs();
  });

  // 373차(372차 보고 (4)): 오프라인 첫 쓰기에 필드 모듈을 받지 못하면 — 거부를 흘리지 않고 명령 밖 실패와 같은 「오류: …」 줄(reportFailure),
  // 글 상자로 초점을 돌리고, 다시 누르면 열린다(372차 suspended는 실패 길에서도 풀림)
  for (const [what, call] of [
    ['필드 넣기', () => ed.insertField()],
    ['필드 편집', () => ed.editField(fieldAt)],
  ] as const) {
    it(`${what}가 필드 모듈을 받지 못해도(373차): 「오류: …」 줄 하나·글 상자로 초점, 다시 누르면 대화 상자(전에는 잡히지 않은 거부)`, async () => {
      const focus = vi.spyOn(document.querySelector<HTMLElement>('.te-box')!, 'focus');
      ctl.fieldFail = true;
      try {
        void call();
        await settle();
      } finally {
        ctl.fieldFail = false;
      }
      expect(unhandled, '잡히지 않은 거부').toEqual([]);
      // 조각 받기 실패는 「오류: Failed to fetch …」(영어 원문) 대신 이미 있는 안내 글 한 줄(412차 — openerror.ts failureLine)
      expect(errs()).toEqual(['인터넷 연결을 확인한 뒤 페이지를 새로 고치십시오.']);
      expect(dialogs()).toBe(0);
      expect(focus).toHaveBeenCalled();
      focus.mockRestore();
      void call();
      await vi.waitFor(() => expect(dialogs()).toBe(1), { timeout: 5000 });
      await cancelDialogs();
    });
  }
});

// ---------------------------------------------------------------------------
// 마) 373차(372차 보고 (3)·(1)) — 그리는 사이 그 도면 닫기·도면 열기 둘 겹치기
// ---------------------------------------------------------------------------

describe('마) 그리는 사이 닫은 도면에 장면을 더하지 않고, 겹친 열기는 마지막 열기가 막을 걷는다(373차)', () => {
  it('배치 탭을 그리는 사이 그 도면을 닫으면: 늦게 온 장면을 닫은 도면에 더하지 않는다(전에는 더함 — GPU 버퍼가 남음)', async () => {
    const n = app.docs.length;
    const st3 = (await app.openFile('close-373.dxf', sample.slice(0), 'sample'))!;
    await settle();
    expect(app.active).toBe(st3);
    const added = vi.mocked(DocState.prototype.addScene);
    hold();
    tab(A.key).click();
    expect(held.map((x) => x.space)).toEqual([A.key]);
    await app.close(st3, true);
    added.mockClear();
    held[0]!.resolve();
    await settle();
    expect(added.mock.contexts, '닫은 도면에 더한 장면').not.toContain(st3);
    expect(app.docs).not.toContain(st3);
    expect(app.docs.length).toBe(n);
    expect(errs()).toEqual([]);
  });

  it('ensureScene을 기다리는 쪽(BEDIT·PLOT·MVIEW 같은 명령): 그리는 사이 그 도면을 닫으면 「취소」로 끝난다(전에는 닫은 도면으로 이어 감)', async () => {
    const st3 = (await app.openFile('close-373.dxf', sample.slice(0), 'sample'))!;
    await settle();
    hold();
    const done = app.ensureScene(st3, A.key).then(
      () => 'resolved',
      (e: unknown) => e,
    );
    expect(held).toHaveLength(1);
    await app.close(st3, true);
    held[0]!.resolve();
    expect(await done).toBeInstanceOf(CancelError);
  });

  it('열기 둘을 겹쳐 먼저 끝난 열기가 뒤 열기의 바쁨 막·미리 보기를 걷지 않는다(전에는 걷음 — 뒤 열기의 다음 진행에 막이 다시 뜸)', async () => {
    const n = app.docs.length;
    // 가짜 화면에는 GL이 없어 미리 보기 조각을 올리지 않는다 — 조각을 받은 미리 보기를 비지 않은 것으로
    const filled = new WeakSet<object>();
    const add = vi.spyOn(LoadPreview.prototype, 'add').mockImplementation(function (this: LoadPreview) {
      filled.add(this);
    });
    const empty = vi.spyOn(LoadPreview.prototype, 'empty', 'get').mockImplementation(function (this: LoadPreview) {
      return !filled.has(this);
    });
    const setPreview = vi.spyOn(app.view, 'setLoadPreview');
    const opens: { part: (part: unknown, view: unknown) => void; go: () => void }[] = [];
    ctl.open = (onPart) => new Promise<void>((go) => void opens.push({ part: onPart!, go: () => go() }));
    try {
      const x = app.openFile('first-373.dxf', sample.slice(0), 'sample');
      const y = app.openFile('second-373.dxf', sample.slice(0), 'sample');
      expect(opens).toHaveLength(2);
      opens[1]!.part({}, null);
      const shown = setPreview.mock.calls.at(-1)?.[0];
      expect(shown, '뒤 열기의 미리 보기').toBeInstanceOf(LoadPreview);
      opens[0]!.go();
      expect(await x, '앞 열기').toBeTruthy();
      await settle();
      expect(busy().hidden, '뒤 열기가 아직 여는 중 — 막이 남음').toBe(false);
      expect(setPreview.mock.calls.at(-1)?.[0], '뒤 열기의 미리 보기가 붙은 채').toBe(shown);
      opens[1]!.go();
      expect(await y, '뒤 열기').toBeTruthy();
      await settle();
      expect(busy().hidden).toBe(true);
      expect(setPreview.mock.calls.at(-1)?.[0]).toBeNull();
    } finally {
      ctl.open = null;
      for (const o of opens) o.go();
      add.mockRestore();
      empty.mockRestore();
      setPreview.mockRestore();
    }
    expect(app.docs.length).toBe(n + 2);
    await closeFrom(n);
  });
});
