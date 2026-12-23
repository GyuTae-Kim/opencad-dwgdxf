// @vitest-environment jsdom
/**
 * 401차: 끌어 놓기(파일 드롭) 견딤 감사(STEP 290·NC 278차와 같은 주제 — 382차 감사를 이 차수 기준 (가)~(마)로 다시 봄). 표는 docs/CHANGELOG.md 401차 절.
 * 고친 것(어김):
 * 다) 함께 놓은 SHX 글꼴·펜 표(CTB·STB)를 도면으로 엔진에 넘겨 「DWG·DXF 도면만 열 수 있습니다. 확장자만 바꾼 파일은…」로 끝났다 — 이제 SHXFONTS·플롯
 *     「플롯 스타일 불러오기」와 같게 등록하고 같은 글로 알린다(글꼴은 함께 놓은 도면보다 먼저). 스크립트(.scr) 둘을 한 번에 놓으면 둘째가 첫째를 한 줄도
 *     돌기 전에 바꿨다 — 이제 놓은 스크립트가 끝난 뒤 다음 파일.
 * 마) 스크립트와 도면을 함께 놓으면 스크립트가 도는 사이 도면이 열려 남은 줄을 새 도면에 썼고, 명령이 점을 묻는 중 스크립트를 놓으면 스크립트 줄이 그 명령
 *     입력으로 들어갔다 — 이제 놓은 스크립트는 도는 명령을 끝내고(명령을 고를 때와 같게) 시작하고 끝까지 돈 뒤 다음 파일을 연다. 글 편집기(MTEXT 등)가 열린 채
 *     파일을 놓으면 새 탭이 명령만 끊고 편집기는 남아, 확인하면 글이 새 도면에 들어갔다 — 이제 모달 상자처럼 파일을 받지 않는다(놓을 수 없음).
 * 가)·나)는 382차 꼴(파일일 때만 덮개, 글 칸 밖은 막음, 마지막으로 들어간 칸·첫 포인터 움직임)을 이 차수 경우로 고정한다.
 * 시험마다 어긴 것을 모두 모아 한 번에 낸다(첫 단언에서 멈추지 않게). jsdom에는 DragEvent·DataTransfer가 없다 — Event에 dataTransfer를 붙인 작은 가짜.
 * 진짜 시작 길(src/editor.ts startEditor — dragdrop382 꼴), 엔진은 가짜(워커처럼 빈 파일·DWG·DXF가 아닌 파일을 거절).
 */
import { Blob as NodeBlob } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { ctbByName } from '../../src/app/ctblib';
import { DocState } from '../../src/app/docstate';
import { openErrorInfo } from '../../src/app/openerror';
import { activeEditor } from '../../src/app/textedit/editor';
import { toast } from '../../src/app/ui/dom';
import type { Entity } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = document.createElement('div') as never;
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커처럼 형식 판정은 엔진 몫: 빈 파일은 file.empty, DWG·DXF가 아니면 file.unrecognized, 나머지는 DXF 읽기
  class SampleEngine extends FakeEngine {
    async open(name: string, data: ArrayBuffer) {
      if (!data.byteLength) throw new real.EngineError('file.empty', 'empty');
      if (!/\.(dxf|dwg)$/i.test(name)) throw new real.EngineError('file.unrecognized', 'unrecognized');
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
  return { ...real, EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
// 글꼴 보관(IndexedDB — jsdom에 없음)은 400차 storagefail400이 본다: 여기서는 남긴 것으로
vi.mock('../../src/app/fontstore', async (orig) => ({ ...(await orig<object>()), saveFonts: vi.fn(async () => true), loadFonts: vi.fn(async () => []) }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown, list = undo): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  list.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
/** 시험 하나가 바꾼 것(끝나면 되돌린다) */
const local: (() => void)[] = [];
const intervals: unknown[] = [];
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
let st: DocState;
let print: MockInstance;
// 도면 글 표시(ft — U+2068·U+2069)는 빼고 본다(날 글자를 쓰지 않는다 — 공용 규칙 15번)
const ISO = new RegExp(`[${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g');
const lines = () => print.mock.calls.map((c) => String(c[0]).replace(ISO, ''));
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]).replace(ISO, ''));
const toasts = (kind: string) => vi.mocked(toast).mock.calls.filter((c) => c[1] === kind).map((c) => String(typeof c[0] === 'function' ? c[0]() : c[0]).replace(ISO, ''));
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
const sampleBytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
const sample = () => sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength) as ArrayBuffer;
const utf8 = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
/** 도형 하나짜리 SHX(shapes) — 해석되는 가장 작은 꼴(storagefail400과 같음) */
function tinyShx(): ArrayBuffer {
  const head = Array.from('AutoCAD-86 shapes 1.0\r\n', (c) => c.charCodeAt(0));
  return new Uint8Array([...head, 0x1a, 0, 0, 0, 0, 1, 0, 65, 0, 3, 0, 0x41, 0, 0]).buffer;
}

/** 끌기 자료 가짜(DataTransfer 꼴 — types·files·dropEffect·setData·getData) */
interface Transfer {
  types: string[];
  files: File[];
  dropEffect: string;
  effectAllowed: string;
  setData(type: string, value: string): void;
  getData(type: string): string;
}
function transfer(types: string[] = [], files: File[] = []): Transfer {
  const data = new Map<string, string>();
  const t: Transfer = {
    types: [...types],
    files,
    dropEffect: 'copy',
    effectAllowed: 'uninitialized',
    setData(type, value) {
      data.set(type, value);
      if (!t.types.includes(type)) t.types.push(type);
    },
    getData: (type) => data.get(type) ?? '',
  };
  return t;
}
/** 끌기 사건 하나(Event에 dataTransfer·좌표를 붙임)를 보내고 돌려준다 */
function fire(target: EventTarget, type: string, dt: Transfer): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: dt });
  Object.defineProperty(ev, 'clientX', { value: 20 });
  Object.defineProperty(ev, 'clientY', { value: 20 });
  target.dispatchEvent(ev);
  return ev;
}
/** 파일 가짜(이름·크기·arrayBuffer) — bytes가 null이면 읽기가 NotFoundError로 거절(폴더 항목 꼴) */
function file(name: string, bytes: ArrayBuffer | null): File {
  return {
    name,
    size: bytes?.byteLength ?? 0,
    type: '',
    arrayBuffer: async () => {
      if (!bytes) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
      return bytes.slice(0);
    },
  } as unknown as File;
}
/** 조건을 마감 시간 안에서 기다린다(공용 규칙 13번 — 횟수가 아니라 시간과 조건). 맞으면 true */
async function until(ok: () => boolean, ms = 4000): Promise<boolean> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 10));
  }
  return true;
}

const zone = () => document.querySelector<HTMLElement>('.dropzone')!;
const lit = () => zone().classList.contains('drag');
const busy = () => document.querySelector<HTMLElement>('.busy')!;
const view = () => app.view.el as unknown as HTMLElement;
const live = (d: DocState) => (d.doc.blocks.get(d.space)?.entities ?? []).filter((e) => d.doc.entityIndex.has(e.handle));
const near = (p: { x: number; y: number }, x: number, y: number) => Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6;
/** 그 도면에 있는 (x0,y0)-(x1,y1) 선 수 */
const lineCount = (d: DocState, x0: number, y0: number, x1: number, y1: number) =>
  live(d).filter((e) => e.type === 'LINE' && near((e as Entity & { start: { x: number; y: number } }).start, x0, y0) && near((e as Entity & { end: { x: number; y: number } }).end, x1, y1)).length;
/** 그 점에서 시작하거나 끝나는 선 수 */
const touching = (d: DocState, x: number, y: number) =>
  live(d).filter((e) => e.type === 'LINE' && (near((e as Entity & { start: { x: number; y: number } }).start, x, y) || near((e as Entity & { end: { x: number; y: number } }).end, x, y))).length;
const mtextCount = (d: DocState, s: string) => live(d).filter((e) => e.type === 'MTEXT' && String((e as Entity & { text: string }).text).includes(s)).length;
const finished = (name: string) => lines().includes(`스크립트 "${name}"을(를) 끝까지 실행했습니다.`);
const others = () => app.docs.filter((d) => d !== st);

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/ctblib'), import('../../src/edit/filecmds/pia')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  document.body.append(view());
  await settle();
  st = (await app.openFile('opencad-sample.dxf', sample(), 'sample'))!;
  expect(st, '견본 도면 열기').toBeTruthy();
  await settle();
  print = vi.spyOn(app.cmd, 'print');
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  print?.mockClear();
  vi.mocked(toast).mockClear();
  unhandled.length = 0;
});

afterEach(async () => {
  activeEditor()?.cancel();
  closeDialogs();
  app.cancel(true);
  await settle();
  // 시험이 연 도면은 닫고 견본 도면으로 돌아간다(열린 탭·놓기 칸 강조가 다음 시험으로 새지 않게)
  for (const d of [...app.docs]) if (d !== st) await app.close(d, true);
  if (app.active !== st) app.activate(st);
  window.dispatchEvent(new Event('pointermove'));
  zone().classList.remove('drag');
  await settle();
  for (const f of local.splice(0).reverse()) f();
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect(app.docs, '견본 도면 그대로').toEqual([st]);
});

// ---------------------------------------------------------------------------
// 가)·나) 파일이 아닌 끌기·덮개 — 382차 꼴 그대로
// ---------------------------------------------------------------------------

describe('가)·나) 파일이 아닌 끌기와 덮개', () => {
  it('글·링크·서식 글·앱 끌기(도면층·블록)를 시작 칸·그리기 영역·명령행에 지나가고 놓아도 덮개·새 탭·오류 0, 글 칸 밖과 앱 끌기는 막고(옮겨 가지 않게) 명령행의 바깥 글은 막지 않는다', async () => {
    const bad: string[] = [];
    const input = app.cmd.input as HTMLInputElement;
    const kinds: [string, string[]][] = [
      ['글', ['text/plain']],
      ['링크', ['text/uri-list', 'text/plain']],
      ['서식 글', ['text/html', 'text/plain']],
      ['도면층 끌기', ['application/x-opencad-layers', 'text/plain']],
      ['블록 끌기', ['application/x-opencad-block', 'text/plain']],
    ];
    for (const [what, types] of kinds)
      for (const [where, el] of [['시작 칸', zone()], ['그리기 영역', view()], ['명령행', input]] as const) {
        const dt = transfer(types);
        fire(el, 'dragenter', dt);
        const over = fire(el, 'dragover', dt);
        if (lit()) bad.push(`${what} → ${where}: 덮개 켜짐`);
        const inApp = types.some((t) => t.startsWith('application/x-opencad'));
        const want = where !== '명령행' || inApp;
        if (over.defaultPrevented !== want) bad.push(`${what} → ${where}: dragover 막음 ${over.defaultPrevented}(바라는 값 ${want})`);
        if (dt.dropEffect !== 'copy') bad.push(`${what} → ${where}: dropEffect ${dt.dropEffect}`);
        const drop = fire(el, 'drop', dt);
        if (drop.defaultPrevented !== want) bad.push(`${what} → ${where}: drop 막음 ${drop.defaultPrevented}(바라는 값 ${want})`);
      }
    await settle();
    if (others().length) bad.push(`새 탭 ${others().map((d) => d.name)}`);
    if (lines().length) bad.push(`명령행 기록 ${lines().join(' | ')}`);
    if (vi.mocked(toast).mock.calls.length) bad.push(`알림 ${vi.mocked(toast).mock.calls.map((c) => String(c[0]))}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('덮개: 자식 칸을 지나도 그대로, 창 밖·Esc(놓기 없이 떠남)·덮개 밖(그리기 영역) 놓기·모달 상자 위 놓기·떠남 없는 끝 뒤 첫 포인터 움직임에 걷힌다', async () => {
    const bad: string[] = [];
    const kids = [...zone().children] as HTMLElement[];
    const dt = () => transfer(['Files']);
    const start = (el: HTMLElement) => {
      fire(el, 'dragenter', dt());
      fire(el, 'dragover', dt());
      if (!lit()) bad.push('파일을 끌어도 덮개가 켜지지 않음');
    };
    // 자식 칸 경계(들어감이 떠남보다 먼저) — 깜박이지 않음
    start(kids[0]!);
    for (let i = 1; i < kids.length; i++) {
      fire(kids[i]!, 'dragenter', dt());
      fire(kids[i - 1]!, 'dragleave', dt());
      if (!lit()) bad.push(`자식 칸 ${i - 1} → ${i}: 덮개 꺼짐(깜박)`);
      fire(kids[i]!, 'dragover', dt());
    }
    // 창 밖 — 마지막으로 들어간 칸의 떠남
    fire(kids[kids.length - 1]!, 'dragleave', dt());
    if (lit()) bad.push('창 밖으로 나간 뒤 덮개 남음');
    // Esc(놓기 없이 지금 칸의 떠남)
    start(zone());
    fire(zone(), 'dragleave', dt());
    if (lit()) bad.push('Esc 뒤 덮개 남음');
    // 덮개 밖에 놓기(파일 없음 — 열 것 없음)
    start(zone());
    fire(view(), 'drop', dt());
    if (lit()) bad.push('덮개 밖 놓기 뒤 덮개 남음');
    // 떠남이 오지 않는 끝(Alt+Tab·Safari) — 첫 포인터 움직임
    start(zone());
    window.dispatchEvent(new Event('pointermove'));
    if (lit()) bad.push('떠남 없는 끝 뒤 첫 포인터 움직임에 덮개 남음');
    // 모달 상자가 열린 채 — 덮개를 켜지 않고, 상자 위에 놓아도 걷힌 채
    const back = document.body.appendChild(document.createElement('div'));
    back.className = 'dialog-back';
    local.push(() => back.remove());
    fire(back, 'dragenter', dt());
    const over = fire(back, 'dragover', dt());
    if (lit()) bad.push('모달 상자 위 덮개 켜짐');
    if (!over.defaultPrevented) bad.push('모달 상자 위 dragover를 막지 않음(브라우저가 파일로 옮겨 감)');
    fire(back, 'drop', transfer(['Files'], [file('모달401.dxf', sample())]));
    await settle();
    if (lit()) bad.push('모달 상자 위 놓기 뒤 덮개 남음');
    if (others().length) bad.push('모달 상자가 열린 채 놓은 파일로 새 탭');
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 여러 파일·섞인 종류 — 종류마다 어디로 가는지와 알림
// ---------------------------------------------------------------------------

describe('다) 섞인 종류를 한 번에 놓기', () => {
  it('도면 둘 + SHX 글꼴 + 펜 표(CTB): 도면은 탭으로 모두, SHX는 글꼴로(도면보다 먼저), CTB는 펜 표로 — 종류마다 있는 글로 알리고 「DWG·DXF 도면만」 오류 0', async () => {
    const bad: string[] = [];
    // CTB 묶기·읽기(Blob.stream·압축 흐름)는 jsdom Blob에 없다 — 이 시험 동안 Node Blob
    patch(globalThis, 'Blob', NodeBlob, local);
    const pia = await import('../../src/edit/filecmds/pia');
    const ctb = await pia.packPia(pia.ctbTextFromPens(pia.standardCtbPens('monochrome.ctb')!), 'CTB');
    const files = [file('가401.dxf', sample()), file('romans401.shx', tinyShx()), file('pen401.ctb', ctb.buffer.slice(0) as ArrayBuffer), file('나401.dxf', sample())];
    const drop = fire(view(), 'drop', transfer(['Files'], files));
    if (!drop.defaultPrevented) bad.push('drop을 막지 않음');
    const done = await until(() => others().length === 2 && lines().some((l) => l.startsWith('나401.dxf: DXF')));
    await settle();
    if (!done) bad.push(`도면 둘이 열리지 않음 — 탭 ${app.docs.map((d) => d.name)}`);
    const names = others().map((d) => d.name);
    if (names.join() !== '가401.dxf,나401.dxf') bad.push(`탭 차례 ${names}`);
    if (!app.text.shx?.has('romans401.shx')) bad.push('SHX를 글꼴로 등록하지 않음');
    if (!ctbByName('pen401.ctb')) bad.push('CTB를 펜 표로 등록하지 않음');
    const l = lines();
    const shxAt = l.indexOf('SHX 글꼴 1개를 불러왔습니다. 도면을 다시 그립니다.');
    const ctbAt = l.indexOf('플롯 스타일 표 pen401.ctb을(를) 불러왔습니다.');
    const dwgAt = l.findIndex((x) => x.startsWith('가401.dxf: DXF'));
    if (shxAt < 0) bad.push('SHX 불러옴 줄 없음');
    if (ctbAt < 0) bad.push('펜 표 불러옴 줄 없음');
    if (shxAt >= 0 && dwgAt >= 0 && shxAt > dwgAt) bad.push('SHX를 함께 놓은 도면보다 뒤에 불러옴(도면이 대체 글꼴로 먼저 그려짐)');
    for (const e of errs()) bad.push(`오류 줄: ${e}`);
    for (const e of toasts('error')) bad.push(`오류 알림: ${e}`);
    const wrong = openErrorInfo('file.unrecognized').message;
    if (l.some((x) => x.includes(wrong))) bad.push(`「${wrong}」가 남음`);
    if (!busy().hidden) bad.push('바쁨 막이 남음');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('읽지 못하는 SHX·CTB(폴더 꼴)·SHX가 아닌 .shx: 던지지 않고 있는 실패 글(명령행 오류 줄) — 열린 도면 그대로', async () => {
    const bad: string[] = [];
    patch(globalThis, 'Blob', NodeBlob, local);
    fire(view(), 'drop', transfer(['Files'], [file('없는401.shx', null), file('가짜401.shx', utf8('not a font')), file('없는401.ctb', null), file('가짜401.stb', utf8('PIAFILEVERSION_2.0,STBVER1,compress'))]));
    const done = await until(() => errs().length >= 2);
    await settle();
    if (!done) bad.push(`오류 줄 ${errs().length}개`);
    const want = ['SHX 글꼴로 읽을 수 있는 파일이 없습니다.', '플롯 스타일 표 파일을 읽지 못했습니다.'];
    if (errs().join('|') !== want.join('|')) bad.push(`오류 줄 ${errs().join(' | ')} — 바라는 것 ${want.join(' | ')}`);
    if (app.active !== st || others().length) bad.push('열린 도면이 바뀜');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('스크립트 둘을 한 번에: 둘 다 끝까지 차례로 돈다(둘째가 첫째를 바꾸지 않는다)', async () => {
    const bad: string[] = [];
    fire(view(), 'drop', transfer(['Files'], [file('가401.scr', utf8('LINE 401,0 411,0\n\n')), file('나401.scr', utf8('LINE 401,5 411,5\n\n'))]));
    const done = await until(() => finished('가401.scr') && finished('나401.scr'));
    await settle();
    if (!done) bad.push(`끝난 스크립트: ${['가401.scr', '나401.scr'].filter(finished).join(',') || '없음'}`);
    if (lineCount(st, 401, 0, 411, 0) !== 1) bad.push(`첫 스크립트 선 ${lineCount(st, 401, 0, 411, 0)}개`);
    if (lineCount(st, 401, 5, 411, 5) !== 1) bad.push(`둘째 스크립트 선 ${lineCount(st, 401, 5, 411, 5)}개`);
    for (const e of errs()) bad.push(`오류 줄: ${e}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 명령·스크립트·글 편집기가 진행 중일 때 놓기
// ---------------------------------------------------------------------------

describe('마) 진행 중에 놓기', () => {
  it('스크립트 + 도면(스크립트 먼저): 스크립트가 지금 도면에서 끝난 뒤 도면을 연다(새 도면에 남은 줄을 쓰지 않는다)', async () => {
    const bad: string[] = [];
    fire(view(), 'drop', transfer(['Files'], [file('다401.scr', utf8('LINE 401,10 411,10\n\n')), file('다401.dxf', sample())]));
    const done = await until(() => finished('다401.scr') && others().length === 1);
    await settle();
    if (!done) bad.push(`스크립트 끝 ${finished('다401.scr')} · 탭 ${app.docs.map((d) => d.name)}`);
    if (lineCount(st, 401, 10, 411, 10) !== 1) bad.push(`지금 도면의 스크립트 선 ${lineCount(st, 401, 10, 411, 10)}개`);
    for (const d of others()) if (lineCount(d, 401, 10, 411, 10)) bad.push(`새 도면 ${d.name}에 스크립트 선`);
    for (const e of errs()) bad.push(`오류 줄: ${e}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('명령이 점을 묻는 중 스크립트를 놓으면: 그 명령을 끝내고(*취소*) 스크립트를 처음부터 — 스크립트 줄이 그 명령의 입력으로 들어가지 않는다', async () => {
    const bad: string[] = [];
    void app.run('LINE');
    await settle();
    app.submitInput('500,500');
    await settle();
    if (app.pendingInput?.kind !== 'point') bad.push('LINE이 다음 점을 묻지 않음(시험 전제)');
    fire(view(), 'drop', transfer(['Files'], [file('라401.scr', utf8('LINE 401,20 411,20\n\n'))]));
    const done = await until(() => finished('라401.scr') || lines().some((l) => l.startsWith('스크립트 "라401.scr"') && l.includes('멈췄습니다')));
    await settle();
    if (!finished('라401.scr')) bad.push(`스크립트가 끝까지 돌지 않음(${done ? lines().filter((l) => l.includes('라401.scr')).join(' | ') : '시간 넘음'})`);
    if (lineCount(st, 401, 20, 411, 20) !== 1) bad.push(`스크립트 선 ${lineCount(st, 401, 20, 411, 20)}개`);
    if (touching(st, 500, 500)) bad.push('사용자 LINE(500,500)에 스크립트 점이 이어짐');
    if (!lines().includes('*취소*')) bad.push('앞 명령 취소 줄(*취소*) 없음');
    for (const e of errs()) bad.push(`오류 줄: ${e}`);
    if (app.pendingInput) bad.push(`물음이 남음: ${app.pendingInput.kind}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('글 편집기(MTEXT)가 열린 채 파일을 끌면 놓을 수 없음 — 새 탭 없음·편집기·명령 그대로, 확인하면 글은 지금 도면에(새 도면에 들어가지 않는다)', async () => {
    const bad: string[] = [];
    void app.run('MTEXT');
    await settle();
    app.submitInput('600,600');
    await settle();
    app.submitInput('660,580');
    if (!(await until(() => !!activeEditor()))) {
      bad.push('글 편집기가 열리지 않음(시험 전제)');
      expect(bad, bad.join('\n')).toEqual([]);
    }
    activeEditor()!.insertString('끌기401');
    const box = document.querySelector<HTMLElement>('.te-box')!;
    const dt = transfer(['Files'], [file('마401.dxf', sample())]);
    fire(box, 'dragenter', dt);
    const over = fire(box, 'dragover', dt);
    if (!over.defaultPrevented) bad.push('dragover를 막지 않음(브라우저가 파일로 옮겨 감)');
    if (dt.dropEffect !== 'none') bad.push(`dropEffect ${dt.dropEffect} — 놓을 수 없음 표시가 아님`);
    if (lit()) bad.push('덮개 켜짐');
    const drop = fire(box, 'drop', dt);
    if (!drop.defaultPrevented) bad.push('drop을 막지 않음');
    expect(await until(() => others().length > 0, 300)).toBe(false);
    await settle();
    if (others().length) bad.push(`새 탭 ${others().map((d) => d.name)}`);
    if (app.active !== st) bad.push('활성 도면이 바뀜');
    if (!activeEditor()) bad.push('글 편집기가 닫힘');
    if (app.busyCommand !== 'MTEXT') bad.push(`도는 명령 ${app.busyCommand} — MTEXT가 아님`);
    // 편집기 안 글 칸에는 다른 페이지 글을 놓을 수 있다(그 칸이 insertFromDrop으로 받는다)
    Object.defineProperty(box, 'isContentEditable', { configurable: true, value: true });
    if (fire(box, 'drop', transfer(['text/plain'])).defaultPrevented) bad.push('편집기에 글 놓기를 막음');
    activeEditor()?.confirm();
    expect(await until(() => app.docs.some((d) => mtextCount(d, '끌기401') > 0))).toBe(true);
    await settle();
    if (mtextCount(st, '끌기401') !== 1) bad.push(`지금 도면의 글 ${mtextCount(st, '끌기401')}개`);
    for (const d of others()) if (mtextCount(d, '끌기401')) bad.push(`새 도면 ${d.name}에 글이 들어감`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
