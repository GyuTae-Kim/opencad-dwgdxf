// @vitest-environment jsdom
/**
 * 시작 화면 위챗 알림 띠(유입 늘리기 ⑤ — 띠는 opencad-site-kit/wechat weChatNotice, 자리는 ui/shell.ts showWeChatNotice).
 * 진짜 시작 길(src/editor.ts startEditor — 가짜 화면·엔진·글꼴)을 위챗 밖 사용자 에이전트로 세우고
 *  가) 위챗 밖: 띠 없음, 공유 모듈을 받지 않는다(모듈 가짜의 만듦 수 0) — 정적 감사: src에서 이 모듈을 부르는 자리는 ui/shell.ts의 나눠 받기 하나이고 그 함수가 먼저
 *      MicroMessenger를 본다(정적 가져오기 0 — 형 가져오기만)
 *  나) 위챗(사용자 에이전트를 바꾸고 언어 바꾸기 사건): 시작 화면 맨 위에 그 언어 띠(translate="no" — 번역층이 옮기지 않음, 안내 쪽 그 언어 주소), 언어를 바꾸면 그 언어로 하나만
 *  다) 닫기: 띠를 지우고 그 탭에서는 다시 띄우지 않는다, 라) 다른 웹페이지에 넣은 화면(isFramed)에서는 띄우지 않는다
 * 사용자 에이전트·주소·세션 저장소는 파일 끝에 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 위챗 모듈을 만든 수(나눠 받았는가)·틀 안인가 */
const state = vi.hoisted(() => ({ loads: 0, framed: false }));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  // 시작 길이 저장 가드(refedit)·그림·글꼴 연결에 쓰는 것만
  class StartEngine extends FakeEngine {
    async save() {
      return { data: new Uint8Array(0), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: StartEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));
vi.mock('opencad-site-kit/wechat', async (orig) => {
  state.loads++;
  return orig<object>();
});
vi.mock('opencad-site-kit/embed/app', async (orig) => ({ ...(await orig<object>()), isFramed: () => state.framed }));

const ROOT = process.cwd();
/** 닫음 열쇠(site-kit WECHAT_NOTICE_KEY — 시험이 모듈을 먼저 받지 않게 글로 — 아래 가)에서 같은지 본다) */
const NOTICE_KEY = 'opencad.wechat-notice.closed';
/** 위챗 모듈(가)의 「받지 않음」을 본 뒤에 받는다 — 시험이 먼저 가져오면 만듦 수가 늘어 눈이 먼다) */
const wechat = () => import('opencad-site-kit/wechat');
const WECHAT_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50(0x1800322d) NetType/WIFI Language/zh_CN';
const undo: (() => void)[] = [];
const intervals: unknown[] = [];
let ua = '';
let app: App;
const root = () => document.getElementById('app')!;
const bars = () => [...document.querySelectorAll<HTMLElement>('.opencad-wechat-notice')];
/** 언어 쪽으로 옮기고 언어 바꾸기 사건(번역층이 화면 언어를 바꾼 뒤 보내는 것과 같은 사건) */
async function language(path: string, lang: string): Promise<void> {
  history.replaceState(null, '', path);
  root().dispatchEvent(new CustomEvent('languagechange', { detail: lang }));
  await vi.waitFor(() => expect(state.loads).toBeGreaterThan(0));
  await settle();
}

beforeAll(async () => {
  const had = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  ua = navigator.userAgent;
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua });
  undo.push(() => (had ? Object.defineProperty(navigator, 'userAgent', had) : Reflect.deleteProperty(navigator, 'userAgent')));
  const idb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, writable: true, value: createFakeIndexedDB().indexedDB });
  undo.push(() => (idb ? Object.defineProperty(globalThis, 'indexedDB', idb) : Reflect.deleteProperty(globalThis, 'indexedDB')));
  const patch = (o: object, name: string, value: unknown) => {
    const was = Object.getOwnPropertyDescriptor(o, name);
    Object.defineProperty(o, name, { configurable: true, writable: true, value });
    undo.push(() => (was ? Object.defineProperty(o, name, was) : Reflect.deleteProperty(o, name)));
  };
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 0);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  sessionStorage.removeItem(NOTICE_KEY);
  history.replaceState(null, '', '/');
  const el = document.body.appendChild(document.createElement('div'));
  el.id = 'app';
  startEditor(el);
  app = (window as unknown as { opencad: App }).opencad;
  await settle();
});

afterAll(async () => {
  app.cancel(true);
  await settle();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  sessionStorage.removeItem(NOTICE_KEY);
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
});

describe('가) 위챗 밖 — 띠 없음, 모듈을 받지 않는다', () => {
  it('시작 화면에 띠가 없고 위챗 모듈을 만들지 않았다', () => {
    expect(document.querySelector('.start .start-inner')).toBeTruthy();
    expect(bars()).toEqual([]);
    expect(state.loads).toBe(0);
  });

  it('정적: src에서 위챗 모듈을 부르는 자리는 ui/shell.ts의 나눠 받기 하나이고, 그 함수가 먼저 MicroMessenger·틀 안을 본다', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : /\.ts$/.test(n) ? [join(d, n)] : []));
    const sites: string[] = [];
    for (const f of walk(join(ROOT, 'src'))) {
      const t = readFileSync(f, 'utf8');
      for (const l of t.split('\n')) if (l.includes("'opencad-site-kit/wechat'") && !/^\s*(\*|\/\/)/.test(l) && !/^import type /.test(l)) sites.push(`${relative(ROOT, f)}: ${l.trim()}`);
    }
    expect(sites).toEqual(["src/app/ui/shell.ts: const { weChatNotice } = await import('opencad-site-kit/wechat');"]);
    const shell = readFileSync(join(ROOT, 'src/app/ui/shell.ts'), 'utf8');
    const body = shell.slice(shell.indexOf('private async showWeChatNotice()'), shell.indexOf("await import('opencad-site-kit/wechat')"));
    expect(body).toContain('if (!/MicroMessenger/i.test(navigator.userAgent) || isFramed()) return;');
  });

  it('(시험 전제) 닫음 열쇠 글이 site-kit 것과 같다 — 이제 시험도 모듈을 받는다', async () => {
    expect((await wechat()).WECHAT_NOTICE_KEY).toBe(NOTICE_KEY);
  });
});

describe('나) 위챗 — 시작 화면 맨 위의 그 언어 띠', () => {
  it('중국어 쪽: 띠 하나가 시작 화면 맨 위, 글·안내 링크는 중국어, 번역층이 옮기지 않음', async () => {
    ua = WECHAT_UA;
    await language('/zh-CN/', 'zh-CN');
    expect(bars().length).toBe(1);
    const bar = bars()[0]!;
    const { WECHAT_TEXT, weChatGuideUrl } = await wechat();
    expect(document.querySelector('.start .start-inner')!.firstElementChild).toBe(bar);
    expect([bar.lang, bar.getAttribute('translate'), bar.getAttribute('role')]).toEqual(['zh-CN', 'no', 'note']);
    expect(bar.querySelector('p')!.textContent).toBe(`${WECHAT_TEXT['zh-CN'].message} ${WECHAT_TEXT['zh-CN'].guide}`);
    expect(bar.querySelector('a')!.getAttribute('href')).toBe(weChatGuideUrl('zh-CN'));
  });

  it('언어를 바꾸면 그 언어 띠로 바뀌고 여전히 하나', async () => {
    await language('/en/', 'en');
    await language('/', 'ko');
    expect(bars().length).toBe(1);
    expect(bars()[0]!.lang).toBe('ko');
    expect(bars()[0]!.querySelector('a')!.getAttribute('href')).toBe((await wechat()).weChatGuideUrl('ko'));
  });
});

describe('다) 닫기 — 그 탭에서는 다시 띄우지 않는다', () => {
  it('닫기를 누르면 띠가 사라지고, 언어를 바꿔도 다시 뜨지 않는다', async () => {
    bars()[0]!.querySelector('button')!.click();
    expect(bars()).toEqual([]);
    expect(sessionStorage.getItem(NOTICE_KEY)).toBe('1');
    await language('/zh-CN/', 'zh-CN');
    expect(bars()).toEqual([]);
  });
});

describe('라) 다른 웹페이지에 넣은 화면(iframe)', () => {
  it('틀 안이면 위챗이어도 띄우지 않는다', async () => {
    sessionStorage.removeItem(NOTICE_KEY);
    state.framed = true;
    await language('/', 'ko');
    expect(bars()).toEqual([]);
    state.framed = false;
    await language('/', 'ko');
    expect(bars().length).toBe(1);
  });
});
