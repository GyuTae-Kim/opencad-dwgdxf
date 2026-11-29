// @vitest-environment jsdom
/**
 * 377차: 입력기(IME)·자판 배치 키 견딤 감사(STEP 263·SKP 265·NC 249차와 같은 주제 — 한국어 사용자가 먼저 겪는 키 쪽 견딤). 표는 docs/CHANGELOG.md 377차 절.
 * 가) Ctrl·⌘ 단축키는 적힌 글자(e.key)가 먼저다 — 라틴 자판(AZERTY·Dvorak·독일어)은 적힌 글자 그대로(Dvorak 기호 키·라틴 악센트 글자는 바뀌지 않음).
 *     적힌 글자가 라틴 밖 문자 글자(한글 ㅋ·키릴 я·かな)이거나 입력기가 가로챈 Process일 때만 물리 키(e.code)의 라틴 글자로, 숫자 줄은 물리 키로(AZERTY Ctrl+& = Ctrl+1).
 *     377차가 고침 — 전에는 ctrlAction이 늘 물리 키(Dvorak Ctrl+G가 극좌표, AZERTY Ctrl+,가 Enter), 앱 단축키·그룹 고르기·도면층 도구 목록·글 편집기는 늘 적힌 글자
 *     (한글 Ctrl+ㅋ이 되돌리기가 아님). 그리기 영역에서 입력기가 가로챈 첫 키(Process)는 명령행에 초점을 옮긴다(377차가 고침 — 전에는 버려지고 초점도 그대로).
 * 나) 글 칸에서 입력기 조합 중(isComposing, Safari는 조합을 끝내는 키의 keyCode 229)인 Enter·Space·Esc·Tab·↑는 앱 동작을 하지 않는다(377차가 고침 — 창 앞 단계 거름 하나.
 *     전에는 명령행이 덜 된 글로 명령을 돌리고 Esc가 글을 지웠으며 ↑가 기록으로 덮었고, 폼 상자 Enter가 덜 된 글로 확인했다).
 * 다) 한글 자판으로 친 명령 이름(ㅣ·ㅣㅑㅜㄷ·챡칟·ㅊ)·전각 이름(ＬＩＮＥ)은 명령·별칭으로 못 찾았을 때만 두벌식 자리의 라틴 글자로 한 번 더 찾는다(377차가 고침 — 전에는
 *     알 수 없는 명령). 한글 별칭이 있으면 그것이 먼저, 못 찾으면 친 글 그대로 알 수 없는 명령.
 * 라) 점·수 프롬프트의 전각 숫자·좌표(１００，２００·＠１００＜０·전각 빈칸)는 반각과 같은 값(377차가 고침 — 전에는 점 프롬프트는 오류 글, 글을 받는 수 프롬프트는
 *     글 그대로 명령에 가 SNAP 종횡비가 조용히 옛 간격). 이름 같은 글은 바꾸지 않는다.
 * 마) 조합 중 input 사건에도 명령행 자동 완성이 던지지 않고, compositionend 뒤 마지막 값으로 다시 그린다(통과 확인).
 * 진짜 시작 길(src/editor.ts startEditor — filetext376 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 키는 진짜 사건(창 앞 단계를 지난다).
 * 새 도움 함수(shortcutKey·hangulKeys·latinName·composing·halfwidthNumber)는 모듈 이름 공간으로 읽는다(고치기 전에는 없어서 그 시험만 실패).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import * as commandline from '../../src/app/commandline';
import { DocState } from '../../src/app/docstate';
import * as keys from '../../src/app/keys';
import { PickList } from '../../src/app/layertools-ui';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { form } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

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
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(filetext376 꼴)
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const C = String.fromCharCode;
const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

// 그리기 틀(rAF): 모아 두었다가 flushFrames로 돌린다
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

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

/** keydown 사건(거품 오름·막을 수 있음). keyCode는 jsdom이 init에서 받지 않으면 그 사건의 속성을 덮어쓴다(사건과 함께 버려짐) */
function kev(init: KeyboardEventInit): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  if (init.keyCode !== undefined && ev.keyCode !== init.keyCode) Object.defineProperty(ev, 'keyCode', { value: init.keyCode });
  return ev;
}
function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const ev = kev(init);
  target.dispatchEvent(ev);
  return ev;
}

let app: App;
/** App의 감춘 칸(읽기·가짜용) */
const priv = () => app as unknown as { running: { name: string } | null; aliases: Map<string, string>; pressEnter(inCmd: boolean): void };
const runName = () => priv().running?.name ?? null;
const historyLines = () => app.cmd.historyText().split('\n');
/** 명령행에 글을 넣고 Enter(조합이 끝난 뒤의 보통 Enter) */
async function typeCommand(text: string): Promise<void> {
  app.cmd.input.value = text;
  press(app.cmd.input, { key: 'Enter' });
  await quiet();
}
async function stop(): Promise<void> {
  press(app.cmd.input, { key: 'Escape' });
  await quiet();
}
function blurAll(): void {
  (document.activeElement as HTMLElement | null)?.blur?.();
}

beforeAll(async () => {
  // 여는 길·보기 모드 안내가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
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
  expect(await app.openFile('ime.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample')).toBeTruthy();
  await quiet();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 단축키
// ---------------------------------------------------------------------------

describe('가) 단축키 — 적힌 글자가 먼저, 라틴 밖 문자 글자·Process만 물리 키, 숫자 줄은 물리 키(377차가 고침)', () => {
  it('shortcutKey·ctrlAction 단위(keys.ts)', () => {
    const k = keys as unknown as { shortcutKey?: (e: { key: string; code?: string }) => string };
    expect(typeof k.shortcutKey, '새 도움 함수').toBe('function');
    const sk = k.shortcutKey!;
    expect([
      sk({ key: 'z', code: 'KeyW' }), // AZERTY Z
      sk({ key: 'ㅋ', code: 'KeyZ' }), // 두벌식
      sk({ key: 'я', code: 'KeyZ' }), // 키릴
      sk({ key: 'ち', code: 'KeyA' }), // かな
      sk({ key: 'Process', code: 'KeyS' }), // 입력기가 가로챈 키
      sk({ key: 'ö', code: 'KeyG' }), // 라틴 악센트 글자는 적힌 그대로
      sk({ key: ';', code: 'KeyZ' }), // Dvorak 기호
      sk({ key: '?', code: 'KeyM' }), // AZERTY Shift+, 자리
      sk({ key: '&', code: 'Digit1' }), // AZERTY 숫자 줄
      sk({ key: 'Tab', code: 'Tab' }),
      sk({ key: 'ㅋ' }), // code가 없으면 적힌 그대로
    ]).toEqual(['z', 'z', 'z', 'a', 's', 'ö', ';', '?', '1', 'tab', 'ㅋ']);
    const ca = (key: string, code?: string) => keys.ctrlAction({ key, code, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false });
    expect(ca('g', 'KeyU'), 'Dvorak Ctrl+G').toEqual({ toggle: 'grid' });
    expect(ca('u', 'KeyF'), 'Dvorak Ctrl+U').toEqual({ toggle: 'polar' });
    expect(ca(',', 'KeyM'), 'AZERTY Ctrl+,').toBeNull();
    expect(ca('m', 'Semicolon'), 'AZERTY Ctrl+M').toEqual({ enter: true });
    expect(ca('ㅎ', 'KeyG')).toEqual({ toggle: 'grid' });
    expect(ca('à', 'Digit0'), 'AZERTY Ctrl+0').toEqual({ run: 'CLEANSCREENON' });
    expect(ca('*', 'Backslash'), 'AZERTY Backslash 자리 — 전처럼').toEqual({ cancel: true });
    expect(ca('\\')).toEqual({ cancel: true });
  });

  it('두벌식·전각 이름 바꾸기와 조합 판정 단위(keys.ts)', () => {
    const k = keys as unknown as { hangulKeys?: (s: string) => string; latinName?: (s: string) => string; composing?: (e: { isComposing?: boolean; keyCode?: number }) => boolean };
    expect([typeof k.hangulKeys, typeof k.latinName, typeof k.composing]).toEqual(['function', 'function', 'function']);
    expect(['ㅣ', 'ㅣㅑㅜㄷ', '챡칟', '뷁', 'ㄲㅆ', 'ㅘㄳ', 'LINE', '', '1,2'].map((s) => k.hangulKeys!(s))).toEqual(['l', 'line', 'circle', 'qnpfr', 'RT', 'hkrt', 'LINE', '', '1,2']);
    expect(['ＬＩＮＥ', 'ㅣㅑㅜㄷ', 'Ｃ'].map((s) => k.latinName!(s))).toEqual(['LINE', 'line', 'C']);
    expect([k.composing!({ isComposing: true }), k.composing!({ keyCode: 229 }), k.composing!({ isComposing: false, keyCode: 13 }), k.composing!({})]).toEqual([true, true, false, false]);
  });

  it('실제 앱: 자판 배치별 Ctrl 단축키(그리기 영역) — AZERTY·독일어·Dvorak 글자는 적힌 그대로, 한글·키릴·かな·Process는 같은 자리, Dvorak 기호 키는 그대로', () => {
    const run = vi.spyOn(app, 'run').mockImplementation(async () => {});
    const spies = {
      grid: vi.spyOn(app, 'toggleGrid').mockImplementation(() => {}),
      ortho: vi.spyOn(app, 'toggleOrtho').mockImplementation(() => {}),
      polar: vi.spyOn(app, 'togglePolar').mockImplementation(() => {}),
      osnap: vi.spyOn(app, 'toggleOsnap').mockImplementation(() => {}),
      enter: vi.spyOn(priv(), 'pressEnter').mockImplementation(() => {}),
    };
    try {
      /** 한 번 눌러 생긴 일: 돈 명령·켜고 끈 것·기본 동작을 막았는지 */
      const did = (init: KeyboardEventInit) => {
        run.mockClear();
        for (const s of Object.values(spies)) s.mockClear();
        const ev = press(document.body, { ctrlKey: true, ...init });
        const fired = Object.entries(spies)
          .filter(([, s]) => s.mock.calls.length)
          .map(([n]) => n);
        return [...run.mock.calls.map((c) => c[0]), ...fired, ev.defaultPrevented ? 'prevented' : 'default'].join(' ');
      };
      blurAll();
      expect({
        azertyZ: did({ key: 'z', code: 'KeyW' }),
        azertyA: did({ key: 'a', code: 'KeyQ' }),
        germanZ: did({ key: 'z', code: 'KeyY' }),
        germanY: did({ key: 'y', code: 'KeyZ' }),
        dvorakZ: did({ key: 'z', code: 'Slash' }),
        hangulZ: did({ key: 'ㅋ', code: 'KeyZ' }),
        cyrillicZ: did({ key: 'я', code: 'KeyZ' }),
        kanaA: did({ key: 'ち', code: 'KeyA' }),
        processS: did({ key: 'Process', code: 'KeyS' }),
        hangulShiftZ: did({ key: 'ㅋ', code: 'KeyZ', shiftKey: true }),
        hangulG: did({ key: 'ㅎ', code: 'KeyG' }),
        dvorakG: did({ key: 'g', code: 'KeyU' }),
        dvorakL: did({ key: 'l', code: 'KeyP' }),
        dvorakSemi: did({ key: ';', code: 'KeyZ' }),
        dvorakComma: did({ key: ',', code: 'KeyW' }),
        dvorakDot: did({ key: '.', code: 'KeyE' }),
        dvorakQuote: did({ key: "'", code: 'KeyQ' }),
        azertyComma: did({ key: ',', code: 'KeyM' }),
        azerty1: did({ key: '&', code: 'Digit1' }),
        azerty2: did({ key: 'é', code: 'Digit2' }),
        azerty0: did({ key: 'à', code: 'Digit0' }),
      }).toEqual({
        azertyZ: 'U prevented',
        azertyA: 'SELECTALL prevented',
        germanZ: 'U prevented',
        germanY: 'REDO prevented',
        dvorakZ: 'U prevented',
        hangulZ: 'U prevented',
        cyrillicZ: 'U prevented',
        kanaA: 'SELECTALL prevented',
        processS: 'QSAVE prevented',
        hangulShiftZ: 'REDO prevented',
        hangulG: 'grid prevented',
        dvorakG: 'grid prevented',
        dvorakL: 'ortho prevented',
        dvorakSemi: 'default',
        dvorakComma: 'default',
        dvorakDot: 'default',
        dvorakQuote: 'default',
        azertyComma: 'default',
        azerty1: 'PROPERTIES prevented',
        azerty2: 'ADCENTER prevented',
        azerty0: 'CLEANSCREENON prevented',
      });
    } finally {
      run.mockRestore();
      for (const s of Object.values(spies)) s.mockRestore();
    }
  });

  it('실제 앱: 그룹 고르기 Ctrl+Shift+ㅁ·도면층 도구 목록 Ctrl+ㅁ·글 편집기 Ctrl+ㅋ·Ctrl+ㅠ도 같은 자리의 키', async () => {
    const run = vi.spyOn(app, 'run').mockImplementation(async () => {});
    try {
      blurAll();
      const n = historyLines().length;
      press(document.body, { key: 'ㅁ', code: 'KeyA', ctrlKey: true, shiftKey: true });
      press(document.body, { key: 'ㅁ', code: 'KeyA', ctrlKey: true, shiftKey: true });
      expect(historyLines().slice(n).filter((l) => /^<그룹 (켜기|끄기)>$/.test(l)), '두 번 — 켜고 끄기(제자리로)').toHaveLength(2);
      const list = new PickList('시험 목록');
      list.setItems([
        { key: 'a', label: 'A' },
        { key: 'b', label: 'B' },
      ] as never);
      document.body.append(list.el);
      press(list.el, { key: 'ㅁ', code: 'KeyA', ctrlKey: true });
      expect(list.selection()).toEqual(['a', 'b']);
      list.el.remove();
    } finally {
      run.mockRestore();
    }
    void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'abc', height: 2.5, style: 'Standard' });
    await quiet();
    const ed = activeEditor();
    expect(ed).not.toBeNull();
    const undoSpy = vi.spyOn(ed!, 'undo').mockImplementation(() => {});
    const toggleSpy = vi.spyOn(ed!, 'toggle').mockImplementation(() => {});
    try {
      const box = document.querySelector<HTMLElement>('[contenteditable]')!;
      press(box, { key: 'ㅋ', code: 'KeyZ', ctrlKey: true });
      press(box, { key: 'ㅠ', code: 'KeyB', ctrlKey: true });
      expect([undoSpy.mock.calls.length, toggleSpy.mock.calls.map((c) => c[0])]).toEqual([1, ['bold']]);
    } finally {
      undoSpy.mockRestore();
      toggleSpy.mockRestore();
      ed!.cancel();
      await quiet();
    }
  });

  it('그리기 영역: 자모 글자는 명령행으로, 입력기가 가로챈 첫 키(Process·keyCode 229)는 명령행에 초점만 옮긴다(기본 동작은 막지 않음)', () => {
    blurAll();
    press(document.body, { key: 'ㅣ', code: 'KeyL' });
    expect([document.activeElement === app.cmd.input, app.cmd.input.value]).toEqual([true, 'ㅣ']);
    app.cmd.clearInput();
    blurAll();
    expect(document.activeElement).toBe(document.body);
    const ev = press(document.body, { key: 'Process', code: 'KeyL', keyCode: 229 });
    expect([document.activeElement === app.cmd.input, ev.defaultPrevented, app.cmd.input.value]).toEqual([true, false, '']);
    blurAll();
  });
});

// ---------------------------------------------------------------------------
// 나) 조합 중인 키
// ---------------------------------------------------------------------------

describe('나) 글 칸에서 입력기 조합 중인 키는 그 칸이 맡는다(377차가 고침 — 창 앞 단계 거름)', () => {
  it('jsdom이 KeyboardEvent init의 keyCode를 받는지(받지 않으면 사건 속성을 덮어쓴다)', () => {
    const got = new KeyboardEvent('keydown', { keyCode: 229 }).keyCode;
    process.stderr.write(`[ime377] jsdom init keyCode: ${got}\n`);
    expect(kev({ key: ' ', keyCode: 229 }).keyCode).toBe(229);
  });

  it('명령행: 조합 중 Enter·Space(keyCode 229)·Esc·Tab·↑는 글·명령·기록을 건드리지 않고, 조합이 끝난 뒤 Enter는 그대로', () => {
    const run = vi.spyOn(app, 'run').mockImplementation(async () => {});
    const input = app.cmd.input;
    try {
      (app.cmd as unknown as { history: string[] }).history.push('CIRCLE');
      input.focus();
      input.value = 'ㅣㅑㅜ';
      const keysIn: KeyboardEventInit[] = [
        { key: 'Enter', isComposing: true },
        { key: ' ', keyCode: 229 },
        { key: 'Enter', keyCode: 229 },
        { key: 'Escape', isComposing: true },
        { key: 'Tab', isComposing: true },
        { key: 'ArrowUp', isComposing: true },
      ];
      const seen = keysIn.map((init) => {
        press(input, init);
        return [init.key, input.value, run.mock.calls.length];
      });
      expect(seen).toEqual(keysIn.map((init) => [init.key, 'ㅣㅑㅜ', 0]));
      // 조합이 끝난 뒤(사건에 조합 표시 없음) Enter는 명령행이 받는다
      input.value = 'ㅣㅑㅜㄷ';
      press(input, { key: 'Enter' });
      expect([run.mock.calls.map((c) => c[0]), input.value]).toEqual([['ㅣㅑㅜㄷ'], '']);
    } finally {
      run.mockRestore();
      app.cmd.clearInput();
      blurAll();
    }
  });

  it('폼 상자 칸: 조합 중 Enter·Esc는 상자를 확인·닫지 않고, 조합이 끝난 뒤 Enter로 확인한다', async () => {
    let result: unknown = 'open';
    const done = form('시험 상자', [{ key: 'n', label: '이름', type: 'text', value: '' }]).then((v) => (result = v));
    await quiet();
    const back = [...document.querySelectorAll<HTMLElement>('.dialog-back')].pop()!;
    const input = back.querySelector<HTMLInputElement>('input')!;
    input.focus();
    input.value = '도면';
    press(input, { key: 'Enter', isComposing: true });
    press(input, { key: 'Escape', isComposing: true });
    press(input, { key: 'Enter', keyCode: 229 });
    await quiet();
    expect([result, back.isConnected]).toEqual(['open', true]);
    press(input, { key: 'Enter' });
    await done;
    expect([result, back.isConnected]).toEqual([{ n: '도면' }, false]);
    blurAll();
  });
});

// ---------------------------------------------------------------------------
// 다) 한글 자판·전각으로 친 명령 이름
// ---------------------------------------------------------------------------

describe('다) 한글 자판·전각으로 친 명령 이름(377차가 고침)', () => {
  it('ㅣ·ㅣㅑㅜㄷ·챡칟·ㅊ·ＬＩＮＥ → LINE·CIRCLE(기록에 돈 명령 이름), 한글 별칭이 먼저, 못 찾으면 친 글 그대로 알 수 없는 명령', async () => {
    const got: Record<string, string> = {};
    for (const t of ['ㅣ', 'ㅣㅑㅜㄷ', '챡칟', 'ㅊ', 'ＬＩＮＥ']) {
      const n = historyLines().length;
      await typeCommand(t);
      const name = runName();
      got[t] = `${name} ${historyLines().slice(n).includes(`명령: ${name}`)}`;
      await stop();
    }
    expect(got).toEqual({ ㅣ: 'LINE true', ㅣㅑㅜㄷ: 'LINE true', 챡칟: 'CIRCLE true', ㅊ: 'CIRCLE true', ＬＩＮＥ: 'LINE true' });
    // 사용자가 둔 한글 별칭이 먼저(두벌식 바꾸기는 못 찾았을 때만)
    priv().aliases.set('ㅣ', 'CIRCLE');
    try {
      await typeCommand('ㅣ');
      expect(runName()).toBe('CIRCLE');
      await stop();
    } finally {
      priv().aliases.delete('ㅣ');
    }
    const n = historyLines().length;
    await typeCommand('ㅋㅋ');
    expect([runName(), historyLines().slice(n).some((l) => l.startsWith('알 수 없는 명령 "ㅋㅋ"'))]).toEqual([null, true]);
  });
});

// ---------------------------------------------------------------------------
// 라) 전각 숫자·좌표
// ---------------------------------------------------------------------------

describe('라) 점·수 프롬프트의 전각 숫자·좌표는 반각과 같은 값(377차가 고침)', () => {
  it('halfwidthNumber 단위(commandline.ts) — 수·좌표 글자뿐일 때만', () => {
    const f = (commandline as unknown as { halfwidthNumber?: (s: string) => string }).halfwidthNumber;
    expect(typeof f, '새 도움 함수').toBe('function');
    expect(['１００，２００', '＠１００＜４５', '－３', '．５', `１００，${C(0x3000)}２００`, '＃１０，２０', '１．５Ｅ＋０１', '１층', 'ＡＢＣ', 'abc', '12', ''].map((s) => f!(s))).toEqual([
      '100,200',
      '@100<45',
      '-3',
      '.5',
      '100, 200',
      '#10,20',
      '1.5E+01',
      '１층',
      'ＡＢＣ',
      'abc',
      '12',
      '',
    ]);
  });

  it('LINE: １００，２００ → (100,200), ＠１００＜０(전각 빈칸 낀 꼴) → (200,200)', async () => {
    // 함수로 읽는다(그 사이 명령이 바꾸는 칸 — 타입 좁히기가 null에 묶이지 않게)
    const last = (): { x: number; y: number } | null => (app.lastPoint ? { x: app.lastPoint.x, y: app.lastPoint.y } : null);
    app.lastPoint = null;
    await typeCommand('LINE');
    expect(runName()).toBe('LINE');
    await typeCommand('１００，２００');
    const p1 = last();
    await typeCommand(`＠１００${C(0x3000)}＜０`);
    const p2 = last();
    await stop();
    expect([p1, p2]).toEqual([
      { x: 100, y: 200 },
      { x: 200, y: 200 },
    ]);
  });

  it('SNAP 스타일 표준(S·S) 뒤 간격 ２ → 2·2, 종횡비(A) ２·３ → 수평 2·수직 3(전에는 둘 다 조용히 옛 간격)', async () => {
    const st = app.active!;
    const was = { x: st.snap.x, y: st.snap.y };
    expect([was.x, was.y]).not.toEqual([2, 2]);
    const n = historyLines().length;
    try {
      // 견본 도면의 스냅 스타일이 등각투영이면 첫 물음에 종횡비(A)가 없다 — 표준(S)으로 바꾸는 물음의 간격 칸이 먼저(drafting.ts SNAP S 갈래)
      await typeCommand('SNAP');
      await typeCommand('S');
      await typeCommand('S');
      await typeCommand('２');
      const afterStyle = [st.snap.x, st.snap.y];
      await typeCommand('SNAP');
      await typeCommand('A');
      await typeCommand('２');
      await typeCommand('３');
      expect([afterStyle, [st.snap.x, st.snap.y]], historyLines().slice(n).join(' | ')).toEqual([
        [2, 2],
        [2, 3],
      ]);
    } finally {
      if (runName()) await stop();
      st.snap.x = was.x;
      st.snap.y = was.y;
      app.toggleSnap(false);
    }
  });
});

// ---------------------------------------------------------------------------
// 마) 조합 중 input 사건
// ---------------------------------------------------------------------------

describe('마) 조합 중 input 사건(통과 확인)', () => {
  it('명령행 자동 완성은 조합 중에도 던지지 않고, compositionend 뒤 마지막 값으로 다시 그린다', () => {
    const input = app.cmd.input;
    const sugg = app.cmd.el.querySelector<HTMLElement>('.cmd-suggest')!;
    input.focus();
    input.dispatchEvent(new Event('compositionstart', { bubbles: true }));
    input.value = 'ㄹ';
    expect(() => input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: 'ㄹ' }))).not.toThrow();
    input.value = 'LIN';
    input.dispatchEvent(new Event('compositionend', { bubbles: true }));
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'LIN' }));
    expect([sugg.hidden, [...sugg.querySelectorAll('span')].map((s) => s.textContent).includes('LINE')]).toEqual([false, true]);
    app.cmd.clearInput();
    blurAll();
  });

  it('끝: 잡히지 않은 예외·거부 없음', () => {
    expect(unhandled).toEqual([]);
  });
});
