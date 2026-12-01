// @vitest-environment jsdom
/**
 * 393차: 휴대폰 화면 자판(소프트 키보드) 견딤 감사(STEP 282·SKP 285차와 같은 주제). 표는 docs/CHANGELOG.md 393차 절.
 * 가) 글 칸에 초점이 가 자판이 열리면(보이는 높이가 줄면) 그 칸과 확인 단추가 보이는 화면 안에 남는다 — 대화 상자·시트는 --vvh·--kb-lift로 함께 줄어
 *     그 안 칸이 굴림 밖에 남을 수 있어 watchViewport가 초점 글 칸을 굴려 보인다(393차가 고침). 명령행 --kb-lift·kb-up은 그대로(회귀).
 * 나) 칸 성질: 대소문자를 그대로 쓰는 글을 받는 칸(명령행·대화 상자 글 칸·찾기·대치)은 자동 대문자를 끈다(393차가 고침). decimal 칸은 양수만 받는다.
 * 다) 자판의 Enter로 칸을 끝내고, 자판을 닫아도(blur) 친 값이 남는다.
 * 라) 자판 때문에 창 높이까지 줄어(innerHeight — 내용을 줄이는 브라우저) 겹침 리본으로 바뀌고 리본을 다시 그려도 열린 대화 상자·초점 칸이 그대로다.
 * 진짜 시작 길(src/editor.ts startEditor — resize375 꼴), 가짜 화면·글꼴·엔진. jsdom은 레이아웃·scrollIntoView가 없어 자리는 앱이 읽는 값으로,
 * 굴림은 scrollIntoView 부름(대상·옵션)을 적어 본다. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { findPanel, newFindState } from '../../src/app/textedit/palette';
import { form } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 그리기 틀(GL) 대신(resize375 꼴) */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
});
vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => gl.noop) });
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
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
// 대화 상자(form·dialog)는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const win = window as unknown as { innerWidth: number; innerHeight: number };
/** 가짜 visualViewport: 자판이 가리면 height가 줄고 resize */
const vv = Object.assign(new EventTarget(), { width: 390, height: 800, offsetTop: 0, offsetLeft: 0, scale: 1 });

/** 창을 w×h로(kb는 자판이 가린 높이 — 창 resize 뒤 visualViewport resize, 브라우저 차례) */
function rotate(w: number, h: number, kb = 0): void {
  win.innerWidth = w;
  win.innerHeight = h;
  vv.width = w;
  vv.height = h - kb;
  window.dispatchEvent(new Event('resize'));
  vv.dispatchEvent(new Event('resize'));
}
/** 자판만 뜨고 내려감(창 크기는 그대로 — iOS·안드로이드 기본) */
function keyboard(kb: number): void {
  vv.height = win.innerHeight - kb;
  vv.dispatchEvent(new Event('resize'));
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

// 자리: 칸마다 넣은 값(없으면 0)
type Box = { left?: number; top?: number; width?: number; height?: number };
const rects = new Map<Element, () => Box>();
function fakeRect(this: Element): DOMRect {
  const r = rects.get(this)?.() ?? {};
  const left = r.left ?? 0;
  const top = r.top ?? 0;
  const width = r.width ?? 0;
  const height = r.height ?? 0;
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

// scrollIntoView 부름(jsdom에는 없다): 대상과 옵션
const scrolled: { el: Element; opt: unknown }[] = [];

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const sample = () => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const key = (k: string) => new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
const css = (name: string, el: HTMLElement = document.documentElement) => el.style.getPropertyValue(name);
const desc = (el: Element | null) => (el ? `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''}` : 'null');

let app: App;
let shell: Shell;
let ws: HTMLElement;

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'getBoundingClientRect', fakeRect);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(Element.prototype, 'scrollIntoView', function (this: Element, opt?: unknown) {
    scrolled.push({ el: this, opt });
  });
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(window, 'innerWidth', 390);
  patch(window, 'innerHeight', 800);
  patch(window, 'visualViewport', vv);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as unknown as Shell;
  ws = (shell as unknown as { workspace: HTMLElement }).workspace;
  // 작업 영역은 창 전체(자판이 가린 높이 = 작업 영역 아래 끝 − 보이는 아래 끝)
  rects.set(ws, () => ({ top: 0, width: win.innerWidth, height: win.innerHeight }));
  await settle();
  expect(await app.openFile('opencad-sample.dxf', sample(), 'sample')).toBeTruthy();
  await settle();
  flushFrames();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  flushFrames();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

/** 열 칸짜리 대화 상자(form)를 열고 첫 칸에 초점이 갈 때까지 */
async function openLongForm(): Promise<{ done: Promise<Record<string, string | number | boolean> | null>; back: HTMLElement; inputs: HTMLInputElement[] }> {
  const fields = Array.from({ length: 10 }, (_, i) => ({ key: `f${i}`, label: `이름 ${i + 1}`, type: 'text' as const, value: '' }));
  const done = form('도면층 이름', fields);
  // 상자는 먼저 확인 단추에, 다음 차례(setTimeout)에 첫 칸에 초점을 둔다 — 첫 칸이 될 때까지(뒤에서 초점을 빼앗지 않게)
  await vi.waitFor(() => expect(document.activeElement?.matches?.('.dialog .form input')).toBe(true), { timeout: 5000 });
  const back = document.activeElement!.closest('.dialog-back') as HTMLElement;
  return { done, back, inputs: [...back.querySelectorAll<HTMLInputElement>('.form input')] };
}

// ---------------------------------------------------------------------------
// 가) 자판이 열린 동안 초점 칸·확인 단추가 보이는 화면 안에
// ---------------------------------------------------------------------------

describe('가) 자판이 열리면 초점 글 칸을 보이는 화면 안으로(ui/layout.ts watchViewport — 393차가 고침)', () => {
  it('긴 대화 상자 아래쪽 칸: 상자는 --vvh로 줄고 초점 칸을 굴려 보인다(nearest — 줄 때만, 확대 중 아님), 확인 단추는 굴림 밖', async () => {
    const bad: string[] = [];
    rotate(390, 800);
    flushFrames();
    const { done, back, inputs } = await openLongForm();
    const last = inputs[inputs.length - 1]!;
    last.focus();
    const body = back.querySelector('.dialog .body')!;
    const ok = back.querySelector<HTMLButtonElement>('footer .btn.primary')!;
    if (!ok || body.contains(ok)) bad.push('확인 단추가 굴리는 몸 안에 있음');
    // 자판이 350px를 가림(보이는 높이 450)
    scrolled.length = 0;
    keyboard(350);
    flushFrames();
    if (css('--vvh') !== '450px') bad.push(`--vvh ${css('--vvh')} (450px이어야)`);
    if (!back.isConnected) bad.push('자판이 뜨자 대화 상자가 닫힘');
    if (document.activeElement !== last) bad.push(`초점이 ${desc(document.activeElement)}로 옮김`);
    const hit = scrolled.filter((s) => s.el === last);
    if (hit.length !== 1) bad.push(`초점 칸 굴림 ${hit.length}번(1번이어야 — 줄어든 상자 굴림 밖에 남음)`);
    else if ((hit[0]!.opt as { block?: string } | undefined)?.block !== 'nearest') bad.push(`굴림 옵션 ${JSON.stringify(hit[0]!.opt)}(block nearest여야 — 이미 보이면 그대로)`);
    // 자판이 내려감(높이가 늚): 굴리지 않는다
    scrolled.length = 0;
    keyboard(0);
    flushFrames();
    if (scrolled.length) bad.push(`자판이 내려갈 때 굴림 ${scrolled.length}번`);
    // 손가락으로 확대한 동안(scale 2)은 자판이 떠도 굴리지 않는다(keyboardLift와 같음)
    vv.scale = 2;
    keyboard(350);
    flushFrames();
    if (scrolled.length) bad.push(`확대 중 굴림 ${scrolled.length}번`);
    vv.scale = 1;
    keyboard(0);
    flushFrames();
    // 다) 자판을 닫아도(blur) 친 값은 남고 상자도 그대로, 자판의 Enter로 확인
    last.value = 'wall-a';
    last.blur();
    if (!back.isConnected) bad.push('blur에 대화 상자가 닫힘');
    if (last.value !== 'wall-a') bad.push(`blur 뒤 값 ${last.value}`);
    last.focus();
    last.dispatchEvent(key('Enter'));
    const v = await done;
    if (v?.f9 !== 'wall-a') bad.push(`Enter 확인 값 ${JSON.stringify(v?.f9)}`);
    expect(bad, `어긴 것 ${bad.length}: ${bad.join(' / ')}`).toEqual([]);
  });

  it('도면 위 제자리 글 상자(textedit): 자판이 떠도 편집기는 열린 채, 상자를 보이게 굴리고, 문자 높이 decimal 칸은 음수를 받지 않는다', async () => {
    const bad: string[] = [];
    rotate(390, 800);
    flushFrames();
    void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'abc', height: 2.5, style: 'Standard' });
    await vi.waitFor(() => expect(activeEditor()).not.toBeNull(), { timeout: 5000 });
    const ed = activeEditor()!;
    ed.box.focus();
    if (document.activeElement !== ed.box) bad.push(`글 상자에 초점이 없음(${desc(document.activeElement)})`);
    scrolled.length = 0;
    keyboard(350);
    flushFrames();
    if (activeEditor() !== ed || !ed.wrap.isConnected) bad.push('자판이 뜨자 편집기가 닫힘');
    if (!scrolled.some((s) => s.el === ed.box)) bad.push('자판이 뜰 때 글 상자를 굴려 보이지 않음');
    // 자판 때문에 창 높이까지 줄어도(내용을 줄이는 브라우저) 편집기는 그대로
    rotate(390, 450);
    flushFrames();
    if (activeEditor() !== ed || !ed.wrap.isConnected) bad.push('창 높이가 줄자 편집기가 닫힘');
    // 문자 높이(decimal — 양수만): 음수는 적용하지 않고 앞 값으로
    const hi = ed.bar.querySelector<HTMLInputElement>('input[aria-label="문자 높이"]');
    if (!hi) bad.push('문자 높이 칸 없음');
    else {
      if (hi.getAttribute('inputmode') !== 'decimal') bad.push(`문자 높이 inputmode ${hi.getAttribute('inputmode')}`);
      const before = hi.value;
      hi.value = '-2';
      hi.dispatchEvent(key('Enter'));
      if (hi.value !== before) bad.push(`문자 높이 음수가 남음(${hi.value})`);
    }
    ed.cancel();
    await settle();
    rotate(390, 800);
    flushFrames();
    expect(bad, `어긴 것 ${bad.length}: ${bad.join(' / ')}`).toEqual([]);
  });

  it('명령행(회귀): 자판이 뜨면 --kb-lift·kb-up으로 올리고 칸·초점·친 글이 그대로', () => {
    const bad: string[] = [];
    rotate(390, 800);
    flushFrames();
    const input = (app.cmd as unknown as { input: HTMLInputElement }).input;
    input.focus();
    input.value = 'line';
    keyboard(350);
    flushFrames();
    if (css('--kb-lift', ws) !== '350px') bad.push(`--kb-lift ${css('--kb-lift', ws)}`);
    if (!ws.classList.contains('kb-up')) bad.push('kb-up 없음');
    if (document.activeElement !== input || input.value !== 'line') bad.push('명령행 초점·글이 바뀜');
    keyboard(0);
    flushFrames();
    if (css('--kb-lift', ws) !== '0px' || ws.classList.contains('kb-up')) bad.push('자판이 내려가도 올린 채');
    input.value = '';
    input.blur();
    expect(bad, `어긴 것 ${bad.length}: ${bad.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 칸 성질
// ---------------------------------------------------------------------------

describe('나) 칸 성질 — 대소문자를 그대로 쓰는 글 칸은 자동 대문자 끔, decimal은 양수 칸만(393차가 고침)', () => {
  it('명령행·대화 상자 글·숫자 칸·찾기·대치 칸', async () => {
    const bad: string[] = [];
    const want = (el: Element | null, name: string, attr: string, value: string | null) => {
      const got = el?.getAttribute(attr) ?? null;
      if (!el) bad.push(`${name}: 칸 없음`);
      else if (got !== value) bad.push(`${name}: ${attr}=${got}(${value}이어야)`);
    };
    const cmd = (app.cmd as unknown as { input: HTMLInputElement }).input;
    want(cmd, '명령행', 'autocapitalize', 'off');
    // spellcheck는 속성으로 둔다(jsdom은 spellcheck를 글 속성에 비추지 않는다 — 브라우저는 spellcheck="false")
    if (cmd.spellcheck !== false) bad.push(`명령행: spellcheck=${String(cmd.spellcheck)}(false이어야)`);
    want(cmd, '명령행', 'autocomplete', 'off');
    // 대화 상자: 글 칸(하이퍼링크 주소 꼴)·양수 숫자 칸·음수 숫자 칸(signed)
    const done = form('하이퍼링크 삽입', [
      { key: 'url', label: '파일 또는 웹 페이지 이름', type: 'text', value: '' },
      { key: 'h', label: '문자 높이', type: 'number', value: 2.5 },
      { key: 'a', label: '회전 각도', type: 'number', value: 0, signed: true },
    ]);
    await vi.waitFor(() => expect(document.activeElement?.matches?.('.dialog .form input')).toBe(true), { timeout: 5000 });
    const back = document.activeElement!.closest('.dialog-back') as HTMLElement;
    const [url, hgt, ang] = [...back.querySelectorAll<HTMLInputElement>('.form input')];
    want(url ?? null, '대화 상자 글 칸', 'autocapitalize', 'off');
    want(url ?? null, '대화 상자 글 칸', 'inputmode', null);
    want(hgt ?? null, '대화 상자 양수 칸', 'inputmode', 'decimal');
    want(hgt ?? null, '대화 상자 양수 칸', 'autocapitalize', 'off');
    want(ang ?? null, '대화 상자 음수 칸(signed)', 'inputmode', null);
    want(ang ?? null, '대화 상자 음수 칸(signed)', 'autocapitalize', 'off');
    back.dispatchEvent(key('Escape'));
    expect(await done).toBeNull();
    // 찾기·대치(대소문자 일치를 켜면 첫 글자 대문자로 못 찾고, 대치 글은 도면에 그대로 들어간다)
    const panel = findPanel(app, newFindState());
    want(panel.querySelector('[data-field="find-query"]'), '찾을 문자', 'autocapitalize', 'off');
    want(panel.querySelector('[data-field="find-replace"]'), '대치할 문자', 'autocapitalize', 'off');
    expect(bad, `어긴 것 ${bad.length}: ${bad.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 자판으로 창 높이까지 줄 때 배치가 바뀌어도 초점 칸이 그대로
// ---------------------------------------------------------------------------

describe('라) 자판으로 창 높이가 480 밑이 되어 겹침 리본으로 바뀌어도(ui/shell.ts applyLayout) 열린 대화 상자·초점 칸이 그대로', () => {
  it('태블릿 가로(1024×768) → 자판 350(창 높이 418): 리본을 다시 그린 뒤에도 상자·칸·친 글이 그대로, 자판이 내려가면 넓은 배치로', async () => {
    const bad: string[] = [];
    const root = (shell as unknown as { root: HTMLElement }).root;
    const tabs = (shell as unknown as { ribbonTabs: HTMLElement }).ribbonTabs;
    rotate(1024, 768);
    flushFrames();
    if (root.classList.contains('ribbon-overlay')) bad.push('1024×768에서 이미 겹침 리본');
    const { done, back, inputs } = await openLongForm();
    const last = inputs[inputs.length - 1]!;
    last.focus();
    last.value = 'Wall';
    const old = tabs.firstElementChild;
    // 내용을 줄이는 브라우저: 창 높이도 자판만큼 준다
    rotate(1024, 418);
    flushFrames();
    if (!root.classList.contains('ribbon-overlay')) bad.push('창 높이 418에서 겹침 리본이 아님(시험 전제)');
    // 창 크기 바뀜 150ms 뒤 리본 다시 그리기(shell.ts)를 조건으로 기다린다
    if (old) await vi.waitFor(() => expect(old.isConnected).toBe(false), { timeout: 5000 });
    else bad.push('리본에 그릴 것이 없음(시험 전제)');
    if (!back.isConnected) bad.push('배치가 바뀌자 대화 상자가 닫힘');
    if (document.activeElement !== last) bad.push(`초점이 ${desc(document.activeElement)}로 옮김`);
    if (last.value !== 'Wall') bad.push(`친 글이 바뀜(${last.value})`);
    rotate(1024, 768);
    flushFrames();
    if (root.classList.contains('ribbon-overlay')) bad.push('자판이 내려가도 겹침 리본');
    back.dispatchEvent(key('Escape'));
    expect(await done).toBeNull();
    rotate(390, 800);
    flushFrames();
    expect(unhandled).toEqual([]);
    expect(bad, `어긴 것 ${bad.length}: ${bad.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// CSS(정적 글): 대화 상자·명령행·시트가 보이는 화면 변수를 따른다(회귀)
// ---------------------------------------------------------------------------

describe('CSS — 대화 상자는 --vvtop·--vvh, 몸은 굴림, 명령행·시트는 --kb-lift(styles.css 정적 글)', () => {
  it('규칙이 그대로', () => {
    const text = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');
    const block = (sel: string) => {
      const i = text.indexOf(`\n${sel} {`);
      return i < 0 ? '' : text.slice(i, text.indexOf('}', i));
    };
    const bad: string[] = [];
    const back = block('.dialog-back');
    for (const d of ['top: var(--vvtop, 0px)', 'height: var(--vvh, 100%)']) if (!back.includes(d)) bad.push(`.dialog-back에 ${d} 없음`);
    if (!block('.dialog').includes('max-height: 100%')) bad.push('.dialog max-height 100% 없음');
    if (!block('.dialog .body').includes('overflow: auto')) bad.push('.dialog .body overflow auto 없음');
    for (const d of ['margin-bottom: var(--kb-lift, 0px)', 'bottom: var(--kb-lift, 0px)', 'max-height: calc(100% - 8px - var(--kb-lift, 0px))', 'max-height: calc(var(--vvh, 100dvh) - 8px)'])
      if (!text.includes(d)) bad.push(`${d} 없음`);
    expect(bad, `어긴 것 ${bad.length}: ${bad.join(' / ')}`).toEqual([]);
  });
});
