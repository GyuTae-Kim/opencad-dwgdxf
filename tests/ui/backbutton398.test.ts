// @vitest-environment jsdom
/**
 * 398차: 휴대폰 뒤로 가기(안드로이드 뒤로 단추·뒤로 몸짓) 견딤 감사(STEP 287·NC 275차와 같은 주제). 표는 docs/CHANGELOG.md 398차 절.
 * 크롬(안드로이드)은 뒤로 단추를 CloseWatcher의 닫기 요청으로 준다 — 감시자가 없으면 앞 쪽으로 가 앱을 떠난다(고친 도면이면 387차 떠나기 경고가 묻지만
 * 사용자가 원한 것은 칸 닫기). jsdom에는 CloseWatcher가 없어 가짜를 둔다: 만들기·destroy를 세고, 뒤로 단추 흉내(back)는 살아 있는 감시자 가운데 가장
 * 나중 것을 끄고 onclose를 부른다(없으면 「떠남」). 데스크톱 크롬의 Esc 흉내(esc)는 keydown을 보내고 막히지 않았으면 같은 차례로 가장 나중 감시자에 닫기
 * 요청을 준다.
 * 가) Esc로 닫는 자체 칸이 열려 있으면 뒤로 단추는 그 칸을 Esc와 같은 길로 닫는다(398차가 고침 — 공용 길 ui/dom.ts closeOnBack): 대화 상자(ask·form·명령의
 *     상자 — 약속은 null, 초점은 연 곳, 명령은 끝남)·바로 가기 메뉴(초점을 옮긴 것·커서를 올려 뜬 것)·겹친 칸(상자 위 메뉴 — 위부터)·디자인센터·블록 팔레트·
 *     도면 비교 설정 창·글 편집기·접힌 리본 패널 팝업·휴대폰 시트 팔레트·겹침 리본. 칸을 다른 길로 닫으면 감시자를 거둔다. 막지 않은 Esc(디자인센터의
 *     Esc)는 다른 칸을 닫지 않는다(Esc 동작 그대로). form 글 칸의 Esc는 747차부터 상자가 받아 닫는다.
 * 나) 칸 없이 명령이 진행 중이면 뒤로 단추는 Esc처럼 그 명령을 그만둔다(398차가 고침 — 명령 틀 한 곳; *취소*, 끝나면 감시자도 거둠).
 * 다) 문서만 열려 있으면(칸·명령 없음) 감시자가 없어 뒤로 단추는 쪽을 떠난다(387차 떠나기 경고가 고친 도면을 지킨다 — 판정표만).
 * 라) CloseWatcher가 없는 브라우저(사파리 등)에서는 아무것도 만들지 않고 칸·명령은 전과 같다. history(pushState·popstate) 꼴은 쓰지 않는다.
 * 진짜 시작 길(src/editor.ts startEditor — rejections397 꼴), 가짜 화면·글꼴·엔진. 파일 끝에 가짜 CloseWatcher·창 크기·spy를 되돌린다(공용 규칙 19번 —
 * 시계는 setupFiles가 비운다). 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { CompareToolbar } from '../../src/app/compare-ui';
import { compareSettings } from '../../src/app/compare-vars';
import { DocState } from '../../src/app/docstate';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { ask, closeMenu, form, showMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
      return noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let nextId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++nextId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save(): Promise<{ data: Uint8Array }> {
      return { data: new Uint8Array([48, 10]) };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 상자·메뉴·뒤로 감시자는 진짜, 알림(toast)만 가짜
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 가짜 CloseWatcher(브라우저의 닫기 요청 흉내)
// ---------------------------------------------------------------------------

class FakeCloseWatcher {
  /** 살아 있는 감시자(만든 차례 — 끝이 가장 나중) */
  static live: FakeCloseWatcher[] = [];
  static made = 0;
  static destroyed = 0;
  static fired = 0;
  onclose: (() => void) | null = null;
  constructor() {
    FakeCloseWatcher.made++;
    FakeCloseWatcher.live.push(this);
  }
  destroy(): void {
    const i = FakeCloseWatcher.live.indexOf(this);
    if (i < 0) return;
    FakeCloseWatcher.live.splice(i, 1);
    FakeCloseWatcher.destroyed++;
  }
  /** 브라우저가 닫기 요청을 이 감시자에 준다: 먼저 끄고(다시 쓰지 못함) onclose */
  fire(): void {
    const i = FakeCloseWatcher.live.indexOf(this);
    if (i < 0) return;
    FakeCloseWatcher.live.splice(i, 1);
    FakeCloseWatcher.fired++;
    this.onclose?.();
  }
}
const live = (): number => FakeCloseWatcher.live.length;
/** 뒤로 단추: 가장 나중 감시자가 받는다. 없으면 브라우저가 앞 쪽으로 간다(앱을 떠남) */
function back(): 'closed' | 'leave' {
  const top = FakeCloseWatcher.live[FakeCloseWatcher.live.length - 1];
  if (!top) return 'leave';
  top.fire();
  return 'closed';
}
/** 데스크톱 크롬의 Esc: keydown을 보내고 막히지 않았으면 같은 차례에 가장 나중 감시자에 닫기 요청. 막혔으면 true */
function esc(target: EventTarget): boolean {
  const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  if (!ev.defaultPrevented) FakeCloseWatcher.live[FakeCloseWatcher.live.length - 1]?.fire();
  return ev.defaultPrevented;
}

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): () => void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  const put = () => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name));
  undo.push(put);
  return put;
}
function setWindow(w: number, hgt: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: hgt });
  window.dispatchEvent(new Event('resize'));
}

const frames = new Map<number, FrameRequestCallback>();
let frameSeq = 0;
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
}
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}
/** 조건을 마감 안에서 기다린다(공용 규칙 13번 — 횟수가 아니라 시간과 조건). 마감을 넘으면 false */
async function until(cond: () => boolean, ms = 2000): Promise<boolean> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 10));
  }
  return true;
}
/** 약속을 마감 안에서 기다린다(넘으면 'timeout') */
async function within<T>(p: Promise<T>, ms = 500): Promise<T | 'timeout'> {
  return Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms))]);
}

/** 잡히지 않은 거절·창 오류 */
const unhandled: string[] = [];
const onRejection = (r: unknown): void => void unhandled.push(`unhandledRejection ${r instanceof Error ? `${r.name}: ${r.message}` : String(r)}`);
const onError = (e: ErrorEvent): void => void unhandled.push(`error ${e.message}`);

let app: App;
const q = <T extends HTMLElement = HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);
const dialogs = (): number => document.querySelectorAll('.dialog-back').length;
const menus = (): number => document.querySelectorAll('.menu').length;
/** 앞 시험이 남긴 칸(고치기 전에는 뒤로 단추가 닫지 못해 남는다)을 치운다 */
async function tidy(): Promise<void> {
  closeMenu();
  activeEditor()?.cancel();
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  app.cancel(true);
  await quiet();
}
/** 초점을 받을 「연 곳」 단추 */
function opener(label: string): HTMLButtonElement {
  const b = document.body.appendChild(document.createElement('button'));
  b.textContent = label;
  b.focus();
  return b;
}
const where = (el: Element | null): string => (el === document.body ? 'body' : el ? `${el.tagName.toLowerCase()}「${(el.textContent ?? '').trim().slice(0, 12)}」` : 'null');

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'CloseWatcher', FakeCloseWatcher);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  for (const k of ['innerWidth', 'innerHeight']) {
    const had = Object.getOwnPropertyDescriptor(window, k);
    undo.push(() => (had ? Object.defineProperty(window, k, had) : Reflect.deleteProperty(window, k)));
  }
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  const st = await app.openFile('back-sample.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample');
  expect(st, '견본 도면 열기').toBeTruthy();
  await quiet();
});

afterAll(async () => {
  await tidy();
  for (const d of [...(app?.docs ?? [])]) await app.close(d, true);
  await quiet();
  document.body.replaceChildren();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  // 가짜 CloseWatcher·창 크기·전역 가짜를 지운다(공용 규칙 19번 — 시계는 setupFiles가)
  for (const u of undo.splice(0).reverse()) u();
  FakeCloseWatcher.live = [];
});

describe('398차 휴대폰 뒤로 가기(뒤로 단추·뒤로 몸짓)', () => {
  it('가) 대화 상자(ask·form·명령의 상자): 뒤로 단추는 Esc와 같게 닫고(null·연 곳 초점·명령 끝남) 다른 길로 닫으면 감시자를 거둔다, 글 칸의 Esc도 닫는다(747차)', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    // ask — 뒤로 단추와 Esc가 같은가
    const result: Record<string, string> = {};
    for (const how of ['back', 'esc'] as const) {
      const from = opener(`연 곳 ${how}`);
      const p = ask('뒤로 물음', '이어서 할까요?', [{ label: '예', value: 'yes', primary: true }]);
      await quiet();
      if (how === 'back') {
        if (live() !== 1) fails.push(`ask: 살아 있는 뒤로 감시자 ${live()}(1이어야)`);
        if (back() === 'leave') fails.push('ask: 뒤로 단추가 쪽을 떠남(상자를 닫지 않음)');
      } else esc(q('.dialog')!);
      await quiet();
      const r = await within(p);
      result[how] = `약속 ${String(r)} · 상자 ${dialogs()} · 초점 ${document.activeElement === from ? '연 곳' : where(document.activeElement)} · 감시자 ${live()}`;
      from.remove();
      await tidy();
    }
    if (result.back !== result.esc) fails.push(`ask: 뒤로 단추(${result.back})가 Esc(${result.esc})와 다름`);
    if (!result.esc!.startsWith('약속 null · 상자 0 · 초점 연 곳 · 감시자 0')) fails.push(`ask: Esc 기준이 바뀜(${result.esc})`);
    // form — 글 칸의 Esc도 상자를 닫는다(747차 — 398차는 그때의 동작 「닫지 않음」을 못 박아 두었다. WAI-ARIA APG 대화 상자 꼴에는 칸의 예외가 없다)
    {
      const p = form('Esc 칸', [{ key: 'a', label: '값', type: 'text', value: '1' }]);
      expect(await until(() => document.activeElement === q('.dialog input'))).toBe(true);
      if (!esc(q('.dialog input')!)) fails.push('form: 글 칸의 Esc가 막히지 않음(닫기 요청이 뒤 칸으로 감)');
      if ((await within(p)) !== null || dialogs()) fails.push('form: 글 칸의 Esc가 상자를 닫지 않음');
      if (live()) fails.push(`form: 글 칸의 Esc 뒤 살아 있는 감시자 ${live()}(0이어야)`);
      await tidy();
    }
    // 친 글이 있으면 첫 Esc는 칸에서만 나오고(글·상자·감시자 그대로), 뒤로 단추는 null(취소와 같음)
    {
      const p = form('뒤로 칸', [{ key: 'a', label: '값', type: 'text', value: '1' }]);
      expect(await until(() => !!q('.dialog input'))).toBe(true);
      const input = q<HTMLInputElement>('.dialog input');
      expect(await until(() => document.activeElement === input)).toBe(true);
      if (input) input.value = '12';
      if (input && !esc(input)) fails.push('form: 친 글이 있는 칸의 Esc가 막히지 않음');
      await quiet();
      if (dialogs() !== 1 || input?.value !== '12') fails.push(`form: 친 글이 있는 칸의 Esc 뒤 상자 ${dialogs()}·글 「${input?.value}」(1·「12」여야)`);
      if (live() !== 1) fails.push(`form: 친 글이 있는 칸의 Esc 뒤 살아 있는 감시자 ${live()}(1이어야)`);
      if (back() === 'leave') fails.push('form: 뒤로 단추가 쪽을 떠남');
      await quiet();
      const r = await within(p);
      if (r !== null) fails.push(`form: 뒤로 단추 뒤 약속 ${String(r)}(null이어야 — 취소)`);
      if (dialogs()) fails.push('form: 상자가 남음');
      await tidy();
    }
    // 다른 길(단추)로 닫으면 감시자를 거둔다
    {
      const destroyed = FakeCloseWatcher.destroyed;
      const p = ask('단추 물음', '글', [{ label: '예', value: 'yes', primary: true }]);
      await quiet();
      const made = live();
      [...document.querySelectorAll<HTMLButtonElement>('.dialog footer button')].find((x) => x.textContent === '예')?.click();
      await quiet();
      if ((await within(p)) !== 'yes') fails.push('ask: 단추 답이 yes가 아님');
      if (made !== 1 || live() !== 0 || FakeCloseWatcher.destroyed !== destroyed + 1) fails.push(`ask: 단추로 닫은 뒤 감시자 ${made} → ${live()}·거둠 ${FakeCloseWatcher.destroyed - destroyed}(1 → 0·1이어야)`);
    }
    // 명령의 상자(STYLE): 뒤로 단추로 닫으면 명령도 끝나고(Esc와 같음) 감시자는 하나도 남지 않는다
    for (const how of ['back', 'esc'] as const) {
      void app.run('STYLE');
      if (!(await until(() => dialogs() === 1))) {
        fails.push(`STYLE(${how}): 상자가 열리지 않음`);
        continue;
      }
      if (how === 'back') {
        if (back() === 'leave') fails.push('STYLE: 뒤로 단추가 쪽을 떠남');
      } else esc(q('.dialog')!);
      const ended = await until(() => dialogs() === 0 && app.busyCommand === null, 600);
      if (!ended) fails.push(`STYLE(${how}): 상자 ${dialogs()}·명령 ${app.busyCommand ?? '없음'}이 남음`);
      if (live()) fails.push(`STYLE(${how}): 살아 있는 감시자 ${live()}이 남음`);
      await tidy();
    }
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('가) 바로 가기 메뉴(초점을 옮긴 것·커서를 올려 뜬 것)·상자 위 메뉴: 뒤로 단추는 위부터 Esc와 같게 닫는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    const result: Record<string, string> = {};
    for (const how of ['back', 'esc'] as const) {
      const from = opener(`메뉴 단추 ${how}`);
      let closed = 0;
      showMenu(10, 10, [{ label: '가', run: () => undefined }, { label: '나', run: () => undefined }], { opener: from, onClose: () => void closed++ });
      if (how === 'back') {
        if (live() !== 1) fails.push(`메뉴: 살아 있는 뒤로 감시자 ${live()}(1이어야)`);
        if (back() === 'leave') fails.push('메뉴: 뒤로 단추가 쪽을 떠남');
      } else esc(document.activeElement ?? document.body);
      await quiet();
      result[how] = `메뉴 ${menus()} · onClose ${closed} · 초점 ${document.activeElement === from ? '연 곳' : where(document.activeElement)} · 감시자 ${live()}`;
      from.remove();
      await tidy();
    }
    if (result.back !== result.esc) fails.push(`메뉴: 뒤로 단추(${result.back})가 Esc(${result.esc})와 다름`);
    // 커서를 올려 뜬 메뉴(초점을 옮기지 않음): 뒤로 단추로 닫고 초점은 그대로
    {
      (document.activeElement as HTMLElement | null)?.blur();
      showMenu(10, 10, [{ label: '그립', run: () => undefined }], { hover: true });
      if (!menus()) fails.push('hover 메뉴가 열리지 않음(시험 전제)');
      const was = document.activeElement;
      if (back() === 'leave') fails.push('hover 메뉴: 뒤로 단추가 쪽을 떠남');
      await quiet();
      if (menus()) fails.push('hover 메뉴: 뒤로 단추 뒤 메뉴가 남음');
      if (document.activeElement !== was) fails.push(`hover 메뉴: 초점이 바뀜(${where(was)} → ${where(document.activeElement)})`);
      await tidy();
    }
    // 항목 고르기로 닫으면 감시자를 거둔다
    {
      let ran = 0;
      showMenu(10, 10, [{ label: '고르기', run: () => void ran++ }]);
      const made = live();
      q<HTMLButtonElement>('.menu button[role="menuitem"]')?.click();
      await quiet();
      if (ran !== 1 || made !== 1 || live() !== 0) fails.push(`메뉴: 항목으로 닫은 뒤 실행 ${ran}·감시자 ${made} → ${live()}(1·1 → 0이어야)`);
    }
    // 상자 위 메뉴: 첫 뒤로는 메뉴만, 둘째 뒤로가 상자
    {
      const p = ask('겹친 물음', '글', [{ label: '예', value: 'yes', primary: true }]);
      await quiet();
      showMenu(20, 20, [{ label: '안쪽', run: () => undefined }], { opener: q<HTMLElement>('.dialog footer button') ?? undefined });
      if (live() !== 2) fails.push(`겹친 칸: 살아 있는 감시자 ${live()}(2이어야)`);
      back();
      await quiet();
      if (menus() !== 0 || dialogs() !== 1) fails.push(`겹친 칸: 첫 뒤로 단추 뒤 메뉴 ${menus()}·상자 ${dialogs()}(0·1이어야 — 위부터)`);
      back();
      await quiet();
      const r = await within(p);
      if (dialogs() !== 0 || r !== null) fails.push(`겹친 칸: 둘째 뒤로 단추 뒤 상자 ${dialogs()}·약속 ${String(r)}(0·null이어야)`);
      await tidy();
    }
    if (live()) fails.push(`끝에 살아 있는 감시자 ${live()}`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('가) 떠 있는 창(디자인센터·블록 팔레트·비교 설정·글 편집기·접힌 리본 팝업): 뒤로 단추로 닫고 다른 길로 닫으면 거둔다, 막지 않은 Esc는 다른 창을 닫지 않는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    // 블록 팔레트 위 디자인센터: 디자인센터의 Esc(막지 않음 — 창을 스스로 닫음)는 블록 팔레트를 닫지 않는다(Esc 그대로)
    void app.run('BLOCKSPALETTE');
    expect(await until(() => !!q('.bp-panel') && app.busyCommand === null)).toBe(true);
    void app.run('ADCENTER');
    expect(await until(() => !!q('.dc-panel') && app.busyCommand === null)).toBe(true);
    if (!q('.bp-panel') || !q('.dc-panel')) fails.push('블록 팔레트·디자인센터가 열리지 않음(시험 전제)');
    if (live() !== 2) fails.push(`창 둘: 살아 있는 감시자 ${live()}(2이어야)`);
    const dcInside = q('.dc-panel');
    if (dcInside) esc(dcInside);
    await quiet();
    if (q('.dc-panel')) fails.push('디자인센터: Esc로 닫히지 않음(시험 전제)');
    if (!q('.bp-panel')) fails.push('블록 팔레트: 디자인센터의 Esc가 블록 팔레트까지 닫음(Esc 동작이 바뀜)');
    if (live() !== 1) fails.push(`디자인센터 Esc 뒤 살아 있는 감시자 ${live()}(1이어야 — 블록 팔레트 것)`);
    if (back() === 'leave') fails.push('블록 팔레트: 뒤로 단추가 쪽을 떠남');
    await quiet();
    if (q('.bp-panel')) fails.push('블록 팔레트: 뒤로 단추 뒤 창이 남음');
    // 디자인센터: 뒤로 단추로 닫힘, 다시 열어 닫기 단추(ADCENTER 다시)로 닫으면 거둠
    void app.run('ADCENTER');
    expect(await until(() => !!q('.dc-panel') && app.busyCommand === null)).toBe(true);
    if (back() === 'leave') fails.push('디자인센터: 뒤로 단추가 쪽을 떠남');
    await quiet();
    if (q('.dc-panel')) fails.push('디자인센터: 뒤로 단추 뒤 창이 남음');
    void app.run('ADCENTER');
    expect(await until(() => !!q('.dc-panel') && app.busyCommand === null)).toBe(true);
    const dcMade = live();
    void app.run('ADCENTER');
    expect(await until(() => !q('.dc-panel') && app.busyCommand === null)).toBe(true);
    if (dcMade !== 1 || live() !== 0) fails.push(`디자인센터: 명령으로 닫은 뒤 감시자 ${dcMade} → ${live()}(1 → 0이어야)`);
    await tidy();
    // 도면 비교 설정 창(⚙ 설정 — 도면 비교·참조 비교가 함께 쓰는 막대)
    {
      const host = document.body.appendChild(document.createElement('div'));
      const bar = new CompareToolbar({ view: { el: host }, coverEls: [] } as unknown as App, { sets: [], current: -1, busy: false, result: null, settings: compareSettings() }, { prev() {}, next() {}, close() {} });
      bar.toggleSettings();
      if (!host.querySelector('.cmp-pop')) fails.push('비교 설정 창이 열리지 않음(시험 전제)');
      if (back() === 'leave') fails.push('비교 설정 창: 뒤로 단추가 쪽을 떠남');
      await quiet();
      if (host.querySelector('.cmp-pop')) fails.push('비교 설정 창: 뒤로 단추 뒤 창이 남음');
      bar.toggleSettings();
      const made = live();
      bar.toggleSettings();
      if (made !== 1 || live() !== 0) fails.push(`비교 설정 창: ⚙로 닫은 뒤 감시자 ${made} → ${live()}(1 → 0이어야)`);
      bar.dispose();
      host.remove();
    }
    // 글 편집기(제자리 MTEXT): 뒤로 단추는 Esc처럼 고친 것을 버리고 닫는다(null)
    {
      const p = openTextEditor(app, { mode: 'mtext', label: '뒤로 글', text: 'abc', height: 2.5, style: 'Standard' });
      expect(await until(() => !!activeEditor())).toBe(true);
      if (!activeEditor()) fails.push('글 편집기가 열리지 않음(시험 전제)');
      if (back() === 'leave') fails.push('글 편집기: 뒤로 단추가 쪽을 떠남');
      await quiet();
      const r = await within(p);
      if (r !== null || activeEditor()) fails.push(`글 편집기: 뒤로 단추 뒤 약속 ${r === null ? 'null' : typeof r === 'string' ? r : '결과'}·편집기 ${activeEditor() ? '열림' : '닫힘'}(null·닫힘이어야)`);
      await tidy();
    }
    // 접힌 리본 패널 팝업(넓은 창에서 리본이 모자라 오른쪽 패널을 단추 하나로 접음 — ribbonpop282 꼴의 폭 가짜)
    {
      const ribbon = q('.ribbon');
      const tabs = [...document.querySelectorAll<HTMLButtonElement>('.ribbon-tab')];
      if (!ribbon || tabs.length < 2) fails.push('리본·리본 탭이 없음(시험 전제)');
      else {
        // 리본 폭 300px — 펼친 패널 둘(200px씩)만 되어도 넘쳐 오른쪽부터 접힌다(탭마다 패널 수가 달라도)
        Object.defineProperty(ribbon, 'clientWidth', { configurable: true, value: 300 });
        Object.defineProperty(ribbon, 'scrollWidth', { configurable: true, value: 1400 });
        ribbon.style.paddingLeft = '0px';
        ribbon.style.paddingRight = '0px';
        const rect = Element.prototype.getBoundingClientRect;
        const put = patch(Element.prototype, 'getBoundingClientRect', function (this: Element) {
          if (!this.classList.contains('rpanel')) return rect.call(this);
          const width = this.querySelector('.folded') ? 60 : 200;
          return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 60, width, height: 60, toJSON() {} } as DOMRect;
        });
        const other = tabs.find((t) => t.getAttribute('aria-selected') !== 'true')!;
        other.click();
        await quiet();
        const folded = q<HTMLButtonElement>('.ribbon button.folded');
        if (!folded) fails.push('접힌 리본 패널이 없음(시험 전제)');
        else {
          folded.click();
          await quiet();
          if (!q('.ribbon-pop')) fails.push('접힌 리본 팝업이 열리지 않음(시험 전제)');
          if (back() === 'leave') fails.push('접힌 리본 팝업: 뒤로 단추가 쪽을 떠남');
          await quiet();
          if (q('.ribbon-pop')) fails.push('접힌 리본 팝업: 뒤로 단추 뒤 팝업이 남음');
          if (document.activeElement !== folded && folded.isConnected) fails.push(`접힌 리본 팝업: 초점이 연 단추로 돌아오지 않음(${where(document.activeElement)})`);
          folded.click();
          await quiet();
          const made = live();
          folded.click();
          await quiet();
          if (made !== 1 || live() !== 0) fails.push(`접힌 리본 팝업: 연 단추로 닫은 뒤 감시자 ${made} → ${live()}(1 → 0이어야)`);
        }
        put();
        Reflect.deleteProperty(ribbon, 'clientWidth');
        Reflect.deleteProperty(ribbon, 'scrollWidth');
        ribbon.style.paddingLeft = '';
        ribbon.style.paddingRight = '';
        tabs[0]?.click();
        await quiet();
      }
      await tidy();
    }
    if (live()) fails.push(`끝에 살아 있는 감시자 ${live()}`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('가) 휴대폰(좁은 창): 시트 팔레트·겹침 리본을 뒤로 단추로 닫고 다른 길로 닫으면 거둔다 — 넓은 창 팔레트는 걸지 않는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    // 넓은 창 오른쪽 팔레트: Esc로 닫는 칸이 아니라 감시자를 걸지 않는다(뒤로는 쪽 떠나기 — 다)
    app.ui.openPalette('layers');
    await quiet();
    const pal = q('.palette');
    if (!pal || pal.hidden) fails.push('팔레트가 열리지 않음(시험 전제)');
    if (live() !== 0) fails.push(`넓은 창 팔레트: 감시자 ${live()}(0이어야 — Esc로 닫지 않는 팔레트)`);
    q<HTMLButtonElement>('.palette button[aria-label="팔레트 닫기"]')?.click();
    await quiet();
    setWindow(375, 700);
    await quiet();
    // 시트 팔레트
    const from = opener('보기 단추');
    app.ui.openPalette('layers');
    await quiet();
    if (!pal || pal.hidden) fails.push('시트 팔레트가 열리지 않음(시험 전제)');
    if (live() !== 1) fails.push(`시트 팔레트: 살아 있는 감시자 ${live()}(1이어야)`);
    app.ui.openPalette('props');
    await quiet();
    if (live() > 1) fails.push(`시트 팔레트: 탭을 바꾸자 감시자가 ${live()}으로 쌓임`);
    if (back() === 'leave') fails.push('시트 팔레트: 뒤로 단추가 쪽을 떠남');
    await quiet();
    if (pal && !pal.hidden) fails.push('시트 팔레트: 뒤로 단추 뒤 시트가 남음');
    if (document.activeElement !== from) fails.push(`시트 팔레트: 초점이 연 곳으로 돌아오지 않음(${where(document.activeElement)})`);
    app.ui.openPalette('layers');
    await quiet();
    const sheetMade = live();
    q<HTMLButtonElement>('.palette button[aria-label="팔레트 닫기"]')?.click();
    await quiet();
    if (sheetMade !== 1 || live() !== 0) fails.push(`시트 팔레트: 닫기 단추로 닫은 뒤 감시자 ${sheetMade} → ${live()}(1 → 0이어야)`);
    from.remove();
    // 겹침 리본
    const ribbon = q('.ribbon');
    const tab = q<HTMLButtonElement>('.ribbon-tab');
    if (!ribbon || !tab) fails.push('리본이 없음(시험 전제)');
    else {
      if (!ribbon.classList.contains('collapsed')) fails.push('겹침 리본이 닫힌 채 시작하지 않음(시험 전제)');
      tab.click();
      await quiet();
      if (ribbon.classList.contains('collapsed')) fails.push('겹침 리본이 열리지 않음(시험 전제)');
      if (live() !== 1) fails.push(`겹침 리본: 살아 있는 감시자 ${live()}(1이어야)`);
      if (back() === 'leave') fails.push('겹침 리본: 뒤로 단추가 쪽을 떠남');
      await quiet();
      if (!ribbon.classList.contains('collapsed')) fails.push('겹침 리본: 뒤로 단추 뒤 리본이 펼친 채 남음');
      q<HTMLButtonElement>('.ribbon-tab')?.click();
      await quiet();
      const made = live();
      q<HTMLButtonElement>('.ribbon-tab.active')?.click();
      await quiet();
      if (!ribbon.classList.contains('collapsed')) fails.push('겹침 리본: 같은 탭을 다시 눌러도 닫히지 않음(시험 전제)');
      if (made !== 1 || live() !== 0) fails.push(`겹침 리본: 탭으로 닫은 뒤 감시자 ${made} → ${live()}(1 → 0이어야)`);
    }
    setWindow(1280, 800);
    await quiet();
    await tidy();
    if (live()) fails.push(`끝에 살아 있는 감시자 ${live()}`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('나) 칸 없이 명령이 진행 중이면 뒤로 단추는 Esc처럼 그 명령을 그만둔다(*취소*) — 끝나면 감시자도 거둔다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    const result: Record<string, string> = {};
    for (const how of ['back', 'esc'] as const) {
      const before = app.cmd.historyText();
      void app.run('LINE');
      if (!(await until(() => app.pendingInput !== null))) fails.push(`LINE(${how}): 점을 묻지 않음(시험 전제)`);
      if (how === 'back') {
        if (live() !== 1) fails.push(`LINE: 살아 있는 뒤로 감시자 ${live()}(1이어야 — 명령 하나)`);
        if (back() === 'leave') fails.push('LINE: 뒤로 단추가 쪽을 떠남(명령이 진행 중)');
      } else esc(document.body);
      expect(await until(() => app.busyCommand === null, 600)).toBe(true);
      await quiet();
      const t = app.cmd.historyText();
      const added = (t.startsWith(before) ? t.slice(before.length) : t).trim().split('\n');
      result[how] = `명령 ${app.busyCommand ?? '없음'} · 입력 요청 ${app.pendingInput ? '있음' : '없음'} · 끝 줄 ${added[added.length - 1] ?? ''} · 감시자 ${live()}`;
    }
    if (result.back !== result.esc) fails.push(`LINE: 뒤로 단추(${result.back})가 Esc(${result.esc})와 다름`);
    if (result.esc !== '명령 없음 · 입력 요청 없음 · 끝 줄 *취소* · 감시자 0') fails.push(`LINE: Esc 기준이 바뀜(${result.esc})`);
    // 명령이 스스로 끝나면 감시자를 거둔다(ZOOM 전체 — 묻지 않고 끝남)
    const destroyed = FakeCloseWatcher.destroyed;
    await app.run('ZOOM', 'E');
    await quiet();
    if (live() !== 0 || FakeCloseWatcher.destroyed < destroyed + 1) fails.push(`ZOOM E: 끝난 뒤 감시자 ${live()}·거둠 ${FakeCloseWatcher.destroyed - destroyed}(0·1 이상이어야)`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('다) 문서만 열려 있으면(칸·명령 없음) 감시자가 없어 뒤로 단추는 쪽을 떠난다 — 387차 떠나기 경고가 고친 도면을 지킨다', async () => {
    await tidy();
    expect(app.docs.length, '열린 문서').toBeGreaterThan(0);
    expect([live(), back()]).toEqual([0, 'leave']);
  });

  it('라) CloseWatcher가 없으면 아무것도 만들지 않고 칸·명령은 전과 같다, history(pushState·popstate) 꼴은 쓰지 않는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    await tidy();
    const had = Object.getOwnPropertyDescriptor(globalThis, 'CloseWatcher');
    Reflect.deleteProperty(globalThis, 'CloseWatcher');
    try {
      const made = FakeCloseWatcher.made;
      const p = ask('없음 물음', '글', [{ label: '예', value: 'yes', primary: true }]);
      await quiet();
      esc(q('.dialog')!);
      await quiet();
      if ((await within(p)) !== null || dialogs()) fails.push('CloseWatcher 없음: ask가 Esc로 닫히지 않음');
      showMenu(10, 10, [{ label: '가', run: () => undefined }]);
      esc(document.activeElement ?? document.body);
      await quiet();
      if (menus()) fails.push('CloseWatcher 없음: 메뉴가 Esc로 닫히지 않음');
      void app.run('LINE');
      expect(await until(() => app.pendingInput !== null)).toBe(true);
      esc(document.body);
      if (!(await until(() => app.busyCommand === null, 600))) fails.push('CloseWatcher 없음: LINE이 Esc로 끝나지 않음');
      if (FakeCloseWatcher.made !== made) fails.push(`CloseWatcher 없음: 감시자를 ${FakeCloseWatcher.made - made}개 만들려 함`);
    } finally {
      if (had) Object.defineProperty(globalThis, 'CloseWatcher', had);
    }
    // history 꼴 0(src 전체 — 주소 보기 링크·bfcache와 엉키지 않게 쓰지 않는다)
    const walk = (dir: string, out: string[] = []): string[] => {
      for (const n of readdirSync(join(process.cwd(), dir))) {
        const p = `${dir}/${n}`;
        if (statSync(join(process.cwd(), p)).isDirectory()) walk(p, out);
        else if (p.endsWith('.ts')) out.push(p);
      }
      return out;
    };
    const uses = walk('src').filter((f) => /pushState\(|['"]popstate['"]/.test(readFileSync(join(process.cwd(), f), 'utf8')));
    if (uses.length) fails.push(`history 꼴을 쓰는 파일: ${uses.join(', ')}`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
