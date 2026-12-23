// @vitest-environment jsdom
/**
 * 412차: 새 판 배포 뒤 열린 탭(옛 탭) 견딤 감사 — 서비스 워커 갱신·옛 조각·캐시 판(NC 289·STEP 301·SKP 303차와 같은 주제). 표는 docs/CHANGELOG.md 412차 절.
 * 앱은 하루에도 여러 번 새 판이 배포되고, 사용자는 앱 탭을 연 채(도면을 연 채·편집 중) 그것을 맞는다. 새 배포는 사이트를 통째로 바꿔, 내용이 바뀐
 * 나눠 받는 조각(언어 사전·PDF 해석기·DXF 쓰기·엔진 워커 등)의 옛 이름은 서버에서 404다.
 * 서비스 워커 쪽: tools/sw-template.js 본문을 가짜 self·caches·fetch·clients로 돌려(sw.test 꼴) 판 A → B(→ C) 설치·활성·옛 탭 조각 요청을 흉내 낸다.
 * 앱 쪽: 진짜 시작 길(src/editor.ts startEditor) + 가짜 서비스 워커 컨테이너(pwa.test 꼴) + 조각 받기 실패(브라우저 셋의 글).
 * 가) 옛 탭이 처음 받는 조각이 404면 앱이 알아듣는 글(이미 있는 원문 「인터넷 연결을 확인한 뒤 페이지를 새로 고치십시오.」 — 다섯 언어 사전에 통째로)로
 *     알린다(412차가 고침 — 전에는 명령행에 「오류: Failed to fetch dynamically imported module: …」 같은 영어 원문, PDF 자리는 「암호가 걸렸거나 손상된
 *     파일」 같은 엉뚱한 까닭, 언어 메뉴는 조용히 아무 일도 하지 않았다). 언어 메뉴 실패는 「새로 고침」 단추가 든 알림 하나.
 * 나) 다른 탭이 먼저 「새로 고침」을 골라 새 판이 이 탭도 맡으면, 이 탭 알림의 「새로 고침」은 곧바로 다시 읽는다(412차가 고침 — 전에는 이미 활성인
 *     워커에 SKIP_WAITING을 보내 아무 일도 하지 않았다).
 * 다) 판이 A→B→C로 거듭 바뀌어도 「새 버전이 있습니다」 알림은 하나이고 새로 고침은 가장 새 판으로(412차가 고침 — 전에는 알림이 판마다 쌓이고 옛 알림은
 *     버려진 판에 보냈다). 알림은 명령행 초점을 빼앗지 않는다.
 * 라) 설치가 조각 하나 404로 실패하면 옛 판이 그대로 돌고, 반쪽 캐시는 맡은 판이 쓰지 않으며 다음 활성에서 지워진다.
 * 마) 옛 탭이 새 판 워커 밑에서 바뀐 옛 이름을 받으면 404 그대로(새 내용으로 바꿔 주지 않고 캐시에 넣지 않음), 같은 이름은 옮긴 캐시에서. 오프라인 새 탭은 그 판의 쪽·조각.
 * 바) 기다리던 판이 더 새 판에 밀려 버려지면 그 캐시를 지운다(412차가 고침 — 전에는 다음 활성까지 판마다 쌓였다). 다른 앱 캐시·IndexedDB는 건드리지 않는다.
 * 시험마다 어긴 것을 모두 모아 한 번에 낸다. 파일 끝에 모든 가짜·spy·환경 바꿈을 되돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fillTemplate } from 'opencad-site-kit/pwa/sw-plugin';
import { afterAll, beforeAll, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { EngineError } from '../../src/app/engine';
import { installLocalization } from '../../src/app/i18n';
import { presetPdfImportFile } from '../../src/app/pdfimport';
import { installPwa } from '../../src/app/pwa-app';
import { linkPdfFiles } from '../../src/app/refs';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 가짜 엔진 저장·PDF 해석기·파일 고르기를 시험마다 정한다 */
const ctl = vi.hoisted(() => ({
  save: null as null | (() => Promise<never>),
  openPdf: null as null | (() => Promise<never>),
  pageCount: null as null | (() => Promise<never>),
  file: null as File | null,
}));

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
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let nextId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++nextId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save() {
      if (ctl.save) return ctl.save();
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/blkcmds-io', async (orig) => ({ ...(await orig<object>()), pickOneFile: async () => ctl.file }));
// PDF 해석기 조각: ctl.openPdf가 있으면 그 거절(옛 탭 — pdf.js가 워커 조각을 받지 못함), 없으면 한 쪽짜리 PDF
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: () => (ctl.openPdf ? ctl.openPdf() : Promise.resolve({ pdf: { numPages: 1, getPage: async () => ({ getViewport: () => ({ width: 100, height: 100 }) }) }, close: async () => {} })),
  pdfLayers: async () => [],
  rasterPage: async () => null,
}));
vi.mock('../../src/app/pdfvector', () => ({
  pdfPageCount: () => (ctl.pageCount ? ctl.pageCount() : Promise.resolve(1)),
  extractPdfPage: async () => {
    throw new Error('extractPdfPage');
  },
}));
// 옛 탭이 고른 언어의 사전 조각이 서버에 없다(새 배포 뒤 404): 독일어 사전 가져오기가 거절된다
vi.mock('../../site/locales/de.json', () => {
  throw new TypeError('Failed to fetch dynamically imported module: https://x.test/app/assets/de-OLD.js');
});

/** 이미 있는 안내 원문(openerror.ts HINTS.worker_load — 다섯 언어 사전에 통째로 있다) */
const GUIDE = '인터넷 연결을 확인한 뒤 페이지를 새로 고치십시오.';
/** 조각 받기(동적 import) 거절 글 — 브라우저 셋 */
const CHUNK: Record<string, string> = {
  Chrome: 'Failed to fetch dynamically imported module: https://x.test/app/assets/pdfraster-OLD.js',
  Firefox: 'error loading dynamically imported module: https://x.test/app/assets/pdfraster-OLD.js',
  Safari: 'Importing a module script failed.',
};
/** pdf.js가 워커 조각(pdf.worker)을 받지 못해 가짜 워커로 넘어가다 그 가져오기도 거절될 때의 글 */
const fakeWorkerFailed = (m: string): string => `Setting up fake worker failed: "${m.replace('pdfraster', 'pdf.worker.min')}".`;
// 도면 글 표시(ft — U+2068·U+2069)는 빼고 본다(날 글자를 쓰지 않는다 — 공용 규칙 15번)
const ISO = new RegExp(`[${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g');

// ---------------------------------------------------------------------------
// 서비스 워커(tools/sw-template.js)를 판마다 돌린다
// ---------------------------------------------------------------------------

const SCOPE = 'https://x.test/app/';
const template = readFileSync(join(process.cwd(), 'tools/sw-template.js'), 'utf8');
type Listener = (e: Record<string, unknown>) => void;
type Stores = Map<string, Map<string, Response>>;
interface Deploy {
  name: string;
  precache: string[];
  assets: string[];
}
/** 판마다 바뀌는 이름(내용 지문)과 판 사이 내용이 같아 이름도 같은 것(writer-s·pdfraster-s) */
const deploy = (v: string): Deploy => ({
  name: v,
  precache: ['./', `assets/index-${v}.js`, `assets/editor-${v}.js`, 'assets/writer-s.js'],
  assets: [`assets/index-${v}.js`, `assets/editor-${v}.js`, 'assets/writer-s.js', `assets/en-${v}.js`, 'assets/pdfraster-s.js'],
});
const abs = (p: string): string => new URL(p, SCOPE).href;
/** 서버에 올라간 판(새 배포는 사이트를 통째로 바꾼다 — 없는 이름은 GitHub Pages처럼 HTML 404). missing은 그 판에서 빠뜨린 것 */
let site = new Map<string, string>();
function publish(d: Deploy, missing: string[] = []): void {
  site = new Map();
  site.set(abs('./'), `page ${d.name}`);
  for (const a of d.assets) if (!missing.includes(a)) site.set(abs(a), a.endsWith('-s.js') ? `same ${a}` : `${d.name} ${a}`);
}
let online = true;
let idbCalls = 0;
async function network(r: unknown): Promise<Response> {
  const url = typeof r === 'string' ? r : (r as { url: string }).url;
  if (!online) throw new TypeError('Failed to fetch');
  const body = site.get(new URL(url).href);
  const res = body === undefined ? new Response('<!doctype html><title>404</title>', { status: 404, headers: { 'content-type': 'text/html' } }) : new Response(body);
  Object.defineProperty(res, 'type', { value: 'basic' });
  return res;
}
/** 같은 저장소(stores)를 나눠 쓰는 판 하나의 서비스 워커. active는 그때 맡은 판 워커(registration.active — state: activating·activated) */
function worker(stores: Stores, d: Deploy, active: { state: string } | null = null) {
  const listeners = new Map<string, Listener>();
  const key = (r: unknown) => new URL(typeof r === 'string' ? r : (r as { url: string }).url).href;
  const cacheOf = (name: string) => {
    let m = stores.get(name);
    if (!m) stores.set(name, (m = new Map()));
    const store = m;
    return {
      put: async (r: unknown, res: Response) => void store.set(key(r), res),
      match: async (r: unknown) => store.get(key(r))?.clone(),
      keys: async () => [...store.keys()].map((url) => ({ url })),
    };
  };
  const caches = { open: async (n: string) => cacheOf(n), keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) };
  const self = {
    location: { origin: 'https://x.test' },
    registration: { scope: SCOPE, active },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
    addEventListener: (t: string, f: Listener) => listeners.set(t, f),
  };
  const idb = { open: () => (idbCalls++, Promise.reject(new Error('indexedDB'))) };
  const src = fillTemplate(template, { version: d.name, staticVersion: 's1', precache: d.precache, assets: d.assets });
  new Function('self', 'caches', 'fetch', 'indexedDB', src)(self, caches, network, idb);
  const waitUntil = async (type: string): Promise<void> => {
    let p: Promise<unknown> = Promise.resolve();
    listeners.get(type)!({ waitUntil: (x: Promise<unknown>) => (p = x) });
    await p;
  };
  /** 이 워커가 맡은 쪽의 요청(navigate면 쪽 열기) */
  const get = async (path: string, mode = 'no-cors'): Promise<Response | undefined> => {
    let p: Promise<Response> | undefined;
    listeners.get('fetch')!({ request: { url: abs(path), method: 'GET', mode, headers: new Headers() }, respondWith: (x: Promise<Response>) => (p = x) });
    return p ? await p : undefined;
  };
  return { install: () => waitUntil('install'), activate: () => waitUntil('activate'), get };
}
const appCaches = (stores: Stores): string[] => [...stores.keys()].filter((k) => k.startsWith('opencad-dwgdxf-app-'));
const tick = () => new Promise((r) => setTimeout(r, 5));
const otherApp = (): Stores => new Map([['opencad-step-app-v9', new Map([['https://x.test/opencad-step/assets/x.js', new Response('other app')]])]]);

describe('412차 서비스 워커 — 판 A → B(→ C)', () => {
  it('나·마) 새 판 활성 뒤 옛 탭의 바뀐 옛 이름은 404 그대로(새 내용·캐시 없음), 같은 이름은 옮긴 캐시에서, 오프라인 새 탭은 그 판의 쪽·조각', async () => {
    const fails: string[] = [];
    const stores = otherApp();
    idbCalls = 0;
    publish(deploy('a1'));
    const a = worker(stores, deploy('a1'));
    await a.install();
    await a.activate();
    // 옛 탭이 쓰며 받아 둔 영어 사전(판 A)
    await a.get('assets/en-a1.js');
    await tick();
    publish(deploy('b2'));
    const b = worker(stores, deploy('b2'));
    await b.install();
    await b.activate();
    const old = await b.get('assets/en-a1.js');
    await tick();
    if (old?.status !== 404) fails.push(`옛 탭의 바뀐 옛 이름 assets/en-a1.js → ${old?.status}(404여야 — 지운 옛 캐시를 되살림)`);
    if ((await old?.text())?.includes('b2')) fails.push('옛 이름에 새 판 내용이 옴(섞임)');
    if (Object.values(Object.fromEntries(stores)).some((m) => [...m.keys()].some((k) => k.includes('en-a1')))) fails.push('404·옛 판 조각이 캐시에 남음');
    const same = await b.get('assets/writer-s.js');
    if (same?.status !== 200 || (await same.text()) !== 'same assets/writer-s.js') fails.push('판 사이 같은 이름(writer-s)을 받지 못함');
    online = false;
    try {
      const page = await b.get('', 'navigate').catch(() => undefined);
      if ((await page?.text()) !== 'page b2') fails.push('오프라인 새 탭이 판 B 쪽을 열지 못함');
      const idx = await b.get('assets/index-b2.js').catch(() => undefined);
      if ((await idx?.text()) !== 'b2 assets/index-b2.js') fails.push('오프라인 새 탭이 판 B 시작 조각을 받지 못함');
    } finally {
      online = true;
    }
    if (!stores.has('opencad-step-app-v9')) fails.push('다른 앱 캐시(opencad-step-app-v9)를 지움');
    if (idbCalls) fails.push(`판 바뀜이 IndexedDB를 ${idbCalls}번 엶(자동 저장본·최근 문서·글꼴·공유 받기 자리)`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('바) 기다리던 판 B가 판 C 설치로 버려지면 B 캐시를 지운다 — 맡은 판 A 캐시와 C만 남고, A는 그대로 오프라인으로 답한다', async () => {
    const fails: string[] = [];
    const stores = otherApp();
    publish(deploy('a1'));
    const a = worker(stores, deploy('a1'));
    await a.install();
    await a.activate();
    // 맡은 판 A는 다 넘겨받음(activated)
    const on = { state: 'activated' };
    publish(deploy('b2'));
    await worker(stores, deploy('b2'), on).install();
    publish(deploy('c3'));
    await worker(stores, deploy('c3'), on).install();
    const left = appCaches(stores);
    if (left.includes('opencad-dwgdxf-app-b2')) fails.push(`버려진 판 B 캐시가 남음 — 앱 캐시 ${left.join(', ')}(다음 활성까지 판마다 쌓임)`);
    if (!left.includes('opencad-dwgdxf-app-a1')) fails.push('맡은 판 A 캐시를 지움');
    const c = stores.get('opencad-dwgdxf-app-c3');
    for (const p of deploy('c3').precache) if (!c?.has(abs(p))) fails.push(`판 C 캐시에 ${p}가 없음`);
    online = false;
    try {
      const ed = await a.get('assets/editor-a1.js').catch(() => undefined);
      if ((await ed?.text()) !== 'a1 assets/editor-a1.js') fails.push('맡은 판 A가 오프라인에서 제 조각을 내지 못함');
    } finally {
      online = true;
    }
    if (!stores.has('opencad-step-app-v9')) fails.push('다른 앱 캐시(opencad-step-app-v9)를 지움');
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('바) 맡은 판이 넘겨받는 중(activating)이면 설치가 앱 캐시를 지우지 않는다 — 곧 맡을 판 B의 캐시가 남아 B가 오프라인으로 답한다', async () => {
    const fails: string[] = [];
    const stores = otherApp();
    publish(deploy('a1'));
    const a = worker(stores, deploy('a1'));
    await a.install();
    await a.activate();
    publish(deploy('b2'));
    const b = worker(stores, deploy('b2'), { state: 'activated' });
    await b.install();
    // B가 맡기 시작함(activate가 A 캐시에서 옮기고 지우는 중) — 그 사이 판 C 설치가 끝난다(앱 캐시는 만든 차례로 A·B·C)
    publish(deploy('c3'));
    await worker(stores, deploy('c3'), { state: 'activating' }).install();
    const left = appCaches(stores);
    for (const v of ['a1', 'b2', 'c3']) if (!left.includes(`opencad-dwgdxf-app-${v}`)) fails.push(`판 ${v} 캐시를 지움 — 앱 캐시 ${left.join(', ')}(맡은 판이 넘겨받는 중이면 그 activate가 정리한다)`);
    await b.activate();
    online = false;
    try {
      const ed = await b.get('assets/editor-b2.js').catch(() => undefined);
      if ((await ed?.text()) !== 'b2 assets/editor-b2.js') fails.push('B가 맡은 뒤 오프라인에서 제 조각(editor-b2)을 내지 못함 — 설치가 지운 B 캐시를 activate가 빈 채 다시 만듦');
    } finally {
      online = true;
    }
    if (!stores.has('opencad-step-app-v9')) fails.push('다른 앱 캐시(opencad-step-app-v9)를 지움');
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('라) 설치가 조각 하나 404로 실패하면 옛 판 그대로·반쪽 캐시는 맡은 판이 쓰지 않고, 다음 활성에서 지워진다', async () => {
    const fails: string[] = [];
    const stores = otherApp();
    publish(deploy('a1'));
    const a = worker(stores, deploy('a1'));
    await a.install();
    await a.activate();
    publish(deploy('b2'), ['assets/editor-b2.js']);
    const failed = await worker(stores, deploy('b2'))
      .install()
      .then(() => false)
      .catch(() => true);
    if (!failed) fails.push('조각 하나가 404인데 판 B 설치가 끝남(반쯤 담긴 판)');
    online = false;
    try {
      const ed = await a.get('assets/editor-a1.js').catch(() => undefined);
      if ((await ed?.text()) !== 'a1 assets/editor-a1.js') fails.push('설치 실패 뒤 옛 판 A가 제 조각을 내지 못함');
      const half = await a.get('assets/index-b2.js').then(
        (r) => r?.text(),
        () => null,
      );
      if (half) fails.push(`맡은 판 A가 반쪽 캐시 B의 조각을 냄(${half})`);
    } finally {
      online = true;
    }
    publish(deploy('c3'));
    const c = worker(stores, deploy('c3'));
    await c.install();
    await c.activate();
    const left = appCaches(stores);
    if (left.join() !== 'opencad-dwgdxf-app-c3') fails.push(`판 C 활성 뒤 앱 캐시 ${left.join(', ')} — C만 남아야(반쪽 B·옛 A 지움)`);
    if (!stores.has('opencad-step-app-v9')) fails.push('다른 앱 캐시(opencad-step-app-v9)를 지움');
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 앱 쪽 — 진짜 시작 길
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const frames = new Map<number, FrameRequestCallback>();
let frameSeq = 0;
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
/** 조건을 마감 안에서 기다린다(공용 규칙 13번 — 횟수가 아니라 시간과 조건). 마감을 넘으면 false */
async function until(cond: () => boolean, ms = 3000): Promise<boolean> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 10));
  }
  return true;
}

/** 잡히지 않은 거절·창 오류 */
const unhandled: string[] = [];
const onRejection = (r: unknown): void => void unhandled.push(`unhandledRejection ${r instanceof Error ? `${r.name}: ${r.message}` : String(r)}`);
const onError = (e: ErrorEvent): void => void unhandled.push(`error ${e.message}`);

let app: App;
let st: DocState;
let print: MockInstance;
let disposeI18n: (() => void) | null = null;
const errs = (): string[] => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]).replace(ISO, ''));
const sampleBytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
const sample = () => sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength) as ArrayBuffer;
const pdfFile = (name: string): File => {
  const f = new File(['%PDF-1.4'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => new TextEncoder().encode('%PDF-1.4').buffer });
  return f;
};
const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => (d.getAttribute('aria-label') ?? '').startsWith(label)) ?? null;
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
/** 떠 있는 알림 가운데 그 글의 것 */
const toastsOf = (text: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.toast')].filter((t) => t.querySelector('.toast-text')?.textContent === text);
const clearToasts = (): void => document.querySelectorAll('.toast').forEach((t) => t.remove());

function fakeWorker() {
  const listeners: (() => void)[] = [];
  const w = {
    state: 'installing',
    posted: [] as unknown[],
    postMessage(m: unknown) {
      w.posted.push(m);
    },
    addEventListener: (_t: 'statechange', fn: () => void) => void listeners.push(fn),
    become(s: string) {
      w.state = s;
      for (const f of listeners) f();
    },
  };
  return w;
}
/** 가짜 서비스 워커 컨테이너(pwa.test 꼴): 앞 판(맡은 워커)이 있고, install(w)로 새 판이 설치되어 기다린다 */
function fakeContainer(controller: unknown) {
  const changes: (() => void)[] = [];
  let found: (() => void) | null = null;
  const reg = { waiting: null as unknown, installing: null as unknown, active: null, addEventListener: (_t: string, fn: () => void) => void (found = fn), update: async () => {} };
  const sw = {
    controller,
    registered: 0,
    async register() {
      sw.registered++;
      return reg;
    },
    addEventListener: (_t: string, fn: () => void) => void changes.push(fn),
    ready: Promise.resolve({ active: null, scope: SCOPE }),
  };
  const install = (w: ReturnType<typeof fakeWorker>): void => {
    reg.installing = w;
    found?.();
    reg.installing = null;
    reg.waiting = w;
    w.become('installed');
  };
  return { sw, reg, install, change: () => changes.forEach((f) => f()) };
}
/** 서비스 워커를 쓸 수 있는 배포 판처럼(개발 서버 아님·한가할 때 곧바로) 앱의 홈 화면 앱 연결을 한 번 더 건다 */
async function connect(sw: ReturnType<typeof fakeContainer>['sw'], reload: () => void): Promise<void> {
  patch(navigator, 'serviceWorker', sw);
  vi.stubEnv('DEV', false);
  try {
    (installPwa as (a: App, s: never, r?: () => void) => void)(app, { openFiles: vi.fn(), openRecent: vi.fn() } as never, reload);
  } finally {
    vi.unstubAllEnvs();
  }
  expect(await until(() => sw.registered > 0)).toBe(true);
  await quiet();
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/util2-select')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(HTMLAnchorElement.prototype, 'click', () => {});
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  // 한가할 때 하는 서비스 워커 등록을 곧바로(pwa-app.ts whenIdle)
  patch(window, 'requestIdleCallback', (cb: () => void) => (cb(), 1));
  patch(window, 'showSaveFilePicker', undefined);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  // PDF 그리기가 읽는 그림 한도(가짜 화면에는 WebGL 문맥이 없다)
  patch(app.view.renderer, 'gl', { MAX_TEXTURE_SIZE: 4096, getParameter: () => 4096 });
  await quiet();
  st = (await app.openFile('opencad-sample.dxf', sample(), 'sample'))!;
  await quiet();
  // 첫 화면의 번역층(main.ts가 거는 것 — 언어 메뉴)
  disposeI18n = await installLocalization(root);
  print = vi.spyOn(app.cmd, 'print');
});

afterAll(async () => {
  ctl.save = ctl.openPdf = ctl.pageCount = null;
  ctl.file = null;
  app?.cancel(true);
  document.querySelectorAll('.dialog-back').forEach((d) => d.remove());
  clearToasts();
  for (const d of [...(app?.docs ?? [])]) await app.close(d, true);
  await quiet();
  disposeI18n?.();
  vi.unstubAllEnvs();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

describe('412차 새 판 알림 — 진짜 앱 + 가짜 서비스 워커 컨테이너', () => {
  it('다) 판이 A→B→C로 바뀌어도 알림은 하나, 새로 고침은 가장 새 판 C로 — 명령행 초점은 그대로', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    clearToasts();
    const wA = fakeWorker();
    wA.state = 'activated';
    const c = fakeContainer(wA);
    const reload = vi.fn();
    await connect(c.sw, reload);
    app.cmd.input.focus();
    const wB = fakeWorker();
    c.install(wB);
    const wC = fakeWorker();
    c.install(wC);
    await quiet();
    const offers = toastsOf('새 버전이 있습니다.');
    if (offers.length !== 1) fails.push(`「새 버전이 있습니다」 알림 ${offers.length}개(판 A→B→C) — 하나여야`);
    if (document.activeElement !== app.cmd.input) fails.push(`알림이 명령행 초점을 빼앗음(초점: ${document.activeElement?.className})`);
    // 위에 있는(먼저 뜬) 알림의 새로 고침
    const run = offers[0]?.querySelector<HTMLButtonElement>('.toast-action');
    if (!run) fails.push('알림에 「새로 고침」 단추가 없음');
    run?.click();
    await quiet();
    if (wB.posted.length) fails.push(`버려진 판 B에 ${JSON.stringify(wB.posted)}를 보냄(아무 일도 일어나지 않음)`);
    if (!wC.posted.some((m) => (m as { type?: string }).type === 'SKIP_WAITING')) fails.push('가장 새 판 C에 SKIP_WAITING을 보내지 않음');
    c.change();
    if (reload.mock.calls.length !== 1) fails.push(`C로 바뀐 뒤 다시 읽기 ${reload.mock.calls.length}번(한 번이어야)`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    clearToasts();
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('나) 다른 탭이 먼저 새로 고침을 골라 새 판이 이 탭도 맡으면, 이 탭 알림의 새로 고침은 곧바로 다시 읽는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    clearToasts();
    const wA = fakeWorker();
    wA.state = 'activated';
    const c = fakeContainer(wA);
    const reload = vi.fn();
    await connect(c.sw, reload);
    const wB = fakeWorker();
    c.install(wB);
    await quiet();
    // 다른 탭이 SKIP_WAITING → 새 판 B가 활성이 되어 이 탭도 맡음(clients.claim)
    wB.become('activated');
    c.reg.waiting = null;
    c.sw.controller = wB;
    c.change();
    await quiet();
    if (reload.mock.calls.length) fails.push('다른 탭이 고른 새 판으로 바뀐 것만으로 이 탭을 다시 읽음(고친 도면을 잃을 수 있음)');
    const offers = toastsOf('새 버전이 있습니다.');
    if (offers.length !== 1) fails.push(`「새 버전이 있습니다」 알림 ${offers.length}개 — 하나여야`);
    offers[0]?.querySelector<HTMLButtonElement>('.toast-action')?.click();
    await quiet();
    if (reload.mock.calls.length !== 1) fails.push(`이 탭 알림의 「새로 고침」을 골랐는데 다시 읽기 ${reload.mock.calls.length}번(이미 활성인 B에 ${JSON.stringify(wB.posted)}만 보내고 아무 일도 없음)`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    clearToasts();
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('가) 언어 메뉴: 옛 사전 조각을 받지 못하면 안내 글과 「새로 고침」 단추 알림 하나 — 언어는 그대로, 고르면 다시 읽는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    clearToasts();
    const reload = vi.fn();
    const wA = fakeWorker();
    wA.state = 'activated';
    await connect(fakeContainer(wA).sw, reload);
    const de = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>('#language-menu button[data-language="de"]');
    if (!de()) fails.push('언어 메뉴에 독일어 항목이 없음');
    for (let i = 0; i < 2; i++) {
      de()?.click();
      expect(await until(() => toastsOf(GUIDE).length > 0, 1500)).toBe(true);
      await quiet();
    }
    const told = toastsOf(GUIDE);
    if (told.length !== 1) fails.push(`언어 사전 조각을 두 번 받지 못한 뒤 안내 알림 ${told.length}개 — 하나여야(전에는 조용히 아무 일도 하지 않음)`);
    if (document.documentElement.lang !== 'ko') fails.push(`화면 언어가 ${document.documentElement.lang}로 바뀜`);
    const run = told[0]?.querySelector<HTMLButtonElement>('.toast-action');
    if (told.length && run?.textContent !== '새로 고침') fails.push(`안내 알림의 단추 「${run?.textContent ?? '없음'}」 — 「새로 고침」이어야`);
    run?.click();
    await quiet();
    if (told.length && reload.mock.calls.length !== 1) fails.push(`「새로 고침」을 골랐는데 다시 읽기 ${reload.mock.calls.length}번`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    clearToasts();
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

describe('412차 조각 받기 실패 — 브라우저 셋의 글', () => {
  it('가) 명령 안·명령 밖 조각 가져오기 거절은 「오류: <영어 원문>」이 아니라 안내 글 한 줄', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    let reject = '';
    app.register({
      name: 'CHUNK412',
      title: '조각 받기 실패 시험',
      async run() {
        // 명령이 처음 쓰는 조각(await import('./x'))이 옛 탭에서 404
        await Promise.reject(new TypeError(reject));
      },
    });
    for (const [browser, m] of Object.entries(CHUNK)) {
      reject = m;
      print.mockClear();
      await app.run('CHUNK412');
      if (errs().join() !== GUIDE) fails.push(`${browser} 명령 안: ${JSON.stringify(errs())}`);
      print.mockClear();
      app.reportFailure(new TypeError(m));
      if (errs().join() !== GUIDE) fails.push(`${browser} 명령 밖(reportFailure): ${JSON.stringify(errs())}`);
    }
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('가) 저장: 워커가 DXF 쓰기 조각을 받지 못하거나 엔진 워커 스크립트가 404면 안내 글 한 줄 — 도면은 「저장됨」이 되지 않는다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const cases: [string, () => Error][] = [
      ...Object.entries(CHUNK).map(([b, m]): [string, () => Error] => [`${b} 쓰기 조각`, () => new EngineError('internal', m.replace('pdfraster', 'writer'))]),
      ['엔진 워커 스크립트(worker_load)', () => new EngineError('worker_load', '도면 처리 모듈을 불러오지 못했습니다.')],
    ];
    for (const [name, make] of cases) {
      st.session.dirty = true;
      ctl.save = async () => {
        throw make();
      };
      print.mockClear();
      const run = app.run('SAVEAS');
      if (!(await until(() => !!dlg('다른 이름으로 저장')))) fails.push(`${name}: 「다른 이름으로 저장」 상자가 없음`);
      else button(dlg('다른 이름으로 저장')!, '저장')?.click();
      await run;
      if (errs().join() !== GUIDE) fails.push(`${name}: ${JSON.stringify(errs())}`);
      if (!st.session.dirty) fails.push(`${name}: 저장하지 못했는데 「저장됨」`);
    }
    ctl.save = null;
    st.session.dirty = false;
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('가) PDF 자리 넷(언더레이 그리기·PDFATTACH·PDFLAYERS·PDFIMPORT): pdf.js가 워커 조각을 받지 못하면 엉뚱한 까닭·영어 원문 대신 안내 글 — 이은 PDF는 「읽지 못한 PDF」가 아니다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    // 도면이 쓰는 PDF 언더레이(1쪽)
    st.doc.objects.set('F412', { type: 'PDFDEFINITION', handle: 'F412', fileName: 'plan412.pdf', name: '1' } as never);
    const under = { type: 'PDFUNDERLAY', handle: 'U412', layer: '0', definition: 'F412', insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, flags: 0, contrast: 50, fade: 0, clipBoundary: [] };
    st.doc.entityIndex.set('U412', under as never);
    try {
      for (const [browser, m] of Object.entries(CHUNK)) {
        const fail = () => Promise.reject(new Error(fakeWorkerFailed(m)));
        // 이을 때는 해석기가 돈다(바이트를 들고 있게)
        ctl.openPdf = null;
        const ok = await linkPdfFiles(app, [pdfFile('plan412.pdf')]);
        if (!ok.linked.length) fails.push(`${browser}: 준비 — PDF를 잇지 못함 ${JSON.stringify(ok)}`);
        ctl.openPdf = fail;
        // PDFLAYERS(editcmds2-image.ts)
        st.selection.clear();
        st.selection.add('U412');
        print.mockClear();
        await app.run('PDFLAYERS');
        if (errs().join() !== GUIDE) fails.push(`${browser} PDFLAYERS: ${JSON.stringify(errs())}`);
        // 언더레이 그리기(refs.ts renderPdfPages — 다시 잇기)
        print.mockClear();
        const again = await linkPdfFiles(app, [pdfFile('plan412.pdf')]);
        if (again.failed.length) fails.push(`${browser} 다시 잇기: 「읽지 못한 PDF」로 셈 ${JSON.stringify(again.failed)}(파일 탓이 아님)`);
        if (errs().join() !== GUIDE) fails.push(`${browser} 언더레이 그리기: ${JSON.stringify(errs())}`);
        // PDFATTACH(blkcmds-xref.ts)
        ctl.file = pdfFile('attach412.pdf');
        print.mockClear();
        await app.run('PDFATTACH');
        if (errs().join() !== GUIDE) fails.push(`${browser} PDFATTACH: ${JSON.stringify(errs())}`);
        // PDFIMPORT(pdfimport.ts — 쪽 수 세기)
        ctl.pageCount = fail;
        presetPdfImportFile(pdfFile('import412.pdf'));
        print.mockClear();
        await app.run('PDFIMPORT');
        if (errs().join() !== GUIDE) fails.push(`${browser} PDFIMPORT: ${JSON.stringify(errs())}`);
        ctl.pageCount = null;
      }
    } finally {
      ctl.openPdf = ctl.pageCount = null;
      ctl.file = null;
      st.selection.clear();
      st.doc.entityIndex.delete('U412');
      st.doc.objects.delete('F412');
    }
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
