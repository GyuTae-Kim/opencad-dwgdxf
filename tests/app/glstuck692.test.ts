// @vitest-environment jsdom
/**
 * 692차: 그래픽 문맥(WebGL)을 끝내 되찾지 못할 때의 할 일 안내와 잃은 동안 인쇄 칸(리드 결정 12-11 — 앱 사이 판단 맞춤, SKP 480·481과 같은 꼴). 표는 docs/CHANGELOG.md 692차 절.
 * 근거: WebGL 규격의 문맥 되돌림 단계 「Await a restorable drawing buffer」에는 기한이 없어 브라우저가 끝내 되돌려 주지 않을 수 있다 — 그때 사용자가 할 일을 알아야 한다.
 * MDN beforeprint — 인쇄에 낼 것은 먼저 @media print 규칙으로.
 * DWG는 잃은 동안 2D로 그리지 않는다(도면 캔버스는 빈 그림, 덧그림 캔버스는 커서·그립만): 전에는 「그래픽을 다시 준비하는 중…」이 끝까지 남아 할 일 안내가 없었고,
 * 브라우저 인쇄에는 빈 도면 칸만 찍혔다(388차 인쇄 규칙이 알림을 종이에서 뺌).
 * 진짜 startEditor·진짜 CadView 위에서 캔버스에 webglcontextlost·webglcontextrestored를 보낸다(contextlost408 틀 — jsdom에 WebGL이 없어 진짜 렌더러 밑에 가짜 gl).
 * 10초 시계는 진짜 setTimeout을 감싸 그 마감(10 000 ms)으로 건 것만 모아 두었다가 시험이 앞당겨 부른다(가짜 시계 없음 — 부른 것은 진짜 시계에서 거둔다).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/engine', async (orig) => {
  const { readDxf } = await import('../../src/io/dxf/reader');
  const { buildSpace } = await import('../../src/render/build');
  const { TextEngine } = await import('../../src/text/layout');
  const { MODEL_SPACE } = await import('../../src/core/model');
  const text = new TextEngine(null);
  const docs = new Map<number, Parameters<typeof buildSpace>[0]>();
  const scene = (doc: Parameters<typeof buildSpace>[0], space: string) => {
    const s = buildSpace(doc, space, { text });
    return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex.entries()], warnings: s.warnings, ms: 0, annotative: s.annotative ?? 0 };
  };
  let docId = 0;
  // 워커 대신: 견본 DXF를 읽고 장면을 메인에서 짓는다(contextlost408 꼴)
  class SceneEngine {
    edit(): void {}
    hide(): void {}
    closeDoc(): void {}
    images(): void {}
    shx(): void {}
    replace(): void {}
    async open(_name: string, data: ArrayBuffer) {
      const doc = readDxf(new Uint8Array(data));
      const id = ++docId;
      docs.set(id, doc);
      return { docId: id, doc, readMs: 0, model: scene(doc, MODEL_SPACE) };
    }
    async build(id: number, space: string) {
      return scene(docs.get(id)!, space);
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
  }
  return { ...(await orig<object>()), EngineClient: SceneEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

/** 가짜 gl: 잃은 동안 isContextLost 참·create*는 null, 되찾으면 다시 객체(contextlost408 꼴을 줄임) */
const gl = { lost: false, canvas: null as HTMLCanvasElement | null };
function fakeGl(cv: HTMLCanvasElement): unknown {
  const fixed: Record<string, (...a: unknown[]) => unknown> = {
    isContextLost: () => gl.lost,
    getShaderParameter: () => (gl.lost ? null : true),
    getProgramParameter: (_p, name) => (gl.lost ? null : name === 'ACTIVE_UNIFORMS' ? 0 : true),
    getShaderInfoLog: () => (gl.lost ? null : ''),
    getProgramInfoLog: () => (gl.lost ? null : ''),
    getActiveUniform: () => null,
    getUniformLocation: () => (gl.lost ? null : {}),
    getError: () => 0,
    getExtension: () => null,
    getParameter: () => (gl.lost ? null : 4096),
  };
  return new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'canvas') return cv;
        if (typeof k === 'symbol' || k === 'then') return undefined;
        if (/^[A-Z0-9_]+$/.test(k)) return k;
        if (k in fixed) return fixed[k];
        if (k.startsWith('create')) return () => (gl.lost ? null : {});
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

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

/** 마감 10 000 ms로 건 시계(아직 울리지 않고 거두지 않은 것) — 시험이 앞당겨 부른다 */
const STUCK_MS = 10_000;
const stuck = new Map<unknown, () => void>();
const realSet = globalThis.setTimeout;
const realClear = globalThis.clearTimeout;
/** 걸린 10초 시계를 지금 울린다(진짜 시계에서는 거둠) */
function elapse(): void {
  for (const [id, f] of [...stuck]) {
    stuck.delete(id);
    realClear(id as never);
    f();
  }
}

const LOST = '그래픽을 다시 준비하는 중…';
const STUCK = '브라우저가 그래픽 장치를 아직 되돌려 주지 않았습니다. 계속 이대로면 페이지를 새로 고친 뒤 도면을 다시 여십시오.';
/** 알림 줄의 잃음 안내(잃음 글·할 일 글) */
const notes = () => [...document.querySelectorAll('.toast-wrap .toast')].map((t) => t.textContent ?? '').filter((t) => t.includes(LOST) || t.includes(STUCK));
/** 도면 칸 안 인쇄용 한 줄 */
const printLines = () => [...document.querySelectorAll('.drawing .gl-print-note')];

let app: App;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

function lose(): void {
  gl.lost = true;
  app.view.glCanvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
}
function restore(): void {
  gl.lost = false;
  app.view.glCanvas.dispatchEvent(new Event('webglcontextrestored'));
}

beforeAll(async () => {
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/psltscale')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', function (this: HTMLCanvasElement, kind: string) {
    if (kind === 'webgl2') {
      gl.canvas = this;
      return fakeGl(this);
    }
    return kind === '2d' ? fake2d(this) : null;
  });
  // 10초 시계만 모은다(나머지는 진짜 시계 그대로)
  for (const o of new Set<object>([globalThis, window])) {
    patch(o, 'setTimeout', (f: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
      const id = realSet(f, ms, ...a);
      if (ms === STUCK_MS) stuck.set(id, () => f(...a));
      return id;
    });
    patch(o, 'clearTimeout', (id?: unknown) => {
      stuck.delete(id);
      realClear(id as never);
    });
  }
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (q: string) => ({ media: q, matches: false, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  expect(await app.openFile('glstuck692.dxf', sample.slice(0), 'sample'), '견본 도면').toBeTruthy();
  await quiet();
});

afterAll(async () => {
  gl.lost = false;
  if (app) for (const st of [...app.docs]) await app.close(st, true);
  await quiet();
  frames.clear();
  for (const id of stuck.keys()) realClear(id as never);
  stuck.clear();
  for (const f of undo.splice(0).reverse()) f();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
});

beforeEach(() => {
  unhandled.length = 0;
});

describe('692차 문맥을 끝내 못 되찾을 때', () => {
  it('가) 잃으면 「다시 준비하는 중」과 10초 시계 하나 — 10초 안에 못 되찾으면 할 일 안내 하나로 바뀐다(info — 경고·오류 아님, 초점 그대로)', async () => {
    app.cmd.input.focus();
    const focused = document.activeElement;
    lose();
    await quiet();
    const fails: string[] = [];
    if (notes().join('|') !== LOST) fails.push(`잃은 뒤 안내 ${JSON.stringify(notes())}(바람 「${LOST}」 하나)`);
    if (stuck.size !== 1) fails.push(`잃은 뒤 10초 시계 ${stuck.size}개(바람 1 — 끝내 안 오면 할 일을 알릴 시계)`);
    elapse();
    await quiet();
    if (notes().join('|') !== STUCK) fails.push(`10초 뒤 안내 ${JSON.stringify(notes())}(바람 할 일 글 하나 — 잃음 글은 거둠)`);
    const box = [...document.querySelectorAll('.toast-wrap .toast')].find((t) => t.textContent?.includes(STUCK));
    if (box?.getAttribute('role') === 'alert' || box?.closest('[role="alert"]')) fails.push('할 일 안내가 오류 알림(role=alert)');
    if (document.activeElement !== focused) fails.push(`안내가 초점을 가져감(${document.activeElement?.tagName ?? '없음'})`);
    restore();
    await quiet();
    if (notes().length) fails.push(`되찾은 뒤 안내 ${notes().length}개 남음`);
    if (unhandled.length) fails.push(`잡히지 않은 오류 ${unhandled.map(String).join(' / ')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('나) 10초 전에 되찾으면 할 일 안내 없음(시계를 거둠) — 다시 잃으면 새 시계(잃을 때마다)', async () => {
    const fails: string[] = [];
    lose();
    await quiet();
    restore();
    await quiet();
    if (stuck.size) fails.push(`되찾은 뒤 10초 시계 ${stuck.size}개 남음(거둬야 함)`);
    if (notes().length) fails.push(`되찾은 뒤 안내 ${notes().length}개`);
    lose();
    await quiet();
    if (stuck.size !== 1) fails.push(`다시 잃은 뒤 10초 시계 ${stuck.size}개(바람 1)`);
    if (notes().join('|') !== LOST) fails.push(`다시 잃은 뒤 안내 ${JSON.stringify(notes())}(바람 잃음 글 — 할 일 글이 아님)`);
    restore();
    await quiet();
    if (stuck.size || notes().length) fails.push(`되찾은 뒤 시계 ${stuck.size}·안내 ${notes().length}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('다) 잃은 동안 도면 캔버스 바로 앞에 인쇄용 한 줄(화면 읽기 밖 — 알림이 같은 글을 읽음): 잃음 글 → 10초 뒤 할 일 글, 되찾으면 거둔다', async () => {
    const fails: string[] = [];
    lose();
    await quiet();
    const lines = printLines();
    if (lines.length !== 1) fails.push(`잃은 뒤 인쇄 줄 ${lines.length}개(바람 1)`);
    const line = lines[0];
    if (line && line.nextElementSibling !== app.view.glCanvas) fails.push('인쇄 줄이 도면 캔버스 바로 앞이 아님');
    if (line && line.getAttribute('aria-hidden') !== 'true') fails.push('인쇄 줄이 화면 읽기에 보임(알림과 두 번 읽힘)');
    if (line && line.textContent !== LOST) fails.push(`잃은 뒤 인쇄 줄 글 「${line.textContent}」(바람 잃음 글)`);
    elapse();
    await quiet();
    if (printLines().length !== 1 || printLines()[0]?.textContent !== STUCK) fails.push(`10초 뒤 인쇄 줄 ${printLines().length}개·글 「${printLines()[0]?.textContent ?? ''}」(바람 할 일 글 하나)`);
    restore();
    await quiet();
    if (printLines().length) fails.push(`되찾은 뒤 인쇄 줄 ${printLines().length}개 남음`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('라) 스타일: 인쇄 줄은 화면에서 숨기고, 인쇄(@media print)에서만 보이며 그 뒤의 빈 도면 캔버스를 숨긴다(388차 「도면 칸 안 판 숨김」보다 구체적)', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');
    const start = css.indexOf('@media print {');
    const end = css.indexOf('\n}\n', start);
    const print = start >= 0 && end > start ? css.slice(start, end) : '';
    const screen = start >= 0 ? css.slice(0, start) + css.slice(end) : css;
    const fails: string[] = [];
    if (!/(^|\n)\.gl-print-note\s*\{\s*display:\s*none;?\s*\}/.test(screen)) fails.push('화면 규칙에 .gl-print-note { display: none } 없음');
    if (!/\.drawing > \.gl-print-note\s*\{[^}]*display:\s*block !important/.test(print)) fails.push('인쇄 덩이에 .drawing > .gl-print-note 보이기 없음');
    if (!/\.drawing > \.gl-print-note \+ canvas\s*\{[^}]*display:\s*none !important/.test(print)) fails.push('인쇄 덩이에 인쇄 줄 뒤 캔버스 숨김 없음');
    expect(fails, fails.join(' / ')).toEqual([]);
  });

  it('잡히지 않은 예외·약속 거부가 없다', () => {
    expect(unhandled.map(String)).toEqual([]);
  });
});
