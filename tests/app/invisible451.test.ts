// @vitest-environment jsdom
/**
 * 451차 (A) 보이지 않는 글자 감사(NC 329·STEP 340·SKP 343차와 같은 주제 — 공통 기준 topic-nc329). 표는 docs/CHANGELOG.md 451차 절.
 * ㉠ 앱이 화면에만 쓰려고 붙이는 보이지 않는 글자 — ft() 표시(FSI…PDI)·rawMark(LRI…PDI)·450차 번역 지킴이 오른쪽 글자 파일 글을 가둔 FSI…PDI(isolateText)·
 *    파일 글만 담은 마디의 짝 맞춤(ui/dom.ts h() bidiEdges) — 가 값(복사·저장 이름·최근 문서 기록·같음 비교·창 제목 다시 읽기·주소)으로 새는지.
 *    고치기 전: 명령행 「복사」(고른 기록 글)가 가둔 글자를 그대로 클립보드로 보냈고(「기록 복사」는 unmark로 벗김), 최근 문서 「되돌리기」 뒤 초점 찾기가
 *    짝 맞춤 글자가 든 이름 마디 글과 원문을 견줘 되살린 줄을 찾지 못했다(초점이 문서로 빠짐).
 * ㉡ 파일 이름의 보이지 않는 글자가 확장자 판정을 깨는지: 끝에 U+200B·빈칸이 붙은 SHX 글꼴·펜 표·AutoLISP 파일을 도면으로 엔진에 넘겨 열지 못했다
 *    (판정에 쓰는 이름에서만 그 글자와 끝 빈칸을 뺀다 — filetext.ts kindName; 문서 이름·최근 문서·저장 이름은 원문 그대로). DWG·DXF는 내용으로 판정해
 *    열린다(대조 — 고치기 전부터).
 *  가) ㉠ 실제 앱(startEditor + 번역층 — 한국어 화면): 이름 넷(450차 방향 가둠 시험 꼴)과 왼쪽 글자 이름을 열고 명령행 「복사」·「기록 복사」·저장(QSAVE) 내려받기 이름·
 *      최근 문서 기록·주소, 언어를 바꾼 뒤 창 제목, 최근 문서 「되돌리기」 뒤 초점
 *  나) ㉡ kindName 표와 실제 앱 열기(SHX·CTB·LSP 갈래, DXF 대조)
 *  다) 값 자리 줄(내려받기 이름·저장 창 이름·클립보드·주소·최근 문서 넣기)에 표시 함수가 없다(src 소스 훑기)
 * 시험 글의 보이지 않는 글자는 모두 이스케이프(공용 규칙 15번). 가짜(화면·엔진·글꼴·전역)와 붙인 마디는 파일 끝에 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 tests/file-end-timers.ts).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import * as filetext from '../../src/app/filetext';
import { installLocalization } from '../../src/app/i18n';
import type { Shell } from '../../src/app/ui/shell';
import { tableKey } from '../../src/core/model';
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
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(bidi450 꼴). 짧은 파일은 엔진이 읽지 못한 것처럼(열기 실패), 저장은 작은 바이트(내려받기 이름을 본다)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      if (data.byteLength < 16) throw new Error('bad header');
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(_name: string, doc: unknown) {
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
    }
    async save() {
      return { data: new Uint8Array([48, 10]), warnings: [], ms: 0 };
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

/** 가둠 글자(LRI·RLI·FSI·PDI) */
const ISO = /[\u2066-\u2069]/g;
/** 가둠 글자가 있는지(g 없는 꼴 — test가 lastIndex를 남기지 않게) */
const HAS_ISO = new RegExp(ISO.source);
/** 보이지 않는 글자(메시지·이름 맞추기용) */
const INVIS = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
/** 메시지용 — 보이지 않는 글자를 U+ 꼴로(어긴 것 글이 화면·기록을 뒤집지 않게) */
const show = (s: string): string => JSON.stringify(s.replace(INVIS, (ch) => `<U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}>`));
const strip = (s: string): string => s.replace(INVIS, '');

const AR = 'مثال';
/** 이름 넷(450차 방향 가둠 시험 꼴 — ① 오른쪽 글자 ② U+202E ③ 닫지 않은 RLI ④ 짝 없는 PDI 뒤 덮어쓰기)과 왼쪽 글자 이름(대조) */
const NAMES: readonly { k: string; name: string }[] = [
  { k: '① 오른쪽 글자', name: `${AR}451.dxf` },
  { k: '② U+202E', name: 'a\u202Egnp451.dxf' },
  { k: '③ 닫지 않은 RLI', name: 'p\u2067q451.dxf' },
  { k: '④ 짝 없는 PDI', name: 'r\u2069\u202Es451.dxf' },
];
const LTR = 'plan451.dxf';
const ALL = [...NAMES.map((c) => c.name), LTR];
/** 값 글에서 연 이름(원문·표시를 뺀 꼴)을 지운 뒤 남은 가둠 글자 수 — 앱이 더한 표시(파일 이름 속 원래 글자는 사용자 자료라 셈 밖) */
function added(text: string): number {
  let t = text;
  for (const n of [...ALL].sort((a, b) => b.length - a.length)) t = t.split(n).join('').split(filetext.unmark(n)).join('');
  return (t.match(ISO) ?? []).length;
}

// ---------------------------------------------------------------------------
// 실제 앱 세우기·거두기(bidi450 꼴)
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
const recentStore = () => (app.ui as unknown as { recent: { list(): Promise<{ name: string }[]> } }).recent;
/** 내려받기(a.download) 이름 */
const downloads: string[] = [];
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
/** 고른 파일(바이트 없으면 예제 도면 바이트) */
function file(name: string, bytes?: Uint8Array): File {
  const data = bytes ? (bytes.slice().buffer as ArrayBuffer) : sample.slice(0);
  const f = new File([data], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => data.slice(0) });
  return f;
}
const histLines = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.cmd-history > div')];
const rowOf = (name: string): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('.recent-row')].find((r) => strip(r.querySelector('.recent-name')?.textContent ?? '') === strip(name));
const undoBtns = () => [...document.querySelectorAll<HTMLButtonElement>('.toast .toast-action')].filter((b) => b.textContent === '되돌리기');
/** 조건을 시간 안에서 기다린다(공용 규칙 13번). 못 이루면 false */
async function until(ok: () => boolean, timeout = 3000): Promise<boolean> {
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
/** 언어 메뉴로 l을 고르고 html lang이 바뀔 때까지(마감 3초) */
async function switchTo(l: string): Promise<boolean> {
  document.querySelector<HTMLButtonElement>('.language-trigger')?.click();
  document.querySelector<HTMLButtonElement>(`.language-list [data-language="${l}"]`)?.click();
  const ok = await until(() => document.documentElement.lang === l);
  await quiet();
  return ok;
}

beforeAll(async () => {
  // 여는 길·저장 명령이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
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
  // 내려받기: 주소를 만들지 않고 이름만 적는다(save-confirm 꼴)
  patch(URL, 'createObjectURL', () => 'blob:451');
  patch(URL, 'revokeObjectURL', () => {});
  patch(HTMLAnchorElement.prototype, 'click', function (this: HTMLAnchorElement) {
    if (this.download) downloads.push(this.download);
  });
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
  document.documentElement.lang = '';
  history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

describe('451차 가) ㉠ 앱이 더한 표시 글자가 값으로 새지 않는다 — 실제 앱(한국어 화면)', () => {
  it('이름 넷 + 왼쪽 글자 이름: 명령행 「복사」·「기록 복사」·저장 내려받기 이름·최근 문서 기록·주소에 앱이 더한 가둠 글자 0', async () => {
    for (const n of ALL) await shell().openFiles([file(n)]);
    await quiet();
    expect(app.docs.length, '시험 전제: 연 도면 다섯').toBe(5);
    const fails: string[] = [];
    // 명령행 「복사」: 기록을 통째로 고른 글(전에는 고른 글 그대로) · 「기록 복사」(unmark로 벗김 — 대조)
    const hist = document.querySelector('.cmd-history');
    const sel = window.getSelection();
    if (!hist || !sel) fails.push('시험 전제: 명령행 기록·고르기 없음');
    else {
      sel.selectAllChildren(hist);
      const copied = app.cmd.selectedText();
      sel.removeAllRanges();
      if (!ALL.every((n) => copied.includes(n) || copied.includes(filetext.unmark(n)))) fails.push(`시험 전제: 고른 기록 글에 연 이름이 없음 — ${show(copied.slice(0, 200))}`);
      if (added(copied)) fails.push(`명령행 「복사」: 앱이 더한 가둠 글자 ${added(copied)} — ${show(copied.split('\n').filter((l) => HAS_ISO.test(l)).join(' / '))}`);
      const whole = app.cmd.historyText();
      if (added(whole)) fails.push(`명령행 「기록 복사」: 앱이 더한 가둠 글자 ${added(whole)}`);
    }
    // 저장(QSAVE): 내려받기 이름은 원문 그대로
    for (const st of [...app.docs]) {
      app.activate(st);
      await quiet();
      const k = downloads.length;
      void app.run('QSAVE');
      if (!(await until(() => downloads.length > k))) fails.push(`${show(st.saveName)}: QSAVE가 내려받지 않음(시험 전제)`);
      else if (downloads[k] !== st.name) fails.push(`저장 내려받기 이름 ${show(downloads[k]!)} ≠ 원문 ${show(st.name)}`);
      await quiet();
    }
    // 최근 문서 기록(저장소에 쓴 이름)은 원문 그대로
    let names: string[] = [];
    await until(() => {
      void recentStore()
        .list()
        .then((l) => (names = l.map((r) => r.name)));
      return ALL.every((n) => names.includes(n));
    });
    for (const n of ALL) if (!names.includes(n)) fails.push(`최근 문서 기록에 원문 ${show(n)} 없음 — ${names.map(show).join(', ')}`);
    // 주소: 가둠 글자(날 글자·%E2%81%A6~A9) 0
    if (HAS_ISO.test(location.href) || /%E2%81%A[6-9]/i.test(location.href)) fails.push(`주소에 가둠 글자 — ${show(location.href)}`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('창 제목: 언어를 바꿔(ko → en → ko) 다시 읽어도 가둠 글자가 쌓이지 않고 되돌아오며, 왼쪽 글자 이름은 표시 없음', async () => {
    const fails: string[] = [];
    const st = app.docs.find((d) => d.saveName === NAMES[3]!.name);
    const plain = app.docs.find((d) => d.saveName === LTR);
    if (!st || !plain) fails.push('시험 전제: 연 도면 없음');
    else {
      app.activate(st);
      await quiet();
      const t0 = document.title;
      const head = `${filetext.isolateText(st.saveName)} - `;
      if (!t0.startsWith(head)) fails.push(`창 제목(ko) ${show(t0)} — 이름 가둠 꼴이 아님(450차)`);
      if (!(await switchTo('en'))) fails.push('시험 전제: 영어로 바뀌지 않음');
      const te = document.title;
      if ((te.match(ISO) ?? []).length !== (t0.match(ISO) ?? []).length || !te.startsWith(head)) fails.push(`창 제목(en) ${show(te)} — 가둠 글자 수가 ko ${show(t0)}와 다름`);
      if (!(await switchTo('ko'))) fails.push('시험 전제: 한국어로 돌아오지 않음');
      if (document.title !== t0) fails.push(`창 제목(다시 ko) ${show(document.title)} ≠ 처음 ${show(t0)}`);
      app.activate(plain);
      await quiet();
      if (HAS_ISO.test(document.title)) fails.push(`왼쪽 글자 이름 창 제목에 가둠 글자 — ${show(document.title)}`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('최근 문서 ✕ → 「되돌리기」: 빠진 초점이 되살린 줄로 간다 — 짝 맞춤 글자가 든 이름(③·④)도(같음 비교에 표시가 새지 않음), 왼쪽 글자 이름은 대조', async () => {
    app.activate(null);
    await quiet();
    const fails: string[] = [];
    for (const n of [NAMES[2]!.name, NAMES[3]!.name, LTR]) {
      const del = rowOf(n)?.querySelector<HTMLButtonElement>('.recent-del');
      if (!del) {
        fails.push(`${show(n)}: 최근 문서 줄 없음(시험 전제)`);
        continue;
      }
      del.focus();
      del.click();
      if (!(await until(() => !rowOf(n) && undoBtns().length === 1))) {
        fails.push(`${show(n)}: ✕ 뒤 줄이 남거나 「되돌리기」 알림 없음(시험 전제)`);
        continue;
      }
      const b = undoBtns()[0]!;
      b.focus();
      b.click();
      if (!(await until(() => !!rowOf(n)))) {
        fails.push(`${show(n)}: 되돌린 뒤 줄 없음(시험 전제)`);
        continue;
      }
      await quiet();
      const at = document.activeElement;
      const on = at?.closest('.recent-row')?.querySelector('.recent-name')?.textContent;
      if (!at?.classList.contains('recent-open') || strip(on ?? '') !== strip(n)) fails.push(`${show(n)}: 되돌린 뒤 초점이 되살린 줄이 아님(${at?.tagName ?? '없음'} ${show(on ?? '')})`);
    }
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('화면에서 고른 이름 붙여 넣기(리드 알림 — SKP 343 꼴): 도면층 찾기 칸·명령행 Ctrl+V·명령행 메뉴 붙여넣기가 가장자리 가둠 글자를 떼어 이름 그대로', async () => {
    const fails: string[] = [];
    // 이 시험만 돌려도 서게(-t) 왼쪽 글자 이름 도면이 없으면 연다
    if (!app.docs.some((d) => d.saveName === LTR)) await shell().openFiles([file(LTR)]);
    const st = app.docs.find((d) => d.saveName === LTR);
    if (!st) throw new Error('시험 전제: 연 도면 없음');
    app.activate(st);
    await quiet();
    const base = st.doc.layers.get('0')!;
    // 오른쪽 글자 · 닫지 않은 RLI · 짝 없는 PDI 뒤 덮어쓰기 도면층
    const layers = [`${AR}451`, 'M\u2067n451', 'N\u2069\u202Eo451'];
    for (const n of layers) st.doc.layers.set(tableKey(n), { ...base, name: n });
    app.ui.openPalette('layers');
    await quiet();
    const search = () => document.querySelector<HTMLInputElement>('.palette input.search');
    const find = async (v: string) => {
      const s = search();
      if (!s) return false;
      s.value = v;
      s.dispatchEvent(new Event('input', { bubbles: true }));
      await quiet();
      return true;
    };
    for (const n of layers)
      for (const [how, pasted] of [
        ['기록 줄에서 고름(FSI…PDI)', filetext.isolateText(n)],
        ['도면층 이름 칸에서 고름(짝 맞춤)', filetext.bidiEdges(n)],
      ] as const) {
        if (pasted === n) continue;
        if (!(await find(pasted))) fails.push('시험 전제: 도면층 찾기 칸 없음');
        else if (![...document.querySelectorAll('td.layer-name')].some((td) => strip(td.textContent ?? '') === strip(n))) fails.push(`도면층 찾기 ${how} ${show(pasted)}: ${show(n)} 줄이 걸러짐`);
      }
    await find('');
    const input = app.cmd.input;
    const paste = (text: string) => {
      const ev = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? text : '') } });
      input.dispatchEvent(ev);
      return ev;
    };
    for (const n of layers) {
      const pasted = filetext.isolateText(n);
      input.value = '';
      input.setSelectionRange(0, 0);
      paste(pasted);
      if (input.value !== n) fails.push(`명령행 Ctrl+V ${show(pasted)}: 칸 ${show(input.value)}(기대 ${show(n)})`);
      input.value = '';
      app.cmd.insertText(pasted);
      if (input.value !== n) fails.push(`명령행 메뉴 붙여넣기 ${show(pasted)}: 칸 ${show(input.value)}(기대 ${show(n)})`);
    }
    // 대조: 가장자리 가둠 글자 없는 한 줄은 브라우저 몫(막지 않음 — 383차 그대로)
    input.value = '';
    if (paste(`${AR}451`).defaultPrevented) fails.push('가장자리 글자 없는 한 줄 붙여넣기를 막음');
    input.value = '';
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

const K = filetext as unknown as { kindName?: (s: string) => string };

describe('451차 나) ㉡ 확장자 판정 — 판정에 쓰는 이름에서만 보이지 않는 글자·끝 빈칸을 뺀다', () => {
  it('kindName: 끝·앞·안의 보이지 않는 글자와 끝 빈칸을 빼고, 글자·안 빈칸·오른쪽 글자는 그대로', () => {
    const fails: string[] = [];
    const cases: [string, string][] = [
      ['a.shx\u200B', 'a.shx'],
      ['a.shx ', 'a.shx'],
      ['a.ctb\u00A0', 'a.ctb'],
      ['\uFEFFa.shx', 'a.shx'],
      ['a\u00ADb.lsp', 'ab.lsp'],
      ['\u200B', ''],
      ['a\u200D.dxf', 'a.dxf'],
      ['a.scr\u2060', 'a.scr'],
      ['a.mnl\u200E ', 'a.mnl'],
      ['b.stb\u2069', 'b.stb'],
      [LTR, LTR],
      ['도면 정리.dwg', '도면 정리.dwg'],
      [`${AR}.dxf`, `${AR}.dxf`],
    ];
    if (typeof K.kindName !== 'function') fails.push('filetext.ts에 kindName이 없음');
    else for (const [s, want] of cases) if (K.kindName(s) !== want) fails.push(`kindName(${show(s)}) = ${show(K.kindName(s))}(기대 ${show(want)})`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('실제 앱 파일 열기: 끝에 U+200B·빈칸이 붙은 SHX 글꼴·펜 표·AutoLISP는 제 갈래로(도면으로 엔진에 넘기지 않음), DXF는 내용으로 열리고 이름은 원문 그대로', async () => {
    const fails: string[] = [];
    const docs = app.docs.length;
    const from = histLines().length;
    const routed: [string, Uint8Array][] = [
      ['font451.shx\u200B', new Uint8Array(8).fill(120)],
      ['pens451.ctb ', new Uint8Array(8).fill(120)],
      ['tool451.lsp\u200B', new TextEncoder().encode('(setq r451 1)')],
    ];
    for (const [n, b] of routed) await shell().openFiles([file(n, b)]);
    await quiet();
    const lines = histLines()
      .slice(from)
      .map((d) => ({ err: d.classList.contains('err'), t: d.textContent ?? '' }));
    if (app.docs.length !== docs) fails.push(`도면이 ${app.docs.length - docs}개 늘어남 — 글꼴·펜 표·LISP를 도면으로 엶`);
    for (const [n] of routed) {
      const bad = lines.find((l) => l.err && strip(l.t).startsWith(strip(n)));
      if (bad) fails.push(`${show(n)}: 도면으로 열다 실패한 줄 — ${show(bad.t)}`);
    }
    if (!lines.some((l) => l.t === 'SHX 글꼴로 읽을 수 있는 파일이 없습니다.')) fails.push('font451.shx<U+200B>: SHX 글꼴 갈래의 줄이 없음');
    if (!lines.some((l) => l.t === '플롯 스타일 표 파일을 읽지 못했습니다.')) fails.push('pens451.ctb<빈칸>: 펜 표 갈래의 줄이 없음');
    // 대조: DWG·DXF는 내용으로 판정 — 보이지 않는 글자가 끝·앞·안에 있거나 그것뿐인 이름도 열리고, 문서 이름은 원문 그대로(고치기 전부터)
    const dxf = ['c451.dxf\u200B', 'c451.dxf ', '\uFEFFe451.dxf', 'f\u00AD451.dxf', '\u200B', 'g451.dxf', 'g\u200D451.dxf'];
    for (const n of dxf) await shell().openFiles([file(n)]);
    await quiet();
    for (const n of dxf) if (!app.docs.some((d) => d.name === n && d.saveName === n)) fails.push(`DXF ${show(n)}: 열리지 않았거나 문서 이름이 원문이 아님`);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('451차 다) 값 자리 줄에 표시 함수가 없다(src 소스 훑기)', () => {
  it('내려받기 이름·저장 창 이름·클립보드·주소·최근 문서 넣기 줄에 ft·isolateText·rawMark·errText·bidiEdges·docTitle 0', () => {
    const ROOT = process.cwd();
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
      });
    const SINK = /(?:^|[^\w.])download\(|\.download\(|suggestedName|\.writeText\(|replaceState\(|recent\.add\(/;
    const MARK = /(?:^|[^\w.])(?:ft|isolateText|rawMark|errText|bidiEdges|docTitle)\(/;
    const sinks: string[] = [];
    const fails: string[] = [];
    for (const f of [...walk(join(ROOT, 'src/app')), join(ROOT, 'src/editor.ts')])
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((l, i) => {
          if (/^\s*(?:\/\/|\*|\/\*)/.test(l) || !SINK.test(l)) return;
          const at = `${relative(ROOT, f)}:${i + 1}`;
          sinks.push(at);
          if (MARK.test(l)) fails.push(`${at}: ${l.trim().slice(0, 160)}`);
        });
    expect(sinks.length, `값 자리 줄 ${sinks.length}(훑기가 비지 않게)`).toBeGreaterThan(25);
    expect(fails, `표시 함수가 든 값 자리 줄 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
