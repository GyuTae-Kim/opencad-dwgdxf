// @vitest-environment jsdom
/**
 * 570차 접근성 — ROADMAP 465차 줄 「(1) 다음 차수」. 표는 docs/CHANGELOG.md 570차 절.
 *  가) 글 편집기 도구 모음의 「형식 더 보기(…)」 단추가 펼침 상태를 알린다(WCAG 4.1.2 이름·역할·값 — 전에는 aria-expanded가 아예 없어 화면 읽기가 칸이 펼쳐졌는지 몰랐다):
 *      처음 false, 누르면 true(te-show-more 켜짐), 다시 누르면 false — 옆 휴대폰 「⋯ 도구 더 보기」(처음 false·누를 때마다 맞춤)와 같은 꼴.
 *      휴대폰 꼴(compact)의 「형식 더 보기」는 te-off(display:none)로 숨어 접근성 나무에서 빠지므로(읽히지 않음) 「도구 더 보기」가 te-show-more를 바꿔도 그 값은 맞추지 않는다.
 *      진짜 시작 길(src/editor.ts startEditor — focusreturn465 꼴 가짜: 화면·엔진·글꼴).
 *  나) 다시 그린 뒤 같은 자리 요소로 돌려주는 초점 셋은 화면을 옮기지 않는다(465차 꼴 — 이미 보던 자리라 스크롤할 까닭이 없음): 특성 팔레트 restoreFocus의 특성 칸·
 *      치수 스타일 탭 줄·도면 비교 설정 창. 시작 화면 최근 목록(되돌리기 알림 단추 → 다시 그린 목록의 되살린 줄)은 다른 자리로 옮기는 초점이라
 *      그 줄을 보이게 스크롤하는 것이 맞아(WCAG 2.4.11) 그대로 둔다(셈 가드). 셋 모두 도면이 있어야 열리는 화면이라 소스 줄로 본다(465차 라) 꼴).
 *  다) 738차: 도면 비교 막대(도면 비교·참조 비교가 함께 씀)의 「⚙ 설정」 단추도 설정 창 열림을 aria-expanded로 알린다 — 처음 false, 누르면 true, 다시 누르면·
 *      창 안 Esc·막대 숨김 뒤 false(전에는 켜짐 표시(on)뿐). 막대는 진짜 CompareToolbar를 빈 칸에 세운다(backbutton398 꼴 — 비교 세션은 도면 두 벌이 필요).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { CompareToolbar } from '../../src/app/compare-ui';
import { compareSettings } from '../../src/app/compare-vars';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { closeMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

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
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  // 문서는 열지 않는다 — 시작 길이 덮는 저장·받기만 있으면 된다(focusreturn465 꼴)
  class StartEngine extends FakeEngine {
    override async build(): Promise<never> {
      return {} as never;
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
  return { ...(await orig<object>()), EngineClient: StartEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();
const src = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
async function quiet(): Promise<void> {
  await settle();
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
  await settle();
}

let app: App;
const q = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

beforeAll(async () => {
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(Element.prototype, 'releasePointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(window, 'innerWidth', 1280);
  patch(window, 'innerHeight', 800);
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
});

afterAll(async () => {
  closeMenu();
  activeEditor()?.cancel();
  for (const b of [...document.querySelectorAll('.dialog-back')]) b.remove();
  if (app) app.cancel(true);
  await quiet();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  for (const u of undo.splice(0).reverse()) u();
});

describe('570차 가) 글 편집기 펼침 단추의 aria-expanded', () => {
  it('「형식 더 보기」: 처음 false · 누르면 true(칸 펼침) · 다시 누르면 false · 또 누르면 true', async () => {
    const p = openTextEditor(app, { mode: 'mtext', label: '펼침 570', text: 'abc', height: 2.5, style: 'Standard' });
    await quiet();
    const ed = activeEditor();
    const bar = q('.te-bar');
    const more = bar ? q<HTMLButtonElement>('[aria-label^="형식 더 보기"]', bar) : null;
    const seen: string[] = [];
    if (ed && bar && more) {
      // 단추 값과 칸이 펼쳐졌는지(te-show-more)를 함께 적는다
      const state = () => `${more.getAttribute('aria-expanded')}·${bar.classList.contains('te-show-more') ? '펼침' : '접힘'}`;
      seen.push(state());
      for (let i = 0; i < 3; i++) {
        more.click();
        seen.push(state());
      }
    }
    ed?.cancel();
    await p;
    await quiet();
    expect(seen).toEqual(['false·접힘', 'true·펼침', 'false·접힘', 'true·펼침']);
  });

  it('휴대폰 꼴: 「⋯ 도구 더 보기」는 그대로 false → true → false, 숨은 「형식 더 보기」는 te-off(display:none — 읽히지 않음)', async () => {
    const p = openTextEditor(app, { mode: 'mtext', label: '펼침 570 휴대폰', text: 'abc', height: 2.5, style: 'Standard', compact: true });
    await quiet();
    const ed = activeEditor();
    const bar = q('.te-bar');
    const tools = bar ? q<HTMLButtonElement>('[aria-label="도구 더 보기"]', bar) : null;
    const more = bar ? q<HTMLButtonElement>('[aria-label^="형식 더 보기"]', bar) : null;
    const seen: string[] = [];
    if (ed && bar && tools) {
      const state = () => `${tools.getAttribute('aria-expanded')}·${bar.classList.contains('te-show-more') ? '펼침' : '접힘'}`;
      seen.push(state());
      for (let i = 0; i < 2; i++) {
        tools.click();
        seen.push(state());
      }
    }
    const hidden = !!bar?.classList.contains('te-compact') && !!more?.classList.contains('te-off');
    ed?.cancel();
    await p;
    await quiet();
    expect(seen).toEqual(['false·접힘', 'true·펼침', 'false·접힘']);
    expect(hidden, '휴대폰 꼴의 「형식 더 보기」는 te-off').toBe(true);
    expect(src('src/app/textedit/style.ts')).toContain('.te-bar.te-compact .te-off{display:none}');
  });
});

describe('570차 나) 다시 그린 뒤 같은 자리로 돌려주는 초점은 preventScroll', () => {
  it('특성 팔레트 특성 칸·치수 스타일 탭·도면 비교 설정 — 셋은 { preventScroll: true }, 최근 목록 되살린 줄은 그대로(다른 자리로 옮김)', () => {
    const palettes = src('src/app/ui/palettes.ts');
    const restore = palettes.slice(palettes.indexOf('  private restoreFocus('), palettes.indexOf('\n  }\n', palettes.indexOf('  private restoreFocus(')));
    expect(restore).toContain('same.focus({ preventScroll: true });');
    expect(restore).not.toMatch(/\.focus\(\)/);
    expect(src('src/app/dimstyle.ts')).toContain('if (focusedAt >= 0) (tabs.children[focusedAt] as HTMLElement | undefined)?.focus({ preventScroll: true });');
    expect(src('src/app/compare-ui.ts')).toContain('if (at >= 0) ctls()[at]?.focus({ preventScroll: true });');
    // 최근 목록: 되돌리기 알림 단추에서 목록 안 되살린 줄로 — 화면 밖일 수 있어 스크롤이 맞음(셈 가드)
    expect(src('src/app/ui/shell.ts')).toContain("[...this.recentList.querySelectorAll<HTMLElement>('.recent-open')].find((b) => unmark(b.firstElementChild?.textContent ?? '') === want)?.focus();");
  });
});

describe('738차 다) 도면 비교 「⚙ 설정」 단추의 aria-expanded', () => {
  it('처음 false · 누르면 true(창 열림) · 다시 누르면 false · 창 안 Esc 뒤 false · 막대를 숨기면 false', async () => {
    const host = document.body.appendChild(document.createElement('div'));
    const bar = new CompareToolbar({ view: { el: host }, coverEls: [] } as unknown as App, { sets: [], current: -1, busy: false, result: null, settings: compareSettings() }, { prev() {}, next() {}, close() {} });
    const btn = [...host.querySelectorAll<HTMLButtonElement>('.cmp-bar button')].find((b) => b.title === '비교 설정');
    const seen: string[] = [];
    if (btn) {
      const state = () => `${btn.getAttribute('aria-expanded')}·${host.querySelector('.cmp-pop') ? '열림' : '닫힘'}·${btn.classList.contains('on') ? 'on' : '-'}`;
      seen.push(state());
      btn.click();
      seen.push(state());
      btn.click();
      seen.push(state());
      btn.click();
      q('.cmp-pop', host)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      seen.push(state());
      btn.click();
      bar.setVisible(false);
      seen.push(state());
    }
    bar.dispose();
    host.remove();
    await quiet();
    expect(seen).toEqual(['false·닫힘·-', 'true·열림·on', 'false·닫힘·-', 'false·닫힘·-', 'false·닫힘·-']);
  });
});
