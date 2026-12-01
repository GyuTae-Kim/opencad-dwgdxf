// @vitest-environment jsdom
/**
 * 382차: 파일 끌어 놓기 견딤 감사(SKP 270·NC 254·STEP 268차와 같은 주제). 표는 docs/CHANGELOG.md 382차 절.
 * 창 끌기 처리(ui/shell.ts — dragenter·dragover·dragleave·drop)와 앱 안 끌기 둘(블록 팔레트·도면층 필터 MIME)이 실제 사용에서 엇나가는 경우:
 * 가) 시작 화면 놓기 칸 강조(.dropzone.drag)가 자식 칸 경계의 떠남마다 꺼져 깜박였고, 떠남을 보내지 않는 끝(Alt+Tab·탭 숨김·Safari 꼴)에는
 *     끌기가 끝난 뒤에도 남았다. 파일이 아닌 끌기(글·링크·블록 팔레트)에도 「파일을 여기에 끌어다 놓으십시오」 칸이 켜졌다 — 382차가 고침:
 *     파일을 끌 때만 켜고, 마지막으로 들어간 칸을 떠날 때·놓을 때·끌기 뒤 첫 포인터 움직임에 뗀다.
 * 나) 창 drop이 모든 끌기를 막아 다른 페이지의 글·링크를 명령행·대화 상자 글 칸·글 편집기에 놓아도 들어가지 않았다 — 382차가 고침:
 *     파일이 아닌 바깥 끌기를 글 칸에 놓으면 막지 않는다(브라우저가 넣는다). 앱 끌기(application/x-opencad-…)와 글 칸 밖은 지금처럼 막는다.
 * 다) 모달 상자가 열린 채 파일을 놓으면 뒤에서 새 도면 탭이 열려 상자가 옛 도면 값으로 남았다 — 382차가 고침: 모달이 열려 있으면 파일을 받지 않는다
 *     (놓을 수 없음 표시). 여러 파일·폴더·0바이트·안 여는 종류는 이미 있는 열기 실패 글로 끝나고 열린 탭은 그대로, 여는 중 또 놓기·명령이 도는 중 놓기는
 *     지금 꼴(차례대로 열림·명령은 조용히 끝남)을 고정한다.
 * jsdom에는 DragEvent·DataTransfer·Blob.arrayBuffer·isContentEditable이 없다 — 사건은 Event에 dataTransfer를 붙인 작은 가짜, 파일은 이름·크기·arrayBuffer만 가진 가짜.
 * 진짜 시작 길(src/editor.ts startEditor — lowmem381 꼴), 엔진은 가짜(워커처럼 빈 파일·DWG·DXF가 아닌 파일을 거절).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { openErrorInfo } from '../../src/app/openerror';
import { sessionFile } from '../../src/app/sessionfiles';
import { toast } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

/** 가짜 엔진 조절: hold가 있으면 열기가 그때까지 기다린다(여는 중 또 놓기) */
const ctl = vi.hoisted(() => ({ hold: null as null | Promise<void> }));

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    // 블록 팔레트가 그리기 영역에 끌기 듣개를 단다 — 진짜 칸(문서에 붙여 사건이 창까지 올라가게)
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
      if (ctl.hold) await ctl.hold;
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

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
/** 시험 하나가 붙인 칸(끝나면 뗀다) */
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
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
const sampleBytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
const sample = () => sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength) as ArrayBuffer;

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
/** 파일 가짜(이름·크기·arrayBuffer) — fail이면 읽기가 그 이름의 DOMException으로 거절(폴더 항목 꼴) */
function file(name: string, bytes: ArrayBuffer | null, fail?: string): File {
  return {
    name,
    size: bytes?.byteLength ?? 0,
    type: '',
    arrayBuffer: async () => {
      if (fail || !bytes) throw new DOMException('A requested file or directory could not be found.', fail ?? 'NotFoundError');
      return bytes.slice(0);
    },
  } as unknown as File;
}

const zone = () => document.querySelector<HTMLElement>('.dropzone')!;
const lit = () => zone().classList.contains('drag');
const busy = () => document.querySelector<HTMLElement>('.busy')!;
const view = () => app.view.el as unknown as HTMLElement;

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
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
  ctl.hold = null;
});

afterEach(async () => {
  closeDialogs();
  app.cancel(true);
  await settle();
  ctl.hold = null;
  // 시험이 연 도면은 닫고 견본 도면으로 돌아간다(모듈 안 상태 — 열린 탭·놓기 칸 강조가 다음 시험으로 새지 않게)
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
// 가) 놓기 칸 강조
// ---------------------------------------------------------------------------

describe('가) 시작 화면 놓기 칸 강조 — 파일을 끄는 동안만, 끝나면 뗀다', () => {
  it('자식 칸 경계(들어감이 떠남보다 먼저)를 지나도 꺼지지 않고, 마지막으로 들어간 칸을 떠나면(창 밖) 뗀다', () => {
    const kids = [...zone().children] as HTMLElement[];
    expect(kids.length, '놓기 칸 자식(아이콘·글·단추)').toBeGreaterThanOrEqual(3);
    const dt = transfer(['Files']);
    fire(kids[1]!, 'dragenter', dt);
    fire(kids[1]!, 'dragover', dt);
    expect(lit(), '켜짐').toBe(true);
    fire(kids[kids.length - 1]!, 'dragenter', dt);
    fire(kids[1]!, 'dragleave', dt);
    expect(lit(), '자식 칸 경계 — 옛 칸 떠남').toBe(true);
    fire(kids[kids.length - 1]!, 'dragover', dt);
    fire(zone(), 'dragenter', dt);
    fire(kids[kids.length - 1]!, 'dragleave', dt);
    expect(lit(), '부모 칸으로 돌아옴').toBe(true);
    // 창 밖으로 — 마지막으로 들어간 칸의 떠남
    fire(zone(), 'dragleave', dt);
    expect(lit(), '창 밖').toBe(false);
  });

  it('Esc로 그만두면(지금 칸의 떠남) 뗀다', () => {
    const dt = transfer(['Files']);
    fire(zone(), 'dragenter', dt);
    fire(zone(), 'dragover', dt);
    expect(lit()).toBe(true);
    fire(zone(), 'dragleave', dt);
    expect(lit()).toBe(false);
  });

  it('떠남이 오지 않는 끝(Alt+Tab·탭 숨김·Safari 꼴)은 끌기 뒤 첫 포인터 움직임에 뗀다(끄는 동안에는 포인터 사건이 없다)', () => {
    const dt = transfer(['Files']);
    fire(zone(), 'dragenter', dt);
    fire(zone(), 'dragover', dt);
    expect(lit()).toBe(true);
    window.dispatchEvent(new Event('pointermove'));
    expect(lit(), '끌기 뒤 첫 포인터 움직임').toBe(false);
    // 다음 끌기도 그대로 켜지고 놓으면 뗀다(파일 없는 놓기 — 열 것 없음)
    fire(zone(), 'dragenter', dt);
    fire(zone(), 'dragover', dt);
    expect(lit()).toBe(true);
    fire(zone(), 'drop', transfer(['Files']));
    expect(lit(), '놓으면 뗌').toBe(false);
  });

  it('파일이 아닌 끌기(다른 페이지의 글·링크·그림 글)에는 「파일을 여기에 끌어다 놓으십시오」 칸을 켜지 않는다', () => {
    for (const types of [['text/plain'], ['text/uri-list', 'text/plain'], ['text/html', 'text/plain']]) {
      const dt = transfer(types);
      fire(zone(), 'dragenter', dt);
      const over = fire(zone(), 'dragover', dt);
      expect(lit(), types.join(',')).toBe(false);
      // 글 칸 밖이라 지금처럼 막는다(링크·그림 주소로 옮겨 가지 않게)
      expect(over.defaultPrevented, types.join(',')).toBe(true);
      fire(zone(), 'dragleave', dt);
    }
  });

  it('놓기 칸은 누름 단추(키보드로 닿음) — 끌기 사건이 초점을 옮기거나 가두지 않는다', () => {
    expect(zone().getAttribute('role')).toBe('button');
    expect(zone().tabIndex).toBe(0);
    const before = document.activeElement;
    const dt = transfer(['Files']);
    fire(zone(), 'dragenter', dt);
    fire(zone(), 'dragover', dt);
    fire(zone(), 'dragleave', dt);
    expect(document.activeElement).toBe(before);
  });
});

// ---------------------------------------------------------------------------
// 나) 파일이 아닌 끌기를 글 칸에 — 브라우저가 글을 넣게, 앱 끌기·글 칸 밖은 막는다
// ---------------------------------------------------------------------------

describe('나) 다른 페이지의 글·링크를 글 칸에 놓기', () => {
  const TEXT = [['text/plain'], ['text/uri-list', 'text/plain'], ['text/html', 'text/plain']];

  it('명령행: 글·링크·서식 글을 놓으면 막지 않는다(브라우저가 글을 넣는다)', () => {
    const input = app.cmd.input as HTMLInputElement;
    expect(input.isConnected).toBe(true);
    for (const types of TEXT) {
      expect(fire(input, 'dragover', transfer(types)).defaultPrevented, `dragover ${types}`).toBe(false);
      expect(fire(input, 'drop', transfer(types)).defaultPrevented, `drop ${types}`).toBe(false);
    }
  });

  it('글 편집기 칸(contenteditable — 그 칸이 insertFromDrop으로 서식 없는 글을 받는다): 안쪽 글자 칸에 놓아도 막지 않는다', () => {
    const box = document.body.appendChild(document.createElement('div'));
    box.setAttribute('contenteditable', 'true');
    const span = box.appendChild(document.createElement('span'));
    // jsdom에는 isContentEditable이 없다 — 브라우저처럼 그 칸과 자손이 true
    for (const el of [box, span]) Object.defineProperty(el, 'isContentEditable', { configurable: true, value: true });
    local.push(() => box.remove());
    for (const types of TEXT) expect(fire(span, 'drop', transfer(types)).defaultPrevented, `${types}`).toBe(false);
  });

  it('글 칸 밖(그리기 영역)·확인란·읽기 전용·막힌 칸에 놓은 글은 지금처럼 막는다', () => {
    const box = document.body.appendChild(document.createElement('div'));
    local.push(() => box.remove());
    const check = box.appendChild(document.createElement('input'));
    check.type = 'checkbox';
    const ro = box.appendChild(document.createElement('input'));
    ro.readOnly = true;
    const off = box.appendChild(document.createElement('input'));
    off.disabled = true;
    for (const el of [view(), check, ro, off])
      for (const types of TEXT) {
        expect(fire(el, 'dragover', transfer(types)).defaultPrevented, `${el.tagName} ${types}`).toBe(true);
        expect(fire(el, 'drop', transfer(types)).defaultPrevented, `${el.tagName} ${types}`).toBe(true);
      }
  });

  it('앱 끌기(도면층 필터 MIME)를 글 칸에 놓으면 지금처럼 막고 dropEffect는 바꾸지 않는다', () => {
    const input = app.cmd.input as HTMLInputElement;
    const dt = transfer(['application/x-opencad-layers', 'text/plain']);
    expect(fire(input, 'dragover', dt).defaultPrevented).toBe(true);
    expect(dt.dropEffect).toBe('copy');
    expect(fire(input, 'drop', dt).defaultPrevented).toBe(true);
    expect(lit()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 블록 팔레트(앱 안 끌기) — 그대로
// ---------------------------------------------------------------------------

describe('블록 팔레트 끌기 — 그리기 영역에 놓으면 그 자리에 넣고, 글 칸·놓기 칸은 건드리지 않는다', () => {
  it('진짜 팔레트 항목을 끌어: 그리기 영역 dragover는 팔레트가 copy, 놓기 칸은 꺼짐, 명령행에 놓으면 막음(블록 이름이 들어가지 않음), 그리기 영역에 놓으면 넣기 명령', async () => {
    void app.run('BLOCKSPALETTE');
    await settle();
    local.push(() => void app.run('BLOCKSPALETTECLOSE'));
    const item = document.querySelector<HTMLElement>('.bp-item');
    expect(item, '견본 도면 블록 항목').not.toBeNull();
    const dt = transfer();
    fire(item!, 'dragstart', dt);
    expect(dt.types, '팔레트가 넣은 끌기 자료').toContain('text/plain');
    // 명령행에 놓기 — 앱 끌기라 막는다
    const input = app.cmd.input as HTMLInputElement;
    expect(fire(input, 'dragover', dt).defaultPrevented, '명령행 dragover').toBe(true);
    expect(fire(input, 'drop', dt).defaultPrevented, '명령행 drop').toBe(true);
    // 그리기 영역 — 팔레트 처리기가 copy, 창은 바꾸지 않고 놓기 칸도 켜지 않는다
    dt.dropEffect = 'move';
    fire(view(), 'dragenter', dt);
    const over = fire(view(), 'dragover', dt);
    expect(over.defaultPrevented).toBe(true);
    expect(dt.dropEffect).toBe('copy');
    expect(lit(), '앱 끌기에 파일 놓기 칸').toBe(false);
    // 명령행 놓기(위)가 팔레트의 끌던 항목을 지우지 않았다 — 그리기 영역에 놓으면 넣기 명령
    fire(item!, 'dragstart', dt);
    const drop = fire(view(), 'drop', dt);
    expect(drop.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(lines()).toContain('명령: ADCADD'), { timeout: 3000 });
    fire(item!, 'dragend', dt);
    app.cancel(true);
    await settle();
  });
});

// ---------------------------------------------------------------------------
// 다) 여러 파일·폴더·0바이트·안 여는 종류, 여는 중·명령 중·모달 상자 열린 채 놓기
// ---------------------------------------------------------------------------

describe('다) 놓은 파일 열기', () => {
  it('보통: 파일 하나를 그리기 영역에 놓으면 새 탭으로 열린다(바쁨 막 걷힘)', async () => {
    const ev = fire(view(), 'drop', transfer(['Files'], [file('하나.dxf', sample())]));
    expect(ev.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(app.docs).toHaveLength(2), { timeout: 3000 });
    await settle();
    expect(app.active?.name).toBe('하나.dxf');
    expect(busy().hidden).toBe(true);
  });

  it('여러 파일(도면·0바이트·그림·SKP·폴더)을 한 번에: 도면은 열리고 나머지는 이미 있는 열기 실패 글로 — 열린 탭 그대로, sessionfiles는 놓은 파일을 기억', async () => {
    const files = [file('둘째.dxf', sample()), file('빈.dxf', new ArrayBuffer(0)), file('사진.png', new Uint8Array([137, 80, 78, 71]).buffer), file('모형.skp', new Uint8Array([1, 2, 3]).buffer), file('폴더', null, 'NotFoundError')];
    fire(view(), 'drop', transfer(['Files'], files));
    await vi.waitFor(() => expect(errs()).toHaveLength(4), { timeout: 3000 });
    await settle();
    expect(app.docs.map((d) => d.name)).toEqual(['opencad-sample.dxf', '둘째.dxf']);
    expect(errs()).toEqual([
      `빈.dxf — ${openErrorInfo('file.empty').message}`,
      `사진.png — ${openErrorInfo('file.unrecognized').message}`,
      `모형.skp — ${openErrorInfo('file.unrecognized').message}`,
      `폴더 — ${openErrorInfo('read').message}`,
    ]);
    expect(busy().hidden, '바쁨 막 걷힘').toBe(true);
    expect(sessionFile('둘째.dxf'), '외부 참조 찾기용 기억').not.toBeNull();
  });

  it('여는 중에 또 놓기: 둘 다 차례대로 열리고 바쁨 막은 마지막 열기가 끝나야 걷힌다(373차 꼴)', async () => {
    let release!: () => void;
    ctl.hold = new Promise<void>((r) => (release = r));
    fire(view(), 'drop', transfer(['Files'], [file('가.dxf', sample())]));
    await settle();
    fire(view(), 'drop', transfer(['Files'], [file('나.dxf', sample())]));
    await settle();
    expect(busy().hidden, '여는 중').toBe(false);
    ctl.hold = null;
    release();
    await vi.waitFor(() => expect(app.docs).toHaveLength(3), { timeout: 3000 });
    await settle();
    expect(app.docs.map((d) => d.name).sort()).toEqual(['opencad-sample.dxf', '가.dxf', '나.dxf'].sort());
    expect(busy().hidden).toBe(true);
  });

  it('명령이 점을 묻는 중에 놓기: 새 탭이 열리면 그 명령은 끝나고(activate → cancel) 물음이 남지 않는다', async () => {
    void app.run('LINE');
    await settle();
    expect(app.pendingInput?.kind).toBe('point');
    fire(view(), 'drop', transfer(['Files'], [file('셋째.dxf', sample())]));
    await vi.waitFor(() => expect(app.docs).toHaveLength(2), { timeout: 3000 });
    await settle();
    expect(app.pendingInput).toBeNull();
    expect(app.busyCommand).toBeNull();
  });

  it('모달 상자(문자 스타일)가 열린 채 파일을 끌면 놓을 수 없음(dropEffect none)이고 놓아도 새 탭을 열지 않는다 — 상자는 지금 도면 그대로, 상자 안 글 칸 글 놓기는 됨', async () => {
    void app.run('STYLE');
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"][aria-modal="true"]')).not.toBeNull(), { timeout: 5000 });
    const box = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')!;
    const f = file('넷째.dxf', sample());
    const dt = transfer(['Files'], [f]);
    fire(box, 'dragenter', dt);
    const over = fire(box, 'dragover', dt);
    expect(over.defaultPrevented, '브라우저가 파일로 옮겨 가지 않게').toBe(true);
    expect(dt.dropEffect, '놓을 수 없음 표시').toBe('none');
    expect(lit(), '놓기 칸').toBe(false);
    const drop = fire(box, 'drop', dt);
    expect(drop.defaultPrevented).toBe(true);
    await settle();
    await settle();
    expect(app.docs, '새 탭 없음').toEqual([st]);
    expect(app.active).toBe(st);
    expect(box.isConnected, '상자 그대로').toBe(true);
    // 상자 안 글 칸(높이)에는 다른 페이지 글을 놓을 수 있다
    const height = box.querySelector<HTMLInputElement>('input[aria-label="높이"]');
    expect(height).not.toBeNull();
    expect(fire(height!, 'drop', transfer(['text/plain'])).defaultPrevented).toBe(false);
    // 상자를 닫으면 다시 받는다
    closeDialogs();
    app.cancel(true);
    await settle();
    fire(view(), 'drop', transfer(['Files'], [f]));
    await vi.waitFor(() => expect(app.docs).toHaveLength(2), { timeout: 3000 });
  });
});
