// @vitest-environment jsdom
/**
 * 452차 (A) AltGr·Option 글자 입력 견딤 감사(NC 330·STEP 341·SKP 344차와 같은 주제 — 공통 기준 topic-nc330). 표는 docs/CHANGELOG.md 452차 절.
 * 독일어·폴란드어·프랑스어 자판은 @·{·[·]·}·\·|·€·~를 AltGr로 친다 — 윈도 브라우저는 AltGr를 Ctrl+Alt로 보내고(getModifierState('AltGraph') 참),
 * 맥은 Option+키로 특수 글자를 친다(altKey 참, key는 그 글자).
 * 고치기 전: 도면에 초점이 있을 때 친 글자를 명령행으로 보내는 길(app.ts onKey — 아무 데서나 치기)이 Ctrl·Alt가 붙은 키를 모두 버려 상대 좌표 @(독일어 윈도
 * AltGr+Q·맥 Option+L)와 {·[·€ 등을 칠 수 없었고(점 물음 중도), 고른 표 셀에 바로 치는 길(tablecell.ts)도 같았다. 고친 뒤 한 판정 keys.ts typedChar —
 * 글자를 만든 키(AltGr·Option 특수 글자 포함). Ctrl·⌘ 단축키, 윈도 Alt+글자(브라우저 메뉴 키), US 자판 Ctrl+Alt+숫자는 글자가 아니다.
 *  가) typedChar 표(단위)
 *  나) ①② 실제 앱 글 칸 — 명령행(자동 완성 뜬 채)·대화 상자 칸·도면층 찾기 칸·도면층 이름 칸·특성 칸·글 편집기: AltGr·Option 글자가 앱 단축키를 부르지 않고
 *      기본 동작(글자 넣기)을 막지 않으며 초점도 그대로
 *  다) ③④ 실제 앱 도면 초점: AltGr·Option 글자는 앱 단축키를 부르지 않고 명령행으로 간다(점 물음 중 포함)·고른 표 셀에 바로 들어간다. 대조 — US Shift+2(@)는
 *      전부터 감, 윈도 Alt+Q·US Ctrl+Alt+7·⌘[는 보내지 않음, Ctrl+G는 단축키 그대로, 윈도 Alt+글자 26은 아무 일도 하지 않음(글자로 맞추는 Alt 단축키 0)
 *  라) 글자를 보내는 두 자리(아무 데서나 치기·표 셀 바로 입력)가 typedChar로 판정한다(src 소스 — 좁게)
 * 가짜(화면·엔진·글꼴·알림·전역)와 붙인 마디는 파일 끝에 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 tests/file-end-timers.ts).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import * as keys from '../../src/app/keys';
import { tableCellSelection } from '../../src/app/tablecell';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { form } from '../../src/app/ui/dom';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createTable } from '../../src/edit/table/model';
import { addTableOps, saveTableStyleOps } from '../../src/edit/table/ops';
import { defaultTableStyle } from '../../src/edit/table/style';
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(ime377 꼴)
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
// 키 꼴
// ---------------------------------------------------------------------------

/** 독일어 윈도 AltGr 자리(공통 기준 ①) — [글자, 물리 키] */
const ALTGR: readonly [string, string][] = [
  ['@', 'KeyQ'],
  ['{', 'Digit7'],
  ['[', 'Digit8'],
  [']', 'Digit9'],
  ['}', 'Digit0'],
  ['\\', 'Minus'],
  ['€', 'KeyE'],
  ['|', 'IntlBackslash'],
  ['~', 'BracketRight'],
];
/** 독일어 맥 Option 자리(공통 기준 ②) — [글자, 물리 키, Shift] */
const OPTION: readonly [string, string, boolean][] = [
  ['@', 'KeyL', false],
  ['€', 'KeyE', false],
  ['{', 'Digit8', false],
  ['[', 'Digit5', false],
  [']', 'Digit6', false],
  ['}', 'Digit9', false],
  ['|', 'Digit7', false],
  ['\\', 'Digit7', true],
  ['~', 'KeyN', false],
];
/** keydown(거품 오름·막을 수 있음). on: getModifierState가 참인 수식 키(jsdom은 init으로 AltGraph를 받지 않아 그 사건의 함수를 덮는다) */
function kev(init: KeyboardEventInit, on: readonly string[] = []): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(ev, 'getModifierState', { value: (k: string) => on.includes(k) });
  return ev;
}
type Form = { name: string; ch: string; make: () => KeyboardEvent };
const FORMS: readonly Form[] = [
  ...ALTGR.map(([ch, code]) => ({ name: `윈도 AltGr ${ch}(${code})`, ch, make: () => kev({ key: ch, code, ctrlKey: true, altKey: true }, ['AltGraph', 'Control', 'Alt']) })),
  ...OPTION.map(([ch, code, shift]) => ({ name: `맥 Option ${ch}(${code}${shift ? '+Shift' : ''})`, ch, make: () => kev({ key: ch, code, altKey: true, shiftKey: shift }, shift ? ['Alt', 'Shift'] : ['Alt']) })),
];

// ---------------------------------------------------------------------------
// 실제 앱 세우기·거두기(ime377 꼴)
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
/** 조건을 시간 안에서 기다린다(공용 규칙 13번). 못 이루면 false */
async function until(ok: () => boolean, timeout = 1500): Promise<boolean> {
  try {
    await vi.waitFor(
      () => {
        if (!ok()) throw new Error('not yet');
      },
      { timeout, interval: 10 },
    );
    return true;
  } catch {
    return false;
  }
}
function blurAll(): void {
  (document.activeElement as HTMLElement | null)?.blur?.();
}
const tag = (el: Element | null) => (el ? `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''}` : '없음');

let app: App;
const priv = () => app as unknown as { request: { kind: string } | null };
const historyLines = () => app.cmd.historyText().split('\n');

/** 앱 단축키가 부르는 일(명령·켜고 끄기·도면 돌기·Enter·취소)을 가짜로 받아 적는다 — 사건마다 fired()로 읽고 비운다 */
function watchApp(): { fired: () => string[]; done: () => void } {
  const names = ['run', 'toggleGrid', 'toggleOrtho', 'toggleSnap', 'toggleOsnap', 'togglePolar', 'toggleDyn', 'toggleOtrack', 'cycleCoords', 'cycleDoc', 'cycleLayout', 'pressEnter', 'cancel'];
  const target = app as unknown as Record<string, (...a: unknown[]) => unknown>;
  const spies = names.map((n) => [n, vi.spyOn(target, n).mockImplementation(() => undefined)] as const);
  let lines = historyLines().length;
  let hidden = app.cmd.el.hidden;
  return {
    fired() {
      const got = spies.filter(([, s]) => s.mock.calls.length).map(([n, s]) => (n === 'run' ? `run ${String(s.mock.calls[0]![0])}` : n));
      for (const l of historyLines().slice(lines)) if (/^<등각평면 /.test(l)) got.push('등각평면');
      if (app.cmd.el.hidden !== hidden) got.push('명령행 숨기기(Ctrl+9)');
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
  expect(await app.openFile('altgr452.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample')).toBeTruthy();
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
// 가) typedChar 표
// ---------------------------------------------------------------------------

type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; getModifierState?(k: string): boolean };
const K = keys as unknown as { typedChar?: (ev: KeyLike) => boolean };

describe('452차 가) 글자를 만든 키 판정(keys.ts typedChar)', () => {
  it('AltGr·Option 특수 글자는 글자, Ctrl·⌘ 단축키·윈도 Alt+글자·US Ctrl+Alt+숫자·빈칸·죽은 키는 글자가 아니다', () => {
    const ev = (key: string, o: Partial<KeyLike> = {}, on: readonly string[] = []): KeyLike => ({ key, ctrlKey: false, metaKey: false, altKey: false, getModifierState: (k: string) => on.includes(k), ...o });
    const cases: [string, KeyLike, boolean][] = [
      ['보통 글자 a', ev('a'), true],
      ['US Shift+2 @', ev('@'), true],
      ['윈도 AltGr+Q @', ev('@', { ctrlKey: true, altKey: true }, ['AltGraph']), true],
      ['AltGr 알림 없는 Ctrl+Alt @(옛 브라우저)', ev('@', { ctrlKey: true, altKey: true }), true],
      ['맥 Option+L @', ev('@', { altKey: true }), true],
      ['맥 Option+E €', ev('€', { altKey: true }), true],
      ['폴란드어 AltGr+A', ev('ą', { ctrlKey: true, altKey: true }, ['AltGraph']), true],
      ['리눅스 AltGr @(AltGraph만)', ev('@', {}, ['AltGraph']), true],
      ['getModifierState 없는 사건 꼴 @', { key: '@', ctrlKey: true, altKey: true, metaKey: false }, true],
      ['Ctrl+a', ev('a', { ctrlKey: true }), false],
      ['Ctrl+;(Dvorak — 377차 기본 동작 그대로)', ev(';', { ctrlKey: true }), false],
      ['⌘[(맥 뒤로 가기)', ev('[', { metaKey: true }), false],
      ['⌘ + Option @', ev('@', { metaKey: true, altKey: true }), false],
      ['윈도 Alt+Q = q(브라우저 메뉴 키)', ev('q', { altKey: true }), false],
      ['US Ctrl+Alt+7 = 7', ev('7', { ctrlKey: true, altKey: true }), false],
      ['맥 Option+Space(줄 바꿈 없는 빈칸)', ev(String.fromCharCode(0xa0), { altKey: true }), false],
      ['맥 Option 죽은 키', ev('Dead', { altKey: true }), false],
      ['Enter', ev('Enter'), false],
    ];
    const fails: string[] = [];
    if (typeof K.typedChar !== 'function') fails.push('keys.ts에 typedChar가 없음');
    else for (const [name, e, want] of cases) if (K.typedChar(e) !== want) fails.push(`${name}: ${String(K.typedChar(e))}(기대 ${String(want)})`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) ①② 글 칸
// ---------------------------------------------------------------------------

/**
 * 칸 el에 초점을 두고 AltGr·Option 꼴을 모두 보낸다 — 앱 단축키·기본 동작 막음·초점 옮김·앱이 칸 글을 바꿈을 어긴 것으로.
 * jsdom은 tabindex 없는 contenteditable에 초점을 주지 않아 글 편집기는 초점을 보지 않는다(사건은 그 칸에 보낸다 — ime377 꼴)
 */
function fieldCase(where: string, el: HTMLElement | null, fails: string[]): void {
  if (!el) {
    fails.push(`${where}: 칸 없음(시험 전제)`);
    return;
  }
  el.focus();
  const focused = document.activeElement === el;
  if (!focused && !el.isContentEditable) {
    fails.push(`${where}: 초점을 받지 않음(시험 전제)`);
    return;
  }
  const w = watchApp();
  try {
    for (const f of FORMS) {
      const before = 'value' in el ? String((el as HTMLInputElement).value) : null;
      const ev = f.make();
      el.dispatchEvent(ev);
      const got = w.fired();
      if (got.length) fails.push(`${where} ${f.name}: 앱 단축키 ${got.join('·')}`);
      if (ev.defaultPrevented) fails.push(`${where} ${f.name}: 기본 동작(글자 넣기)을 막음`);
      if (focused && document.activeElement !== el) fails.push(`${where} ${f.name}: 초점이 ${tag(document.activeElement)}(으)로 옮겨짐`);
      if (before !== null && String((el as HTMLInputElement).value) !== before) fails.push(`${where} ${f.name}: 앱이 칸 글을 「${before}」 → 「${(el as HTMLInputElement).value}」로 바꿈`);
    }
  } finally {
    w.done();
  }
}

describe('452차 나) ①② 글 칸 — AltGr·Option 글자는 앱 단축키를 부르지 않고 기본 동작을 막지 않는다(실제 앱)', () => {
  it('명령행(자동 완성 뜬 채)·대화 상자 칸·도면층 찾기 칸·도면층 이름 칸·특성 칸·글 편집기', async () => {
    const fails: string[] = [];
    // 명령행: 빈 칸, 자동 완성 목록이 뜬 채
    app.cmd.clearInput();
    fieldCase('명령행', app.cmd.input, fails);
    app.cmd.input.value = 'L';
    app.cmd.input.dispatchEvent(new Event('input', { bubbles: true }));
    if (!app.cmd.suggesting) fails.push('명령행 L: 자동 완성 목록이 뜨지 않음(시험 전제)');
    fieldCase('명령행(자동 완성)', app.cmd.input, fails);
    app.cmd.clearInput();
    blurAll();
    // 대화 상자 칸(ui/dom.ts form — 상자 칸 공용)
    const done = form('시험 452', [{ key: 'v', label: '값', type: 'text', value: '' }]);
    await quiet();
    const back = [...document.querySelectorAll<HTMLElement>('.dialog-back')].pop();
    const boxInput = back?.querySelector<HTMLInputElement>('input') ?? null;
    fieldCase('대화 상자 칸', boxInput, fails);
    boxInput?.dispatchEvent(kev({ key: 'Enter' }));
    await done;
    await quiet();
    // 도면층 판: 찾기 칸·이름 칸(새 도면층 이름 고치기 칸 — 도면층 0)
    app.ui.openPalette('layers');
    await quiet();
    fieldCase('도면층 찾기 칸', document.querySelector<HTMLInputElement>('.palette input.search'), fails);
    const pal = (app.ui as unknown as { palette: { renameInline(cell: HTMLElement, key: string, name: string): void } }).palette;
    const cell = [...document.querySelectorAll<HTMLElement>('.palette td.layer-name')].find((c) => c.textContent === '0');
    if (cell) pal.renameInline(cell, '0', '0');
    const nameInput = document.querySelector<HTMLInputElement>('.palette input.cell-input');
    fieldCase('도면층 이름 칸', nameInput, fails);
    nameInput?.dispatchEvent(kev({ key: 'Escape' }));
    await quiet();
    // 특성 칸: 객체 하나를 고르고 특성 판의 글 칸
    const st = app.active!;
    const first = st.doc.blocks.get(MODEL_SPACE)!.entities[0]!;
    app.setSelection([first.handle]);
    app.ui.openPalette('props');
    await quiet();
    fieldCase('특성 칸', document.querySelector<HTMLInputElement>('.palette-body input[data-field]:not([readonly])'), fails);
    app.setSelection([]);
    blurAll();
    await quiet();
    // 글 편집기(여러 줄 문자 — 윈도는 Ctrl, 맥은 ⌘ 단축키)
    void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'abc', height: 2.5, style: 'Standard' });
    await quiet();
    fieldCase('글 편집기', document.querySelector<HTMLElement>('[contenteditable]'), fails);
    activeEditor()?.cancel();
    await quiet();
    blurAll();
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) ③④ 도면 초점
// ---------------------------------------------------------------------------

describe('452차 다) ③④ 도면 초점 — AltGr·Option 글자는 명령행·고른 표 셀로 가고 앱 단축키를 부르지 않는다(실제 앱)', () => {
  it('아무 데서나 치기: AltGr·Option 글자 18 → 명령행(상대 좌표 @ 포함), 대조 다섯, 윈도 Alt+글자 26은 아무 일도 하지 않음', () => {
    const fails: string[] = [];
    const w = watchApp();
    try {
      const send = (ev: KeyboardEvent) => {
        app.cmd.clearInput();
        blurAll();
        document.body.dispatchEvent(ev);
        return { got: w.fired(), value: app.cmd.input.value, inCmd: document.activeElement === app.cmd.input, prevented: ev.defaultPrevented };
      };
      for (const f of FORMS) {
        const r = send(f.make());
        if (r.got.length) fails.push(`도면 초점 ${f.name}: 앱 단축키 ${r.got.join('·')}`);
        if (r.value !== f.ch) fails.push(`도면 초점 ${f.name}: 명령행 「${r.value}」(기대 「${f.ch}」 — 아무 데서나 치기)`);
        else if (!r.inCmd) fails.push(`도면 초점 ${f.name}: 명령행에 초점이 가지 않음`);
      }
      // 대조: US Shift+2 @(전부터 감) · 윈도 Alt+Q · US Ctrl+Alt+7 · ⌘[ 은 보내지 않음 · Ctrl+G는 단축키 그대로
      const shiftAt = send(kev({ key: '@', code: 'Digit2', shiftKey: true }, ['Shift']));
      if (shiftAt.value !== '@' || shiftAt.got.length) fails.push(`대조 US Shift+2: 명령행 「${shiftAt.value}」·단축키 ${shiftAt.got.join('·')}`);
      for (const [name, ev] of [
        ['윈도 Alt+Q', kev({ key: 'q', code: 'KeyQ', altKey: true }, ['Alt'])],
        ['US Ctrl+Alt+7', kev({ key: '7', code: 'Digit7', ctrlKey: true, altKey: true }, ['Control', 'Alt'])],
        ['맥 ⌘[', kev({ key: '[', code: 'BracketLeft', metaKey: true }, ['Meta'])],
      ] as const) {
        const r = send(ev);
        if (r.value || r.got.length || r.prevented) fails.push(`대조 ${name}: 명령행 「${r.value}」·단축키 ${r.got.join('·') || '0'}·막음 ${String(r.prevented)}(셋 다 없어야)`);
      }
      const grid = send(kev({ key: 'g', code: 'KeyG', ctrlKey: true }, ['Control']));
      if (grid.got.join('·') !== 'toggleGrid' || !grid.prevented || grid.value) fails.push(`대조 Ctrl+G: 단축키 ${grid.got.join('·') || '0'}·막음 ${String(grid.prevented)}·명령행 「${grid.value}」(격자만·막음)`);
      // ④ 글자로 맞추는 Alt 단축키 0: 윈도 Alt+a~z(맥 Option은 위 특수 글자 — 글자로 감)
      for (let c = 97; c <= 122; c++) {
        const ch = String.fromCharCode(c);
        const r = send(kev({ key: ch, code: `Key${ch.toUpperCase()}`, altKey: true }, ['Alt']));
        if (r.value || r.got.length || r.prevented) fails.push(`④ 윈도 Alt+${ch.toUpperCase()}: 명령행 「${r.value}」·단축키 ${r.got.join('·') || '0'}·막음 ${String(r.prevented)}`);
      }
    } finally {
      w.done();
      app.cmd.clearInput();
      blurAll();
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('점 물음(동적 입력) 중 AltGr+Q·Option+L의 @가 명령행으로 가고, 고른 표 셀에는 AltGr·Option 글자가 바로 들어간다', async () => {
    const fails: string[] = [];
    // 점 물음: LINE 첫 점
    void app.run('LINE');
    if (!(await until(() => priv().request?.kind === 'point'))) fails.push('LINE: 점 물음이 오지 않음(시험 전제)');
    for (const f of [FORMS[0]!, FORMS[ALTGR.length]!]) {
      app.cmd.clearInput();
      blurAll();
      document.body.dispatchEvent(f.make());
      if (app.cmd.input.value !== '@') fails.push(`점 물음 ${f.name}: 명령행 「${app.cmd.input.value}」(기대 「@」)`);
    }
    app.cmd.clearInput();
    app.cancel(true);
    await quiet();
    // 고른 표 셀(reentry429 꼴로 표 하나를 넣는다)
    const st = app.active!;
    const nh = () => st.session.newHandle();
    const ts = defaultTableStyle(true, 'T452');
    const saved = saveTableStyleOps(st.doc, nh, ts);
    st.session.commit({ label: 'TABLESTYLE', ops: saved.ops });
    const t = createTable({ cols: 3, colWidth: 40, dataRows: 2, rowLines: 1, first: 'title', second: 'header' }, ts);
    const added = addTableOps(st.doc, nh, { space: MODEL_SPACE, data: t, style: ts, styleHandle: saved.handle, insert: { x: 10, y: 100, z: 0 }, props: { ...entityDefaults() } });
    st.session.commit({ label: 'TABLE', ops: added.ops });
    await quiet();
    for (const f of [FORMS[0]!, FORMS[ALTGR.length + 1]!]) {
      if (!tableCellSelection(app)?.select(added.table.handle, { r: 2, c: 0 })) {
        fails.push(`${f.name}: 표 셀을 고르지 못함(시험 전제)`);
        continue;
      }
      blurAll();
      document.body.dispatchEvent(f.make());
      if (!(await until(() => !!document.querySelector('.te-box'), 800))) fails.push(`고른 표 셀 ${f.name}: 셀 편집기가 열리지 않음(글자를 버림)`);
      else if (!(document.querySelector('.te-box')?.textContent ?? '').includes(f.ch)) fails.push(`고른 표 셀 ${f.name}: 셀 편집기 글 「${document.querySelector('.te-box')?.textContent ?? ''}」에 ${f.ch} 없음`);
      if (app.cmd.input.value) fails.push(`고른 표 셀 ${f.name}: 글자가 명령행으로 감 「${app.cmd.input.value}」`);
      activeEditor()?.cancel();
      tableCellSelection(app)?.clear();
      app.cmd.clearInput();
      await quiet();
    }
    blurAll();
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 소스 — 좁게
// ---------------------------------------------------------------------------

describe('452차 라) 글자를 보내는 두 자리는 typedChar로 판정한다(src 소스 — 좁게)', () => {
  it('keys.ts가 typedChar를 내보내고, 부르는 곳은 app.ts(아무 데서나 치기) 하나·tablecell.ts(셀 바로 입력) 하나', () => {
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
        if (/^\s*(?:\/\/|\*|\/\*)/.test(l) || !l.includes('typedChar(')) continue;
        if (l.includes('export function typedChar(')) defined = at === 'src/app/keys.ts';
        else callers[at] = (callers[at] ?? 0) + 1;
      }
    }
    expect({ defined, callers }).toEqual({ defined: true, callers: { 'src/app/app.ts': 1, 'src/app/tablecell.ts': 1 } });
  });
});
