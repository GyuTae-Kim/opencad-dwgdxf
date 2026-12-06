// @vitest-environment jsdom
/**
 * 470차 — 알림 없이 끝나던 끌어 놓기와 닫은 뒤 늦게 넣던 가져오기(표는 docs/CHANGELOG.md 470차 절).
 * 가) 끌기 꼴은 파일(types에 Files)인데 파일 목록이 빈 놓기(약속 파일 — 메일 첨부·다른 앱이 끝내 넘기지 않는 파일, STEP 357차 꼴)는
 *     아무 알림 없이 끝났다 → 이미 있는 원문 「파일을 읽지 못했습니다.」 경고 알림 하나(새 원문 0).
 *     대조: 파일이 있는 놓기·파일이 아닌 끌기·모달 상자 위 놓기는 이 알림 0(382차 꼴 그대로).
 * 나) LAYERSTATE 관리자 「가져오기」: 고른 .las를 읽는 사이 관리자를 닫으면(닫기 단추·Esc) 닫힌 뒤에 상태를 도면에 넣고
 *     「지금 복원하시겠습니까?」를 늦게 띄웠다(469차는 명령행 -LAYERSTATE만 고침 — 상자 안 길은 남김) → 상자가 닫혔으면 넣지 않는다.
 *     대조: 닫지 않으면 넣고 묻는다.
 * 진짜 시작 길(src/editor.ts startEditor — dragdrop382 꼴), 엔진·화면·글꼴은 가짜, 파일 고르기 창 대신 시험이 준 파일.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { toast } from '../../src/app/ui/dom';
import { writeLas } from '../../src/edit/layerstate/las';
import { captureLayerState, listLayerStates } from '../../src/edit/layerstate/store';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

/** 파일 고르기 창 대신 고를 파일 */
const ctl = vi.hoisted(() => ({ pick: null as File | null }));

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    // 놓기 사건이 창까지 올라가게 문서에 붙이는 진짜 칸
    override el = document.createElement('div') as never;
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커처럼 DXF를 읽는다(견본 도면·놓은 도면)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    // 참조 편집 저장 가드가 감싸는 칸(이 시험은 저장하지 않음)
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...real, EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
vi.mock('../../src/app/drawingfiles', async (orig) => ({ ...(await orig<object>()), pickFiles: async () => (ctl.pick ? [ctl.pick] : []) }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기(dragdrop382 꼴)
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
const intervals: unknown[] = [];
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
let st: DocState;
const sampleBytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
const sample = () => sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength) as ArrayBuffer;
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};

/** 끌기 자료 가짜(DataTransfer 꼴 — types·files·dropEffect) */
function transfer(types: string[], files: File[] = []): { types: string[]; files: File[]; dropEffect: string } {
  return { types, files, dropEffect: 'copy' };
}
/** 끌기 사건 하나(Event에 dataTransfer를 붙임 — jsdom에 DragEvent가 없다) */
function fire(target: EventTarget, type: string, dt: ReturnType<typeof transfer>): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: dt });
  target.dispatchEvent(ev);
  return ev;
}
/** 파일 가짜(이름·크기·arrayBuffer) */
function file(name: string, bytes: ArrayBuffer): File {
  return { name, size: bytes.byteLength, type: '', arrayBuffer: async () => bytes.slice(0) } as unknown as File;
}

const READ_FAIL = '파일을 읽지 못했습니다.';
const toasts = () => vi.mocked(toast).mock.calls.map((c) => [typeof c[0] === 'function' ? c[0]() : String(c[0]), c[1]]);
const view = () => app.view.el as unknown as HTMLElement;
const zone = () => document.querySelector<HTMLElement>('.dropzone')!;
const dialogs = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].filter((d) => d.getAttribute('aria-label') === label);
const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
const stateNames = () => listLayerStates(st.doc).map((s) => s.state.name);

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/layerstate-ui'), import('../../src/app/layerstate-core')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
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
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  document.body.append(view());
  await settle();
  st = (await app.openFile('opencad-sample.dxf', sample(), 'sample'))!;
  expect(st, '견본 도면 열기').toBeTruthy();
  await settle();
});

afterAll(async () => {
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
  vi.mocked(toast).mockClear();
  unhandled.length = 0;
  ctl.pick = null;
});

afterEach(async () => {
  closeDialogs();
  app.cancel(true);
  await settle();
  ctl.pick = null;
  for (const d of [...app.docs]) if (d !== st) await app.close(d, true);
  if (app.active !== st) app.activate(st);
  await settle();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect(app.docs, '견본 도면 그대로').toEqual([st]);
});

// ---------------------------------------------------------------------------
// 가) 파일 꼴 끌기인데 목록이 빈 놓기
// ---------------------------------------------------------------------------

describe('470차 가) 파일 꼴 끌기인데 파일 목록이 빈 놓기 — 알림 없이 끝나지 않는다', () => {
  it('그리기 영역·시작 칸에 놓으면 경고 알림 하나(이미 있는 원문 「파일을 읽지 못했습니다.」) — 새 탭 0', async () => {
    const got: unknown[] = [];
    for (const [where, el] of [['그리기 영역', view()], ['시작 칸', zone()]] as const) {
      vi.mocked(toast).mockClear();
      const ev = fire(el, 'drop', transfer(['Files']));
      await settle();
      got.push([where, ev.defaultPrevented, toasts()]);
    }
    expect(got).toEqual([
      ['그리기 영역', true, [[READ_FAIL, 'warn']]],
      ['시작 칸', true, [[READ_FAIL, 'warn']]],
    ]);
    expect(app.docs).toEqual([st]);
  });

  it('대조: 파일이 아닌 끌기·모달 상자 위 빈 놓기·파일이 있는 놓기는 이 알림 0(파일은 새 탭으로 열림)', async () => {
    fire(view(), 'drop', transfer(['text/plain']));
    const back = document.body.appendChild(document.createElement('div'));
    back.className = 'dialog-back';
    fire(back, 'drop', transfer(['Files']));
    back.remove();
    fire(view(), 'drop', transfer(['Files'], [file('하나470.dxf', sample())]));
    await vi.waitFor(() => expect(app.docs).toHaveLength(2), { timeout: 3000 });
    await settle();
    expect(app.active?.name).toBe('하나470.dxf');
    expect(toasts().filter((t) => t[0] === READ_FAIL)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) LAYERSTATE 관리자 「가져오기」 — 읽는 사이 닫음
// ---------------------------------------------------------------------------

/** 읽기를 손으로 끝내는 .las 파일(그 이름의 상태 하나 — 견본 도면의 도면층으로) */
function heldLas(stateName: string): { file: File; open: () => void; asked: () => boolean } {
  const bytes = writeLas([captureLayerState(st.doc, { name: stateName })]);
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  let asked = false;
  const f = {
    name: `${stateName}.las`,
    size: bytes.length,
    type: '',
    arrayBuffer: async () => {
      asked = true;
      await wait;
      return bytes.slice().buffer;
    },
  } as unknown as File;
  return { file: f, open, asked: () => asked };
}

/** 관리자를 열고 「가져오기」를 눌러 .las 읽기에서 붙잡는다 */
async function startImport(stateName: string): Promise<{ run: Promise<unknown>; mgr: HTMLElement; open: () => void }> {
  const las = heldLas(stateName);
  ctl.pick = las.file;
  const run = app.run('LAYERSTATE');
  await vi.waitFor(() => expect(dialogs('도면층 상태 관리자')).toHaveLength(1), { timeout: 5000 });
  const mgr = dialogs('도면층 상태 관리자')[0]!;
  buttonIn(mgr, '가져오기(M)...')!.click();
  await vi.waitFor(() => expect(las.asked(), '.las 읽기 시작').toBe(true), { timeout: 3000 });
  return { run, mgr, open: las.open };
}

const STOPS: [string, string, (mgr: HTMLElement) => void][] = [
  ['닫기(C) 단추', '나470', (mgr) => buttonIn(mgr, '닫기(C)')!.click()],
  ['Esc', '다470', (mgr) => void mgr.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))],
];

describe('470차 나) LAYERSTATE 관리자 「가져오기」 — 읽는 사이 관리자를 닫으면 넣지 않는다', () => {
  it('대조: 닫지 않으면 읽은 상태를 넣고 「지금 복원하시겠습니까?」를 묻는다', async () => {
    const top = st.session.undoTop();
    const h = await startImport('가470');
    h.open();
    await vi.waitFor(() => expect(dialogs('도면층 상태')).toHaveLength(1), { timeout: 5000 });
    expect(stateNames()).toContain('가470');
    expect(st.session.undoTop()).not.toBe(top);
    buttonIn(dialogs('도면층 상태')[0]!, '아니오(N)')!.click();
    await settle();
    buttonIn(h.mgr, '닫기(C)')!.click();
    await h.run;
  });

  it.each(STOPS)('%s로 닫으면 늦게 읽힌 상태를 넣지 않고 묻는 상자도 띄우지 않는다', async (_s, name, stop) => {
    const top = st.session.undoTop();
    const h = await startImport(name);
    stop(h.mgr);
    await h.run;
    expect(h.mgr.isConnected, '관리자 닫힘').toBe(false);
    h.open();
    await settle();
    await settle();
    expect({ states: stateNames().filter((n) => n === name), dialogs: document.querySelectorAll('.dialog').length, undoSame: st.session.undoTop() === top }).toEqual({ states: [], dialogs: 0, undoSame: true });
  });
});
