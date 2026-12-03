// @vitest-environment jsdom
/**
 * 415차: 브라우저 기능이 없을 때 견딤 감사(NC 292·SKP 306·STEP 304차와 같은 주제). 표는 docs/CHANGELOG.md 415차 절.
 * 「없는 브라우저」 — iOS Safari 15.4~16.3(CompressionStream·DecompressionStream 없음)·데스크톱 Firefox ESR 115(navigator.clipboard는 있지만
 * read·readText 없음) — 의 전역을 지운 채 진짜 시작 길(src/editor.ts startEditor — 셸·명령행·모든 명령, exportfail370 꼴)로 편집기를 열고
 * 그 기능을 쓰는 명령을 해 본다: (가) 잡히지 않은 예외·거부 0, 영어 원문·틀린 까닭 대신 알아듣는 한 줄(있는 글)이나 대체 길(일의 수),
 * (나) 첫 화면(편집기 시작·견본 열기)이 막히지 않음, (마) 기능이 있는 브라우저(대조 — Node의 Blob·스트림)는 전과 같은 길.
 * 재발 막기: src 전체(엔진 워커 진입점 src/worker 포함)에 정규식 뒤돌아보기·클래스 정적 블록(Safari 16.4 전 SyntaxError — 빌드 대상 es2022는
 * 낮추지 않는다)과 기준 브라우저에 없는 새 내장이 0인지 소스 글로 본다.
 * 지운 전역·가짜는 시험마다(또는 파일 끝에) 원래 서술자로 돌린다(공용 규칙 19번).
 */
import { Blob as NodeBlob } from 'node:buffer';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { closeMenu, toast } from '../../src/app/ui/dom';
import { adler32, ctbTextFromPens, packPia, standardCtbPens } from '../../src/edit/filecmds/pia';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(exportfail370 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 대화 상자는 진짜, 알림(toast)만 가짜(알림 수를 본다)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 전역 지우기·되돌리기
// ---------------------------------------------------------------------------

/** 파일 끝에 되돌릴 것 */
const undo: (() => void)[] = [];
/** 시험 하나 끝에 되돌릴 것 */
const local: (() => void)[] = [];
function keep(list: (() => void)[], o: object, name: string): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  list.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
function patch(o: object, name: string, value: unknown): void {
  keep(undo, o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
}
/** 없는 브라우저 흉내: 그 전역을 지운다(파일 끝에 원래 서술자로) */
function remove(o: object, name: string): void {
  keep(undo, o, name);
  Reflect.deleteProperty(o, name);
}
function stub(o: object, name: string, value: unknown, getter = false): void {
  keep(local, o, name);
  Object.defineProperty(o, name, getter ? { configurable: true, get: value as () => unknown } : { configurable: true, writable: true, value });
}
/** 시험 하나 동안 다시 둔다(기능이 있는 브라우저 대조) */
function restoreFor(o: object, name: string, value: unknown): void {
  keep(local, o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
}

const NativeCompression = globalThis.CompressionStream;
const NativeDecompression = globalThis.DecompressionStream;

const made: Blob[] = [];
const downloads: string[] = [];
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
let print: MockInstance;
const lines = () => print.mock.calls.map((c) => String(c[0]));
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]));
const toasts = () => vi.mocked(toast).mock.calls.map((c) => String(c[0]));

const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => (d.getAttribute('aria-label') ?? '').startsWith(label)) ?? null;
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
async function waitDialog(label: string): Promise<HTMLElement> {
  await vi.waitFor(() => expect(dlg(label), `상자 ${label}`).not.toBeNull(), { timeout: 5000 });
  return dlg(label)!;
}

/** jsdom Blob(바이트 읽기 함수 없음)·Node Blob 모두의 바이트 */
async function bytesOf(b: Blob): Promise<Uint8Array> {
  if (b instanceof NodeBlob) return new Uint8Array(await b.arrayBuffer());
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(b);
  });
}

const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');

/** AutoCAD가 쓰는 꼴의 CTB 파일(zlib 압축 — Node zlib) */
function ctbFile(name: string): File {
  const raw = Buffer.from(ctbTextFromPens(standardCtbPens('monochrome.ctb')!), 'latin1');
  const z = deflateSync(raw);
  const out = new Uint8Array(60 + z.length);
  out.set(Buffer.from('PIAFILEVERSION_2.0,CTBVER1,compress\r\npmzlibcodec', 'latin1'));
  const dv = new DataView(out.buffer);
  dv.setUint32(48, adler32(z), true);
  dv.setUint32(52, raw.length, true);
  dv.setUint32(56, z.length, true);
  out.set(z, 60);
  const f = new File([out], name);
  // jsdom File에는 arrayBuffer가 없다
  Object.defineProperty(f, 'arrayBuffer', { value: async () => out.buffer.slice(0) });
  return f;
}

/** 파일 고르기 창 대신: 고른 파일을 넣고 change */
function pickWith(files: File[]): void {
  stub(HTMLInputElement.prototype, 'click', function (this: HTMLInputElement) {
    if (this.type !== 'file') return;
    Object.defineProperty(this, 'files', { configurable: true, value: files });
    this.dispatchEvent(new Event('change'));
  });
}

/** CONVERTCTB 상자에서 변환할 CTB를 고르고 「변환」 */
async function convertCtb(src: string): Promise<void> {
  const run = app.run('CONVERTCTB');
  const d = await waitDialog('색상 종속 플롯 스타일 테이블 변환');
  const sel = d.querySelector<HTMLSelectElement>('select[aria-label="변환할 CTB"]')!;
  sel.value = src;
  button(d, '변환')!.click();
  await run;
  await settle();
}

/** 내려받은 STB 파일을 풀어 본다(머리 서명·풀린 크기·압축 크기·Adler-32 — pia.ts 머리 주석의 꼴) */
async function readStb(b: Blob): Promise<{ text: string; stored: boolean; rawLen: number; zLen: number }> {
  const bytes = await bytesOf(b);
  expect(latin1(bytes.subarray(0, 48)), 'STB 서명').toBe('PIAFILEVERSION_2.0,STBVER1,compress\r\npmzlibcodec');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const z = bytes.subarray(60);
  expect(dv.getUint32(48, true), 'Adler-32(압축 자료)').toBe(adler32(z));
  expect(dv.getUint32(56, true), '압축 크기').toBe(z.length);
  const raw = inflateSync(z);
  expect(dv.getUint32(52, true), '풀린 크기').toBe(raw.length);
  // 첫 DEFLATE 블록의 BTYPE(zlib 머리 둘 뒤 첫 바이트 1~2비트) 00 = 저장
  return { text: latin1(raw), stored: ((z[2]! >> 1) & 3) === 0, rawLen: raw.length, zLen: z.length };
}

beforeAll(async () => {
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  // iOS Safari 15.4~16.3: 압축 스트림 없음 — 편집기를 그 상태로 연다(나 — 첫 화면)
  remove(globalThis, 'CompressionStream');
  remove(globalThis, 'DecompressionStream');
  patch(URL, 'createObjectURL', (b: Blob) => (made.push(b), `blob:t/${made.length}`));
  patch(URL, 'revokeObjectURL', () => {});
  patch(HTMLAnchorElement.prototype, 'click', function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await settle();
  print = vi.spyOn(app.cmd, 'print');
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  document.body.replaceChildren();
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  print.mockClear();
  vi.mocked(toast).mockClear();
  made.length = 0;
  downloads.length = 0;
  unhandled.length = 0;
});

afterEach(async () => {
  closeMenu();
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  app.cancel(true);
  await settle();
  for (const f of local.splice(0).reverse()) f();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect((app as unknown as { running: unknown }).running, '명령이 끝남').toBeNull();
});

// ---------------------------------------------------------------------------
// 나) 첫 화면
// ---------------------------------------------------------------------------

describe('나) 첫 화면 — 압축 스트림이 없는 브라우저에서도 편집기가 뜨고 견본 도면이 열린다', () => {
  it('편집기 시작·견본 열기', async () => {
    expect(typeof CompressionStream, '흉내: 없음').toBe('undefined');
    expect(typeof DecompressionStream, '흉내: 없음').toBe('undefined');
    expect(app, 'window.opencad(편집기 시작)').toBeTruthy();
    const bytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
    const st = await app.openFile('opencad-sample.dxf', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'sample');
    await settle();
    expect(st, '견본 도면 열기').toBeTruthy();
    expect(app.docs.length).toBe(1);
    expect(errs()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 가) 기능을 쓰는 명령
// ---------------------------------------------------------------------------

describe('가) CONVERTCTB — CompressionStream·DecompressionStream이 없는 브라우저(iOS Safari 15.4~16.3)', () => {
  it('기본 CTB → STB: 압축 없는 zlib(저장 블록)로 만들어 내려받는다 — 전에는 「오류: … CompressionStream」(영어 원문)', async () => {
    await convertCtb('std:monochrome.ctb');
    const bad: string[] = [];
    if (downloads.join() !== 'monochrome.stb') bad.push(`내려받기 ${JSON.stringify(downloads)}`);
    for (const e of errs()) bad.push(`오류 줄 ${e}`);
    if (!lines().some((l) => l.includes('변환했습니다'))) bad.push('「변환했습니다」 줄 없음');
    if (toasts().length) bad.push(`알림 ${JSON.stringify(toasts())}`);
    expect(bad, '어긴 것').toEqual([]);
    const stb = await readStb(made[0]!);
    expect(stb.stored, '저장 블록(대체 길)').toBe(true);
    expect(stb.text).toContain('Color_1');
    expect(stb.text).toContain('Normal');
  });

  it('고른 CTB 파일: 압축을 풀 수 없으면 다른 플롯 스타일 표 길과 같은 글 — 전에는 멀쩡한 파일을 「CTB 파일이 아닙니다」', async () => {
    pickWith([ctbFile('pens.ctb')]);
    await convertCtb('file');
    expect({ errs: errs(), downloads, toasts: toasts() }, '어긴 것').toEqual({ errs: ['플롯 스타일 표 파일을 읽지 못했습니다.'], downloads: [], toasts: [] });
  });

  it('대조(마): 압축 스트림이 있는 브라우저는 전과 같이 압축해 쓰고, 고른 CTB를 읽어 변환한다', async () => {
    restoreFor(globalThis, 'CompressionStream', NativeCompression);
    restoreFor(globalThis, 'DecompressionStream', NativeDecompression);
    // jsdom Blob에는 stream()이 없다 — 브라우저처럼 스트림이 되는 Node Blob으로
    restoreFor(globalThis, 'Blob', NodeBlob);
    await convertCtb('std:Grayscale.ctb');
    pickWith([ctbFile('pens.ctb')]);
    await convertCtb('file');
    expect({ errs: errs(), downloads, toasts: toasts() }).toEqual({ errs: [], downloads: ['Grayscale.stb', 'pens.stb'], toasts: [] });
    for (const b of made) {
      const stb = await readStb(b);
      expect(stb.stored, '압축(DEFLATE)').toBe(false);
      expect(stb.zLen).toBeLessThan(stb.rawLen / 4);
    }
  });

  it('packPia 대체 길은 64 KiB 넘는 본문도 저장 블록 여럿으로 나눠 같은 글로 풀린다', async () => {
    const text = 'x'.repeat(70000) + '\nend';
    const pia = await packPia(text, 'STB');
    const stb = await readStb(new NodeBlob([pia]) as unknown as Blob);
    expect({ stored: stb.stored, same: stb.text === text, len: stb.rawLen }).toEqual({ stored: true, same: true, len: text.length });
  });
});

describe('가) PASTESPEC — 클립보드는 있지만 읽는 함수가 없는 브라우저(Firefox ESR 115)', () => {
  it('클립보드 없음과 같은 까닭을 알린다 — 전에는 읽지도 않고 「붙여 넣을 내용이 없습니다」', async () => {
    stub(navigator, 'clipboard', () => ({ writeText: async () => {} }), true);
    await app.run('PASTESPEC');
    expect({ errs: errs(), toasts: toasts() }, '어긴 것').toEqual({
      errs: ['클립보드에 붙여 넣을 내용이 없습니다. (시스템 클립보드: 이 브라우저에서는 시스템 클립보드를 읽을 수 없습니다.)'],
      toasts: [],
    });
  });
});

// ---------------------------------------------------------------------------
// 재발 막기 — 소스 글
// ---------------------------------------------------------------------------

/** src 아래 .ts 파일 */
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (n.endsWith('.ts')) out.push(p);
  }
  return out;
}

it('재발 막기: src 전체(엔진 워커 진입점 포함)에 Safari 16.4 전 문법 오류 꼴과 기준 브라우저에 없는 새 내장이 없다', () => {
  const root = join(process.cwd(), 'src');
  const files = sources(root);
  expect(files.some((f) => f.includes(join('src', 'worker'))), '워커 진입점도 훑음').toBe(true);
  const rules: [RegExp, string][] = [
    [/\(\?<[!=]/, '정규식 뒤돌아보기(Safari 16.4 전 SyntaxError)'],
    [/(^|[^\w$.])static\s*\{/, '클래스 정적 블록(Safari 16.4 전 SyntaxError)'],
    [/\.(toSorted|toReversed|toSpliced)\(/, '배열 복사 메서드(Safari 16 전 없음 — lib ES2023이라 타입 검사는 지남)'],
    [/Array\.fromAsync|Promise\.withResolvers|(Object|Map)\.groupBy|URL\.(parse|canParse)\(|Iterator\.from|\.(isWellFormed|toWellFormed)\(/, '새 내장(Safari 17.4·Firefox 121 전 없음)'],
  ];
  const bad: string[] = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8').split('\n');
    text.forEach((line, i) => {
      for (const [re, what] of rules) if (re.test(line)) bad.push(`${relative(process.cwd(), f)}:${i + 1} ${what}: ${line.trim()}`);
    });
  }
  expect(bad, '어긴 줄').toEqual([]);
});
