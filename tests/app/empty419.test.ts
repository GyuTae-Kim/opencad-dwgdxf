// @vitest-environment jsdom
/**
 * 419차: 빈 상태 견딤 감사(NC 297·SKP 311차와 같은 주제). 표는 docs/CHANGELOG.md 419차 절.
 * 사용자는 휴대폰에서 앱을 처음 열거나(도면 없음), 객체가 없는 도면(머리만 있는 DXF·빈 모형 공간·배치만·숨긴·얼린 도면층만·블록 정의만),
 * 0바이트 파일을 열거나, 찾기·도면층 거르기에서 아무것도 못 찾는 일을 흔히 겪는다.
 * 가) 빈 상태마다 보이는 글(글 마디·이름·제목·자리 글·칸 값)에 뜻 없는 값(NaN·undefined·null·Infinity·-0·0 / 0·[object Object])이 없고,
 *     빈 목록·표는 무엇이 없는지 알린다(빈 표 머리만 남지 않는다 — 419차가 고침: 치수 탭 「재지정 값 불일치」 0).
 * 나) 내용이 있어야 하는 일(ZOOM 범위·전체·고르기 모두·LIST·AREA·DIST·DBLIST·STATUS·PNG·SVG 내보내기·도면층 켜기·동결 해제·찾기)이
 *     도면 없이·빈 도면에서 예외·처리 안 된 거절 없이 알리거나 막히고(끔), 보기 값은 유한하다(빈 도면 ZOOM 범위는 기본 보기 — 379차).
 *     도면층 탭 거르기가 0줄이면 「모두 켜기」·「동결 해제」를 끈다(419차가 고침 — 전에는 눌러도 조용히 아무 일도 안 했다).
 * 다) 0바이트는 「빈 파일」 안내(오류 길 — 열 수 없음), 머리만·EOF만 DXF는 빈 도면으로 열리고 여는 중 상자가 남지 않는다.
 *     휴대폰 보기 모드는 명령행이 숨어 객체가 없는 도면을 열면 빈 화면만 남았다 — 보기 카드(알림 칸 안)가 DBLIST와 같은 글로 알린다(419차가 고침).
 * 라) 빈 상태 안내 글은 네 사전(영·일·중·독)에 통째 열쇠로 있어 다섯 언어에서 한국어가 남지 않는다.
 * 마) 빈 → 내용 있음(다른 도면 열기·찾기 글 고침·거르기 글 지움·선 그리기)으로 돌아오면 안내가 바로 사라지고 보통 화면이다.
 * 바) 고친 길은 내용 있는 보통 화면(보기 카드·도면층 단추·치수 표)과 도면 내용을 바꾸지 않는다.
 * 진짜 시작 길(src/editor.ts startEditor)·진짜 CadView·진짜 장면(contextlost408 꼴 — 가짜 gl·가짜 2D 위), 엔진은 DXF 읽기와 장면 짓기를 메인에서.
 * 시험마다 어긴 것을 모두 모아 한 번에 낸다. 파일 끝에 가짜를 원래 서술자로 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import type { DocState } from '../../src/app/docstate';
import { download } from '../../src/app/export';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/engine', async (orig) => {
  const mod = await orig<typeof import('../../src/app/engine')>();
  const { readDxf } = await import('../../src/io/dxf/reader');
  const { CadReadError } = await import('../../src/core/errors');
  const { MODEL_SPACE } = await import('../../src/core/model');
  const { buildSpace } = await import('../../src/render/build');
  const { TextEngine } = await import('../../src/text/layout');
  const text = new TextEngine(null);
  type Doc = Parameters<typeof buildSpace>[0];
  const docs = new Map<number, Doc>();
  const scene = (doc: Doc, space: string) => {
    const s = buildSpace(doc, space, { text });
    return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex.entries()], warnings: s.warnings, ms: 0, annotative: s.annotative ?? 0 };
  };
  let docId = 0;
  const take = (doc: Doc) => {
    const id = ++docId;
    docs.set(id, doc);
    return { docId: id, doc, readMs: 0, model: scene(doc, MODEL_SPACE) };
  };
  // 워커 대신: DXF를 읽고 장면을 메인에서 짓는다(contextlost408 꼴). 읽기 오류는 워커처럼 코드가 붙은 엔진 오류로(0바이트 — file.empty)
  class SceneEngine {
    edits: unknown[] = [];
    edit(id: number, ops: unknown[]): void {
      this.edits.push({ id, ops });
    }
    hide(): void {}
    closeDoc(): void {}
    images(): void {}
    shx(): void {}
    replace(): void {}
    async open(_name: string, data: ArrayBuffer) {
      let doc: Doc;
      try {
        doc = readDxf(new Uint8Array(data));
      } catch (e) {
        if (e instanceof CadReadError) throw new mod.EngineError(e.code, e.message);
        throw e;
      }
      return take(doc);
    }
    async adopt(_name: string, doc: Doc) {
      return take(doc);
    }
    async build(id: number, space: string) {
      return scene(docs.get(id)!, space);
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
  }
  return { ...mod, EngineClient: SceneEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 gl·2D(contextlost408 꼴 — 잃음 없음)
// ---------------------------------------------------------------------------

function fakeGl(cv: HTMLCanvasElement): unknown {
  const fixed: Record<string, (...a: unknown[]) => unknown> = {
    isContextLost: () => false,
    getShaderParameter: () => true,
    getProgramParameter: (_p, name) => (name === 'ACTIVE_UNIFORMS' ? 0 : true),
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getActiveUniform: () => null,
    getUniformLocation: () => ({ kind: 'uniform' }),
    getError: () => 0,
    getExtension: () => null,
    getParameter: () => 4096,
  };
  return new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'canvas') return cv;
        if (typeof k === 'symbol' || k === 'then') return undefined;
        if (/^[A-Z0-9_]+$/.test(k)) return k;
        if (k in fixed) return fixed[k];
        if (k.startsWith('create')) return () => ({ kind: k.slice(6) });
        return () => undefined;
      },
    },
  );
}
const noop: unknown = new Proxy(function () {}, { get: (_t, k) => (k === 'then' || typeof k === 'symbol' ? undefined : noop), apply: () => noop });
function fake2d(cv: HTMLCanvasElement): unknown {
  const props: Record<string, unknown> = {};
  return new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'canvas') return cv;
        if (typeof k === 'symbol' || k === 'then') return undefined;
        if (k in props) return props[k];
        if (k === 'measureText') return (s: unknown) => ({ width: 7 * String(s).length, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 });
        if (k === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(1, w * h) * 4) });
        if (k === 'getLineDash') return () => [];
        if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
        return () => noop;
      },
      set: (_t, k, v) => {
        props[String(k)] = v;
        return true;
      },
    },
  );
}

// ---------------------------------------------------------------------------
// 합성 DXF(메모리에서 작게)
// ---------------------------------------------------------------------------

const bytes = (rows: (string | number)[]): ArrayBuffer => {
  const u = new TextEncoder().encode(`${rows.join('\n')}\n`);
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
};
const HEADER = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC'];
const EOF = ['0', 'EOF'];
const line = (layer: string, x2: number, y2: number, paper = false) => ['0', 'LINE', '8', layer, ...(paper ? ['67', '1'] : []), '10', 0, '20', 0, '30', 0, '11', x2, '21', y2, '31', 0];
const entities = (...rows: (string | number)[]) => ['0', 'SECTION', '2', 'ENTITIES', ...rows, '0', 'ENDSEC'];
const LAYERS = ['0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '2', '0', 'LAYER', '2', 'HID', '70', '0', '62', '-7', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'FRZ', '70', '1', '62', '7', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC'];
const BLOCK = ['0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '8', '0', '2', 'B1', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'B1', ...line('0', 10, 10), '0', 'ENDBLK', '8', '0', '0', 'ENDSEC'];

/** 객체가 없는 도면 꼴: 이름 → [바이트, 모든 공간이 비었는가(DBLIST 「객체 0개」)] */
const EMPTY_KINDS: [string, ArrayBuffer, boolean][] = [
  ['머리만 있는 DXF', bytes([...HEADER, ...EOF]), true],
  ['빈 ENTITIES 절', bytes([...HEADER, ...entities(), ...EOF]), true],
  ['블록 정의만(삽입 0)', bytes([...HEADER, ...BLOCK, ...entities(), ...EOF]), true],
  ['배치에만 객체(빈 모형 공간)', bytes([...HEADER, ...entities(...line('0', 50, 30, true)), ...EOF]), false],
  ['끈·얼린 도면층에만 객체', bytes([...HEADER, ...LAYERS, ...entities(...line('HID', 100, 50), ...line('FRZ', 50, 100)), ...EOF]), false],
];
const SAMPLE = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

/** 빈 상태 안내 글(있는 원문 — 라: 네 사전에 통째 열쇠) */
const EMPTY_TEXTS = [
  '아직 연 문서가 없습니다.',
  '열린 도면이 없습니다.',
  '열린 도면이 없습니다. 먼저 파일을 여십시오.',
  '선택한 객체가 없습니다. 도면에서 객체를 클릭하십시오.',
  '이 공간에는 치수가 없습니다.',
  '찾은 문자가 없습니다.',
  '조건에 맞는 객체가 없습니다.',
  '선택된 객체가 없습니다.',
  '이 도면에는 블록이 없습니다.',
  '객체 0개 — 도면이 비어 있습니다.',
  '빈 파일입니다.',
  '내려받기나 복사가 끝까지 되었는지 확인한 뒤 다시 여십시오.',
];

// ---------------------------------------------------------------------------
// 보이는 글·뜻 없는 값
// ---------------------------------------------------------------------------

const NONSENSE: [RegExp, string][] = [
  [/(?<![A-Za-z])NaN(?![A-Za-z])/, 'NaN'],
  [/(?<![A-Za-z])undefined(?![A-Za-z])/, 'undefined'],
  [/(?<![A-Za-z])null(?![A-Za-z])/, 'null'],
  [/(?<![A-Za-z])Infinity(?![A-Za-z])/, 'Infinity'],
  [/(?<![\w.])[-−]0(?:\.0+)?(?![\w.'"])/, '-0'],
  [/(?<![\d.])0 \/ 0(?![\d.])/, '0 / 0'],
  [/\[object \w+\]/, '[object …]'],
];

/** 보이는 글: 숨긴(hidden·display:none) 가지 밖의 글 마디와 이름·제목·자리 글·칸 값 */
function shown(root: Element = document.body): string[] {
  const out: string[] = [];
  const walk = (el: Element) => {
    if (el.hasAttribute('hidden') || (el as HTMLElement).style?.display === 'none' || /^(SCRIPT|STYLE|TEMPLATE)$/.test(el.tagName)) return;
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) {
      const v = el.getAttribute(a);
      if (v) out.push(v);
    }
    if ((el instanceof HTMLInputElement && !/^(checkbox|radio|file|hidden)$/.test(el.type)) || el instanceof HTMLTextAreaElement) if (el.value) out.push(el.value);
    for (const n of el.childNodes) {
      if (n.nodeType === 3) {
        const t = (n.textContent ?? '').trim();
        if (t) out.push(t);
      } else if (n.nodeType === 1) walk(n as Element);
    }
  };
  walk(root);
  return out;
}
function nonsense(where: string, texts: string[]): string[] {
  const out: string[] = [];
  for (const t of texts) for (const [re, name] of NONSENSE) if (re.test(t)) out.push(`${where}: 「${t.slice(0, 120)}」에 ${name}`);
  return out;
}

// ---------------------------------------------------------------------------
// 세우기·거두기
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

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

type Printed = { text: string; cls?: string };
const printed: Printed[] = [];
const prompts = new Set<string>();
/** 입력 되풀이 줄(물음 글 뒤에 친 글을 이은 줄 — 명령이 낸 결과·안내가 아니다) */
const echo = (l: Printed) => [...prompts].some((p) => l.text.startsWith(p));

let app: App;
type Mobile = { apply(view: boolean): void };
const shell = () => app.ui as unknown as { mobile: Mobile };
const el = (sel: string) => document.querySelector<HTMLElement>(sel);

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/psltscale')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', function (this: HTMLCanvasElement, kind: string) {
    return kind === 'webgl2' ? fakeGl(this) : kind === '2d' ? fake2d(this) : null;
  });
  patch(HTMLCanvasElement.prototype, 'toBlob', function (this: HTMLCanvasElement, cb: BlobCallback, type?: string) {
    cb(new Blob(['x'], { type: type ?? 'image/png' }));
  });
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (q: string) => ({ media: q, matches: false, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(Element.prototype, 'scrollIntoView', () => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  patch(app.view.el, 'getBoundingClientRect', () => ({ left: 0, top: 0, x: 0, y: 0, width: 800, height: 600, right: 800, bottom: 600, toJSON: () => ({}) }));
  app.view.resize();
  // 명령행 출력을 모은다(도면 글 표시 U+2068·U+2069는 빼고 — 보이는 글과 같게)
  const print = app.cmd.print.bind(app.cmd);
  patch(app.cmd, 'print', (text: string, cls?: 'err' | 'res', m?: unknown) => {
    printed.push({ text: text.replace(/[\u2068\u2069]/g, ''), cls });
    return print(text, cls, m as never);
  });
  // 물음 글도 모아 입력 되풀이 줄(「물음: 입력」)을 가려낸다(조용히 끝난 명령을 셀 때)
  const marks = new RegExp(`[${String.fromCharCode(0x2068, 0x2069)}]`, 'g');
  const setPrompt = app.cmd.setPrompt.bind(app.cmd);
  patch(app.cmd, 'setPrompt', (text: string) => {
    const t = text.replace(marks, '').trim();
    if (t) prompts.add(t);
    return setPrompt(text);
  });
});

afterAll(async () => {
  if (app) {
    shell().mobile.apply(false);
    app.cancel(true);
    for (const st of [...app.docs]) await app.close(st, true);
  }
  await quiet();
  frames.clear();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  expect(unhandled).toEqual([]);
});

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

/** 끝나지 않는 일은 마감으로 끊는다(어긴 것으로 센다) */
function within<T>(p: Promise<T>, ms: number): Promise<T | 'timeout'> {
  return Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms))]);
}

/** 명령을 부르고 입력을 차례로 넣는다. 끝나지 않았으면 취소. 그동안 찍힌 줄·예외를 돌려준다 */
async function cmd(name: string, inputs: string[] = []): Promise<{ lines: Printed[]; err: unknown; hung: boolean }> {
  const from = printed.length;
  let err: unknown = null;
  const p = app.run(name).catch((e: unknown) => void (err = e));
  await quiet();
  for (const t of inputs) {
    if (!app.busyCommand) break;
    app.submitInput(t);
    await quiet();
  }
  if (app.busyCommand) {
    app.cancel(true);
    await quiet();
  }
  const hung = (await within(p, 3000)) === 'timeout';
  return { lines: printed.slice(from).filter((l) => !/^명령: /.test(l.text) && !echo(l)), err, hung };
}

/** 여는 중 상자·남은 명령·보기 값·보이는 글의 뜻 없는 값 */
function frameBad(where: string): string[] {
  const out: string[] = [];
  const busy = el('.busy');
  if (busy && !busy.hidden) out.push(`${where}: 여는 중 상자가 남음(「${busy.textContent}」)`);
  if (app.busyCommand) out.push(`${where}: 명령 ${app.busyCommand}이(가) 진행 중으로 남음`);
  if (app.active) {
    const c = app.view.camera();
    if (!([c.cx, c.cy, c.scale].every(Number.isFinite) && c.scale > 0)) out.push(`${where}: 보기 값 ${JSON.stringify(c)}`);
  }
  out.push(...nonsense(where, shown()));
  return out;
}

async function open(name: string, data: ArrayBuffer): Promise<DocState | null> {
  const st = await app.openFile(name, data.slice(0));
  await quiet();
  return st;
}

/** 팔레트 탭을 열고 몸 글을 돌려준다 */
async function paletteText(tab: string): Promise<string> {
  app.ui.openPalette(tab);
  await quiet();
  return el('.palette-body')?.textContent ?? '';
}
async function closePalette(): Promise<void> {
  el('.palette .palette-head .icon-btn')?.click();
  await quiet();
}

/** 도면층 탭 찾기 칸에 글을 넣는다 */
async function layerSearch(q: string): Promise<void> {
  const s = el('.palette-body input.search') as HTMLInputElement | null;
  if (!s) return;
  s.value = q;
  s.dispatchEvent(new Event('input'));
  await quiet();
}
/** 도면층 탭 「모두 켜기」·「동결 해제」 단추 */
const bulkButtons = () => [...document.querySelectorAll<HTMLButtonElement>('.palette-body .layer-bar button.btn')];
/** 표 몸에 줄이 없는 표(빈 표 머리만) */
const headerOnly = (root: Element | null) => [...(root?.querySelectorAll('table') ?? [])].filter((t) => t.querySelector('thead') && !t.querySelector('tbody tr'));

const said = (r: { lines: Printed[] }) => (r.lines.length ? null : '명령행에 아무 글도 없음(조용히 끝남)');
const camOk = () => {
  const c = app.view.camera();
  return [c.cx, c.cy, c.scale].every(Number.isFinite) && c.scale > 0 ? null : `보기 값 ${JSON.stringify(c)}`;
};

/** 내용이 있어야 하는 일 — 이름, 입력, 판정(어김이면 까닭) */
const PROBES: [string, string[], (r: { lines: Printed[] }) => string | null][] = [
  ['ZOOM', ['E'], camOk],
  ['ZOOM', ['A'], camOk],
  ['ZOOMEXTENTS', [], camOk],
  ['SELECTALL', [], (r) => (r.lines.some((l) => /^\d+개를 선택했습니다/.test(l.text)) ? null : '「…개를 선택했습니다」 없음')],
  ['LAYON', [], said],
  ['LAYTHW', [], said],
  ['LIST', [''], (r) => said(r) ?? (r.lines.some((l) => l.text === '선택된 객체가 없습니다.') ? null : `고른 것 0 안내 없음 ${JSON.stringify(r.lines)}`)],
  ['AREA', ['O', ''], (r) => said(r) ?? (r.lines.some((l) => l.text === '선택된 객체가 없습니다.') ? null : `고른 것 0 안내 없음 ${JSON.stringify(r.lines)}`)],
  ['DIST', ['0,0', '3,4'], (r) => (r.lines.some((l) => /거리/.test(l.text)) ? null : 'DIST 결과 줄 없음')],
  ['DBLIST', [], said],
  ['STATUS', [], said],
  ['PNGOUT', [], (r) => (r.lines.length || vi.mocked(download).mock.calls.length ? null : '저장도 알림도 없음')],
  ['SVGOUT', [], (r) => (r.lines.length || vi.mocked(download).mock.calls.length ? null : '저장도 알림도 없음')],
];

// ---------------------------------------------------------------------------
// 시험
// ---------------------------------------------------------------------------

describe('419차 빈 상태', () => {
  it('가·나·라) 도면 없음: 시작 화면·최근 문서·팔레트 탭·보기 단추가 무엇이 없는지 알리고, 도면이 있어야 하는 명령은 안내 줄로 막히며 예외·뜻 없는 값 0', async () => {
    const bad: string[] = [];
    const start = el('.start');
    if (!start || start.hidden) bad.push('도면 없음: 시작 화면이 숨음');
    await vi.waitFor(() => expect(el('.recent')?.textContent ?? '').toContain('아직 연 문서가 없습니다.'), { timeout: 3000 }).catch(() => bad.push(`최근 문서 빈 목록 글 없음(「${el('.recent')?.textContent ?? ''}」)`));
    bad.push(...frameBad('도면 없음 첫 화면'));
    // 보기 단추는 도면이 없으면 끈다(mobileview render)
    const vb = [...document.querySelectorAll<HTMLButtonElement>('.viewbar button')];
    if (!vb.length || vb.some((b) => !b.disabled)) bad.push(`도면 없음: 보기 단추 ${vb.length}개 가운데 켜진 것 ${vb.filter((b) => !b.disabled).length}`);
    for (const tab of ['props', 'layers', 'dims', 'find']) {
      const t = await paletteText(tab);
      if (!t.includes('열린 도면이 없습니다.')) bad.push(`도면 없음: 팔레트 ${tab} 탭 글 「${t.slice(0, 80)}」(빈 안내 없음)`);
      bad.push(...frameBad(`도면 없음 팔레트 ${tab}`));
    }
    await closePalette();
    for (const [name, inputs] of PROBES) {
      const r = await cmd(name, inputs);
      if (r.err) bad.push(`도면 없음 ${name}: 예외 ${String(r.err)}`);
      if (r.hung) bad.push(`도면 없음 ${name}: 끝나지 않음`);
      if (!r.lines.some((l) => l.text === '열린 도면이 없습니다. 먼저 파일을 여십시오.')) bad.push(`도면 없음 ${name}: 안내 줄 없음 ${JSON.stringify(r.lines)}`);
      bad.push(...nonsense(`도면 없음 ${name} 명령행`, r.lines.map((l) => l.text)));
    }
    bad.push(...frameBad('도면 없음 명령 뒤'));
    expect(bad).toEqual([]);
  });

  it('다) 0바이트: 「빈 파일」 안내(시작 화면 상자·명령행, 도면을 보는 중이면 알림)와 할 일, 여는 중 상자·앞 도면 그대로', async () => {
    const bad: string[] = [];
    const st = await open('empty0.dxf', new ArrayBuffer(0));
    if (st) bad.push('0바이트: 도면이 열림');
    const box = el('.start-error');
    if (!box || box.hidden || !box.textContent?.includes('빈 파일입니다.') || !box.textContent.includes('내려받기나 복사가 끝까지')) bad.push(`0바이트: 시작 화면 안내 상자 「${box?.textContent ?? ''}」`);
    if (el('.start')?.hidden) bad.push('0바이트: 시작 화면이 숨음(빈 화면)');
    if (!printed.some((l) => l.cls === 'err' && /empty0\.dxf — 빈 파일입니다\./.test(l.text))) bad.push('0바이트: 명령행 줄 없음');
    bad.push(...frameBad('0바이트(도면 없음)'));
    // 절이 하나도 없는 DXF(「0 / EOF」만): 엔진 읽기가 구조 오류로 거절한다(엔진 워커 안 — 셈 밖, 보고 둠). 앱은 까닭·할 일을 알리고 여는 중 상자를 남기지 않는다
    const eof = await open('eof-only.dxf', bytes(EOF));
    if (eof) bad.push('EOF만: 도면이 열림(엔진 판정이 바뀌면 빈 도면 꼴 표로 옮긴다)');
    if (!printed.some((l) => l.cls === 'err' && /^eof-only\.dxf — /.test(l.text))) bad.push('EOF만: 명령행 오류 줄 없음');
    if (!el('.start-error')?.textContent?.includes('eof-only.dxf')) bad.push('EOF만: 시작 화면 안내 상자 없음');
    bad.push(...frameBad('EOF만'));
    // 도면을 보는 중에 0바이트: 앞 도면이 그대로 활성, 알림에 같은 글
    const a = await open('sample-a.dxf', SAMPLE);
    if (!a) bad.push('견본 도면을 열지 못함(시험 전제)');
    const st2 = await open('empty0b.dxf', new ArrayBuffer(0));
    if (st2 || app.active !== a) bad.push('0바이트(도면 보는 중): 활성 도면이 바뀜');
    const toasts = [...document.querySelectorAll('.toast-wrap .toast')].map((t) => t.textContent ?? '');
    if (!toasts.some((t) => t.includes('empty0b.dxf') && t.includes('빈 파일입니다.'))) bad.push(`0바이트(도면 보는 중): 알림 없음 ${JSON.stringify(toasts)}`);
    bad.push(...frameBad('0바이트(도면 보는 중)'));
    expect(bad).toEqual([]);
  });

  it('가·나·다) 객체가 없는 도면 꼴마다: 열림·여는 중 상자 없음·보기 값 유한, 팔레트·명령이 무엇이 없는지 알리고 예외·뜻 없는 값 0', async () => {
    const bad: string[] = [];
    for (const [kind, data, allEmpty] of EMPTY_KINDS) {
      const from = printed.length;
      const st = await open(`${kind}.dxf`, data);
      if (!st) {
        bad.push(`${kind}: 열리지 않음 ${JSON.stringify(printed.slice(from))}`);
        continue;
      }
      if (app.active !== st) bad.push(`${kind}: 연 도면이 활성이 아님(앞 도면 화면이 남음)`);
      if (!el('.start')?.hidden) bad.push(`${kind}: 시작 화면이 남음`);
      const summary = printed.slice(from).find((l) => /객체 \d+개/.test(l.text));
      if (!summary) bad.push(`${kind}: 여는 줄(객체 수) 없음`);
      else if (allEmpty && !/객체 0개/.test(summary.text) && !/블록/.test(kind)) bad.push(`${kind}: 여는 줄 「${summary.text}」`);
      bad.push(...frameBad(`${kind} 연 뒤`));
      // 팔레트 탭
      const props = await paletteText('props');
      if (!props.includes('선택한 객체가 없습니다.')) bad.push(`${kind}: 특성 탭 「${props.slice(0, 80)}」`);
      const layers = await paletteText('layers');
      if (!/도면층 중 \d+개 표시/.test(layers)) bad.push(`${kind}: 도면층 탭 꼬리 줄 없음`);
      const dims = await paletteText('dims');
      if (!dims.includes('이 공간에는 치수가 없습니다.')) bad.push(`${kind}: 치수 탭 「${dims.slice(0, 80)}」`);
      bad.push(...frameBad(`${kind} 팔레트`));
      await closePalette();
      // 블록 팔레트: 블록이 없으면 무엇이 없는지 알린다(blkcmds-palette 빈 안내)
      await cmd('BLOCKSPALETTE');
      const bp = el('.bp-empty')?.textContent ?? '';
      if (!/블록/.test(kind) && !bp) bad.push(`${kind}: 블록 팔레트 빈 안내 없음`);
      bad.push(...frameBad(`${kind} 블록 팔레트`));
      await cmd('BLOCKSPALETTECLOSE');
      for (const [name, inputs, judge] of PROBES) {
        const r = await cmd(name, inputs);
        if (r.err) bad.push(`${kind} ${name}: 예외 ${String(r.err)}`);
        if (r.hung) bad.push(`${kind} ${name}: 끝나지 않음`);
        // 682차: 끈 도면층 객체는 SELECTALL이 고른다(객체 선택 「ALL」과 같은 도면층 규칙 — AutoCAD SELECT 「All … except those objects on
        // frozen or on locked layers」). 그래서 「끈·얼린 도면층에만 객체」 꼴의 LIST는 앞 SELECTALL이 고른 끈 도면층(HID) 선을 나열하고
        // 얼린(FRZ) 선은 없다(전에는 SELECTALL이 끈 도면층 객체도 빼 고른 것 0 안내였다)
        const offPick = name === 'LIST' && kind === '끈·얼린 도면층에만 객체';
        const why = offPick
          ? r.lines.some((l) => /도면층: "HID"/.test(l.text)) && !r.lines.some((l) => /도면층: "FRZ"/.test(l.text))
            ? null
            : `SELECTALL이 고른 끈 도면층 선 나열 없음 ${JSON.stringify(r.lines)}`
          : judge(r);
        if (why) bad.push(`${kind} ${name}: ${why}`);
        bad.push(...nonsense(`${kind} ${name} 명령행`, r.lines.map((l) => l.text)));
        if (name === 'DBLIST' && allEmpty && !r.lines.some((l) => l.text === '객체 0개 — 도면이 비어 있습니다.')) bad.push(`${kind} DBLIST: 빈 도면 글 없음 ${JSON.stringify(r.lines)}`);
      }
      bad.push(...frameBad(`${kind} 명령 뒤`));
      await app.close(st, true);
      await quiet();
    }
    expect(bad).toEqual([]);
  });

  it('가·나·마·바) 찾기 0·도면층 거르기 0·치수 거르기 0: 무엇이 없는지 알리고 끈 단추, 글을 고치면 바로 보통 목록', async () => {
    const bad: string[] = [];
    const st = app.active ?? (await open('sample-f.dxf', SAMPLE));
    if (!st) throw new Error('견본 도면(시험 전제)');
    // 찾기 0
    await paletteText('find');
    const q = el('.palette-body input[data-field="find-query"]') as HTMLInputElement | null;
    const findBtn = () => [...document.querySelectorAll<HTMLButtonElement>('.palette-body .find-panel button.btn')].find((b) => b.textContent === '찾기');
    if (!q) bad.push('찾기 칸 없음(시험 전제)');
    else {
      if (!findBtn()?.disabled) bad.push('찾기: 빈 찾을 문자에 「찾기」가 켜짐');
      q.value = 'zzz-없는-글419';
      q.dispatchEvent(new Event('input'));
      q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await quiet();
      const t = el('.palette-body')?.textContent ?? '';
      if (!t.includes('찾은 문자가 없습니다.')) bad.push(`찾기 0: 안내 없음 「${t.slice(-80)}」`);
      bad.push(...frameBad('찾기 0'));
      // 마) 찾을 문자를 고치면 결과 표
      q.value = 'A';
      q.dispatchEvent(new Event('input'));
      q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await quiet();
      const t2 = el('.palette-body')?.textContent ?? '';
      if (t2.includes('찾은 문자가 없습니다.') || !/개를 찾았습니다/.test(t2)) bad.push(`찾기 고침: 결과로 돌아오지 않음 「${t2.slice(-80)}」`);
    }
    // 도면층 거르기 0
    await paletteText('layers');
    await layerSearch('ZZZ-없는-도면층419');
    const body = el('.palette-body');
    const rows = body?.querySelectorAll('.layer-table tbody tr').length ?? -1;
    if (rows !== 0) bad.push(`도면층 거르기: 줄 ${rows}(시험 전제 0)`);
    if (!/도면층 중 0개 표시/.test(body?.textContent ?? '')) bad.push('도면층 거르기 0: 「…개 도면층 중 0개 표시」 없음');
    const on = bulkButtons().filter((b) => !b.disabled);
    if (on.length) bad.push(`도면층 거르기 0: 거른 도면층에 거는 단추가 켜짐(누르면 조용히 아무 일도 안 함) — ${on.map((b) => b.textContent).join('·')}`);
    bad.push(...frameBad('도면층 거르기 0'));
    // 마·바) 거르기 글을 지우면 줄과 켜진 단추로
    await layerSearch('');
    const rows2 = el('.palette-body')?.querySelectorAll('.layer-table tbody tr').length ?? 0;
    if (rows2 < 1) bad.push('도면층 거르기 지움: 줄이 돌아오지 않음');
    if (bulkButtons().length !== 2 || bulkButtons().some((b) => b.disabled)) bad.push(`도면층 거르기 지움: 단추 ${bulkButtons().map((b) => `${b.textContent}${b.disabled ? '(꺼짐)' : ''}`).join('·')}`);
    // 치수 탭 「재지정 값 불일치」 거르기
    await paletteText('dims');
    const sel = el('.palette-body select') as HTMLSelectElement | null;
    const all = el('.palette-body table tbody')?.querySelectorAll('tr').length ?? 0;
    if (!sel || !all) bad.push(`치수 탭: 거르기·줄 없음(시험 전제 — 견본 치수 ${all})`);
    else {
      sel.value = 'mismatch';
      sel.dispatchEvent(new Event('change'));
      await quiet();
      const b2 = el('.palette-body');
      const n = b2?.querySelectorAll('table tbody tr').length ?? 0;
      if (n === 0) {
        if (headerOnly(b2).length) bad.push('치수 거르기 0: 빈 표 머리만 남음(무엇이 없는지 안내 없음)');
        if (!(b2?.textContent ?? '').includes('조건에 맞는 객체가 없습니다.')) bad.push('치수 거르기 0: 안내 글 없음');
      }
      bad.push(...frameBad('치수 거르기'));
      // 마·바) 모두로 돌리면 보통 표
      const sel2 = el('.palette-body select') as HTMLSelectElement;
      sel2.value = 'all';
      sel2.dispatchEvent(new Event('change'));
      await quiet();
      const n2 = el('.palette-body table tbody')?.querySelectorAll('tr').length ?? 0;
      if (n2 !== all) bad.push(`치수 거르기 모두로: 줄 ${n2}(전 ${all})`);
      if ((el('.palette-body')?.textContent ?? '').includes('조건에 맞는 객체가 없습니다.')) bad.push('치수 거르기 모두로: 안내가 남음');
    }
    await closePalette();
    expect(bad).toEqual([]);
  });

  it('다·라·마·바) 휴대폰 보기 모드: 객체가 없는 도면을 열면 보기 카드(알림 칸 안)가 비어 있음을 알리고, 내용 있는 도면·선을 그리면 바로 사라진다', async () => {
    const bad: string[] = [];
    const card = () => el('.mview-card');
    const cardText = () => (card() && !card()!.hidden ? (card()!.textContent ?? '') : '');
    const EMPTY_NOTE = '객체 0개 — 도면이 비어 있습니다.';
    shell().mobile.apply(true);
    await quiet();
    const opened: DocState[] = [];
    for (const [kind, data, allEmpty] of EMPTY_KINDS) {
      const st = await open(`보기-${kind}.dxf`, data);
      if (!st) continue;
      opened.push(st);
      const has = cardText().includes(EMPTY_NOTE);
      if (allEmpty && !has) bad.push(`보기 모드 ${kind}: 빈 화면만 — 비어 있음 안내 없음(카드 「${cardText()}」)`);
      if (!allEmpty && has) bad.push(`보기 모드 ${kind}: 객체가 있는데 「비어 있음」 안내`);
      if (allEmpty && has && !card()!.closest('[role="status"]')) bad.push(`보기 모드 ${kind}: 안내가 알림 칸 밖(화면 낭독기가 읽지 않음)`);
      bad.push(...frameBad(`보기 모드 ${kind}`));
    }
    // 마·바) 내용 있는 도면을 열면 바로 사라지고, 보통 도면의 카드는 전과 같다(이 시험 환경은 SHX 글꼴이 없어 「찾지 못한 참조 파일」 안내 — 고치기 전과 같은 글)
    const s = await open('보기-견본.dxf', SAMPLE);
    if (!s) bad.push('견본(시험 전제)');
    if (cardText().includes(EMPTY_NOTE)) bad.push('보기 모드 견본: 「비어 있음」 안내가 남음');
    if (!cardText().startsWith('찾지 못한 참조 파일')) bad.push(`보기 모드 견본: 카드 「${cardText()}」(보통 화면이 바뀜)`);
    // 마) 빈 도면 탭으로 돌아가면 다시 알리고, 편집 화면에서 선을 그린 뒤 보기 모드로 오면 사라진다
    const e = opened[0];
    if (e) {
      app.activate(e);
      await quiet();
      if (!cardText().includes(EMPTY_NOTE)) bad.push(`보기 모드 빈 도면 탭으로: 안내 없음 「${cardText()}」`);
      shell().mobile.apply(false);
      await quiet();
      await cmd('LINE', ['0,0', '30,20', '']);
      shell().mobile.apply(true);
      await quiet();
      if (cardText().includes(EMPTY_NOTE)) bad.push('보기 모드 선을 그린 뒤: 「비어 있음」 안내가 남음');
    }
    shell().mobile.apply(false);
    await quiet();
    for (const st of opened) await app.close(st, true);
    if (s) await app.close(s, true);
    await quiet();
    expect(bad).toEqual([]);
  });

  it('라) 빈 상태 안내 글은 네 사전(영·일·중·독)에 통째 열쇠로 있다(다섯 언어에서 한국어가 남지 않음)', () => {
    const bad: string[] = [];
    for (const lang of ['en', 'ja', 'zh-CN', 'de']) {
      const dict = JSON.parse(readFileSync(join(process.cwd(), `site/locales/${lang}.json`), 'utf8')) as Record<string, string>;
      for (const t of EMPTY_TEXTS) if (!dict[t] || /[가-힣]/.test(dict[t])) bad.push(`${lang}: 「${t}」 옮김 없음`);
    }
    expect(bad).toEqual([]);
  });
});
