// @vitest-environment jsdom
/**
 * 389차: 브라우저 쪽 번역(Chrome·Edge·Safari 「이 페이지 번역」) 견딤 감사(NC 263·STEP 276·SKP 279차와 같은 주제). 표는 docs/CHANGELOG.md 389차 절.
 * 번역기는 글 마디를 `<font style="vertical-align: inherit;"><font>번역 글</font></font>`로 바꿔 넣고(원래 마디는 DOM에서 떨어진다) html lang을 옮긴 언어로 바꾼다.
 * 이 파일의 번역기 흉내(PageTranslator)는 translate="no"·script·style·textarea·svg 밖의 글 마디를 그 꼴로 바꾸고, DOM이 바뀌면(MutationObserver)
 * 새 글과 제 font 안에서 남이 바꾼 글을 다시 옮긴다. 「사전」 꼴은 영어 사전에 있는 글을 그 값으로(번역기가 앱 영어와 같은 낱말을 내는 꼴),
 * 「표시」 꼴은 모든 글 앞에 「§」를 붙인다. 화면은 한국어이고 영어 사전은 등록돼 있다(영어 화면으로 바꿨다 돌아온 사용자 — 번역층이 거꾸로 찾기로 영어 글을 안다).
 * 가) 번역 뒤 앱이 값을 고치면(명령 물음·기록 줄·상태 막대 선택 수·좌표) 보이는 글이 새 값의 번역이다(쥔 글 마디의 nodeValue만 고치는 곳이 없다).
 * 나) 번역층(src/app/i18n.ts)·제목 관찰자가 번역기 글을 화면 언어로 되옮기지 않는다 — 되옮기면 번역기가 다시 옮겨 끝없이 되부른다(흉내는 60번에서 멈춤).
 * 다) 파일에서 온 이름(도면층 창 이름 칸·선종류 항목, 특성·리본 고르기의 이름 항목)과 명령 이름(자동 완성)은 translate="no"(앱 낱말 항목은 그대로 옮김).
 * 라) 화면 글로 고르던 곳(LAYERCLOSE의 팔레트 탭·MULTIPLE의 취소 줄)이 번역 글에서도 같게 돈다.
 * 마) 날짜·셈 소수의 화면 언어(datetext.ts screenLocale)는 번역층이 정한 것이다(번역기가 바꾼 html lang이 아니다).
 * 번역을 켜지 않은 보통 화면은 그대로(font 없음·한국어 글·html lang), 원본 보기로 되돌리면 다시 그대로. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 * 창 제목은 꼬리 「캐드」를 번역기가 사전 값으로 옮겨도 되옮기지 않았다(통과 — 제목 관찰자는 고치지 않음).
 * 진짜 시작 길(src/editor.ts startEditor — print388 꼴)과 진짜 번역층(installLocalization), 가짜 화면·글꼴·엔진. 파일 끝에 앱이 건 시계를 모두 비운다(공용 규칙 18번).
 * 셈 밖: 코어(캔버스 안 도면 글·치수 글), site-kit 안(언어 메뉴).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { screenLocale } from '../../src/app/datetext';
import { DocState } from '../../src/app/docstate';
import { installLocalization } from '../../src/app/i18n';
import type { Shell } from '../../src/app/ui/shell';
import { MODEL_SPACE } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { registerCatalog } from '../../site/i18n-core.mjs';
import { createFakeIndexedDB } from '../app/fake-idb';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기가 쓰는 GL 캔버스만 더한다(print388 꼴)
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(print388 꼴)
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
// 대화 상자·메뉴는 진짜, 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();
const EN: Record<string, string> = JSON.parse(readFileSync(join(ROOT, 'site/locales/en.json'), 'utf8'));
/** 사이트 이름(창 제목 — 영어 사전 값 「OpenCAD DWG·DXF CAD」) */
const SITE = 'OpenCAD DWG·DXF 캐드';
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// 번역기 흉내
// ---------------------------------------------------------------------------

/** 번역기가 옮기지 않는 칸 */
const T_SKIP = 'script, style, textarea, svg, [translate="no"]';
/** 되부름으로 볼 되옮김 수의 한도 — 넘으면 흉내를 멈추고 실패로 적는다 */
const CAP = 60;

class PageTranslator {
  /** 번역기가 쓴 글 마디 → 쓴 글·원문 */
  readonly mine = new WeakMap<Text, { out: string; src: string }>();
  /** 번역기 글을 원문으로 되돌린 수(본문·제목) */
  reverts = 0;
  titleReverts = 0;
  overflow = false;
  private title: { out: string; src: string } | null = null;
  private mo: MutationObserver | null = null;
  private outers: { outer: Element; src: string }[] = [];
  private lang = '';

  constructor(private readonly dict: boolean) {}

  /** 번역기가 마지막에 쓴 창 제목 */
  get titleShown(): string | undefined {
    return this.title?.out;
  }

  private tr(s: string): string {
    const v = this.dict ? EN[norm(s)] : undefined;
    return v ? s.replace(s.trim(), () => v) : `§${s}`;
  }

  start(): void {
    this.lang = document.documentElement.lang;
    document.documentElement.lang = 'en';
    this.mo = new MutationObserver(() => this.sweep());
    this.mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    this.sweep();
  }

  stop(): void {
    this.mo?.disconnect();
    this.mo = null;
  }

  /** 「원본 보기」: 번역기가 넣은 font를 원문 글 마디로 되돌리고 제목·html lang도 되돌린다 */
  restore(): void {
    this.stop();
    for (const { outer, src } of this.outers.splice(0)) if (outer.isConnected) outer.replaceWith(document.createTextNode(src));
    if (this.title && document.title === this.title.out) document.title = this.title.src;
    document.documentElement.lang = this.lang;
  }

  private sweep(): void {
    if (!this.mo) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
    for (const t of nodes) {
      const v = t.nodeValue ?? '';
      const p = t.parentElement;
      if (!v.trim() || !p || p.closest(T_SKIP)) continue;
      const had = this.mine.get(t);
      if (had) {
        if (had.out === v) continue;
        // 제 font 안 글을 남이 바꿨다 — 원문으로 되돌린 것이면 되부름
        if (v === had.src) this.reverts++;
        const out = this.tr(v);
        this.mine.set(t, { out, src: v });
        t.nodeValue = out;
        continue;
      }
      const outer = document.createElement('font');
      outer.setAttribute('style', 'vertical-align: inherit;');
      const inner = document.createElement('font');
      inner.setAttribute('style', 'vertical-align: inherit;');
      const out = this.tr(v);
      const nt = document.createTextNode(out);
      this.mine.set(nt, { out, src: v });
      inner.append(nt);
      outer.append(inner);
      t.replaceWith(outer);
      this.outers.push({ outer, src: v });
    }
    const now = document.title;
    if (!this.title || now !== this.title.out) {
      if (this.title && now === this.title.src) this.titleReverts++;
      // 창 제목 「파일 이름 - 사이트 이름」은 조각마다(번역기가 꼬리 「캐드」만 옮기는 꼴)
      const out = now.split(' - ').map((p) => this.tr(p)).join(' - ');
      this.title = { out, src: now };
      if (out !== now) document.title = out;
    }
    if (this.reverts + this.titleReverts >= CAP) {
      this.overflow = true;
      this.stop();
    }
  }
}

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
/** 앱이 건 시계(공용 규칙 18번 — 파일 끝에 모두 비운다) */
const timeouts: unknown[] = [];
const intervals: unknown[] = [];

let app: App;
let shell: Shell;
let dispose: (() => void) | undefined;
let translator: PageTranslator | null = null;
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);

/** 앱·번역층·번역기가 다시 그리기를 마칠 때까지 — DOM이 타이머 두 바퀴 잇달아 조용할 때(마감 3초, 공용 규칙 13번) */
async function quiet(): Promise<void> {
  await settle();
  let seen = 0;
  const mo = new MutationObserver(() => {
    seen++;
  });
  mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  const end = Date.now() + 3000;
  for (let calm = 0; calm < 2 && Date.now() < end; ) {
    const before = seen;
    await new Promise((r) => setTimeout(r, 0));
    calm = seen === before ? calm + 1 : 0;
  }
  mo.disconnect();
}

/** 보이는 글을 번역 앞 글로(번역기가 쓴 마디는 그 원문) */
function source(el: Node): string {
  let s = '';
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) s += translator?.mine.get(n as Text)?.src ?? n.nodeValue ?? '';
  return s;
}
const unmark = (s: string) => s.replace(/[\u2068\u2069]/g, '');

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  const st = globalThis.setTimeout as unknown as (...a: unknown[]) => unknown;
  const si = globalThis.setInterval as unknown as (...a: unknown[]) => unknown;
  for (const o of new Set<object>([globalThis, window])) {
    patch(o, 'setTimeout', (f: unknown, ms?: number, ...a: unknown[]) => {
      const id = st(f, ms, ...a);
      timeouts.push(id);
      return id;
    });
    patch(o, 'setInterval', (f: unknown, ms?: number) => {
      const id = si(f, ms);
      intervals.push(id);
      return id;
    });
  }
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
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  document.documentElement.lang = 'ko';
  // 영어 사전이 등록된 한국어 화면(영어로 바꿨다 돌아온 사용자 — 번역층의 거꾸로 찾기가 영어 글을 한국어 열쇠로 되찾는다)
  registerCatalog('en', EN);
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  shell = app.ui as Shell;
  dispose = await installLocalization(root);
  await quiet();
});

afterAll(async () => {
  translator?.restore();
  translator = null;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  if (app) {
    app.cancel(true);
    for (const d of [...app.docs]) await app.close(d, true);
  }
  await quiet();
  dispose?.();
  document.body.replaceChildren();
  // 공용 규칙 18번: 환경이 닫힌 뒤 앱 시계가 울려 document·window를 찾지 않게 모두 비운다
  for (const id of intervals) clearInterval(id as never);
  for (const id of timeouts) clearTimeout(id as never);
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

async function openSample(): Promise<void> {
  if (app.active) return;
  const bytes = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  const st = await app.openFile('translate-sample.dxf', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'sample');
  expect(st, '견본 도면 열기').toBeTruthy();
  vi.spyOn(app, 'ensureScene').mockResolvedValue(undefined);
  await quiet();
}

/** 표시 꼴 번역기를 켠다(앞 것은 원본 보기로 되돌린 뒤) */
async function translateMarked(): Promise<void> {
  if (translator && !translator.overflow) return;
  translator?.restore();
  translator = new PageTranslator(false);
  translator.start();
  await quiet();
}

describe('번역을 켜지 않은 보통 화면', () => {
  it('font가 없고 앱 글은 한국어, html lang·화면 언어는 한국어 그대로', () => {
    const fails: string[] = [];
    if (document.querySelectorAll('font').length) fails.push('번역기 없이 font가 있다');
    if (document.documentElement.lang !== 'ko') fails.push(`html lang ${document.documentElement.lang}`);
    if (screenLocale() !== 'ko') fails.push(`화면 언어 ${screenLocale()}`);
    const tabs = [...document.querySelectorAll('.ribbon-tab')].map((t) => t.textContent ?? '');
    if (!tabs.length || !tabs.some((t) => /[가-힣]/.test(t))) fails.push(`리본 탭이 한국어가 아니다: ${tabs.join(', ')}`);
    expect(fails).toEqual([]);
  });
});

describe('나) 번역층·제목 관찰자가 번역기 글을 되옮기지 않는다', () => {
  it('사전 꼴 번역기(영어 사전과 같은 낱말)를 켜고 도면을 열어도 번역기 글을 원문으로 되돌리는 일이 없다 — 되부름 0', async () => {
    const fails: string[] = [];
    translator = new PageTranslator(true);
    translator.start();
    await quiet();
    const look = (step: string) => {
      const t = translator!;
      if (t.reverts) fails.push(`${step}: 번역층이 번역기 글을 원문으로 되옮김 ${t.reverts}번${t.overflow ? `(한도 ${CAP} — 끝없이 되부름)` : ''}`);
      if (t.titleReverts) fails.push(`${step}: 제목 관찰자가 번역기 제목을 원문으로 되옮김 ${t.titleReverts}번${t.overflow ? `(한도 ${CAP})` : ''}`);
    };
    look('처음 화면');
    if (!translator.overflow && !document.querySelector('font')) fails.push('처음 화면: 번역기가 글을 옮기지 않음(시험 전제)');
    const before = translator.reverts + translator.titleReverts;
    await openSample();
    if (!translator.overflow) {
      if (translator.reverts + translator.titleReverts > before) look('도면 열기');
      // 창 제목 「파일 - OpenCAD DWG·DXF 캐드」의 꼬리를 번역기가 사전 값으로 옮겨도 제목 관찰자가 되옮기지 않는다
      if (!document.title.endsWith(EN[SITE]!) || document.title !== translator.titleShown) fails.push(`도면 열기: 번역기 창 제목이 남지 않음 「${document.title}」`);
    }
    translator.restore();
    await quiet();
    // 원본 보기로 되돌리면 보통 화면(한국어 원문·html lang)
    if (document.querySelector('font')) fails.push('원본 보기 뒤 font가 남음');
    if (document.documentElement.lang !== 'ko') fails.push(`원본 보기 뒤 html lang ${document.documentElement.lang}`);
    translator = null;
    expect(fails).toEqual([]);
  });
});

describe('가) 번역 뒤 앱이 값을 고치면 보이는 글에 새 값', () => {
  it('명령 물음·기록 줄·상태 막대 선택 수·좌표가 새 값의 번역으로 보인다', async () => {
    await openSample();
    await translateMarked();
    const fails: string[] = [];
    const check = (name: string, el: Element | null, want: string) => {
      if (!el) return void fails.push(`${name}: 칸 없음(시험 전제)`);
      const got = unmark(source(el));
      if (got !== unmark(want)) fails.push(`${name}: 보이는 글의 원문 「${got}」 ≠ 새 값 「${unmark(want)}」`);
      else if (want.trim() && !el.querySelector('font')) fails.push(`${name}: 번역기가 옮기지 않음(시험 전제)`);
    };
    void app.run('LINE');
    await quiet();
    check('명령 물음(LINE)', q('.cmd-prompt'), app.cmd.shownPrompt);
    app.cancel(true);
    await quiet();
    app.cmd.print('389차 기록 줄 새 값');
    await quiet();
    check('명령행 기록 줄', q('.cmd-history')?.lastElementChild ?? null, '389차 기록 줄 새 값');
    const handles = app.active!.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle);
    const sel = (shell as unknown as { selLabel: HTMLElement }).selLabel;
    const coords = (shell as unknown as { coords: HTMLElement }).coords;
    for (const n of [2, 3]) {
      app.setSelection(handles.slice(0, n), 'replace');
      await quiet();
      check(`상태 막대 선택 수(${n})`, sel, `선택 ${n}개`);
    }
    for (const c of ['12.5000, 7.2500, 0.0000', '1.0000, 2.0000, 0.0000']) {
      shell.setCoords(c);
      await quiet();
      check(`상태 막대 좌표(${c})`, coords, c);
    }
    app.setSelection([], 'replace');
    await quiet();
    expect(fails).toEqual([]);
  });
});

describe('다) 파일에서 온 이름·명령 이름은 translate="no"', () => {
  it('도면층 창 이름 칸·선종류 항목, 특성·리본 고르기의 이름 항목(값 = 글), 자동 완성 명령 이름 — 번역기가 옮기지 않는다', async () => {
    await openSample();
    await translateMarked();
    const fails: string[] = [];
    const kept = (el: Element) => !!el.closest('[translate="no"]') && !el.querySelector('font');
    shell.openPalette('layers');
    await quiet();
    const names = [...document.querySelectorAll<HTMLElement>('td.layer-name')];
    if (!names.length) fails.push('도면층 창 이름 칸 없음(시험 전제)');
    for (const c of names) if (!kept(c)) fails.push(`도면층 창 이름 칸: 번역기가 옮김 「${c.textContent}」`);
    const lts = [...document.querySelectorAll<HTMLSelectElement>('tr[data-layer] select')].filter((s) => (s.getAttribute('aria-label') ?? '').endsWith('선종류'));
    if (!lts.length) fails.push('도면층 창 선종류 고르기 없음(시험 전제)');
    for (const s of lts.slice(0, 2)) for (const o of s.options) if (!kept(o)) fails.push(`도면층 창 선종류 항목: 번역기가 옮김 「${o.textContent}」`);
    // 고르기 항목: 값 = 글(도면 이름)은 translate="no", 앱 낱말 항목(값 ≠ 글)은 번역기·번역층이 옮긴다
    const options = (name: string, s: HTMLSelectElement | null | undefined) => {
      if (!s || !s.options.length) return void fails.push(`${name}: 항목 없음(시험 전제)`);
      for (const o of s.options) {
        const text = source(o);
        if (o.value === text && !kept(o)) fails.push(`${name}: 이름 항목을 번역기가 옮김 「${o.textContent}」`);
        if (o.value !== text && o.closest('[translate="no"]')) fails.push(`${name}: 앱 낱말 항목까지 translate="no" 「${text}」`);
      }
    };
    const combos = shell.combos;
    options('리본 도면층 고르기', combos?.layer);
    options('리본 도면층 상태 고르기', combos?.layerState);
    options('리본 선종류 고르기', combos?.linetype);
    const first = app.active!.doc.blocks.get(MODEL_SPACE)!.entities[0]!;
    app.setSelection([first.handle], 'replace');
    shell.openPalette('props');
    await quiet();
    const fields = [...document.querySelectorAll<HTMLSelectElement>('select[data-field]')].filter((s) => [...s.options].some((o) => o.value && o.value === source(o)));
    if (!fields.length) fails.push('특성 창 이름 고르기 없음(시험 전제)');
    for (const s of fields) options(`특성 창 고르기 ${s.dataset.field}`, s);
    app.setSelection([], 'replace');
    app.cmd.input.value = 'LI';
    app.cmd.input.dispatchEvent(new Event('input'));
    await quiet();
    const sugg = [...document.querySelectorAll<HTMLElement>('.cmd-suggest > div')];
    if (!sugg.length) fails.push('자동 완성 없음(시험 전제)');
    for (const d of sugg) {
      const name = d.firstElementChild!;
      if (!kept(name)) fails.push(`자동 완성 명령 이름: 번역기가 옮김 「${name.textContent}」`);
      if (d.lastElementChild!.closest('[translate="no"]')) fails.push('자동 완성 설명까지 translate="no"');
    }
    app.cmd.clearInput();
    await quiet();
    expect(fails).toEqual([]);
  });
});

describe('라) 화면 글로 고르던 곳이 번역 글에서도 같게 돈다', () => {
  it('LAYERCLOSE는 번역된 팔레트 탭에서도 도면층 창을 닫고, MULTIPLE은 번역된 기록 줄에서도 취소로 멈춘다', async () => {
    await openSample();
    await translateMarked();
    const fails: string[] = [];
    shell.openPalette('layers');
    await quiet();
    const pal = q('.palette')!;
    const tab = q('.palette-tab.active');
    if (pal.hidden || !tab?.querySelector('font')) fails.push('LAYERCLOSE: 번역된 도면층 탭이 열려 있지 않음(시험 전제)');
    await app.run('LAYERCLOSE');
    await quiet();
    if (!pal.hidden) fails.push(`LAYERCLOSE: 번역된 탭 글 「${tab?.textContent}」이라 도면층 창을 닫지 못함`);
    const run = app.run('MULTIPLE', 'LINE');
    await vi.waitFor(() => expect(app.cmd.prompt, 'MULTIPLE 안 LINE 물음').not.toBe(''), { timeout: 3000 });
    app.cancel();
    await quiet();
    if (app.cmd.prompt) fails.push(`MULTIPLE: 취소 뒤에도 LINE을 다시 돎(기록 끝 줄 화면 글 「${q('.cmd-history')?.lastElementChild?.textContent}」)`);
    // 멈추지 않았으면 Esc로 반복을 끝낸다(MULTIPLE은 창 keydown Esc를 본다)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    app.cancel(true);
    await Promise.race([run, quiet()]);
    await quiet();
    expect(fails).toEqual([]);
  });
});

describe('마) 화면 언어는 번역층이 정한 것', () => {
  it('번역기가 html lang을 옮긴 언어로 바꿔도 날짜·셈 소수의 화면 언어는 한국어', async () => {
    await translateMarked();
    const fails: string[] = [];
    if (document.documentElement.lang !== 'en') fails.push(`번역기가 html lang을 바꾸지 않음(시험 전제): ${document.documentElement.lang}`);
    if (screenLocale() !== 'ko') fails.push(`화면 언어(datetext screenLocale)가 번역기 언어 ${screenLocale()}`);
    expect(fails).toEqual([]);
  });
});
