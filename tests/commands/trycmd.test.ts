// @vitest-environment jsdom
/**
 * 「써 보기」 주소(?sample&cmd= — src/app/trycmd.ts). 진짜 시작 길(src/editor.ts startEditor — 셸·앱·모든 명령, 가짜 화면·글꼴·엔진)을
 * 사전 쪽 링크 꼴 주소 ?sample&cmd=line으로 한 번 띄워
 *  가) 예제 도면을 받아 연 뒤 소문자로 준 이름을 그 명령(LINE)으로 시작한다
 *  나) 이름 받기: 써 보기 목록(site/commands/try.json)의 등록 이름만 — 대소문자·앞뒤 빈칸은 무시, 별칭·명령행 앞붙이·목록 밖·뺀 명령은 받지 않는다
 *  다) 시작하기: 예제가 앞에 있고 도는 명령이 없을 때만, 휴대폰 보기 모드는 재기·전체 보기(VIEW_COMMANDS)만
 *  라) 목록의 명령을 모두 예제 도면에서 시작해도 첫 물음까지 저장소·파일 고르기·내려받기·새 창·망·클립보드·전체 화면을 건드리지 않는다
 *      (주소로 시작한 명령은 사용자 입력 없이 그 이상 가지 못한다)
 * 시험 끝에 가짜 전역·spy·정의한 속성을 되돌린다(시계는 setupFiles가 비운다).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { SAMPLE_NAME, startTryCommand, tryCommandName } from '../../src/app/trycmd';
import { VIEW_COMMANDS } from '../../src/app/ui/mobileview';
import { closeMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { createFakeIndexedDB } from '../app/fake-idb';
import { settle } from '../polish/real-app';
import { NO_TRY } from './catalog';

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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(bfcache387 꼴). 저장은 하지 않는다
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++nextId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
// 상자·메뉴는 진짜, 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();
const SAMPLE = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
const TRY_LIST: string[] = JSON.parse(readFileSync(join(ROOT, 'site/commands/try.json'), 'utf8'));

/** 바깥으로 나가는 일(써 보기 명령이 첫 물음 전에 하면 안 되는 것) */
const effects: string[] = [];
const idb = createFakeIndexedDB();
const clipboard = {
  writeText: vi.fn(async () => void effects.push('클립보드 쓰기')),
  write: vi.fn(async () => void effects.push('클립보드 쓰기')),
  readText: vi.fn(async () => (effects.push('클립보드 읽기'), '')),
  read: vi.fn(async () => (effects.push('클립보드 읽기'), [])),
};
const hadClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const hadFullscreen = Object.getOwnPropertyDescriptor(Element.prototype, 'requestFullscreen');
let fetches = 0;

let app: App;
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const sampleDoc = () => app.docs.find((d) => d.name === SAMPLE_NAME);

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
  process.on('unhandledRejection', onRejection);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL | string) => {
      fetches++;
      // 예제 도면만 준다(Shell.openSample — samples/opencad-sample.dxf)
      if (String(url).endsWith(`samples/${SAMPLE_NAME}`)) return new Response(SAMPLE);
      throw new TypeError('Failed to fetch');
    }),
  );
  vi.stubGlobal('indexedDB', idb.indexedDB);
  vi.stubGlobal('ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal('open', vi.fn(() => (effects.push('새 창'), null)));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
  Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, writable: true, value: vi.fn(async () => void effects.push('전체 화면')) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k: string) => void effects.push(`저장소 쓰기 ${k}`));
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((k: string) => void effects.push(`저장소 지우기 ${k}`));
  vi.spyOn(Storage.prototype, 'clear').mockImplementation(() => void effects.push('저장소 비우기'));
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => (effects.push('내려받기(Blob 주소)'), 'blob:x'));
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    effects.push(`링크 누름 ${this.download ? '내려받기' : this.href}`);
  });
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    effects.push(`파일 고르기 ${this.type}`);
  });
  // 써 보기 주소(사전 쪽 링크 꼴 — 소문자 이름도 받는다)
  history.replaceState(null, '', '/?sample&cmd=line');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await vi.waitFor(() => expect(app.busyCommand).toBe('LINE'), { timeout: 20_000, interval: 5 });
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  process.off('unhandledRejection', onRejection);
  history.replaceState(null, '', '/');
  if (hadClipboard) Object.defineProperty(navigator, 'clipboard', hadClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
  if (hadFullscreen) Object.defineProperty(Element.prototype, 'requestFullscreen', hadFullscreen);
  else Reflect.deleteProperty(Element.prototype, 'requestFullscreen');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('가) 주소 ?sample&cmd=line', () => {
  it('예제 도면을 받아 연 뒤 소문자로 준 이름을 LINE으로 시작했다(시작 길 src/editor.ts)', () => {
    // beforeAll이 기다린 것: LINE이 돌고 있다
    expect(app.active?.name).toBe(SAMPLE_NAME);
    expect(app.busyCommand).toBe('LINE');
  });
});

describe('나) 이름 받기', () => {
  it('목록의 등록 이름만(대소문자·앞뒤 빈칸 무시) — 별칭·명령행 앞붙이·목록 밖·뺀 명령은 null', () => {
    expect(TRY_LIST.length).toBeGreaterThan(250);
    for (const n of TRY_LIST) expect(tryCommandName(n), n).toBe(n);
    expect(tryCommandName('line')).toBe('LINE');
    expect(tryCommandName(' Trim ')).toBe('TRIM');
    expect(tryCommandName('dimlinear')).toBe('DIMLINEAR');
    for (const raw of ['L', 'l', 'TR', 'DLI', '_LINE', "'ZOOM", '.LINE', 'LINE ARC', 'SAVEAS', 'QSAVE', 'OPTIONS', 'ALIASEDIT', 'PURGE', 'PLOT', 'PNGOUT', 'OPEN', 'COPYCLIP', 'HYPERLINKOPEN', 'APPLOAD', 'NOPE', '', null, undefined])
      expect(tryCommandName(raw), String(raw)).toBeNull();
    for (const n of Object.keys(NO_TRY)) expect(tryCommandName(n), n).toBeNull();
  });
});

describe('다) 시작하기', () => {
  it('예제가 앞에 있고 도는 명령이 없을 때만, 휴대폰 보기 모드는 재기·전체 보기(VIEW_COMMANDS)만', async () => {
    const sample = sampleDoc()!;
    app.cancel(true);
    await settle();
    expect(startTryCommand(app, 'trim')).toBe('TRIM');
    await settle();
    expect(app.busyCommand).toBe('TRIM');
    app.cancel(true);
    await settle();
    expect(startTryCommand(app, 'TR')).toBeNull();
    expect(startTryCommand(app, 'SAVEAS')).toBeNull();
    expect(app.busyCommand).toBeNull();
    // 휴대폰 보기 모드: 편집 명령은 시작하지 않고(예제만 연 채) 재기는 시작한다
    app.viewOnly = true;
    try {
      expect(startTryCommand(app, 'LINE')).toBeNull();
      expect([...VIEW_COMMANDS].filter((n) => tryCommandName(n))).toContain('DIST');
      expect(startTryCommand(app, 'dist')).toBe('DIST');
      await settle();
      expect(app.busyCommand).toBe('DIST');
      app.cancel(true);
      await settle();
    } finally {
      app.viewOnly = false;
    }
    // 도는 명령이 있으면(예제를 받는 동안 사용자가 시작한 명령) 덮지 않는다
    void app.run('CIRCLE');
    await settle();
    expect(app.busyCommand).toBe('CIRCLE');
    expect(startTryCommand(app, 'LINE')).toBeNull();
    expect(app.busyCommand).toBe('CIRCLE');
    app.cancel(true);
    await settle();
    // 다른 도면이 앞에 있으면 시작하지 않는다
    app.active = new DocState(999, sample.doc, 'other.dxf', 0, 0);
    try {
      expect(startTryCommand(app, 'LINE')).toBeNull();
    } finally {
      app.active = sample;
    }
    expect(app.busyCommand).toBeNull();
  });
});

/** 예제 도면에서 명령을 시작해 첫 물음까지 바깥으로 나간 일(없으면 빈 목록). 끝나면 명령을 취소하고 열린 상자(Esc)·메뉴를 닫는다 */
async function startOnSample(name: string): Promise<string[]> {
  const sample = sampleDoc();
  if (!sample) return ['예제 도면이 닫혔다'];
  if (app.active !== sample) app.activate(sample);
  const writes = () => idb.calls.filter((c) => /\.(?:put|add|delete|clear)$/.test(c)).length;
  effects.length = 0;
  const f0 = fetches;
  const w0 = writes();
  void app.run(name);
  await settle();
  const out = [...effects, ...(fetches > f0 ? ['망(fetch)'] : []), ...(writes() > w0 ? ['IndexedDB 쓰기'] : [])];
  effects.length = 0;
  app.cancel(true);
  for (const back of document.querySelectorAll('.dialog-back')) back.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  closeMenu();
  await settle();
  return [...new Set(out)];
}

describe('라) 목록의 명령을 시작해도 바깥을 건드리지 않는다', () => {
  it('목록의 명령을 모두 예제 도면에서 시작해도 첫 물음까지 저장소·파일 고르기·내려받기·새 창·망·클립보드·전체 화면을 건드리지 않는다', async () => {
    const fails: string[] = [];
    for (const name of TRY_LIST) {
      // 차수 PR이 없앤 명령(사전 자료가 늦음)은 주소로도 시작하지 않으니 건너뛴다
      if (!app.commands.has(name)) continue;
      const out = await startOnSample(name);
      if (out.length) fails.push(`${name}: ${out.join(', ')}`);
    }
    expect(fails).toEqual([]);
  });

  it('눈멀지 않았다: 목록 밖의 명령(열기·전체 화면·AutoLISP 불러오기·보기 링크)은 같은 길로 시작하면 바깥을 건드린다', async () => {
    const got: Record<string, string[]> = {};
    for (const name of ['OPEN', 'FULLSCREEN', 'APPLOAD', 'VIEWLINK']) got[name] = await startOnSample(name);
    for (const [name, out] of Object.entries(got)) expect(out.length, `${name}: ${out.join(', ')}`).toBeGreaterThan(0);
  });
});

describe('끝', () => {
  it('잡히지 않은 예외가 없다', async () => {
    await settle();
    expect(unhandled).toEqual([]);
  });
});
