// @vitest-environment jsdom
/**
 * 450차 (A) 파일 글 방향 가둠 감사(WCAG 1.3.2 의미 있는 차례 — NC 328·STEP 339·SKP 342차와 같은 주제). 표는 docs/CHANGELOG.md 450차 절.
 * 파일·도면에서 온 이름이 오른쪽에서 왼쪽으로 쓰는 글이나 방향 제어 글자를 품으면 둘레 앱 글(「{이름} 닫기」·「{이름} - 사이트 이름」·「{이름}: DXF …」)의
 * 차례가 뒤집혔다: 번역층의 도면 글 지킴(fileguard.ts)이 ft() 표시(FSI…PDI)를 벗겨 속성·섞은 글 마디에 가둠이 없었고, 창 제목·파일 글만 담은 마디
 * (translate="no")·보는 중 열기 실패 알림의 이름은 처음부터 가두지 않았고, 파일 글 안의 짝 없는 PDI가 ft() 표시의 짝을 깨 번역 지킴까지 무너졌다(④).
 * 이름 넷(시험 글의 방향 글자는 모두 이스케이프 — 공용 규칙 15번): ① 오른쪽 글자 이름, ② U+202E(덮어쓰기)가 든 이름, ③ 닫지 않은 U+2067(RLI)이 든 이름,
 * ④ 짝 없는 U+2069(PDI) 뒤 덮어쓰기. 왼쪽 글자뿐인 이름은 그대로(보이는 글·화면 낭독 글·복사 글이 바뀌지 않게 — 대조).
 *  가) 표시 함수(filetext.ts bidiEdges·isolateText·ft·docTitle): 짝 맞춤·가둠, 보조 평면 글자를 가르지 않음
 *  나) 실제 앱(startEditor + 번역층 — 한국어 화면): 시작 화면에서 연 실패의 안내 상자 이름·명령행 줄, 연 도면 넷의 파일 탭(이름 마디·여는 단추 title·
 *      닫기 aria-label)·창 제목·명령행 기록·최근 문서(이름 마디·지우기 aria-label), 도면을 보는 중의 열기 실패 알림, 도면층 판(이름 칸·켜기 단추 aria-label·이름 칸 title)
 *  다) 영어 화면의 번역 지킴: 이름은 FSI…PDI로 가둔 채 틀(「Close {0}」)에 끼움 — ④에서 짝 없는 PDI 뒤 글이 앱 글로 옮겨지지 않음
 * 가둠 판정: 속성·제목·섞은 글은 이름이 FSI…PDI로 감싸이고 그 밖 앱 글에 방향 글자 0·짝이 맞음, 파일 글만 담은 마디는 dir="auto"와 가둠 글자 짝.
 * 가짜(화면·엔진·글꼴·전역)와 붙인 마디는 파일 끝에 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 tests/file-end-timers.ts).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { guardedTranslate } from '../../src/app/fileguard';
import * as filetext from '../../src/app/filetext';
import { installLocalization } from '../../src/app/i18n';
import type { Shell } from '../../src/app/ui/shell';
import { tableKey } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { registerCatalog } from '../../site/i18n-core.mjs';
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
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(names424 꼴). 짧은 파일은 엔진이 읽지 못한 것처럼(열기 실패 — 날 오류 글)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      if (data.byteLength < 16) throw new Error('bad header');
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(_name: string, doc: unknown) {
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 이름과 판정
// ---------------------------------------------------------------------------

const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);
/** 방향 제어 글자(ALM·LRM·RLM·LRE~RLO·LRI~PDI) */
const CTRL = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const CTRL_ALL = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const strip = (s: string): string => s.replace(CTRL_ALL, '');
/** 메시지용 — 방향 글자를 U+ 꼴로(어긴 것 글이 화면·기록을 뒤집지 않게) */
const show = (s: string): string => JSON.stringify(s.replace(CTRL_ALL, (ch) => `<U+${ch.charCodeAt(0).toString(16).toUpperCase()}>`));

/** k 이름 · name 파일 글 · node 파일 글만 담은 마디의 글(짝 맞춤) · wrap 앱 글과 섞을 때(FSI…PDI + 짝 맞춤) */
type Case = { k: string; name: string; node: string; wrap: string };
const mk = (k: string, name: string, node: string, wrap: string): Case => ({ k, name, node, wrap });
const AR = 'مثال';
/** 파일 이름 넷 */
const CASES: readonly Case[] = [
  mk('① 오른쪽 글자', `${AR}.dxf`, `${AR}.dxf`, `${FSI}${AR}.dxf${PDI}`),
  mk('② U+202E', 'a\u202Egnp.dxf', 'a\u202Egnp.dxf', `${FSI}a\u202Egnp.dxf${PDI}`),
  mk('③ 닫지 않은 RLI', 'p\u2067q.dxf', `p\u2067q.dxf${PDI}`, `${FSI}p\u2067q.dxf${PDI}${PDI}`),
  mk('④ 짝 없는 PDI 뒤 덮어쓰기', 'r\u2069\u202Es.dxf', `${FSI}r\u2069\u202Es.dxf`, `${FSI}${FSI}r\u2069\u202Es.dxf${PDI}`),
];
const HE = 'שלום';
/** 도면층 이름 넷 */
const LAYERS: readonly Case[] = [
  mk('① 오른쪽 글자 도면층', HE, HE, `${FSI}${HE}${PDI}`),
  mk('② U+202E 도면층', 'L\u202Eabc', 'L\u202Eabc', `${FSI}L\u202Eabc${PDI}`),
  mk('③ RLI 도면층', 'M\u2067n', `M\u2067n${PDI}`, `${FSI}M\u2067n${PDI}${PDI}`),
  mk('④ PDI 도면층', 'N\u2069\u202Eo', `${FSI}N\u2069\u202Eo`, `${FSI}${FSI}N\u2069\u202Eo${PDI}`),
];
/** 열기 실패 이름: 시작 화면(안내 상자)·보는 중(알림) */
const FAIL_START = mk('② 시작 화면 실패', 'bad\u202Ea.dxf', 'bad\u202Ea.dxf', `${FSI}bad\u202Ea.dxf${PDI}`);
const FAIL_VIEW = mk('③ 보는 중 실패', 'bad\u2067b.dxf', `bad\u2067b.dxf${PDI}`, `${FSI}bad\u2067b.dxf${PDI}${PDI}`);
/** 왼쪽 글자뿐인 이름(대조 — 그대로) */
const LTR = 'plan450.dxf';
const SITE = 'OpenCAD DWG·DXF 캐드';

/** 방향 글자 짝: 짝 없는 PDI·닫지 않은 가둠(LRI·RLI·FSI)·닫지 않은 끼워 넣기·덮어쓰기(LRE~RLO — PDF나 둘레 가둠의 PDI가 닫는다) */
function pairs(s: string): { lone: number; open: number; embed: number } {
  const stack: string[] = [];
  let lone = 0;
  for (const c of s) {
    const u = c.codePointAt(0) ?? 0;
    if (u >= 0x2066 && u <= 0x2068) stack.push('i');
    else if (u === 0x2069) {
      const at = stack.lastIndexOf('i');
      if (at < 0) lone++;
      else stack.length = at;
    } else if (u === 0x202c) {
      if (stack[stack.length - 1] === 'e') stack.pop();
    } else if (u >= 0x202a && u <= 0x202e) stack.push('e');
  }
  const open = stack.filter((x) => x === 'i').length;
  return { lone, open, embed: stack.length - open };
}
/** 속성·제목·섞은 글: 이름이 FSI…PDI로 감싸이고, 그 밖 앱 글에 방향 글자가 없고, 짝이 맞는지 — 어긴 것 글 */
function wrapped(where: string, s: string | null | undefined, c: Case): string[] {
  if (s === null || s === undefined) return [`${where} ${c.k}: 글 없음`];
  const out: string[] = [];
  if (!s.includes(c.wrap)) out.push(`${where} ${c.k}: 이름이 FSI…PDI로 감싸이지 않음 — ${show(s)}`);
  else if (CTRL.test(s.split(c.wrap).join(''))) out.push(`${where} ${c.k}: 가둠 밖 앱 글에 방향 글자 — ${show(s)}`);
  const p = pairs(s);
  if (p.lone || p.open || p.embed) out.push(`${where} ${c.k}: 짝 어긋남(짝 없는 PDI ${p.lone}·닫지 않은 가둠 ${p.open}·끼워 넣기 ${p.embed}) — ${show(s)}`);
  return out;
}
/** 파일 글만 담은 마디: dir="auto"(둘레 글과 떼어 첫 글자 방향으로)와 가둠 글자 짝(끼워 넣기·덮어쓰기는 마디 가둠이 닫는다), 글은 파일 글 그대로(짝 맞춤만) */
function node(where: string, el: Element | null | undefined, c: Case): string[] {
  if (!el) return [`${where} ${c.k}: 마디 없음`];
  const out: string[] = [];
  const t = el.textContent ?? '';
  if (el.getAttribute('dir') !== 'auto') out.push(`${where} ${c.k}: dir="auto" 없음(dir=${el.getAttribute('dir')}) — ${show(t)}`);
  const p = pairs(t);
  if (p.lone || p.open) out.push(`${where} ${c.k}: 가둠 글자 짝 어긋남(짝 없는 PDI ${p.lone}·닫지 않은 가둠 ${p.open}) — ${show(t)}`);
  if (!t.includes(c.node)) out.push(`${where} ${c.k}: 파일 글이 바뀜 — ${show(t)}(기대 ${show(c.node)})`);
  return out;
}
/** 왼쪽 글자 이름(대조): 방향 글자·dir 없이 그대로 */
function plain(where: string, s: string | null | undefined, el?: Element | null): string[] {
  const out: string[] = [];
  if (!(s ?? '').includes(LTR)) out.push(`${where} 왼쪽 글자 이름: 이름 없음 — ${show(s ?? '')}`);
  if (CTRL.test(s ?? '')) out.push(`${where} 왼쪽 글자 이름: 방향 글자가 붙음 — ${show(s ?? '')}`);
  if (el?.hasAttribute('dir')) out.push(`${where} 왼쪽 글자 이름: dir=${el.getAttribute('dir')}`);
  return out;
}

const F = filetext as unknown as { bidiEdges?: (s: string) => string; isolateText?: (s: string) => string };

describe('450차 가) 표시 함수(filetext.ts)', () => {
  it('bidiEdges·isolateText: 짝 없는 PDI 앞에 FSI·닫지 않은 가둠 뒤에 PDI, 가둘 글만 FSI…PDI — 왼쪽 글자뿐이면 그대로, 보조 평면 글자를 가르지 않음', () => {
    const fails: string[] = [];
    if (typeof F.bidiEdges !== 'function' || typeof F.isolateText !== 'function') fails.push('filetext.ts에 bidiEdges·isolateText가 없음');
    else {
      for (const c of [...CASES, ...LAYERS, FAIL_START, FAIL_VIEW]) {
        if (F.bidiEdges(c.name) !== c.node) fails.push(`bidiEdges ${c.k}: ${show(F.bidiEdges(c.name))}(기대 ${show(c.node)})`);
        if (F.isolateText(c.name) !== c.wrap) fails.push(`isolateText ${c.k}: ${show(F.isolateText(c.name))}(기대 ${show(c.wrap)})`);
      }
      for (const s of [LTR, '도면층 정리.dwg', `${FSI}a${PDI}`, '']) {
        if (F.bidiEdges(s) !== s) fails.push(`bidiEdges 그대로: ${show(F.bidiEdges(s))}(기대 ${show(s)})`);
        if (F.isolateText(s) !== s) fails.push(`isolateText 그대로: ${show(F.isolateText(s))}(기대 ${show(s)})`);
      }
      const astral = '\u{10900}\u{10901}.dxf';
      if (F.isolateText(astral) !== `${FSI}${astral}${PDI}`) fails.push(`isolateText 보조 평면: ${show(F.isolateText(astral))}`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('ft()는 안 글의 짝을 맞추고(왼쪽 글자 이름은 전과 같은 FSI…PDI), docTitle은 이름을 가둔다(왼쪽 글자 이름은 그대로)', () => {
    const fails: string[] = [];
    if (filetext.ft(LTR) !== `${FSI}${LTR}${PDI}`) fails.push(`ft 왼쪽 글자: ${show(filetext.ft(LTR))}`);
    if (filetext.docTitle(LTR) !== `${LTR} - ${SITE}`) fails.push(`docTitle 왼쪽 글자: ${show(filetext.docTitle(LTR))}`);
    for (const c of CASES) {
      if (filetext.ft(c.name) !== c.wrap) fails.push(`ft ${c.k}: ${show(filetext.ft(c.name))}(기대 ${show(c.wrap)})`);
      if (filetext.docTitle(c.name) !== `${c.wrap} - ${SITE}`) fails.push(`docTitle ${c.k}: ${show(filetext.docTitle(c.name))}`);
      const p = pairs(`${filetext.ft(c.name)} 닫기`);
      if (p.lone || p.open || p.embed) fails.push(`ft ${c.k} 짝: ${JSON.stringify(p)}`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 실제 앱 세우기·거두기(names424 꼴)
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

let app: App;
let dispose: (() => void) | undefined;
const shell = () => app.ui as unknown as Shell;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
/** 고른 파일(예제 도면 바이트 — bytes면 그 길이의 읽지 못하는 파일) */
function file(name: string, bytes?: number): File {
  const data = bytes === undefined ? sample.slice(0) : new Uint8Array(bytes).fill(120).buffer;
  const f = new File([data], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => data.slice(0) });
  return f;
}
/** 이름(방향 글자 뺀 글)으로 시작하는 명령행 기록 줄 */
const historyWith = (name: string): string | undefined =>
  [...document.querySelectorAll('.cmd-history > div')].map((d) => d.textContent ?? '').find((t) => strip(t).startsWith(strip(name)));
const tabOf = (name: string): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('.filetab-open')].find((b) => strip(b.textContent ?? '') === strip(name));
const recentOf = (name: string): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('.recent-name')].find((s) => strip(s.textContent ?? '') === strip(name));

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/layerstate-ui')]);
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
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  // 진짜 시작 길(main.ts와 같은 차례 — 편집기가 도면 글 지킴을 달고, 번역층이 화면을 옮긴다)
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  dispose = await installLocalization(root);
  await quiet();
});

afterAll(async () => {
  if (app) {
    app.cancel(true);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

describe('450차 나) 실제 앱 — 한국어 화면(startEditor + 번역층·도면 글 지킴)', () => {
  it('시작 화면에서 연 실패: 안내 상자 이름 마디(dir="auto")·명령행 실패 줄(이름 가둠)', async () => {
    expect(app.active, '시험 전제: 시작 화면').toBeNull();
    await shell().openFiles([file(FAIL_START.name, 8)]);
    await quiet();
    const fails = [...node('시작 화면 안내 상자 이름', document.querySelector('.start-error-name'), FAIL_START), ...wrapped('명령행 실패 줄', historyWith(FAIL_START.name), FAIL_START)];
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('연 도면 넷(+ 왼쪽 글자 이름): 파일 탭 이름·여는 단추 title·닫기 aria-label, 창 제목, 명령행 연 줄, 최근 문서 이름·지우기 aria-label', async () => {
    for (const n of [...CASES.map((c) => c.name), LTR]) await shell().openFiles([file(n)]);
    await quiet();
    expect(app.docs.length, '시험 전제: 연 도면 다섯').toBe(5);
    await vi.waitFor(() => expect(document.querySelectorAll('.recent-name').length, '시험 전제: 최근 문서 다섯').toBeGreaterThanOrEqual(5), { timeout: 3000 });
    const fails: string[] = [];
    for (const c of CASES) {
      const tab = tabOf(c.name);
      fails.push(...node('파일 탭 이름', tab?.querySelector('[translate="no"]'), c));
      fails.push(...wrapped('탭 여는 단추 title', tab?.getAttribute('title'), c));
      fails.push(...wrapped('탭 닫기 단추 aria-label', tab?.closest('.filetab')?.querySelector('.x')?.getAttribute('aria-label'), c));
      fails.push(...wrapped('명령행 연 줄', historyWith(c.name), c));
      const recent = recentOf(c.name);
      fails.push(...node('최근 문서 이름', recent, c));
      fails.push(...wrapped('최근 문서 지우기 aria-label', recent?.closest('li')?.querySelector('.recent-del')?.getAttribute('aria-label'), c));
      const st = app.docs.find((d) => strip(d.saveName) === strip(c.name));
      if (!st) fails.push(`${c.k}: 연 도면 없음`);
      else {
        app.activate(st);
        await quiet();
        fails.push(...wrapped('창 제목', document.title, c));
        if (!document.title.endsWith(` - ${SITE}`)) fails.push(`창 제목 ${c.k}: 꼬리가 사이트 이름이 아님 — ${show(document.title)}`);
      }
    }
    // 대조: 왼쪽 글자 이름은 그대로(표시·dir 없음)
    const tab = tabOf(LTR);
    const name = tab?.querySelector('[translate="no"]');
    fails.push(...plain('파일 탭 이름', name?.textContent, name));
    fails.push(...plain('탭 닫기 단추 aria-label', tab?.closest('.filetab')?.querySelector('.x')?.getAttribute('aria-label')));
    fails.push(...plain('명령행 연 줄', historyWith(LTR)));
    const recent = recentOf(LTR);
    fails.push(...plain('최근 문서 이름', recent?.textContent, recent));
    const st = app.docs.find((d) => d.saveName === LTR);
    if (st) {
      app.activate(st);
      await quiet();
      fails.push(...plain('창 제목', document.title));
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('도면을 보는 중의 열기 실패 알림: 이름 가둠(명령행 줄과 같게)', async () => {
    expect(app.active, '시험 전제: 보는 도면').toBeTruthy();
    await shell().openFiles([file(FAIL_VIEW.name, 8)]);
    await quiet();
    const toast = [...document.querySelectorAll('.toast-text')].map((t) => t.textContent ?? '').find((t) => strip(t).startsWith(strip(FAIL_VIEW.name)));
    const fails = [...wrapped('알림 글', toast, FAIL_VIEW), ...wrapped('명령행 실패 줄', historyWith(FAIL_VIEW.name), FAIL_VIEW)];
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('도면층 판: 이름 칸(dir="auto")·켜기 단추 aria-label(이름 가둠)·이름 칸 title(ft — 짝)', async () => {
    const st = app.active!;
    const base = st.doc.layers.get('0')!;
    for (const c of LAYERS) st.doc.layers.set(tableKey(c.name), { ...base, name: c.name });
    app.ui.openPalette('layers');
    await quiet();
    const fails: string[] = [];
    for (const c of LAYERS) {
      const cell = [...document.querySelectorAll('td.layer-name')].find((td) => strip(td.textContent ?? '') === strip(c.name));
      fails.push(...node('도면층 이름 칸', cell, c));
      fails.push(...wrapped('도면층 켜기 단추 aria-label', cell?.closest('tr')?.querySelector('button.toggle')?.getAttribute('aria-label'), c));
      fails.push(...wrapped('도면층 이름 칸 title', cell?.getAttribute('title'), c));
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('450차 다) 영어 화면의 번역 지킴(fileguard.ts guardedTranslate)', () => {
  it('이름은 FSI…PDI로 가둔 채 틀(「Close {0}」)에 끼우고, 왼쪽 글자 이름은 표시를 지운다(전과 같음)', () => {
    registerCatalog('en', JSON.parse(readFileSync(join(process.cwd(), 'site/locales/en.json'), 'utf8')) as Record<string, string>);
    const fails: string[] = [];
    for (const c of [...CASES, ...LAYERS]) {
      const en = guardedTranslate(`${filetext.ft(c.name)} 닫기`, 'en') ?? '';
      if (en !== `Close ${c.wrap}`) fails.push(`en ${c.k}: ${show(en)}(기대 ${show(`Close ${c.wrap}`)})`);
      const ko = guardedTranslate(`${filetext.ft(c.name)} 닫기`, 'ko') ?? '';
      if (ko !== `${c.wrap} 닫기`) fails.push(`ko ${c.k}: ${show(ko)}(기대 ${show(`${c.wrap} 닫기`)})`);
    }
    if (guardedTranslate(`${filetext.ft(LTR)} 닫기`, 'en') !== `Close ${LTR}`) fails.push(`en 왼쪽 글자: ${show(guardedTranslate(`${filetext.ft(LTR)} 닫기`, 'en') ?? '')}`);
    if (guardedTranslate(`${filetext.ft(LTR)} 닫기`, 'ko') !== `${LTR} 닫기`) fails.push(`ko 왼쪽 글자: ${show(guardedTranslate(`${filetext.ft(LTR)} 닫기`, 'ko') ?? '')}`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
