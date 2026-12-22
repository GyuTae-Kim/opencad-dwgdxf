// @vitest-environment jsdom
/**
 * 364차: 도면을 열고 닫을 때마다·명령을 돌릴 때마다·상자·메뉴·팔레트를 열 때마다 쌓이는 듣기·관찰자·시계 감사(STEP 252차와 같은 주제, 이 앱에서 처음).
 * 기준: 앱이 사는 동안 한 번 다는 것(App·Shell·CadView 생성자, startEditor 등록)은 괜찮고, 도면·명령·상자·메뉴마다 window·document·오래 사는 칸에
 * 다는 듣기·관찰자·시계는 그것이 끝날 때 떼야 한다(떼지 않으면 쌓여 옛 칸을 붙잡고, 한 사건에 옛 처리기가 거듭 돈다). 표는 docs/CHANGELOG.md 364차 절.
 * 가) 고친 것 — 바로 가기 메뉴(ui/dom.ts showMenu)의 바깥 누르기 듣개(창 capture)는 바깥을 눌러 닫을 때만 떼어, 항목 고르기·Esc·Tab·closeMenu()·
 *     다른 메뉴 열기로 닫은 메뉴마다 창에 하나씩 남았다(다음 누르기에서는 열린 메뉴가 없어 스스로도 떼지 못함 — 앱이 사는 동안 쌓임).
 *     이제 closeMenu가 Esc 듣개(351차)와 함께 떼고, 다음 틱에 달 때 그사이 닫힌 메뉴면 달지 않는다.
 * 나) 진짜 시작 길(src/editor.ts startEditor — 셸·명령행·모든 명령)에서 견본 도면(public/samples/opencad-sample.dxf)을 App.openFile로 열고 —
 *     명령(LINE)·상자(STYLE)·팔레트(블록 팔레트·디자인센터·도면층 창)·바로 가기 메뉴 — App.close로 닫기를 다섯 번: window·document의 살아 있는 듣기,
 *     살아 있는 관찰자(MutationObserver·ResizeObserver), 살아 있는 setInterval 수가 둘째 뒤와 다섯째 뒤에 같다.
 * 다) 소스 셈 — 꼴별(window·document 듣기 달기·떼기, 관찰자 만들기·끊기, setInterval·clearInterval, matchMedia, AbortController) 파일마다 셈이 표와 같다.
 * 화면·엔진·글꼴은 가짜(i18n-screens327 시작 길 꼴) — 엔진은 워커 대신 DXF 읽기로 문서를 돌려주고 장면은 짓지 않는다(DocState.addScene).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import type { Shell } from '../../src/app/ui/shell';
import { closeMenu, showMenu } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길(App.openFile)이 부르는 불러오는 동안의 미리보기만 더한다. 블록 팔레트는 그림 칸에 끌어 놓기 처리기를 달고 닫을 때 뗀다 —
  // 떼기가 없으면 BLOCKSPALETTECLOSE가 던져 팔레트가 닫히지 않은 채 다음 바퀴로 갔다(454차 — CI 로그 console.error 다섯 묶음, tabkeys260 꼴)
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다. 나머지는 i18n-screens327 시작 길 꼴(시작 길이 엔진의 save를 감싼다 — 부르면 거절·무시)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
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
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 메뉴(showMenu·closeMenu)는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', () => ({ installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

// ---------------------------------------------------------------------------
// 셈: window·document 듣기(대상|사건|capture → 처리기), 관찰자, setInterval
// ---------------------------------------------------------------------------

const live = new Map<string, Set<unknown>>();
const observers = new Set<object>();
const resizers = new Set<object>();
const intervals = new Set<unknown>();
const undo: (() => void)[] = [];
let realClearInterval: (id: never) => void = () => {};

function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const captureOf = (o: unknown) => (typeof o === 'boolean' ? o : !!(o as AddEventListenerOptions | undefined)?.capture);

/** 대상의 addEventListener·removeEventListener를 감싸 살아 있는 처리기를 센다(브라우저처럼 같은 사건·capture·처리기는 하나) */
function watch(who: string, t: EventTarget): void {
  const add = t.addEventListener;
  const remove = t.removeEventListener;
  const slot = (type: string, o: unknown) => {
    const k = `${who}|${type}|${captureOf(o)}`;
    let s = live.get(k);
    if (!s) live.set(k, (s = new Set()));
    return s;
  };
  patch(t, 'addEventListener', function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) {
    add.call(this, type, fn, o);
    if (!fn) return;
    const s = slot(type, o);
    s.add(fn);
    const opt = typeof o === 'object' ? o : undefined;
    // once는 불린 뒤, signal은 끊긴 뒤 브라우저가 뗀다 — 셈에서도 뺀다
    if (opt?.once) add.call(this, type, () => s.delete(fn), { capture: captureOf(o), once: true });
    opt?.signal?.addEventListener('abort', () => s.delete(fn), { once: true });
  });
  patch(t, 'removeEventListener', function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions) {
    remove.call(this, type, fn, o);
    if (fn) slot(type, o).delete(fn);
  });
}

/** 살아 있는 듣기 수(who를 주면 그 대상만) */
const listening = (who?: string) => [...live].reduce((n, [k, s]) => (who && !k.startsWith(`${who}|`) ? n : n + s.size), 0);
const snapshot = () => ({
  listeners: Object.fromEntries([...live].filter(([, s]) => s.size).map(([k, s]) => [k, s.size] as const).sort(([a], [b]) => a.localeCompare(b))),
  observers: observers.size,
  resizers: resizers.size,
  intervals: intervals.size,
});

beforeAll(() => {
  watch('window', window);
  watch('document', document);
  // 관찰자: 콜백의 둘째 인자로 이 감싼 것을 준다(대화 상자 관찰자는 그것으로 끊는다)
  const RealMO = globalThis.MutationObserver;
  class CountingMO {
    private readonly inner: MutationObserver;
    constructor(cb: MutationCallback) {
      this.inner = new RealMO((records) => cb(records, this as unknown as MutationObserver));
    }
    observe(target: Node, options?: MutationObserverInit): void {
      observers.add(this);
      this.inner.observe(target, options);
    }
    disconnect(): void {
      observers.delete(this);
      this.inner.disconnect();
    }
    takeRecords(): MutationRecord[] {
      return this.inner.takeRecords();
    }
  }
  vi.stubGlobal('MutationObserver', CountingMO);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {
        resizers.add(this);
      }
      unobserve(): void {}
      disconnect(): void {
        resizers.delete(this);
      }
    },
  );
  const si = globalThis.setInterval;
  const ci = globalThis.clearInterval;
  realClearInterval = ci as (id: never) => void;
  const setI = (f: () => void, ms?: number) => {
    const id = si(f, ms);
    intervals.add(id);
    return id;
  };
  const clearI = (id?: unknown) => {
    intervals.delete(id);
    ci(id as never);
  };
  for (const o of new Set<object>([globalThis, window])) {
    patch(o, 'setInterval', setI);
    patch(o, 'clearInterval', clearI);
  }
  // 대화 상자의 미리보기 캔버스는 jsdom에 그리기가 없다(i18n-screens327 꼴 — 글만 본다)
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  // 상태 막대·보기 단추 맞추기(크기 재기)는 jsdom에 배치가 없어 돌리지 않는다
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterAll(() => {
  for (const id of intervals) realClearInterval(id as never);
  intervals.clear();
  for (const f of undo.splice(0).reverse()) f();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// 가) 고친 것
// ---------------------------------------------------------------------------

describe('가) 바로 가기 메뉴의 바깥 누르기 듣개(ui/dom.ts showMenu) — 어떻게 닫히든 함께 뗀다', () => {
  const items = () => [
    { label: '복사', run: () => undefined },
    { label: '붙여넣기', run: () => undefined },
  ];
  const keyOn = (el: Element, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const press = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  let opener: HTMLButtonElement;
  let outside: HTMLButtonElement;
  beforeAll(() => {
    opener = document.body.appendChild(document.createElement('button'));
    outside = document.body.appendChild(document.createElement('button'));
  });
  afterAll(() => {
    closeMenu();
    opener.remove();
    outside.remove();
  });
  const CLOSE: [string, () => void][] = [
    ['항목 고르기', () => document.querySelector<HTMLButtonElement>('.menu [role="menuitem"]')!.click()],
    ['Esc', () => keyOn(document.querySelector('.menu')!, 'Escape')],
    ['Tab', () => keyOn(document.querySelector('.menu')!, 'Tab')],
    ['closeMenu()', () => closeMenu()],
    ['바깥 누르기', () => press(outside)],
  ];

  it('항목 고르기·Esc·Tab·closeMenu()·바깥 누르기·다른 메뉴 열기·초점 없는 메뉴로 다섯 번씩 열고 닫아도 창의 듣기 수가 열기 전과 같다(열린 동안만)', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      // 375차: 처음 메뉴를 열 때 창 resize 듣개 하나를 단다(앱 한 번 — 열린 메뉴를 크기가 바뀐 보이는 영역 안으로, 메뉴마다 달지 않음). 기준은 그 뒤에 잰다
      showMenu(10, 10, items(), { opener });
      closeMenu();
      vi.runOnlyPendingTimers();
      const base = listening('window');
      for (const [how, close] of CLOSE)
        for (let i = 1; i <= 5; i++) {
          opener.focus();
          showMenu(10, 10, items(), { opener });
          vi.runOnlyPendingTimers();
          expect(listening('window'), `${how} ${i} — 열린 동안(바깥 누르기 하나)`).toBe(base + 1);
          close();
          expect(document.querySelector('.menu'), how).toBeNull();
          expect(listening('window'), `${how} ${i} — 닫은 뒤`).toBe(base);
        }
      // 다른 메뉴 열기: 앞 메뉴는 새 메뉴가 닫는다(showMenu 첫 줄 closeMenu)
      for (let i = 1; i <= 5; i++) {
        showMenu(10, 10, items(), { opener });
        vi.runOnlyPendingTimers();
        showMenu(20, 20, items(), { opener });
        vi.runOnlyPendingTimers();
        expect(document.querySelectorAll('.menu')).toHaveLength(1);
        expect(listening('window'), `다른 메뉴 열기 ${i} — 열린 동안`).toBe(base + 1);
        closeMenu();
        expect(listening('window'), `다른 메뉴 열기 ${i} — 닫은 뒤`).toBe(base);
      }
      // 초점을 옮기지 않은 메뉴(hover — 다기능 그립): Esc 듣개(351차)와 바깥 누르기 듣개 둘 — 항목을 골라 닫으면 둘 다 뗀다
      for (let i = 1; i <= 5; i++) {
        (document.activeElement as HTMLElement | null)?.blur();
        showMenu(10, 10, items(), { hover: true });
        vi.runOnlyPendingTimers();
        expect(listening('window'), `초점 없는 메뉴 ${i} — 열린 동안`).toBe(base + 2);
        CLOSE[0]![1]();
        expect(listening('window'), `초점 없는 메뉴 ${i} — 닫은 뒤`).toBe(base);
      }
    } finally {
      vi.useRealTimers();
      closeMenu();
    }
  });

  it('바깥 누르기는 그대로 닫고(다음 틱부터 — 연 누름은 닫지 않음) 메뉴 안 누르기는 닫지 않는다. 다음 틱 전에 닫힌 메뉴는 듣개를 달지 않는다', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const base = listening('window');
      const closed = vi.fn();
      showMenu(10, 10, items(), { opener, onClose: closed });
      press(outside);
      expect(document.querySelector('.menu'), '연 틱의 누름').not.toBeNull();
      vi.runOnlyPendingTimers();
      press(document.querySelector('.menu [role="menuitem"]')!);
      expect(document.querySelector('.menu'), '메뉴 안 누름').not.toBeNull();
      press(outside);
      expect(document.querySelector('.menu'), '바깥 누름').toBeNull();
      expect(closed).toHaveBeenCalledTimes(1);
      expect(listening('window')).toBe(base);
      // 열고 같은 틱에 닫음 → 다음 틱에 달지 않는다
      for (let i = 0; i < 3; i++) {
        showMenu(10, 10, items(), { opener });
        closeMenu();
        vi.runOnlyPendingTimers();
      }
      expect(listening('window'), '같은 틱에 닫은 메뉴').toBe(base);
    } finally {
      vi.useRealTimers();
      closeMenu();
    }
  });
});

// ---------------------------------------------------------------------------
// 나) 진짜 시작 길 — 열고 닫기 다섯 번
// ---------------------------------------------------------------------------

describe('나) 진짜 시작 길에서 견본 도면을 열고 — 명령·상자·팔레트·메뉴 — 닫기를 다섯 번', () => {
  let app: App;
  let shell: Shell;
  beforeAll(async () => {
    // 보기 모드 안내 등이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
    await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
    // 가짜 화면에는 GL이 없다 — 장면은 짓지 않는다(i18n-screens327도 장면 없이 연다)
    vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
    const root = document.body.appendChild(document.createElement('div'));
    root.id = 'app';
    startEditor(root);
    app = (window as unknown as { opencad: App }).opencad;
    shell = app.ui as Shell;
    await settle();
  });
  afterAll(async () => {
    app.cancel(true);
    for (const st of [...app.docs]) await app.close(st, true);
    app.cmd.watchers.clear();
    await settle();
    document.body.replaceChildren();
    await settle();
  });

  it('살아 있는 window·document 듣기·관찰자·setInterval 수가 둘째 뒤와 다섯째 뒤에 같다(도면·명령·상자·팔레트·메뉴마다 쌓이지 않는다)', async () => {
    const bytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
    const view = app.view as unknown as { events: Record<string, (...a: unknown[]) => void> };
    const snaps: ReturnType<typeof snapshot>[] = [];
    for (let n = 1; n <= 5; n++) {
      const st = await app.openFile('opencad-sample.dxf', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'sample');
      expect(st, `열기 ${n}`).toBeTruthy();
      expect(app.active).toBe(st);
      await settle();
      // 명령: LINE(첫 점 물음에서 취소)
      void app.run('LINE');
      await settle();
      app.cancel(true);
      await settle();
      // 상자: 문자 스타일(STYLE) — 바탕(.dialog-back)을 지우면 닫힌다(ui/dom.ts dialog)
      void app.run('STYLE');
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"][aria-modal="true"]'), `STYLE ${n}`).not.toBeNull(), { timeout: 5000 });
      await settle();
      for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
      app.cancel(true);
      await settle();
      // 팔레트: 블록 팔레트(열고 닫기 명령)·디자인센터(같은 명령이 닫는다)·도면층 창
      void app.run('BLOCKSPALETTE');
      await settle();
      void app.run('BLOCKSPALETTECLOSE');
      await settle();
      expect(document.querySelector('.bp-panel'), `블록 팔레트 닫힘 ${n}`).toBeNull();
      void app.run('ADCENTER');
      await settle();
      void app.run('ADCENTER');
      await settle();
      shell.openPalette('layers');
      await settle();
      // 바로 가기 메뉴: 도면 오른쪽 누름(CadView가 넘기는 context 처리기) → 바깥 누르기 듣개를 다는 다음 틱 → Esc
      view.events.context!({ x: 300, y: 300 }, { x: 300, y: 300 }, new MouseEvent('contextmenu', { clientX: 300, clientY: 300 }));
      await settle();
      const menu = document.querySelector('.menu');
      expect(menu, `바로 가기 메뉴 ${n}`).not.toBeNull();
      menu!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(document.querySelector('.menu')).toBeNull();
      // 닫기
      expect(await app.close(st!, true)).toBe(true);
      await settle();
      expect(app.docs).toHaveLength(0);
      snaps.push(snapshot());
    }
    // 셈이 눈멀지 않았다: 앱 한 번 단 것(창·문서 듣기, 상태 막대 ResizeObserver, 자동 저장 시계)을 센다
    expect(Object.keys(snaps[0]!.listeners).length).toBeGreaterThan(10);
    expect(snaps[0]!.resizers).toBeGreaterThanOrEqual(1);
    expect(snaps[0]!.intervals).toBeGreaterThanOrEqual(1);
    expect(snaps[4]).toEqual(snaps[1]);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// 다) 소스 셈
// ---------------------------------------------------------------------------

describe('다) 소스 셈 — 다는 자리(꼴별)가 표(docs/CHANGELOG.md 364차 절) 밖으로 새로 생기면 실패', () => {
  const ROOT = process.cwd();
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : n.endsWith('.ts') ? [p] : [];
    });
  const SRC = new Map(walk(join(ROOT, 'src')).map((p) => [relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8')]));
  /** 글 그대로(꼴) 낱 셈 — 파일마다 */
  const count = (lit: string) => {
    const out: Record<string, number> = {};
    for (const [f, t] of [...SRC].sort(([a], [b]) => a.localeCompare(b))) {
      const n = t.split(lit).length - 1;
      if (n) out[f] = n;
    }
    return out;
  };

  it('window 듣기 달기 45(W1~W22 — gripmenu.ts 하나는 typeof 검사, 375차 크기 바뀜 셋·377차 조합 키 거름 하나·382차 끌어 놓기 둘·384차 스페이스 끌기 blur 하나·387차 되살린 쪽 pageshow 하나·396차 다른 탭 보관 값 storage 하나·398차 뒤로 단추의 Esc 표지 하나는 앱 한 번)·document 달기 6(app.ts 하나는 typeof 검사, 394차 탭 숨김 visibilitychange 하나·740차 전체 화면 들고 남 fullscreenchange 하나는 앱 한 번)·떼기 16(485차 손잡이 끌기 넷을 holdDrag 하나로 — 21 → 16, 387차 떠나기 경고 — 고친 도면이 없어지면 뗌, 388차 PLOT 인쇄 영역 걷기)·글 편집기 on 도우미 둘(E2)', () => {
    expect(count('window.addEventListener')).toEqual({
      // 377차: 글 칸에서 입력기가 조합 중인 키를 그 칸에 맡기는 창 앞 단계(capture) 거름 하나(App 생성자 — 앱 한 번)
      'src/app/app.ts': 6,
      'src/app/assocarray.ts': 1,
      // 375차: 끌어 옮긴 떠 있는 팔레트를 새 창 안으로 — 처음 열 때 하나(앱 한 번, 열린 팔레트만 본다)
      'src/app/blkcmds-palette.ts': 1,
      'src/app/designcenter.ts': 1,
      // 749차: 필드의 객체를 도면에서 고르는 동안만 — 마지막 누름의 기기를 보는 pointerdown 하나, 손가락이면 뒤따르는 click 하나(둘 다 아래 떼기와 짝)
      'src/app/fieldcmds.ts': 2,
      'src/app/gripmenu.ts': 3,
      'src/app/lisp.ts': 1,
      'src/app/plot.ts': 1,
      'src/app/pwa-app.ts': 1,
      'src/app/script.ts': 1,
      'src/app/sessionfiles.ts': 1,
      // 375차: 열린 메뉴를 크기가 바뀐 보이는 영역 안으로 — 처음 메뉴를 열 때 하나(앱 한 번 — visualViewport 둘은 이 꼴 밖).
      // 398차: 뒤로 단추 감시자(closeOnBack)의 「지금 Esc」 표지 — CloseWatcher가 있는 브라우저에서 처음 감시자를 만들 때 하나(앱 한 번)
      'src/app/ui/dom.ts': 4,
      'src/app/ui/layout.ts': 1,
      'src/app/ui/mobileview.ts': 1,
      // 382차: 끌어 놓기 — 마지막으로 들어간 칸을 적는 dragenter 하나(앱 한 번)·끌기 뒤 첫 pointermove 한 번 듣개(once, 같은 처리기라 쌓이지 않음).
      // 387차: 뒤로 가기로 되살린 쪽(pageshow persisted)의 최근 문서 다시 읽기 하나(Shell.attach — 앱 한 번).
      // 396차: 다른 탭이 보관 값을 바꾸면(storage) 테마를 다시 입히고 상태 막대를 다시 그리는 하나(Shell.attach — 앱 한 번)
      'src/app/ui/shell.ts': 13,
      'src/app/util2-misc.ts': 1,
      'src/app/util2.ts': 1,
      // 384차: 스페이스를 누른 채 창을 떠나면 스페이스 끌기를 푸는 blur 하나(CadView 생성자 — 앱 한 번)
      'src/app/view.ts': 4,
      'src/app/viewlink-app.ts': 1,
    });
    // 394차: 탭 숨김 듣개 하나(App 생성자 — 앱 한 번, typeof 검사 안): 폴링·알림 시계 멈춤과 누름 풀기·자동 저장
    // 740차: 전체 화면에 들고 날 때 제목 막대·리본 「전체 화면」 켜짐 표시를 맞추는 fullscreenchange 하나(Shell.attach — 앱 한 번)
    expect(count('document.addEventListener')).toEqual({ 'src/app/app.ts': 3, 'src/app/sessionfiles.ts': 1, 'src/app/ui/dom.ts': 1, 'src/app/ui/shell.ts': 1 });
    // 485차: 손잡이 끌기 넷(블록 팔레트·디자인센터 머리, 글 편집기 폭, 팔레트 크기)의 움직임·떼기·취소 떼기는 ui/dom.ts holdDrag 한 곳(셋 — 손잡이에 단 것,
    // 떼기·취소·탭 숨김·다시 누름에서 뗌)으로 옮겼다: blkcmds-palette 3 → 2·designcenter 1 → 0·editor 4 → 1·palettes 3 → 0·dom 2 → 5
    expect(count('removeEventListener')).toEqual({
      // 387차: 떠나기 경고(beforeunload)는 고친 도면이 있는 동안만 — 달기(syncLeaveGuard, 위 app.ts 6 안의 하나)와 짝
      'src/app/app.ts': 1,
      'src/app/blkcmds-palette.ts': 2,
      'src/app/fieldcmds.ts': 2,
      // 388차: PLOT 브라우저 인쇄 영역을 걷을 때(afterprint·60초 대체·다시 인쇄) once 듣개도 뗀다 — 위 plot.ts 1과 짝
      // 716차: 플롯이 끝나면 명령 취소 신호의 듣개(진행 덮개 걷기)를 뗀다 — once로 단 것
      'src/app/plot.ts': 2,
      'src/app/script.ts': 1,
      'src/app/textedit/editor.ts': 1,
      'src/app/ui/dom.ts': 5,
      'src/app/ui/shell.ts': 4,
      'src/app/util2-misc.ts': 1,
    });
    // 글 편집기의 on 도우미(대상을 받아 달고 닫을 때 cleanups로 뗀다) — 위 꼴 밖이라 따로
    expect(count('this.on(window')).toEqual({ 'src/app/textedit/editor.ts': 1 });
    expect(count('this.on(document')).toEqual({ 'src/app/textedit/editor.ts': 1 });
  });

  it('관찰자 만들기 32·끊기 32(i18n.ts는 한 줄에 둘 — 줄 셈 31; 421차 Shell.afterModal 하나)·ResizeObserver 2(앱 한 번)', () => {
    const made = {
      'src/app/annot2-leader.ts': 1,
      'src/app/annot2-misc.ts': 1,
      'src/app/arctext.ts': 1,
      'src/app/blkcmds-xref.ts': 1,
      'src/app/compare-ui.ts': 2,
      'src/app/count.ts': 1,
      'src/app/dimstyle.ts': 1,
      'src/app/editcmds2-image.ts': 1,
      'src/app/express-util.ts': 1,
      'src/app/fieldcmds.ts': 1,
      'src/app/filecmds-layout.ts': 1,
      'src/app/i18n.ts': 2,
      'src/app/layertools-ui.ts': 1,
      'src/app/mgr-ui.ts': 1,
      'src/app/mlinecmds.ts': 3,
      'src/app/refedit-ui.ts': 1,
      'src/app/tablecmds.ts': 3,
      'src/app/tables.ts': 1,
      'src/app/textedit/styledlg.ts': 1,
      'src/app/transmit.ts': 1,
      'src/app/ui/colorpick.ts': 1,
      'src/app/ui/dom.ts': 3,
      // 421차: 설치 앱 런치 큐가 넘긴 파일을 대화 상자·글 편집기가 닫힌 뒤에 여는 일회 관찰자(Shell.afterModal — 닫히면 끊음, 기다릴 때만)
      'src/app/ui/shell.ts': 1,
      'src/app/util2-ui.ts': 1,
    };
    expect(count('new MutationObserver')).toEqual(made);
    // 만든 파일마다 끊는 수가 같다(대화 상자 관찰자 29 — 상자가 문서에서 빠지면 그 콜백이 끊음, i18n.ts 둘 — dispose)
    expect(count('disconnect()')).toEqual(made);
    expect(count('new ResizeObserver')).toEqual({ 'src/app/ui/shell.ts': 1, 'src/app/view.ts': 1 });
  });

  it('setInterval 2·clearInterval 1(autosave.ts는 앱 한 번 — 짝 없음)·matchMedia 5(읽기 셋 — 388차 인쇄 중인가·손가락 기기인가·421차 설치 앱 창인가, 391차 change 듣기 둘 — 앱 한 번)·AbortController 7(413차 ?open= 받기 취소 하나, 변환 쪽 듣개 떼기 하나)', () => {
    // 394차: 폴링 다섯(블록 팔레트·도면 비교·디자인센터·참조 편집·참조 비교)은 보이는 동안만 도는 시계 하나(ui/dom.ts visibleInterval — 다시 걸기 rearm이
    // 끄고 건다)로 — 끄는 함수를 돌려받아 닫을 때 부른다
    expect(count('setInterval(')).toEqual({
      'src/app/autosave.ts': 1,
      'src/app/ui/dom.ts': 1,
    });
    expect(count('clearInterval(')).toEqual({
      'src/app/ui/dom.ts': 1,
    });
    // 391차: 손가락 기기 바뀜 change 듣기(mobileview.ts onCoarseChange — Shell 생성자, 앱 한 번)·화면 배율 바뀜 change 듣기(view.ts watchDpr — once로 바뀔 때마다
    // 새 배율 질의에 하나만, CadView 생성자 — 앱 한 번)
    // 421차: 읽기 하나 더 — 홈 화면·설치 앱 창인가(dom.ts inAppWindow — 듣기 없음, 메뉴를 열 때·실패 화면·보기 링크 복사 실패 때 읽음)
    expect(count('matchMedia(')).toEqual({ 'src/app/ui/dom.ts': 2, 'src/app/ui/mobileview.ts': 2, 'src/app/view.ts': 1 });
    // 413차: ?open= 받기의 「취소」 하나(Shell.openUrl — 받기마다 만들고 끝나면 버림, 듣개 없음)
    // DWG 버전 변환 쪽: 쪽 듣개(문서 끌어 놓기 넷 포함)를 한 번에 떼는 신호 하나(mountConverter dispose — 쪽은 한 번 붙는다)
    expect(count('AbortController')).toEqual({ 'src/app/app.ts': 2, 'src/app/lisp.ts': 3, 'src/app/ui/shell.ts': 1, 'src/convert/tool.ts': 1 });
  });

  it('고친 자리(W11)와 짝 근거 줄 — 빠지면 표를 다시 본다', () => {
    const dom = SRC.get('src/app/ui/dom.ts')!;
    const close = dom.slice(dom.indexOf('export function closeMenu('));
    const body = close.slice(0, close.indexOf('\n}\n'));
    // closeMenu가 Esc 듣개(351차)와 바깥 누르기 듣개를 함께 뗀다
    expect(body).toContain('menuEscOff?.();');
    expect(body).toContain('menuOutsideOff?.();');
    // 다음 틱에 달 때 그사이 닫혔거나 다른 메뉴로 바뀌었으면 달지 않는다
    expect(dom).toContain('if (openMenu !== m) return;');
    // 짝: 자동 저장 시계는 시작 길에서 한 번(editor.ts), i18n 관찰자 둘은 dispose 한 줄(389차: 같은 줄에서 번역층이 정한 화면 언어도 비운다)
    expect(SRC.get('src/editor.ts')!.split('registerAutosaveCommands(app);').length - 1).toBe(1);
    expect(SRC.get('src/app/i18n.ts')).toContain("return () => { localizeNow.fn = undefined; observer.disconnect(); titleObserver.disconnect(); control.dispose(); screenLanguage.value = ''; };");
  });
});
