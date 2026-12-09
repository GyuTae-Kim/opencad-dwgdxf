// @vitest-environment jsdom
/**
 * 「공유용 HTML로 저장」(다섯 앱 공통 사양 — 만들기는 opencad-site-kit/share-html, 화면 몫은 src/app/sharehtml.ts·save.ts saveDefaultBytes).
 * 진짜 시작 길(src/editor.ts startEditor — openurl 꼴 가짜: 화면·엔진(진짜 읽기, 저장은 정한 바이트)·글꼴)에서
 *  가) 앱 메뉴(A): 열린 도면이 있을 때만 「다른 이름으로 저장…」 다음 줄
 *  나) 확인 상자: 안내(받는 사람이 설치 없이 보는 HTML 하나·앱은 인터넷에서)·개인정보 한 줄·만들 파일 이름, 「취소」·Esc면 아무것도 쓰지 않음
 *  다) 저장: 「저장」(QSAVE)과 같은 형식·버전으로 엔진이 쓴 바이트를 품는다(DXF는 DXF, DWG는 DWG, 새 도면은 다른 이름으로 저장 기본 DWG 2018),
 *      이름 = 저장 이름 + .html, 화면 언어, 내려받기·방문 통계 html 한 번, 도면의 저장 상태·이름은 그대로
 *  라) 오류: 빈 파일·200 MB 넘음은 까닭 글, 그 밖은 저장 실패 글(알림 하나) — 내려받기·통계 없음
 *  마) 새 글이 네 언어로 옮겨진다
 * 바깥 망 0(공유 모듈은 진짜를 감싸 입력을 센다 — gzip 길은 site-kit 시험 몫). 파일 끝에 가짜를 원래 서술자로 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { trackExport } from 'opencad-site-kit/analytics';
import { shareHtml, type ShareHtmlInput } from 'opencad-site-kit/share-html';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { download } from '../../src/app/export';
import { failureLine } from '../../src/app/openerror';
import { SHARE_HTML_ERRORS, SHARE_HTML_NOTE, SHARE_HTML_PRIVACY, saveShareHtml } from '../../src/app/sharehtml';
import { closeMenu, toast } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { translate } from '../../site/i18n.mjs';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 엔진 저장: 부른 인자와 돌려줄 것(시험마다) */
const saving = vi.hoisted(() => ({
  calls: [] as [number, string, string, boolean][],
  bytes: new Uint8Array([48, 10, 83, 69, 67, 84, 73, 79, 78, 10, 48, 10, 69, 79, 70, 10]),
  impl: null as null | (() => Promise<unknown>),
}));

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
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readCadFile } = await import('../../src/io/index');
  let docId = 0;
  // 워커 대신 진짜 읽기로 문서를 돌려주고, 저장은 정한 바이트(부른 형식·버전을 적는다)
  class SampleEngine extends FakeEngine {
    async open(name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readCadFile(new Uint8Array(data), name), readMs: 0, model: { ms: 0 } };
    }
    // 새 도면(NEW): 만든 문서를 그대로 받는다
    async adopt(_name: string, doc: unknown) {
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
    }
    async save(id: number, format: string, version: string, binary = false) {
      saving.calls.push([id, format, version, binary]);
      return saving.impl ? saving.impl() : { data: saving.bytes.slice(), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...real, EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => {
  const real = await orig<typeof import('../../src/app/ui/dom')>();
  return { ...real, toast: vi.fn(real.toast) };
});
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));
// 내려받기(jsdom은 객체 주소를 만들지 못한다)·방문 통계는 받아 적기만
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: vi.fn() }));
vi.mock('opencad-site-kit/analytics', async (orig) => ({ ...(await orig<object>()), trackExport: vi.fn() }));
// 공유 모듈: 입력을 센다. 까닭 오류(빈 파일·한도)는 진짜가 던지고, 만들기는 진짜 글 틀(shareHtmlText — gzip 없이)로
vi.mock('opencad-site-kit/share-html', async (orig) => {
  const real = await orig<typeof import('opencad-site-kit/share-html')>();
  return {
    ...real,
    shareHtml: vi.fn(async (input: ShareHtmlInput) => {
      const size = (input.data as Uint8Array).byteLength;
      if (!size || size > real.SHARE_HTML_MAX_BYTES) return real.shareHtml(input);
      const { shareHtmlText, toBase64 } = real;
      const html = shareHtmlText({ ...input, payload: toBase64(input.data as Uint8Array), encoding: 'identity', size });
      return new Blob([html], { type: 'text/html;charset=utf-8' });
    }),
  };
});

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const intervals: unknown[] = [];
const frames: FrameRequestCallback[] = [];
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.length; i++) for (const f of frames.splice(0)) f(0);
}
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

let app: App;
const busy = () => (app.ui as unknown as { busy: HTMLElement }).busy;
const dialogBox = (name: string) => document.querySelector<HTMLElement>(`.dialog[aria-label="${name}"]`);
const footerButton = (box: Element | null, label: string) => [...(box?.querySelectorAll<HTMLButtonElement>('footer button') ?? [])].find((b) => b.textContent === label);
const shareBox = () => dialogBox('공유용 HTML로 저장');
const menuLabels = () => [...document.querySelectorAll<HTMLButtonElement>('.menu button[role="menuitem"]')].map((b) => b.textContent ?? '');
const menuItem = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.menu button[role="menuitem"]')].find((b) => b.textContent === label);
const errorToasts = () => vi.mocked(toast).mock.calls.filter((c) => c[1] === 'error').map((c) => String(c[0]));
const ITEM = '공유용 HTML로 저장…';

beforeAll(async () => {
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await settle();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  flushFrames();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  saving.calls.length = 0;
  saving.impl = null;
  vi.mocked(download).mockClear();
  vi.mocked(trackExport).mockClear();
  vi.mocked(shareHtml).mockClear();
  vi.mocked(toast).mockClear();
  unhandled.length = 0;
});

afterEach(async () => {
  await settle();
  flushFrames();
  closeMenu();
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  for (const t of Array.from(document.querySelectorAll('.toast'))) t.remove();
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  history.replaceState(null, '', '/');
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
  expect(busy().hidden, '여는 중 상자가 남지 않음').toBe(true);
});

/** 예제 DXF를 이름 name으로 연다(파일을 고른 것처럼) */
async function openPlan(name = 'plan.dxf'): Promise<DocState> {
  const st = await app.openFile(name, sample.slice(0), 'local');
  await settle();
  expect(st, '도면 열기').toBeTruthy();
  return st!;
}

/** 앱 메뉴의 줄을 눌러 확인 상자를 띄운다(공유 모듈을 받은 뒤 뜬다) */
async function openBox(): Promise<HTMLElement> {
  document.querySelector<HTMLButtonElement>('.app-button')!.click();
  menuItem(ITEM)!.click();
  await vi.waitFor(() => expect(shareBox()).toBeTruthy());
  return shareBox()!;
}

/** 공유 흐름을 시작해 상자가 뜰 때까지 — 일 약속을 함께 돌려준다(끝까지 기다릴 때) */
async function begin(): Promise<{ job: Promise<void>; box: HTMLElement }> {
  const job = saveShareHtml(app);
  await vi.waitFor(() => expect(shareBox()).toBeTruthy());
  return { job, box: shareBox()! };
}

/** 상자의 「저장」을 누르고 끝날 때까지 */
async function save(): Promise<void> {
  const { job, box } = await begin();
  footerButton(box, '저장')!.click();
  await job;
  await settle();
}

// ---------------------------------------------------------------------------
// 가) 메뉴 자리
// ---------------------------------------------------------------------------

describe('가) 앱 메뉴 — 열린 도면이 있을 때만', () => {
  it('도면이 없으면 줄이 없고, 열면 「다른 이름으로 저장…」 바로 다음 — 누르면 확인 상자', async () => {
    document.querySelector<HTMLButtonElement>('.app-button')!.click();
    expect(menuLabels()).not.toContain(ITEM);
    closeMenu();
    await openPlan();
    document.querySelector<HTMLButtonElement>('.app-button')!.click();
    const labels = menuLabels();
    // 「다른 이름으로 저장…」 줄 글에는 키 안내(Ctrl+Shift+S)가 붙는다
    expect(labels.indexOf(ITEM)).toBe(labels.findIndex((l) => l.startsWith('다른 이름으로 저장…')) + 1);
    closeMenu();
    await openBox();
  });
});

// ---------------------------------------------------------------------------
// 나) 확인 상자
// ---------------------------------------------------------------------------

describe('나) 확인 상자 — 안내·개인정보 한 줄·파일 이름, 취소·Esc는 아무것도 쓰지 않음', () => {
  it('글과 단추, 만들 파일 이름(저장 이름 + .html — 번역 안 함)', async () => {
    await openPlan();
    const box = await openBox();
    const lines = [...box.querySelectorAll('.body p')].map((p) => p.textContent);
    expect(lines).toEqual([SHARE_HTML_NOTE, SHARE_HTML_PRIVACY, 'plan.dxf.html']);
    expect(box.querySelector('.share-html-name')?.getAttribute('translate')).toBe('no');
    expect([...box.querySelectorAll('footer button')].map((b) => b.textContent)).toEqual(['저장', '취소']);
    expect(document.activeElement).toBe(footerButton(box, '저장'));
  });

  it('「취소」·Esc: 엔진 저장·내려받기·통계 0', async () => {
    await openPlan();
    for (const how of ['취소', 'Esc'] as const) {
      const { job, box } = await begin();
      if (how === '취소') footerButton(box, '취소')!.click();
      else document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await job;
      await settle();
      expect(shareBox(), how).toBeNull();
    }
    expect(saving.calls).toEqual([]);
    expect(download).not.toHaveBeenCalled();
    expect(trackExport).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 다) 저장 — 「저장」 형식의 바이트
// ---------------------------------------------------------------------------

describe('다) 「저장」과 같은 형식·버전으로 쓴 바이트를 품은 HTML을 내려받는다', () => {
  it('DXF 도면: DXF 2018(원본 판)로 쓴 바이트·이름·화면 언어, 내려받기·통계 html 한 번, 도면의 저장 상태·이름은 그대로', async () => {
    const st = await openPlan();
    const dirty = st.session.dirty;
    await save();
    expect(saving.calls).toEqual([[st.docId, 'dxf', 'AC1032', false]]);
    expect(shareHtml).toHaveBeenCalledTimes(1);
    const input = vi.mocked(shareHtml).mock.calls[0]![0];
    expect({ app: input.app, name: input.name, lang: input.lang }).toEqual({ app: 'dwgdxf', name: 'plan.dxf', lang: 'ko' });
    expect([...(input.data as Uint8Array)]).toEqual([...saving.bytes]);
    expect(download).toHaveBeenCalledTimes(1);
    const [blob, name] = vi.mocked(download).mock.calls[0]!;
    expect(name).toBe('plan.dxf.html');
    expect(blob.type).toBe('text/html;charset=utf-8');
    expect(blob.size).toBeGreaterThan(1000);
    expect(trackExport).toHaveBeenCalledWith('html');
    expect(trackExport).toHaveBeenCalledTimes(1);
    expect(st.saveName).toBe('plan.dxf');
    expect(st.session.dirty).toBe(dirty);
    expect(errorToasts()).toEqual([]);
  });

  it('DWG 도면은 DWG(같은 판), 새 도면은 다른 이름으로 저장 기본(DWG 2018) — 이름은 저장 이름 규칙', async () => {
    const st = await openPlan('house.dxf');
    st.doc.format = 'dwg';
    st.doc.version = 'AC1027';
    await save();
    expect(saving.calls).toEqual([[st.docId, 'dwg', 'AC1027', false]]);
    expect(vi.mocked(download).mock.calls[0]![1]).toBe('house.dwg.html');
    await app.close(st, true);
    saving.calls.length = 0;
    vi.mocked(download).mockClear();
    await app.run('NEW', 'metric');
    await settle();
    const fresh = app.active!;
    expect(fresh.saveName).toMatch(/^Drawing\d+\.dwg$/);
    await save();
    expect(saving.calls).toEqual([[fresh.docId, 'dwg', 'AC1032', false]]);
    expect(vi.mocked(download).mock.calls[0]![1]).toBe(`${fresh.saveName}.html`);
  });

  it('화면 언어 쪽(/en/)에서는 lang en', async () => {
    await openPlan();
    history.replaceState(null, '', '/en/');
    await save();
    expect(vi.mocked(shareHtml).mock.calls[0]![0].lang).toBe('en');
  });
});

// ---------------------------------------------------------------------------
// 라) 오류
// ---------------------------------------------------------------------------

describe('라) 만들지 못하면 알림 하나 — 빈 파일·200 MB 넘음은 까닭 글, 그 밖은 저장 실패 글', () => {
  it('빈 바이트·한도 넘는 바이트·엔진 실패', async () => {
    await openPlan();
    const cases: [string, () => Promise<unknown>, string][] = [
      ['빈 파일', async () => ({ data: new Uint8Array(0), warnings: [], ms: 0 }), SHARE_HTML_ERRORS.empty],
      ['200 MB 넘음', async () => ({ data: { byteLength: 200 * 1024 * 1024 + 1 }, warnings: [], ms: 0 }), SHARE_HTML_ERRORS['too-large']],
      [
        '엔진 실패',
        async () => {
          throw new Error('boom');
        },
        // 앱의 저장 실패 글(원문은 방향 표시로 감싼다 — save.ts와 같은 failureLine)
        failureLine(new Error('boom'), (m) => `저장하지 못했습니다: ${m}`),
      ],
    ];
    const bad: string[] = [];
    for (const [what, impl, line] of cases) {
      vi.mocked(toast).mockClear();
      saving.impl = impl;
      await save();
      if (JSON.stringify(errorToasts()) !== JSON.stringify([line])) bad.push(`${what}: 알림 ${JSON.stringify(errorToasts())} ≠ ${line}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
    expect(download).not.toHaveBeenCalled();
    expect(trackExport).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 마) 번역
// ---------------------------------------------------------------------------

describe('마) 새 글이 네 언어로 옮겨진다', () => {
  it('메뉴 줄·상자 제목·안내·개인정보·까닭 글·단추에 한국어가 남지 않는다', () => {
    const shown = [ITEM, '공유용 HTML로 저장', SHARE_HTML_NOTE, SHARE_HTML_PRIVACY, ...Object.values(SHARE_HTML_ERRORS), '저장', '취소', '저장하는 중…', '저장하지 못했습니다: boom'];
    const left: string[] = [];
    for (const l of ['en', 'ja', 'zh-CN', 'de'])
      for (const s of shown) {
        const t = translate(s, l);
        if (/[가-힣]/.test(t)) left.push(`${l}: ${s} → ${t}`);
      }
    expect(left, left.join('\n')).toEqual([]);
  });
});
