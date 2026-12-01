// @vitest-environment jsdom
/**
 * 397차: 처리하지 않은 약속 거절·잡히지 않은 오류 전수 감사(STEP 286·NC 274차와 같은 주제). 표는 docs/CHANGELOG.md 397차 절.
 * 명령 안의 거절은 명령 틀(app.ts run — 「오류: …」·*취소*, finally로 진행 상태를 푼다)이 잡고, 명령 밖의 일은 reportFailure·각 함수의 try가 잡는다.
 * 남은 어김은 모두 「사용자가 고른 파일을 읽지 못함」(옮김·지움 — 브라우저는 고른 뒤 읽을 때 NotFoundError로 거절한다)을 `void`로 버린 자리였다.
 * 가) 파일 열기(파일 고르기·끌어 놓기·연결 프로그램)로 고른 스크립트(.scr)·AutoLISP(.lsp) 파일을 읽지 못하면 그 파일을 도면처럼 「파일을 읽지 못했습니다.」로
 *     알리고 함께 고른 도면은 연다(397차가 고침 — 전에는 거절이 버려져 아무 글 없이 끝나고 남은 파일도 열지 않았다).
 * 나) SHXFONTS 「파일 고르기…」로 고른 SHX를 읽지 못하면 「SHX 글꼴로 읽을 수 있는 파일이 없습니다.」(397차가 고침 — 전에는 아무 글 없음).
 * 다) 외부 참조 「파일 고르기…」로 고른, 도면이 찾는 PDF를 읽지 못하면 「…은(는) 읽을 수 없는 PDF입니다」(397차가 고침 — 휴대폰 참조 고르기와 같은 함수).
 * 라) CONVERTPSTYLES의 「STB 파일 불러오기…」로 고른 파일을 읽지 못하면 「…(STB)을(를) 읽지 못했습니다.」로 명령이 끝난다(397차가 고침 — 전에는 고르기 약속이
 *     끝나지 않아 아무 글 없이 명령이 진행 중으로 남았다 — 플롯 「플롯 스타일 불러오기」도 같은 함수).
 * 시험마다 잡히지 않은 거절(process unhandledRejection)·창 오류가 0인지도 본다. 진짜 시작 길(src/editor.ts startEditor — twotabs396 꼴), 가짜 화면·글꼴·엔진.
 * 파일 고르기 창(input[type=file].click())은 고를 파일을 차례로 넘기는 가짜로 바꾼다. 파일 끝에 모든 가짜·spy를 되돌린다. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { pickCtbFiles } from '../../src/app/ctblib';
import { DocState } from '../../src/app/docstate';
import { linkPdfFiles } from '../../src/app/refs';
import { readShx } from '../../src/app/shxfonts';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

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
    async save(): Promise<{ data: Uint8Array }> {
      return { data: new Uint8Array([48, 10]) };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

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
/** 약속을 마감 안에서 기다린다(넘으면 'timeout', 거절이면 'rejected: …') */
async function within<T>(p: Promise<T>, ms = 2000): Promise<T | string> {
  return Promise.race([p.catch((e: unknown) => `rejected: ${e instanceof Error ? e.message : String(e)}`), new Promise<string>((r) => setTimeout(() => r('timeout'), ms))]);
}

/** 잡히지 않은 거절·창 오류 */
const unhandled: string[] = [];
const onRejection = (r: unknown): void => void unhandled.push(`unhandledRejection ${r instanceof Error ? `${r.name}: ${r.message}` : String(r)}`);
const onError = (e: ErrorEvent): void => void unhandled.push(`error ${e.message}`);
/** 버려진 거절을 Node가 알릴 때까지(마이크로태스크를 비운 뒤 한 바퀴) */
async function drain(): Promise<void> {
  await quiet();
  await new Promise((r) => setTimeout(r, 30));
  await quiet();
}

/** 고른 뒤 읽을 수 없게 된 파일(옮김·지움 — 브라우저는 읽을 때 NotFoundError로 거절) */
function goneFile(name: string): File {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: () => Promise.reject(new DOMException('A requested file or directory could not be found.', 'NotFoundError')) });
  return f;
}
function sampleFile(): File {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  const f = new File([new Uint8Array(buf)], 'opencad-sample.dxf');
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => buf.slice(0) });
  return f;
}

/** 다음 파일 고르기 창들이 고를 파일(차례로 — 비었으면 고르기를 그만둔다) */
let picks: File[][] = [];
const realClick = HTMLInputElement.prototype.click;
function fakeClick(this: HTMLInputElement): void {
  if (this.type !== 'file') return realClick.call(this);
  const files = picks.shift();
  setTimeout(() => {
    if (!files) {
      this.dispatchEvent(new Event('cancel'));
      return;
    }
    Object.defineProperty(this, 'files', { configurable: true, value: files });
    this.dispatchEvent(new Event('change'));
  }, 0);
}

let app: App;
const cmdText = (): string => app.cmd.historyText();
/** 그 뒤에 명령행에 더한 글 */
const since = (before: string): string => {
  const t = cmdText();
  return t.startsWith(before) ? t.slice(before.length) : t;
};
const dialogOf = (title: string): HTMLElement | null => document.querySelector<HTMLElement>(`.dialog[aria-label="${title}"]`);
/** 상자 아래 단추 누르기(없으면 false) */
function press(box: HTMLElement | null, label: string): boolean {
  const b = [...(box?.querySelectorAll<HTMLButtonElement>('footer button') ?? [])].find((x) => x.textContent === label);
  b?.click();
  return !!b;
}

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(HTMLInputElement.prototype, 'click', fakeClick);
  patch(Element.prototype, 'setPointerCapture', () => {});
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
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  // 이미지 잇기가 읽는 그림 한도(가짜 화면에는 WebGL 문맥이 없다)
  patch(app.view.renderer, 'gl', { MAX_TEXTURE_SIZE: 3379, getParameter: () => 4096 });
  await quiet();
});

afterAll(async () => {
  picks = [];
  app?.cancel(true);
  document.querySelectorAll('.dialog-back').forEach((d) => d.remove());
  for (const d of [...(app?.docs ?? [])]) await app.close(d, true);
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

describe('397차 처리하지 않은 약속 거절', () => {
  it('가) 파일 고르기로 연 스크립트·AutoLISP 파일을 읽지 못하면 그 파일을 알리고 함께 고른 도면은 연다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const before = cmdText();
    const docs = app.docs.length;
    // 시작 화면·「열기…」가 쓰는 앱의 파일 칸(shell fileInput)에 세 파일을 고른 것처럼
    const input = document.querySelector<HTMLInputElement>('#app input[type="file"]');
    if (!input) fails.push('앱의 파일 고르기 칸이 없음');
    else {
      Object.defineProperty(input, 'files', { configurable: true, value: [goneFile('setup397.scr'), goneFile('tools397.lsp'), sampleFile()] });
      input.dispatchEvent(new Event('change'));
    }
    const opened = await until(() => app.docs.length > docs);
    await drain();
    if (input) Reflect.deleteProperty(input, 'files');
    const log = since(before);
    if (!opened) fails.push('함께 고른 도면(opencad-sample.dxf)을 열지 않음 — 앞 파일의 읽기 거절에서 멈춤');
    for (const n of ['setup397.scr', 'tools397.lsp']) if (!log.includes(`${n} — 파일을 읽지 못했습니다.`)) fails.push(`${n}: 명령행에 「${n} — 파일을 읽지 못했습니다.」가 없음`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('나) SHXFONTS 「파일 고르기…」로 고른 SHX를 읽지 못하면 「SHX 글꼴로 읽을 수 있는 파일이 없습니다.」', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    // 함수: 못 읽은 파일은 건너뛰고 거절하지 않는다(휴대폰 참조 고르기도 이것을 먼저 부른다)
    const got = await within(readShx([goneFile('romans397.shx')]));
    if (!Array.isArray(got) || got.length) fails.push(`readShx(못 읽는 SHX) → ${JSON.stringify(got)} — 빈 목록이 아님`);
    const before = cmdText();
    await app.run('SHXFONTS');
    const box = dialogOf('SHX 글꼴');
    picks = [[goneFile('romans397.shx')]];
    if (!press(box, '파일 고르기…')) fails.push('「SHX 글꼴」 상자의 「파일 고르기…」 단추가 없음');
    const told = await until(() => since(before).includes('SHX 글꼴로 읽을 수 있는 파일이 없습니다.'));
    await drain();
    if (!told) fails.push('명령행에 「SHX 글꼴로 읽을 수 있는 파일이 없습니다.」가 없음');
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    picks = [];
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('다) 외부 참조 「파일 고르기…」로 고른, 도면이 찾는 PDF를 읽지 못하면 「읽을 수 없는 PDF」로 알린다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const got = await within(linkPdfFiles(app, [goneFile('gone397.pdf')]));
    if (typeof got === 'string' || got.linked.length || !got.failed.includes('gone397.pdf')) fails.push(`linkPdfFiles(못 읽는 PDF) → ${JSON.stringify(got)} — failed에 없음`);
    const st = app.active;
    const handle = 'F397';
    if (!st) fails.push('열린 도면이 없음(가가 연 도면)');
    else st.doc.objects.set(handle, { type: 'PDFDEFINITION', handle, fileName: 'plan397.pdf', name: '1' } as never);
    const before = cmdText();
    await app.run('EXTERNALREFERENCES');
    picks = [[goneFile('plan397.pdf')]];
    if (!press(dialogOf('외부 참조'), '파일 고르기…')) fails.push('「외부 참조」 상자의 「파일 고르기…」 단추가 없음');
    const told = await until(() => since(before).includes('읽을 수 없는 PDF입니다'));
    await drain();
    st?.doc.objects.delete(handle);
    if (!told || !since(before).includes('plan397.pdf은(는) 읽을 수 없는 PDF입니다(암호가 걸렸거나 손상됨).')) fails.push('명령행에 「plan397.pdf은(는) 읽을 수 없는 PDF입니다(암호가 걸렸거나 손상됨).」가 없음');
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    picks = [];
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('라) CONVERTPSTYLES 「STB 파일 불러오기…」로 고른 파일을 읽지 못하면 알리고 명령이 끝난다', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    // 함수: 못 읽은 파일은 건너뛰고 늘 끝난다(플롯 「플롯 스타일 불러오기」도 이것)
    picks = [[goneFile('gone397.ctb')]];
    const got = await within(pickCtbFiles());
    if (!Array.isArray(got) || got.length) fails.push(`pickCtbFiles(못 읽는 파일) → ${JSON.stringify(got)} — 빈 목록으로 끝나지 않음`);
    const before = cmdText();
    void app.run('CONVERTPSTYLES');
    if (!(await until(() => !!dialogOf('플롯 스타일 변환')))) fails.push('「플롯 스타일 변환」 물음이 없음');
    press(dialogOf('플롯 스타일 변환'), '확인');
    if (!(await until(() => !!dialogOf('이름 있는 플롯 스타일 테이블 선택')))) fails.push('「이름 있는 플롯 스타일 테이블 선택」 상자가 없음');
    else {
      const box = dialogOf('이름 있는 플롯 스타일 테이블 선택')!;
      const sel = box.querySelector<HTMLSelectElement>('select');
      if (!sel) fails.push('STB 고르기 칸이 없음');
      else {
        sel.value = 'load';
        sel.dispatchEvent(new Event('change'));
      }
      picks = [[goneFile('named397.stb')]];
      press(box, '확인');
    }
    const ended = await until(() => app.busyCommand === null);
    await drain();
    if (!ended) fails.push(`명령이 끝나지 않고 ${app.busyCommand} 진행 중으로 남음`);
    if (!since(before).includes('이름 있는 플롯 스타일 테이블(STB)을 읽지 못했습니다.')) fails.push('명령행에 「이름 있는 플롯 스타일 테이블(STB)을 읽지 못했습니다.」가 없음');
    const left = document.querySelectorAll('body > input[type="file"]').length;
    if (left) fails.push(`숨은 파일 고르기 칸 ${left}개가 남음`);
    if (unhandled.length) fails.push(`잡히지 않은 거절·오류 ${unhandled.length}: ${unhandled.join(' / ')}`);
    picks = [];
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
