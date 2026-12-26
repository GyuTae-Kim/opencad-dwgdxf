// @vitest-environment jsdom
/**
 * 378차: 탭 숨김·잠자기 뒤 시간 뜀 견딤 감사(SKP 266·NC 250·STEP 264차와 같은 주제 — 다른 앱에 갔다 돌아옴·화면 꺼짐). 표는 docs/CHANGELOG.md 378차 절.
 * 탭을 숨기거나 기기가 잠들면 rAF는 멈추고, 숨긴 탭의 시계(setInterval)는 늦게·몰아서 돌고, 사용자가 시계를 돌리면 Date.now가 앞·뒤로 뛴다.
 * 가) 자동 저장 간격 — 378차는 벽시계 차이의 음수를 오래됨으로 봤다(전에는 시계가 따라잡을 때까지 하루 동안 멈췄다). 466차가 단조 시계로 바꿨다:
 *     시계를 하루 뒤로·앞으로 돌려도 처음 본 차례부터 SAVETIME에 한 번(전에는 둘 다 다음 30초 차례에 곧바로), 깨어나 쌓인 30초 시계가 몰아 돌아도 저장은 한 번
 *     (바쁨 깃발·편집 세대 — 통과 확인), 보통 간격은 그대로.
 * 다) 짧은 간격 판정: 두 번 누르기·Ctrl 한 번 누르기는 단조 시계(performance.now)라 숨김(5분)·시계 뜀에 잘못 읽지 않는다(통과 확인 — Ctrl은 진짜 앱 키 사건).
 *     글 편집기 되돌리기 묶음(0.7초)은 벽시계 차이였다(378차가 고침 — 시계를 뒤로 돌린 뒤 첫 입력이 앞 묶음에 합쳐졌다).
 * 라) 기록의 때: 최근 문서는 때 차례로 8개를 남긴다 — 시계를 뒤로 돌린 뒤 연 파일이 9번째로 곧 지워지고 다시 연 파일이 맨 앞에 오지 않았다(378차가 고침 —
 *     새로 적는 때가 목록의 가장 늦은 때보다 앞서지 않게, 앞날 때 글은 지금으로). 총 편집 시간·경과 타이머는 쌓지 않는다(파일 값 그대로 — 통과 확인).
 * 재발 막기: src/app·src/edit에서 Date.now를 쓰는 코드 줄(파일마다)이 표와 같다 — 새 자리는 차이·차례에 쓰면 단조 시계로, 날짜·id만이면 표에 더한다.
 * 진짜 시작 길(src/editor.ts startEditor — ime377 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음, 저장은 작은 바이트). 가짜 시계는 startEditor 앞에서
 * setInterval·Date·performance만(자동 저장 30초 시계가 가짜로 걸리게 — setTimeout은 진짜: 가짜 IndexedDB·settle가 쓴다). rAF는 손으로 모아 돌린다. 끝에 진짜 시계로.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, isDoubleClickFollowUp } from '../../src/app/app';
import { autosaveNow, forgetRecovery } from '../../src/app/autosave';
import { DocState } from '../../src/app/docstate';
import { RecentStore, recentTimeLabel } from '../../src/app/recent';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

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
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려주고(ime377 꼴), 저장은 작은 바이트(자동 저장이 쓴다 — storage369 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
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
// 대화 상자·메뉴는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
const DAY = 86_400_000;
/** 가짜 시계가 시작하는 때(현지 정오) */
const AT = new Date(2026, 10, 29, 12, 0, 0).getTime();
const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

// 그리기 틀(rAF): 모아 두었다가 flushFrames로 돌린다(숨긴 탭처럼 돌리지 않으면 멈춰 있다)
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

function key(type: 'keydown' | 'keyup', target: EventTarget, init: KeyboardEventInit): void {
  target.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }));
}

let app: App;
let st: DocState;
let save: { mock: { calls: unknown[][] }; mockClear(): void };
/** 가짜 performance가 시작한 때 — 자동 저장 30초 시계는 이때 걸렸다(벽시계를 돌려도 performance·시계 차례는 그대로) */
let P0 = 0;

/** 가짜 시계를 ms만큼(사이사이 약속도) 돌리고 남은 약속·가짜 저장소 일을 비운다 */
async function tick(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
}
/** 다음 자동 저장 차례(30초 시계)까지 */
const toNextTick = () => tick(30_000 - ((performance.now() - P0) % 30_000));
/** 시계가 저장을 하나 시작했고 끝났다(지금 세대의 자동 저장본이 있음 — 같은 세대면 autosaveNow는 다시 저장하지 않는다) */
async function savedOnce(): Promise<void> {
  await vi.waitFor(() => expect(save.mock.calls.length).toBeGreaterThan(0));
  await vi.waitFor(async () => expect(await autosaveNow(app)).toBe(1));
  expect(save.mock.calls.length).toBe(1);
}

beforeAll(async () => {
  // 여는 길·보기 모드 안내가 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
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
  // 자동 저장 30초 시계(registerAutosaveCommands — startEditor가 건다)가 가짜로 걸리게 시작 앞에서
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'], now: AT });
  P0 = performance.now();
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  const opened = await app.openFile('time.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample');
  expect(opened).toBeTruthy();
  st = opened as DocState;
  await quiet();
  save = vi.spyOn(app.engine, 'save');
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  vi.useRealTimers();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

afterEach(() => {
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

// ---------------------------------------------------------------------------
// 가) 자동 저장
// ---------------------------------------------------------------------------

describe('가) 자동 저장 — 시계를 뒤로 돌려도 간격이 지나면 저장하고, 몰아 돌아도 한 번', () => {
  beforeEach(async () => {
    // 이 도면의 마지막 자동 저장 기록을 지워 처음 바뀐 도면으로(다음 차례에 처음 보고 그때부터 SAVETIME — AutoCAD 꼴)
    forgetRecovery(st);
    await settle();
    save.mockClear();
    st.session.dirty = true;
  });
  afterEach(() => {
    st.session.dirty = false;
  });

  it('보통: 처음 바뀐 것을 본 차례부터 SAVETIME(기본 10분) — 9분 30초에는 아직, 10분에 한 번(그대로)', async () => {
    await toNextTick();
    await tick(9 * 60_000 + 30_000);
    expect(save.mock.calls.length).toBe(0);
    await tick(30_000);
    await savedOnce();
  });

  it('시계를 하루 뒤로: 간격은 단조 시계라 11분 안에 한 번 저장한다(378차가 고침 — 전에는 시계가 따라잡을 때까지 하루 동안 멈춤; 466차 단조 시계)', async () => {
    await toNextTick();
    vi.setSystemTime(Date.now() - DAY);
    await tick(11 * 60_000);
    expect(save.mock.calls.length, '11분 안에 저장').toBe(1);
    await savedOnce();
    // 그때부터 다시 잰다 — 같은 편집 세대는 다시 저장하지 않는다
    await tick(11 * 60_000);
    expect(save.mock.calls.length).toBe(1);
  });

  it('시계를 하루 앞으로: 9분 30초에는 아직, 10분에 한 번(466차가 고침 — 전에는 벽시계 차이라 다음 30초 차례에 곧바로 저장), 같은 편집 세대는 다시 저장하지 않는다', async () => {
    await toNextTick();
    vi.setSystemTime(Date.now() + DAY);
    await tick(9 * 60_000 + 30_000);
    expect(save.mock.calls.length, '9분 30초').toBe(0);
    await tick(30_000);
    await savedOnce();
    await tick(11 * 60_000);
    expect(save.mock.calls.length).toBe(1);
  });

  it('숨겼다 깨어나 쌓인 30초 시계 40번이 한꺼번에 돌아도(사이에 약속을 돌리지 않음) 저장은 한 번 — 바쁨 깃발(통과 확인)', async () => {
    await toNextTick();
    vi.advanceTimersByTime(20 * 60_000);
    await settle();
    await savedOnce();
    await tick(60_000);
    expect(save.mock.calls.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 다) 짧은 간격 판정
// ---------------------------------------------------------------------------

describe('다) 짧은 간격 판정 — 숨김·시계 뜀에 두 번 누르기·Ctrl 한 번 누르기·되돌리기 묶음을 잘못 읽지 않는다', () => {
  it('두 번 누르기(0.5초 — 단조 시계): 0.2초 뒤는 두 번 누르기, 벽시계를 하루 뒤로 돌려도 그대로, 고른 뒤 탭을 숨겼다 5분 뒤는 아님(통과 확인)', () => {
    const at = { x: 10, y: 10 };
    const prev = { time: performance.now(), screen: at };
    vi.advanceTimersByTime(200);
    expect(isDoubleClickFollowUp(prev, performance.now(), at)).toBe(true);
    vi.setSystemTime(Date.now() - DAY);
    expect(isDoubleClickFollowUp(prev, performance.now(), at), '벽시계를 하루 뒤로').toBe(true);
    vi.advanceTimersByTime(5 * 60_000);
    expect(isDoubleClickFollowUp(prev, performance.now(), at), '숨김 5분').toBe(false);
  });

  it('Ctrl 한 번 누르기(1초 — 진짜 앱 키 사건): 누른 채 탭을 숨겼다 5분 뒤 떼거나 창을 떠나면(blur) 치지 않고, 보통 0.2초는 친다(통과 확인)', async () => {
    let got: unknown = null;
    app.register({
      name: 'TAP378',
      title: '시험',
      async run(ctx) {
        got = await ctx.getPoint('점 지정:', { ctrlTap: 'CYCLE' });
      },
    });
    const run = app.run('TAP378');
    await quiet();
    const body = document.body;
    key('keydown', body, { key: 'Control', ctrlKey: true });
    vi.advanceTimersByTime(5 * 60_000);
    key('keyup', body, { key: 'Control' });
    await quiet();
    expect(got, '숨김 5분').toBeNull();
    key('keydown', body, { key: 'Control', ctrlKey: true });
    window.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(200);
    key('keyup', body, { key: 'Control' });
    await quiet();
    expect(got, '창을 떠남').toBeNull();
    key('keydown', body, { key: 'Control', ctrlKey: true });
    vi.advanceTimersByTime(200);
    key('keyup', body, { key: 'Control' });
    await run;
    expect(got).toEqual({ keyword: 'CYCLE' });
  });

  it('글 편집기 되돌리기 묶음(0.7초): 시계를 하루 뒤로 돌린 뒤 1초 쉬고 친 글자는 새 묶음(378차가 고침 — 전에는 벽시계 차이가 음수라 앞 묶음에 합쳐짐), 0.1초 안은 같은 묶음', async () => {
    void openTextEditor(app, { mode: 'mtext', label: '시험 글', text: 'abc', height: 2.5, style: 'Standard' });
    await quiet();
    const ed = activeEditor();
    expect(ed).not.toBeNull();
    const stack = () => (ed as unknown as { undoStack: unknown[] }).undoStack.length;
    const box = document.querySelector<HTMLElement>('[contenteditable]')!;
    const type = (c: string) => {
      box.append(c);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    };
    try {
      type('d');
      const n0 = stack();
      vi.advanceTimersByTime(1000);
      type('e');
      expect(stack(), '보통 1초 쉼 — 새 묶음').toBe(n0 + 1);
      vi.setSystemTime(Date.now() - DAY);
      vi.advanceTimersByTime(1000);
      type('f');
      expect(stack(), '시계를 하루 뒤로 돌린 뒤 1초 쉼 — 새 묶음').toBe(n0 + 2);
      vi.advanceTimersByTime(100);
      type('g');
      expect(stack(), '0.1초 안 — 같은 묶음').toBe(n0 + 2);
    } finally {
      ed!.cancel();
      await quiet();
    }
  });
});

// ---------------------------------------------------------------------------
// 라) 기록의 때
// ---------------------------------------------------------------------------

/** 다른 창·공유 받기(서비스 워커)가 같은 저장소에 적은 최근 문서 항목(이 창의 RecentStore는 모른다) */
function putForeign(row: object): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('opencad-2d', 1);
    req.onsuccess = () => {
      const db = req.result;
      const t = db.transaction('recent', 'readwrite');
      const r = t.objectStore('recent').put(row);
      r.onsuccess = () => resolve();
      r.onerror = () => reject(r.error);
      t.oncomplete = () => db.close();
    };
    req.onerror = () => reject(req.error);
  });
}

describe('라) 기록의 때 — 시계를 뒤로 돌려도 방금 연 기록을 지우지 않고, 앞날 글·편집 시간 쌓기가 없다', () => {
  it('최근 문서: 8개가 찬 뒤 시계를 하루 뒤로 돌리고 연 파일·다시 연 파일이 맨 앞이고 지워지지 않는다(378차가 고침 — 전에는 9번째로 곧 지워짐); 바른 시계에서는 가장 옛 것을 지운다', async () => {
    const rs = new RecentStore();
    await rs.clear();
    for (let i = 1; i <= 8; i++) {
      vi.setSystemTime(AT + i * 60_000);
      expect(await rs.add(`a${i}.dxf`, new Uint8Array(i).buffer)).toBe(true);
    }
    vi.setSystemTime(AT - DAY);
    expect(await rs.add('new.dxf', new Uint8Array(20).buffer)).toBe(true);
    let names = (await rs.list()).map((e) => e.name);
    expect(names).toEqual(['new.dxf', 'a8.dxf', 'a7.dxf', 'a6.dxf', 'a5.dxf', 'a4.dxf', 'a3.dxf', 'a2.dxf']);
    expect((await rs.read('a3.dxf:3')).kind).toBe('ok');
    names = (await rs.list()).map((e) => e.name);
    expect(names.slice(0, 2), '다시 연 파일이 맨 앞').toEqual(['a3.dxf', 'new.dxf']);
    vi.setSystemTime(AT + DAY);
    expect(await rs.add('b.dxf', new Uint8Array(30).buffer)).toBe(true);
    names = (await rs.list()).map((e) => e.name);
    expect([names.length, names[0], names.includes('a2.dxf')]).toEqual([8, 'b.dxf', false]);
    await rs.clear();
  });

  it('최근 문서: 다른 창·공유 받기가 앞날 때로 적어 둔 항목이 있어도 방금 연 파일이 맨 앞(이 창이 그 때를 모를 때 한 번 더 적음 — 378차가 고침)', async () => {
    const rs = new RecentStore();
    await rs.clear();
    vi.setSystemTime(AT);
    expect(await rs.add('mine.dxf', new Uint8Array(2).buffer)).toBe(true);
    // 이 창이 본 가장 늦은 때(앞 시험이 적은 때까지 — 목록을 읽을 때 적는다)보다 하루 뒤로 다른 창이 적었다
    const top = Math.max(...(await rs.list()).map((e) => e.time));
    await putForeign({ id: 'other.dxf:5', name: 'other.dxf', size: 5, time: top + DAY, data: new Uint8Array(5).buffer });
    expect(await rs.add('next.dxf', new Uint8Array(3).buffer)).toBe(true);
    expect((await rs.list()).map((e) => e.name)).toEqual(['next.dxf', 'other.dxf', 'mine.dxf']);
    await rs.clear();
  });

  it('최근 문서 때 글: 앞날 때(시계를 뒤로 돌린 뒤의 기록)는 지금으로 — 내일 날짜로 보이지 않는다(378차가 고침); 지난 때는 그대로', () => {
    expect(recentTimeLabel(AT + DAY, AT, 'ko')).toBe(recentTimeLabel(AT, AT, 'ko'));
    expect(recentTimeLabel(AT - 40 * DAY, AT, 'ko')).not.toBe(recentTimeLabel(AT, AT, 'ko'));
  });

  it('총 편집 시간·경과 타이머는 쌓지 않는다(파일 값 그대로) — 시계를 하루 뒤로 돌리고 30분이 지나도 같다(통과 확인)', async () => {
    const H = st.doc.header;
    const before = [H.get('$TDINDWG'), H.get('$TDUSRTIMER')];
    vi.setSystemTime(Date.now() - DAY);
    await tick(30 * 60_000);
    expect([H.get('$TDINDWG'), H.get('$TDUSRTIMER')]).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// 재발 막기
// ---------------------------------------------------------------------------

describe('재발 막기 — 벽시계(Date.now)를 쓰는 코드 줄 표', () => {
  it('src/app·src/edit에서 Date.now를 쓰는 코드 줄(주석 빼고)이 파일마다 표와 같다 — 차이·차례에 쓰는 새 자리는 단조 시계(performance.now)로', () => {
    // 자동 저장(창 id·자동 저장본 때·간격 시계의 performance 없을 때 대체 — 466차: 처음 본 때·간격·마지막 저장 때 둘은 단조 시계로), 최근 문서 때(가장 늦은 때보다 앞서지 않게 — 378차),
    // 최근 문서 때 글의 지금(shell), 열기 표시 id(openmarker), LISP 파일 때 셋(lisp-host), 새 도면 만든 때(save), 나머지는 performance가 없을 때의 대체 길
    const want = {
      'src/app/app.ts': 2,
      'src/app/autosave.ts': 3,
      'src/app/hatchcmd.ts': 2,
      'src/app/lisp-host.ts': 3,
      'src/app/openmarker.ts': 1,
      'src/app/recent.ts': 1,
      // 779차: 방 면적표의 간직한 목록 — 간직한 때와 그 때 글의 지금(최근 문서와 같음), 방의 번호 도장, 판의 때 글의 지금
      'src/app/roomcmd.ts': 2,
      'src/app/roomkeep.ts': 1,
      // 798차: 파일마다 간직한 것의 때(오래된 것부터 버리는 차례)
      'src/app/filekeep.ts': 1,
      'src/app/roompanel.ts': 1,
      'src/app/save.ts': 1,
      // 484차 하나 더: 켜 둔 채 자정을 넘긴 때 글 다시 쓰기의 지금(다음 날 0시는 달력 경계 — 벽시계; 차이는 다음 자정까지 한 번 기다림만)
      'src/app/ui/shell.ts': 2,
      'src/edit/constraint/auto.ts': 1,
      'src/edit/constraint/solver.ts': 1,
      'src/edit/constraint/system.ts': 1,
    };
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : n.endsWith('.ts') ? [join(d, n)] : []));
    const got: Record<string, number> = {};
    for (const f of [...walk(join(ROOT, 'src/app')), ...walk(join(ROOT, 'src/edit'))]) {
      const n = readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => l.includes('Date.now(') && !/^\s*(\*|\/\/|\/\*)/.test(l)).length;
      if (n) got[relative(ROOT, f)] = n;
    }
    expect(got).toEqual(want);
  });
});
