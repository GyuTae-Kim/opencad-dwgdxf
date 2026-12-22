// @vitest-environment jsdom
/**
 * 459차 (A) 브라우저·OS 예약 단축키 충돌 감사(NC 337·STEP 348·SKP 351차와 같은 주제 — 공통 기준 topic-nc337). 표는 docs/CHANGELOG.md 459차 절.
 * 앱 단축키(app.ts onKey·keys.ts 표·util2·명령행·글 편집기)가 ① 브라우저가 페이지에 넘기지 않는 예약 키를 쓰려다 동작하지 않는지(도움말에 있으면 어김 —
 * 도움말 줄을 고치거나 다른 키를 함께 보일지는 결정 거리라 둔 표), ② 브라우저 기본 기능 키를 가로채는지(도움말에 있는 앱 뜻은 둠, 도움말에 없는
 * 수식 조합이 막으면 어김), 글 칸의 편집 키(Ctrl·⌘+C·V·X·A·Z·Y)가 앱 단축키에 먹히는지 본다. jsdom은 브라우저 예약을 흉내 내지 못해 ①은 표로.
 *  가) 도움말 창(F1) 조작 표의 키 가운데 확실한 예약 키(모든 데스크톱 브라우저 탭)는 둔 표 셋 — Ctrl+N·Ctrl+Tab·Ctrl+PgUp/PgDn(결정 거리)
 *  나) 실제 앱(도면 초점): 도움말에 없는 브라우저 기능 키는 앱 일 없이 넘기고, 도움말에 있는 앱 키(브라우저 기능과 겹침)는 그 일 하나·막음
 *  다) 459차가 고친 것: 수식 키를 보지 않던 F3·F5·Esc·Delete 갈래와 글 편집기 다시 하기가 Shift+F3(앞 찾기)·Shift·Ctrl+F5(캐시 무시 새로 고침)·
 *      Shift+Esc(브라우저 작업 관리자)·Ctrl+Shift+Delete(사용 기록 삭제)·Ctrl+Shift+Y(Firefox 내려받기)를 앱 일(객체 스냅·등각평면·취소·지우기·다시 하기)로
 *      먹고 막았다 — 이제 도면·명령행·글 편집기 모두 넘기고, 누르고 있어도 되풀이를 막지 않는다(keys.ts browserKey 한 판정)
 *  라) 글 칸(글이 있는 명령행·대화 상자 칸·도면층 찾기 칸·특성 칸)의 Ctrl·⌘+C·V·X·A·Z·Y·Shift+Z는 앱 일 없이 넘기고, 글 편집기는 C·V·X·A를 넘기고 Z·Y는 편집기 되돌리기
 * 가짜(화면·엔진·글꼴·알림·전역)와 붙인 마디는 파일 끝에 되돌린다(공용 규칙 18·19번). 이 파일은 시계를 읽지 않고 고정 기다림이 없다(clock450·sleeps458).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import * as keys from '../../src/app/keys';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { form } from '../../src/app/ui/dom';
import { MODEL_SPACE } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(altgr452 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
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
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 대화 상자·메뉴는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 실제 앱 세우기·거두기(altgr452 꼴)
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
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
function blurAll(): void {
  (document.activeElement as HTMLElement | null)?.blur?.();
}
function kev(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
}

let app: App;
const historyLines = () => app.cmd.historyText().split('\n');
const firstHandle = () => app.active!.doc.blocks.get(MODEL_SPACE)!.entities[0]!.handle;

/** 앱 단축키가 부르는 일(명령·켜고 끄기·도면 돌기·Enter·취소·명령행 취소)을 가짜로 받아 적는다 — 사건마다 fired()로 읽고 비운다 */
function watchApp(): { fired: () => string[]; done: () => void } {
  const names = ['run', 'toggleGrid', 'toggleOrtho', 'toggleSnap', 'toggleOsnap', 'togglePolar', 'toggleDyn', 'toggleOtrack', 'cycleCoords', 'cycleDoc', 'cycleLayout', 'pressEnter', 'cancel'];
  const target = app as unknown as Record<string, (...a: unknown[]) => unknown>;
  const spies = [...names.map((n) => [n, vi.spyOn(target, n).mockImplementation(() => undefined)] as const), ['명령행 취소', vi.spyOn(app.cmd, 'escape').mockImplementation(() => undefined)] as const];
  let lines = historyLines().length;
  let hidden = app.cmd.el.hidden;
  return {
    fired() {
      const got = spies.filter(([, s]) => s.mock.calls.length).map(([n, s]) => (n === 'run' ? `run ${String(s.mock.calls[0]![0])}` : n));
      for (const l of historyLines().slice(lines)) if (/^<등각평면 /.test(l)) got.push('등각평면');
      if (app.cmd.el.hidden !== hidden) got.push('명령행 숨기기');
      for (const [, s] of spies) s.mockClear();
      lines = historyLines().length;
      hidden = app.cmd.el.hidden;
      return got;
    },
    done() {
      for (const [, s] of spies) s.mockRestore();
    },
  };
}

/** 도움말 창(F1) 조작 표의 키 칸 — 실제 앱이 연 상자에서 읽는다 */
let helpCells: string[] = [];

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  expect(await app.openFile('reserved459.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample')).toBeTruthy();
  await quiet();
  // 도움말 창은 진짜 HELP로 열어 키 칸을 읽고 Esc로 닫는다(shortcuts420 꼴)
  await app.run('HELP');
  await quiet();
  const back = [...document.querySelectorAll<HTMLElement>('.dialog-back')].pop()!;
  helpCells = [...back.querySelector('table.grid')!.querySelectorAll('tr')].map((tr) => tr.querySelector('td')?.textContent ?? '');
  back.querySelector('.dialog')!.dispatchEvent(kev({ key: 'Escape' }));
  await quiet();
});

afterAll(async () => {
  if (app) {
    activeEditor()?.cancel();
    app.cancel(true);
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 도움말 창의 확실한 예약 키
// ---------------------------------------------------------------------------

/** 키 칸 → 키 글들(「F3(Ctrl+F)」는 둘, 「Ctrl+PgUp/PgDn」은 Ctrl+PgUp·Ctrl+PgDn — shortcuts420 expandCell의 짧은 꼴) */
function cellKeys(cell: string): string[] {
  const out: string[] = [];
  for (const raw of cell.split(' · ')) {
    const alias = /^(.+?)\((.+)\)$/.exec(raw);
    for (const h of alias ? [alias[1]!, alias[2]!] : [raw]) {
      const [first, ...rest] = h.split('/');
      const prefix = /^((?:(?:Ctrl|Shift|Alt)\+)*)/.exec(first!)![1]!;
      out.push(first!.trim(), ...rest.map((r) => (r.includes('+') ? r.trim() : prefix + r.trim())));
    }
  }
  return out;
}
/** 확실한 예약 키(공통 기준 topic-nc337 ① — 모든 데스크톱 브라우저 탭이 페이지에 넘기지 않음). 맥 ⌘H·⌘M·⌘`는 도움말이 Ctrl이라(맥 Ctrl도 앱에 옴 — 420차) 셈 밖 */
const RESERVED = ['Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Q', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Ctrl+PgUp', 'Ctrl+PgDn', 'Alt+F4'];
/** 둔 표(459차 결정 거리 — 브라우저 탭에서는 앱에 오지 않음: 같은 일은 메뉴 「새로 만들기」·도면 탭·배치 탭 누르기) */
const KEPT: Readonly<Record<string, string>> = {
  'Ctrl+N': '새 도면 — 윈도·리눅스 브라우저는 새 창(맥은 Ctrl+N이 앱에 옴 — ⌘N만 예약)',
  'Ctrl+Tab': '다음 도면 — 브라우저 다음 탭',
  'Ctrl+PgUp': '배치 전환 — 브라우저 앞 탭',
  'Ctrl+PgDn': '배치 전환 — 브라우저 다음 탭',
};

describe('459차 가) 도움말 창의 확실한 예약 키는 둔 표뿐(결정 거리)', () => {
  it('도움말 조작 표 키 칸에 든 확실한 예약 키 = Ctrl+N·Ctrl+Tab·Ctrl+PgUp·Ctrl+PgDn', () => {
    expect(helpCells.length, '도움말 표 줄(시험 전제)').toBeGreaterThan(20);
    const found = [...new Set(helpCells.flatMap(cellKeys).filter((k) => RESERVED.includes(k)))].sort();
    expect(found, `도움말 키 칸: ${helpCells.join(' | ')}`).toEqual(Object.keys(KEPT).sort());
  });
});

// ---------------------------------------------------------------------------
// 나)·다) 도면 초점 — 브라우저 기능 키
// ---------------------------------------------------------------------------

/** 도움말에 없는 브라우저 기능 키 — 앱 일 없이 넘긴다(전부터) */
const PASS: readonly [string, KeyboardEventInit][] = [
  ['Ctrl+D 북마크', { key: 'd', code: 'KeyD', ctrlKey: true }],
  ['Ctrl+Shift+O 북마크 관리자', { key: 'O', code: 'KeyO', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Shift+N 새 비공개 창', { key: 'N', code: 'KeyN', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Shift+T 닫은 탭 다시 열기', { key: 'T', code: 'KeyT', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Shift+W 창 닫기', { key: 'W', code: 'KeyW', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Shift+R 캐시 무시 새로 고침', { key: 'R', code: 'KeyR', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Shift+G 앞 찾기', { key: 'G', code: 'KeyG', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Shift+I 개발자 도구', { key: 'I', code: 'KeyI', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Shift+J 콘솔', { key: 'J', code: 'KeyJ', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Shift+B 북마크 막대', { key: 'B', code: 'KeyB', ctrlKey: true, shiftKey: true }],
  ['Ctrl+W 탭 닫기', { key: 'w', code: 'KeyW', ctrlKey: true }],
  ['Ctrl+T 새 탭', { key: 't', code: 'KeyT', ctrlKey: true }],
  ['Ctrl+Q 끝내기', { key: 'q', code: 'KeyQ', ctrlKey: true }],
  ['Ctrl+Shift+Tab 앞 탭', { key: 'Tab', code: 'Tab', ctrlKey: true, shiftKey: true }],
  ['Ctrl+= 확대', { key: '=', code: 'Equal', ctrlKey: true }],
  ['Ctrl+- 축소', { key: '-', code: 'Minus', ctrlKey: true }],
  ['Ctrl+R 새로 고침(최대화한 뷰포트 밖)', { key: 'r', code: 'KeyR', ctrlKey: true }],
  ['Alt+F4 창 닫기', { key: 'F4', code: 'F4', altKey: true }],
  ['Alt+← 뒤로', { key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }],
  ['Alt+→ 앞으로', { key: 'ArrowRight', code: 'ArrowRight', altKey: true }],
  ['F6 주소 칸', { key: 'F6', code: 'F6' }],
  ['Shift+F10 문맥 메뉴(409차)', { key: 'F10', code: 'F10', shiftKey: true }],
  ['⌘+Shift+O(맥) 북마크 관리자', { key: 'o', code: 'KeyO', metaKey: true, shiftKey: true }],
];
/** 459차가 고친 것 — 도움말에 없는 수식 조합인데 앱 일로 먹고 브라우저 기능을 막았다 */
const FIXED: readonly [string, KeyboardEventInit][] = [
  ['Shift+F3 앞 찾기', { key: 'F3', code: 'F3', shiftKey: true }],
  ['Shift+F5 캐시 무시 새로 고침', { key: 'F5', code: 'F5', shiftKey: true }],
  ['Ctrl+F5 캐시 무시 새로 고침', { key: 'F5', code: 'F5', ctrlKey: true }],
  ['Shift+Esc 브라우저 작업 관리자', { key: 'Escape', code: 'Escape', shiftKey: true }],
  ['Ctrl+Shift+Delete 사용 기록 삭제', { key: 'Delete', code: 'Delete', ctrlKey: true, shiftKey: true }],
  ['⌘+Shift+Delete(맥) 사용 기록 삭제', { key: 'Delete', code: 'Delete', metaKey: true, shiftKey: true }],
];
/** 도움말에 있는 앱 키(브라우저 기능과 겹침 — 앱 뜻 둠): 그 일 하나·막음 */
const APP_KEYS: readonly [string, KeyboardEventInit, string][] = [
  ['Ctrl+F(찾기)', { key: 'f', code: 'KeyF', ctrlKey: true }, 'toggleOsnap'],
  ['Ctrl+G(다음 찾기)', { key: 'g', code: 'KeyG', ctrlKey: true }, 'toggleGrid'],
  ['Ctrl+L(주소 칸)', { key: 'l', code: 'KeyL', ctrlKey: true }, 'toggleOrtho'],
  ['Ctrl+S(쪽 저장)', { key: 's', code: 'KeyS', ctrlKey: true }, 'run QSAVE'],
  ['Ctrl+P(인쇄)', { key: 'p', code: 'KeyP', ctrlKey: true }, 'run PLOT'],
  ['Ctrl+O(파일 열기)', { key: 'o', code: 'KeyO', ctrlKey: true }, 'run OPEN'],
  ['Ctrl+0(확대 되돌림 — 연 도면 있음)', { key: '0', code: 'Digit0', ctrlKey: true }, 'run CLEANSCREENON'],
  ['F1(브라우저 도움말)', { key: 'F1', code: 'F1' }, 'run HELP'],
  ['F3(다음 찾기)', { key: 'F3', code: 'F3' }, 'toggleOsnap'],
  ['F5(새로 고침 — 연 도면 있음)', { key: 'F5', code: 'F5' }, '등각평면'],
  ['F7(캐럿 탐색)', { key: 'F7', code: 'F7' }, 'toggleGrid'],
  ['F11(전체 화면)', { key: 'F11', code: 'F11' }, 'toggleOtrack'],
  ['F12(개발자 도구)', { key: 'F12', code: 'F12' }, 'toggleDyn'],
  ['Esc', { key: 'Escape', code: 'Escape' }, 'cancel'],
  ['Delete(고른 객체 지우기)', { key: 'Delete', code: 'Delete' }, 'run ERASE'],
];

describe('459차 나)·다) 도면 초점 — 브라우저 기능 키(실제 앱)', () => {
  /** 도면에 초점(고른 객체 하나 — Delete 갈래가 보이게)을 두고 보낸다 */
  function send(w: ReturnType<typeof watchApp>, init: KeyboardEventInit): { got: string[]; prevented: boolean } {
    app.cmd.clearInput();
    blurAll();
    app.setSelection([firstHandle()]);
    w.fired();
    const ev = kev(init);
    document.body.dispatchEvent(ev);
    return { got: w.fired(), prevented: ev.defaultPrevented };
  }

  it('나) 도움말에 없는 브라우저 기능 키 23은 앱 일 없이 넘기고, 도움말에 있는 앱 키 15는 그 일 하나·막음', () => {
    const fails: string[] = [];
    const w = watchApp();
    try {
      for (const [name, init] of PASS) {
        const r = send(w, init);
        if (r.got.length || r.prevented) fails.push(`넘길 키 ${name}: 앱 일 ${r.got.join('·') || '0'}·막음 ${String(r.prevented)}`);
      }
      for (const [name, init, want] of APP_KEYS) {
        const r = send(w, init);
        if (r.got.join('·') !== want || !r.prevented) fails.push(`앱 키 ${name}: 앱 일 「${r.got.join('·') || '없음'}」(기대 「${want}」)·막음 ${String(r.prevented)}`);
      }
    } finally {
      w.done();
      app.setSelection([]);
      blurAll();
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('다) 459차가 고친 조합 6(Shift+F3·Shift/Ctrl+F5·Shift+Esc·Ctrl/⌘+Shift+Delete)은 앱 일 없이 넘기고, 누르고 있어도 되풀이를 막지 않는다', () => {
    const fails: string[] = [];
    const w = watchApp();
    try {
      for (const [name, init] of FIXED) {
        const r = send(w, init);
        if (r.got.length || r.prevented) fails.push(`${name}: 앱 일 ${r.got.join('·') || '0'}·막음 ${String(r.prevented)}`);
        const held = kev({ ...init, repeat: true });
        document.body.dispatchEvent(held);
        const hr = w.fired();
        if (hr.length || held.defaultPrevented) fails.push(`${name} 누르고 있음(되풀이): 앱 일 ${hr.join('·') || '0'}·막음 ${String(held.defaultPrevented)}`);
      }
    } finally {
      w.done();
      app.setSelection([]);
      blurAll();
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('다) keys.ts browserKey 표 — 고친 조합만 참, 도움말의 앱 키(수식 키 없는 F3·F5·Esc·Delete, Ctrl+Y·Shift+Z)와 Shift+F10은 거짓', () => {
    const k = keys as unknown as { browserKey?: (ev: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }) => boolean };
    const fails: string[] = [];
    if (typeof k.browserKey !== 'function') fails.push('keys.ts에 browserKey가 없음');
    else {
      const ev = (key: string, m: { ctrl?: boolean; meta?: boolean; shift?: boolean; alt?: boolean; code?: string } = {}) => ({ key, code: m.code, ctrlKey: !!m.ctrl, metaKey: !!m.meta, shiftKey: !!m.shift, altKey: !!m.alt });
      const cases: [string, ReturnType<typeof ev>, boolean][] = [
        ['Shift+F3', ev('F3', { shift: true }), true],
        ['Shift+F5', ev('F5', { shift: true }), true],
        ['Ctrl+F5', ev('F5', { ctrl: true }), true],
        ['⌘+F5', ev('F5', { meta: true }), true],
        ['Shift+Esc', ev('Escape', { shift: true }), true],
        ['Ctrl+Shift+Delete', ev('Delete', { ctrl: true, shift: true }), true],
        ['⌘+Shift+Delete', ev('Delete', { meta: true, shift: true }), true],
        ['Ctrl+Shift+Y', ev('Y', { ctrl: true, shift: true, code: 'KeyY' }), true],
        ['⌘+Shift+Y', ev('y', { meta: true, shift: true, code: 'KeyY' }), true],
        ['한글 Ctrl+Shift+ㅛ', ev('ㅛ', { ctrl: true, shift: true, code: 'KeyY' }), true],
        ['F3', ev('F3'), false],
        ['F5', ev('F5'), false],
        ['Escape', ev('Escape'), false],
        ['Delete', ev('Delete'), false],
        ['Ctrl+Delete', ev('Delete', { ctrl: true }), false],
        ['Ctrl+Y', ev('y', { ctrl: true, code: 'KeyY' }), false],
        ['Ctrl+Shift+Z', ev('Z', { ctrl: true, shift: true, code: 'KeyZ' }), false],
        ['Shift+F10', ev('F10', { shift: true }), false],
        ['Ctrl+F', ev('f', { ctrl: true, code: 'KeyF' }), false],
      ];
      for (const [name, e, want] of cases) if (k.browserKey(e) !== want) fails.push(`${name}: ${String(k.browserKey(e))}(기대 ${String(want)})`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라)·다) 글 칸 편집 키·글 편집기
// ---------------------------------------------------------------------------

/** 편집 키(윈도 Ctrl·맥 ⌘) — C·V·X·A·Z·Y·Shift+Z */
const EDIT_KEYS: readonly [string, KeyboardEventInit][] = (['c', 'v', 'x', 'a', 'z', 'y'] as const).flatMap((c) => [
  [`Ctrl+${c.toUpperCase()}`, { key: c, code: `Key${c.toUpperCase()}`, ctrlKey: true }] as [string, KeyboardEventInit],
  [`⌘${c.toUpperCase()}`, { key: c, code: `Key${c.toUpperCase()}`, metaKey: true }] as [string, KeyboardEventInit],
]).concat([
  ['Ctrl+Shift+Z', { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true }],
  ['⌘⇧Z', { key: 'z', code: 'KeyZ', metaKey: true, shiftKey: true }],
]);

/** 칸 el에 초점을 두고 편집 키를 모두 보낸다 — 앱 단축키·기본 동작 막음을 어긴 것으로 */
function fieldCase(where: string, el: HTMLElement | null, fails: string[]): number {
  if (!el) {
    fails.push(`${where}: 칸 없음(시험 전제)`);
    return 0;
  }
  el.focus();
  if (document.activeElement !== el) {
    fails.push(`${where}: 초점을 받지 않음(시험 전제)`);
    return 0;
  }
  const w = watchApp();
  try {
    for (const [name, init] of EDIT_KEYS) {
      const ev = kev(init);
      el.dispatchEvent(ev);
      const got = w.fired();
      if (got.length) fails.push(`${where} ${name}: 앱 단축키 ${got.join('·')}`);
      if (ev.defaultPrevented) fails.push(`${where} ${name}: 기본 동작(편집)을 막음`);
    }
  } finally {
    w.done();
  }
  return EDIT_KEYS.length;
}

describe('459차 라)·다) 글 칸의 편집 키는 앱 단축키에 먹히지 않는다(실제 앱)', () => {
  it('명령행·대화 상자 칸·도면층 찾기 칸·특성 칸 — Ctrl·⌘+C·V·X·A·Z·Y·Shift+Z 넘김, 명령행 Shift+Esc도 넘김', async () => {
    const fails: string[] = [];
    let n = 0;
    app.cmd.clearInput();
    app.cmd.input.value = '10,20';
    n += fieldCase('명령행', app.cmd.input, fails);
    // 명령행 Shift+Esc(브라우저 작업 관리자 — 459차): 명령행 취소로 먹지 않음, 친 글 그대로
    const w = watchApp();
    try {
      app.cmd.input.focus();
      const ev = kev({ key: 'Escape', code: 'Escape', shiftKey: true });
      app.cmd.input.dispatchEvent(ev);
      const got = w.fired();
      if (got.length || ev.defaultPrevented || app.cmd.input.value !== '10,20') fails.push(`명령행 Shift+Esc: 앱 일 ${got.join('·') || '0'}·막음 ${String(ev.defaultPrevented)}·칸 「${app.cmd.input.value}」`);
    } finally {
      w.done();
    }
    app.cmd.clearInput();
    blurAll();
    // 대화 상자 칸(ui/dom.ts form)
    const done = form('시험 459', [{ key: 'v', label: '값', type: 'text', value: 'abc' }]);
    await quiet();
    const boxInput = [...document.querySelectorAll<HTMLElement>('.dialog-back')].pop()?.querySelector<HTMLInputElement>('input') ?? null;
    n += fieldCase('대화 상자 칸', boxInput, fails);
    boxInput?.dispatchEvent(kev({ key: 'Enter' }));
    await done;
    await quiet();
    // 도면층 판 찾기 칸
    app.ui.openPalette('layers');
    await quiet();
    n += fieldCase('도면층 찾기 칸', document.querySelector<HTMLInputElement>('.palette input.search'), fails);
    // 특성 칸: 객체 하나를 고르고 특성 판의 글 칸
    app.setSelection([firstHandle()]);
    app.ui.openPalette('props');
    await quiet();
    n += fieldCase('특성 칸', document.querySelector<HTMLInputElement>('.palette-body input[data-field]:not([readonly])'), fails);
    app.setSelection([]);
    blurAll();
    await quiet();
    expect(n, '보낸 편집 키 수(시험 전제)').toBe(EDIT_KEYS.length * 4);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  // 745차: 명령·좌표를 자판으로 친 뒤, 문자 편집을 Enter로 마친 뒤에는 초점이 빈 명령행에, 특성 팔레트에서 도면층을 고른 뒤에는 고르기 칸에 남는다 —
  // 전에는 그때 Ctrl·⌘+Z·Y·Shift+Z·A·C·X가 아무 일도 하지 않았다(글 칸으로 보고 넘김)
  it('빈 명령행·고르기 칸·체크 상자에 초점이 남아도 Ctrl·⌘+Z·Y·Shift+Z·A·C·X는 도면의 키(745차), 빈 명령행의 붙여넣기는 글 붙여넣기 그대로', () => {
    const fails: string[] = [];
    const WANT: Record<string, string> = { c: 'run COPYCLIP', x: 'run CUTCLIP', a: 'run SELECTALL', z: 'run U', y: 'run REDO', v: 'run PASTECLIP' };
    const select = document.createElement('select');
    const check = document.createElement('input');
    check.type = 'checkbox';
    document.body.append(select, check);
    app.setSelection([firstHandle()]);
    app.cmd.clearInput();
    const w = watchApp();
    try {
      for (const [where, el] of [['빈 명령행', app.cmd.input], ['고르기 칸', select], ['체크 상자', check]] as [string, HTMLElement][]) {
        el.focus();
        if (document.activeElement !== el) fails.push(`${where}: 초점을 받지 않음(시험 전제)`);
        for (const [name, init] of EDIT_KEYS) {
          const ev = kev(init);
          el.dispatchEvent(ev);
          const k = init.key!.toLowerCase();
          const want = where === '빈 명령행' && k === 'v' ? '' : init.shiftKey ? 'run REDO' : WANT[k]!;
          const got = w.fired().join('·');
          if (got !== want || ev.defaultPrevented !== !!want) fails.push(`${where} ${name}: 앱 일 「${got}」(기대 「${want}」)·막음 ${String(ev.defaultPrevented)}`);
        }
      }
      // 고르기 칸의 글자·Enter·화살표는 그 칸의 키 그대로
      select.focus();
      for (const key of ['a', 'Enter', 'ArrowDown', 'Delete']) {
        const ev = kev({ key });
        select.dispatchEvent(ev);
        const got = w.fired();
        if (got.length || ev.defaultPrevented) fails.push(`고르기 칸 ${key}: 앱 일 ${got.join('·') || '0'}·막음 ${String(ev.defaultPrevented)}`);
      }
    } finally {
      w.done();
      select.remove();
      check.remove();
      app.setSelection([]);
      blurAll();
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('글 편집기: Ctrl+C·V·X·A는 넘기고 Ctrl+Z·Y·Shift+Z는 편집기 되돌리기(풍선 글), Ctrl+Shift+Y·Shift+Esc는 넘김(459차)', async () => {
    const fails: string[] = [];
    void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'abc', height: 2.5, style: 'Standard' });
    await quiet();
    const box = document.querySelector<HTMLElement>('[contenteditable]');
    if (!box) fails.push('글 편집기 칸 없음(시험 전제)');
    else {
      const w = watchApp();
      try {
        const press = (init: KeyboardEventInit) => {
          const ev = kev(init);
          box.dispatchEvent(ev);
          return { prevented: ev.defaultPrevented, got: w.fired(), open: !!activeEditor() };
        };
        for (const c of ['c', 'v', 'x', 'a']) {
          const r = press({ key: c, code: `Key${c.toUpperCase()}`, ctrlKey: true });
          if (r.prevented || r.got.length) fails.push(`글 편집기 Ctrl+${c.toUpperCase()}: 막음 ${String(r.prevented)}·앱 일 ${r.got.join('·') || '0'}(편집 칸 기본 동작이어야)`);
        }
        for (const [name, init] of [
          ['Ctrl+Z', { key: 'z', code: 'KeyZ', ctrlKey: true }],
          ['Ctrl+Y', { key: 'y', code: 'KeyY', ctrlKey: true }],
          ['Ctrl+Shift+Z', { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true }],
        ] as const) {
          const r = press(init);
          if (!r.prevented || r.got.length) fails.push(`글 편집기 ${name}: 막음 ${String(r.prevented)}·앱 일 ${r.got.join('·') || '0'}(편집기 되돌리기·다시 하기여야)`);
        }
        for (const [name, init] of [
          ['Ctrl+Shift+Y(Firefox 내려받기)', { key: 'Y', code: 'KeyY', ctrlKey: true, shiftKey: true }],
          ['Shift+Esc(브라우저 작업 관리자)', { key: 'Escape', code: 'Escape', shiftKey: true }],
        ] as const) {
          const r = press(init);
          if (r.prevented || r.got.length || !r.open) fails.push(`글 편집기 ${name}: 막음 ${String(r.prevented)}·앱 일 ${r.got.join('·') || '0'}·편집기 ${r.open ? '열림' : '닫힘'}(넘기고 편집기 그대로여야)`);
        }
      } finally {
        w.done();
      }
    }
    activeEditor()?.cancel();
    await quiet();
    blurAll();
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 소스 — 좁게
// ---------------------------------------------------------------------------

describe('459차 마) 브라우저 몫 판정은 한 곳(src 소스 — 좁게)', () => {
  it('keys.ts가 browserKey를 내보내고, 부르는 곳은 app.ts(앱 키 처리)·commandline.ts(명령행)·textedit/editor.ts(글 편집기) 하나씩', () => {
    const ROOT = process.cwd();
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
      });
    const callers: Record<string, number> = {};
    let defined = false;
    for (const f of walk(join(ROOT, 'src/app'))) {
      const at = relative(ROOT, f).split('\\').join('/');
      for (const l of readFileSync(f, 'utf8').split('\n')) {
        if (/^\s*(?:\/\/|\*|\/\*)/.test(l) || !l.includes('browserKey(')) continue;
        if (l.includes('export function browserKey(')) defined = at === 'src/app/keys.ts';
        else callers[at] = (callers[at] ?? 0) + 1;
      }
    }
    expect({ defined, callers }).toEqual({ defined: true, callers: { 'src/app/app.ts': 1, 'src/app/commandline.ts': 1, 'src/app/textedit/editor.ts': 1 } });
  });
});
