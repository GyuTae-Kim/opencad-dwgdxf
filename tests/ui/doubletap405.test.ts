// @vitest-environment jsdom
/**
 * 405차: 버튼 연타·겹친 실행 견딤 감사(NC 282차와 같은 새 주제 — 372차 연타·재진입 감사를 잇는다). 표는 docs/CHANGELOG.md 405차 절.
 * 마우스 두 번 누르기·손가락 연타는 click을 detail 1·2로 거듭 보내고(둘째 click 뒤 dblclick), 둘째 누름은 그때 그 자리에 있는 것에 닿는다
 * (첫 누름이 닫은 메뉴·대화 상자 뒤의 단추, 닫은 탭·지운 줄 뒤로 당겨진 단추, 첫 누름이 연 대화 상자의 막·단추). 시험은 그 차례 그대로 보내고
 * (pointerdown·pointerup·click detail 1 → 가짜 시계 120 ms → 둘째 자리에 pointerdown·pointerup·click detail 2·dblclick) 실행 수(app.run)·
 * 명령행 「명령: …」 줄·고르기 창(input[type=file].click)·엔진 저장·내려받기·새 도면 수·대화 상자 수·알림(toast) 수·aria-pressed와 실제 켜짐·초점을 센다.
 * 어긴 것은 시험마다 모아 한 번에 낸다.
 * 가) 한 번만 할 일: 리본 명령(LINE)·빠른 막대(새 도면·열기·전체 화면)·시작 화면(파일 열기·놓기 칸·새 도면)·도면 탭(✕·+)·최근 문서 ✕·
 *     대화 상자 단추(남는 상자의 적용·이어 뜨는 확인)는 두 번 눌러도 한 번(405차가 고침 — ui/dom.ts clickKind 한 곳을 공용 단추 꼴이 부름).
 *     대조: 되돌리기(빠른 막대)·확대(리본)처럼 누를 때마다 한 걸음인 단추는 두 번.
 * 나) 저장 두 번 누르기·저장하는 동안(엔진 저장을 붙잡음) 1.5초 뒤 또 누르기는 엔진 저장·내려받기 하나(405차가 고침 — QSAVE가 그 도면의 저장을 함께 기다림).
 *     대조: 저장이 끝난 뒤 다시 누르면 다시 저장.
 * 다) 상태 막대 켜고 끄기를 한 번·두 번 누르면 보이는 켜짐(on)·aria-pressed가 실제와 같다(405차가 고침 — aria-pressed, 385차에 보고 둔 (1)).
 *     리본 「선가중치」(켜짐 표시를 보이는 리본 단추 하나)도 aria-pressed가 실제와 같다(737차가 고침).
 *     리본 「배경색」은 같은 명령의 상태 막대 단추와 같이 흰 배경일 때 켜짐·aria-pressed, 상태 막대 주석 축척 토글 둘도 aria-pressed(738차가 고침).
 *     「전체 화면」(제목 막대·리본 — 켜고 끄는 FULLSCREEN)은 전체 화면인 동안 켜짐·aria-pressed, Esc로 나와도 맞음(740차가 고침 — fullscreenchange를 들음).
 * 라) 단추는 손가락 두 번 톡 확대·두 번 누르기 글 고르기를 하지 않는다(styles.css button 규칙 — 405차가 고침), 그리기 영역은 그대로.
 * 마) 메뉴 항목 「저장」을 두 번 누르면 둘째가 그 뒤 리본 단추를 누르지 않고, 상자를 연 단추를 두 번 누르면 상자가 남고 초점이 상자 안이며,
 *     같은 알림·「명령: …」 줄이 두 번 남지 않는다.
 * 진짜 시작 길(src/editor.ts startEditor — keyrepeat402 꼴), 가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음; 저장·새 도면은 시험이 붙잡는다).
 * 파일 끝에 감시·가짜 시계를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { listRecovery } from '../../src/app/autosave';
import { annoAutoscale, tabAllVisible } from '../../src/app/annoscale-core';
import { DEGREE_UNITS } from '../../src/app/polar';
import { polarAddEditor } from '../../src/app/polar-addlist';
import { ask, dialog, h, toast } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 엔진 저장·새 도면(adopt)을 시험이 붙잡는다 */
const ctl = vi.hoisted(() => ({ saves: 0, adopts: 0, saveGate: null as Promise<void> | null, adoptGate: null as Promise<void> | null }));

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
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  class HeldEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(_name: string, doc: unknown) {
      ctl.adopts++;
      if (ctl.adoptGate) await ctl.adoptGate;
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
    }
    async save() {
      ctl.saves++;
      if (ctl.saveGate) await ctl.saveGate;
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: HeldEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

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
/** 가짜 시각(Date·performance)만 흘린다 — 앱의 setTimeout·rAF는 그대로(keyrepeat402 꼴) */
function tick(ms: number): void {
  vi.advanceTimersByTime(ms);
}
function gate(): { wait: Promise<void>; open: () => void } {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
type ShellPriv = {
  start: HTMLElement;
  recent: { add(name: string, data: ArrayBuffer): Promise<boolean>; remove(id: string): Promise<void> };
  refreshRecent(): Promise<void>;
  statusBtns: Record<string, HTMLButtonElement>;
};
const shell = () => app.ui as unknown as ShellPriv;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();

let runLog: string[] = [];
let picks = 0;
let downloads = 0;
const toasts = () => vi.mocked(toast).mock.calls.length;
const cmdLines = (name: string) => app.cmd.historyText().split('\n').filter((l) => l.trim() === `명령: ${name}`).length;
const backs = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')];
const topBack = () => backs().pop();
const qat = (label: string) => document.querySelector<HTMLButtonElement>(`.qat button[aria-label="${label}"]`)!;
const ribbon = (cmd: string) => document.querySelector<HTMLButtonElement>(`.ribbon button[data-cmd="${cmd}"]`);
const startButton = (text: string) => [...shell().start.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').includes(text))!;

/** 누름 하나: 그 자리에 pointerdown·pointerup·click(detail — 몇째 누름인지) */
function press(el: Element, detail: number): void {
  for (const type of ['pointerdown', 'pointerup', 'click']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail, button: 0 }));
}
/** 두 번 누르기: 첫 누름은 a, 가짜 시계 120 ms 뒤 둘째 누름(detail 2)과 dblclick은 그때 그 자리에 있는 것(at() — 없으면 a) */
async function dbl(a: Element, at?: () => Element | null | undefined): Promise<void> {
  press(a, 1);
  await quiet();
  tick(120);
  const b = at?.() ?? a;
  press(b, 2);
  b.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2, button: 0 }));
  await quiet();
}
async function closeDialogs(): Promise<void> {
  for (const b of backs()) b.remove();
  await quiet();
}
async function openDoc(name: string): Promise<DocState> {
  const st = await app.openFile(name, sample.slice(0), 'sample');
  expect(st, name).toBeTruthy();
  await quiet();
  return st!;
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번 — QSAVE의 필드 다시 계산)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/util2-select'), import('../../src/app/annoscale-ui')]);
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
  // 내려받기(export.ts download): 주소 만들기는 가짜, 앵커 누르기는 세기만(jsdom은 옮겨 가기를 하지 않는다)
  patch(URL, 'createObjectURL', () => 'blob:doubletap405');
  patch(URL, 'revokeObjectURL', () => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) downloads++;
  });
  // 고르기 창: 파일 칸 누르기를 세기만(창은 뜨지 않는다)
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    if (this.type === 'file') picks++;
  });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  await openDoc('tap405.dxf');
  const realRun = app.run.bind(app) as (n: string, ...r: unknown[]) => Promise<void>;
  vi.spyOn(app, 'run').mockImplementation(((name: string, ...rest: unknown[]) => {
    runLog.push(name);
    return realRun(name, ...rest);
  }) as App['run']);
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
});

afterAll(async () => {
  vi.useRealTimers();
  ctl.saveGate = null;
  ctl.adoptGate = null;
  if (app) {
    await closeDialogs();
    app.cancel(true);
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
  runLog = [];
});

// ---------------------------------------------------------------------------
// 가) 한 번만 할 일
// ---------------------------------------------------------------------------

describe('가) 한 번만 할 일은 두 번 눌러도 한 번', () => {
  it('리본 LINE: 명령 시작 하나·「명령: LINE」 한 줄(마), 대조 — 빠른 막대 되돌리기·리본 확대는 두 걸음', async () => {
    const fails: string[] = [];
    app.cancel(true);
    await quiet();
    const n0 = runLog.length;
    const l0 = cmdLines('LINE');
    await dbl(ribbon('LINE')!);
    const starts = runLog.slice(n0).filter((r) => r === 'LINE').length;
    if (starts !== 1) fails.push(`리본 LINE 두 번 누르기: LINE ${starts}번 시작(첫 LINE을 취소하고 다시 시작)`);
    if (cmdLines('LINE') - l0 !== 1) fails.push(`리본 LINE 두 번 누르기: 「명령: LINE」 ${cmdLines('LINE') - l0}줄`);
    if (app.busyCommand !== 'LINE') fails.push(`리본 LINE 두 번 누르기 뒤 도는 명령 ${app.busyCommand}`);
    app.cancel(true);
    await quiet();
    const u0 = runLog.length;
    await dbl(qat('명령 취소 (Ctrl+Z)'));
    const us = runLog.slice(u0).filter((r) => r === 'U').length;
    if (us !== 2) fails.push(`대조 빠른 막대 되돌리기 두 번 누르기: U ${us}번(두 걸음이어야)`);
    // 확대가 있는 리본 탭으로(고른 탭을 다시 누르면 리본을 접으므로 둘째 탭부터)
    const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('.ribbon-tabs [role="tab"]')];
    for (let i = 1; i < tabs().length && !ribbon('ZOOMIN'); i++) {
      tabs()[i]!.click();
      await quiet();
    }
    const zin = ribbon('ZOOMIN');
    if (!zin) fails.push('리본에 확대(ZOOMIN) 단추가 없음');
    else {
      const z0 = runLog.length;
      await dbl(zin);
      const zs = runLog.slice(z0).filter((r) => r === 'ZOOMIN').length;
      if (zs !== 2) fails.push(`대조 리본 확대 두 번 누르기: ZOOMIN ${zs}번(두 걸음이어야)`);
    }
    tabs()[0]!.click();
    await quiet();
    app.cancel(true);
    await quiet();
    expect(fails).toEqual([]);
  });

  it('고르기 창: 빠른 막대 열기·도면 탭 +·시작 화면 파일 열기·놓기 칸은 하나씩, 빠른 막대 전체 화면 알림은 하나(마 — jsdom은 전체 화면을 못 씀)', async () => {
    const fails: string[] = [];
    const plus = document.querySelector<HTMLButtonElement>('.filetabs > button.icon-btn')!;
    const zone = shell().start.querySelector<HTMLElement>('.dropzone')!;
    const cases: [string, Element][] = [
      ['빠른 막대 열기', qat('열기 (Ctrl+O)')],
      ['도면 탭 +', plus],
      ['시작 화면 파일 열기', zone.querySelector('button.btn.primary')!],
      ['시작 화면 놓기 칸', zone],
    ];
    for (const [name, el] of cases) {
      const p0 = picks;
      await dbl(el);
      if (picks - p0 !== 1) fails.push(`${name} 두 번 누르기: 고르기 창 ${picks - p0}번`);
    }
    const fs = document.querySelector<HTMLButtonElement>('.title-right button[aria-label="전체 화면"]')!;
    const t0 = toasts();
    await dbl(fs);
    if (toasts() - t0 !== 1) fails.push(`빠른 막대 전체 화면 두 번 누르기: 알림 ${toasts() - t0}개(「전체 화면을 쓸 수 없습니다.」 둘)`);
    expect(fails).toEqual([]);
  });

  it('새 도면: 빠른 막대(상자)는 둘째 누름이 막을 눌러 상자를 닫지 않고 초점이 상자 안(마), 시작 화면 「새 도면 (mm)」은 엔진을 기다리는 동안 두 번 눌러도 도면 하나', async () => {
    const fails: string[] = [];
    const d0 = app.docs.length;
    await dbl(qat('새 도면 (Ctrl+N)'), () => topBack());
    if (backs().length !== 1) fails.push(`빠른 막대 새 도면 두 번 누르기: 상자 ${backs().length}개(둘째 누름이 막을 눌러 닫음)`);
    else {
      if (!document.activeElement?.closest('.dialog')) fails.push(`빠른 막대 새 도면 두 번 누르기 뒤 초점이 상자 밖(${document.activeElement?.tagName})`);
      topBack()!.querySelector<HTMLButtonElement>('footer .btn.primary')!.click();
      await quiet();
      if (app.docs.length !== d0 + 1) fails.push(`새 도면 상자 확인 뒤 도면 ${app.docs.length - d0}개`);
    }
    await closeDialogs();
    const d1 = app.docs.length;
    app.activate(null);
    await quiet();
    const g = gate();
    ctl.adoptGate = g.wait;
    const a0 = ctl.adopts;
    await dbl(startButton('새 도면 (mm)'));
    g.open();
    ctl.adoptGate = null;
    await quiet();
    await quiet();
    if (ctl.adopts - a0 !== 1 || app.docs.length !== d1 + 1) fails.push(`시작 화면 새 도면 (mm) 두 번 누르기: 엔진 새 도면 ${ctl.adopts - a0}번·도면 ${app.docs.length - d1}개`);
    for (const d of app.docs.slice(d0)) await app.close(d, true);
    await quiet();
    expect(fails).toEqual([]);
  });

  it('지우는 단추: 도면 탭 ✕ 두 번(둘째는 당겨진 다음 탭 ✕)은 하나만 닫고, 최근 문서 ✕ 두 번(둘째는 당겨진 다음 줄 ✕)은 하나만 지운다', async () => {
    const fails: string[] = [];
    const a = await openDoc('tabA405.dxf');
    const b = await openDoc('tabB405.dxf');
    // 닫기 단추 이름은 「(도면 글 — 방향 격리 글자로 감쌈) 닫기」(363차)라 이름이 든 것을 찾는다
    const x = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.filetabs .filetab .x')].find((b) => (b.getAttribute('aria-label') ?? '').includes(name));
    await dbl(x('tabA405.dxf')!, () => x('tabB405.dxf'));
    if (app.docs.includes(a)) fails.push('도면 탭 ✕ 두 번 누르기: 누른 탭을 닫지 않음');
    if (!app.docs.includes(b)) fails.push('도면 탭 ✕ 두 번 누르기: 둘째 누름이 당겨진 다음 탭까지 닫음');
    for (const d of [a, b]) if (app.docs.includes(d)) await app.close(d, true);
    await quiet();
    expect(await shell().recent.add('recent1-405.dxf', sample.slice(0))).toBe(true);
    expect(await shell().recent.add('recent2-405.dxf', sample.slice(0))).toBe(true);
    await shell().refreshRecent();
    const dels = () => [...document.querySelectorAll<HTMLButtonElement>('.recent-del')];
    const n0 = dels().length;
    // 지우기는 누른 click 안에서 부른다 — 부른 수를 센다(둘째 누름이 당겨진 다음 줄을 지우면 둘)
    const removes = vi.spyOn(shell().recent, 'remove');
    press(dels()[0]!, 1);
    await vi.waitFor(() => expect(dels().length).toBe(n0 - 1), { timeout: 3000 });
    tick(120);
    const next = dels()[0]!;
    press(next, 2);
    next.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    await quiet();
    if (removes.mock.calls.length !== 1) fails.push(`최근 문서 ✕ 두 번 누르기: 지우기 ${removes.mock.calls.length}번(당겨진 다음 줄까지)`);
    removes.mockRestore();
    expect(fails).toEqual([]);
  });

  it('지우고 다시 그리는 목록(NC 282차 꼴): 자동 저장본 관리자 줄 「삭제」·상자 안 목록 줄 ×·추가 각도 「삭제」를 두 번 눌러도 하나만 지운다', async () => {
    const fails: string[] = [];
    // 자동 저장본 관리자(DRAWINGRECOVERY — 진짜 명령·상자): 다른 창이 남긴 자동 저장본 둘을 저장소에 넣는다(autosave.ts의 DB·STORE 이름)
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('opencad-recovery', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('docs', { keyPath: 'id' });
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('docs', 'readwrite');
        for (const [id, name] of [['zz405a-1', 'rec1-405.dxf'], ['zz405b-2', 'rec2-405.dxf']])
          tx.objectStore('docs').put({ id, name, format: 'dxf', version: 'AC1032', savedAt: Date.now(), size: 2, data: new Uint8Array([48, 10]) });
        tx.oncomplete = () => (db.close(), resolve());
        tx.onerror = () => reject(tx.error);
      };
    });
    void app.run('DRAWINGRECOVERY');
    const box = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="도면 복구 관리자"]');
    const dels = () => [...(box()?.querySelectorAll<HTMLButtonElement>('tbody button') ?? [])].filter((b) => b.textContent === '삭제');
    await vi.waitFor(() => expect(dels().length).toBe(2), { timeout: 3000 });
    press(dels()[0]!, 1);
    // 425차: 줄 「삭제」는 묻는다(「모두 삭제」 꼴 — 하나뿐인 사본) — 묻는 상자의 「삭제」를 눌러 지운다. 두 번 누르기 판정(둘째 누름이 다음 줄까지 지우는지)은 아래 그대로
    const yes = await vi.waitFor(
      () => {
        const b = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] footer button')].find((x) => x.textContent === '삭제' && /지울까요/.test(x.closest('[role="dialog"]')?.textContent ?? ''));
        if (!b) throw new Error('줄 「삭제」의 묻는 상자 없음');
        return b;
      },
      { timeout: 3000 },
    );
    yes.click();
    await vi.waitFor(() => expect(dels().length).toBe(1), { timeout: 3000 });
    tick(120);
    const next = dels()[0]!;
    press(next, 2);
    next.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    // 둘째 지우기(고치기 전)가 끝나 줄이 다시 그려질 때까지 0.3초 안에서 기다리고, 아니면(고친 뒤) 그대로 본다
    await vi.waitFor(() => expect(dels().length).toBe(0), { timeout: 300 }).catch(() => undefined);
    const left = (await listRecovery()).filter((e) => e.id.startsWith('zz405')).length;
    if (left !== 1) fails.push(`자동 저장본 관리자 줄 삭제 두 번 누르기: 남은 자동 저장본 ${left}개(둘째 누름이 올라온 다음 줄까지 지움)`);
    await closeDialogs();
    // 상자 안 목록 줄 ×(지우면 목록을 다시 그린다 — 도면층 필터 정의 줄·여러 줄 스타일 요소·매개변수 관리자 꼴): 진짜 dialog() 안의 줄 셋
    const rows = ['A', 'B', 'C'];
    const list = h('div');
    const render = (): void => {
      list.replaceChildren(...rows.map((r, i) => h('div', {}, r, h('button', { type: 'button', class: 'row-x', onclick: () => (rows.splice(i, 1), render()) }, '×'))));
    };
    render();
    const back = dialog('목록 시험', list, [{ label: '닫기', primary: true }]);
    const xs = () => [...back.querySelectorAll<HTMLButtonElement>('.row-x')];
    await dbl(xs()[0]!, () => xs()[0]);
    if (rows.length !== 2) fails.push(`상자 안 목록 줄 × 두 번 누르기: 줄 ${3 - rows.length}개를 지움`);
    back.remove();
    // 제도 설정 추가 각도 「삭제」(지우면 다음 각도가 골라진다 — 같은 단추의 둘째 누름)
    const ed = polarAddEditor([15, 30, 45], DEGREE_UNITS);
    const back2 = dialog('추가 각도 시험', ed.el, [{ label: '닫기', primary: true }]);
    await dbl(ed.el.querySelector<HTMLButtonElement>('button[aria-label="추가 각도 삭제"]')!);
    if (ed.values().length !== 2) fails.push(`추가 각도 삭제 두 번 누르기: 각도 ${3 - ed.values().length}개를 지움`);
    back2.remove();
    await quiet();
    expect(fails).toEqual([]);
  });

  it('대화 상자 단추: 남는 상자의 「적용」 두 번은 한 번, 확인이 같은 자리에 연 다음 확인 상자를 둘째 누름이 누르지 않는다', async () => {
    const fails: string[] = [];
    let applied = 0;
    const back = dialog('적용 시험', '본문', [{ label: '적용', primary: true, run: () => (applied++, true) }, { label: '닫기' }]);
    await dbl(back.querySelector('footer .btn.primary')!);
    if (applied !== 1) fails.push(`남는 상자 적용 두 번 누르기: 적용 ${applied}번`);
    back.remove();
    await quiet();
    let second: string | null = 'pending';
    const buttons = [{ label: '취소', value: 'no' }, { label: '확인', value: 'ok', primary: true }];
    const job = (async () => {
      if ((await ask('첫 확인', '계속할까요?', buttons)) === 'ok') second = await ask('둘째 확인', '정말 할까요?', buttons);
    })();
    await quiet();
    await dbl(topBack()!.querySelector('footer .btn.primary')!, () => topBack()?.querySelector('footer .btn.primary'));
    if (second !== 'pending' || backs().length !== 1) fails.push(`이어 뜨는 확인 두 번 누르기: 둘째 상자 답 ${second}·상자 ${backs().length}개(둘째 누름이 다음 상자의 확인을 누름)`);
    await closeDialogs();
    await job;
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 진행 중에 또 누름
// ---------------------------------------------------------------------------

describe('나) 저장하는 동안 또 누르면 저장 하나', () => {
  it('빠른 막대 저장 두 번 누르기·저장하는 동안 1.5초 뒤 또 누르기: 엔진 저장·내려받기 하나씩, 대조 — 끝난 뒤 다시 누르면 다시 저장', async () => {
    const fails: string[] = [];
    const save = qat('저장 (Ctrl+S)');
    const round = async (name: string, act: () => Promise<void>) => {
      const g = gate();
      ctl.saveGate = g.wait;
      const s0 = ctl.saves;
      const dl0 = downloads;
      await act();
      const s1 = ctl.saves - s0;
      g.open();
      ctl.saveGate = null;
      await quiet();
      await quiet();
      if (s1 !== 1 || downloads - dl0 !== 1) fails.push(`${name}: 엔진 저장 ${s1}번·내려받기 ${downloads - dl0}번`);
    };
    await round('빠른 막대 저장 두 번 누르기', () => dbl(save));
    await round('저장하는 동안 1.5초 뒤 또 누르기', async () => {
      press(save, 1);
      await quiet();
      tick(1500);
      press(save, 1);
      await quiet();
    });
    await round('대조: 끝난 뒤 다시 누르기', async () => {
      press(save, 1);
      await quiet();
    });
    app.cancel(true);
    await quiet();
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 켜고 끄기
// ---------------------------------------------------------------------------

describe('다) 상태 막대 켜고 끄기는 화면 표시·aria-pressed가 실제와 같다', () => {
  it('한 번 누르면 바뀌고 두 번 누르면 제자리 — 켜짐 표시(on)·aria-pressed가 실제 값과 같다', async () => {
    const fails: string[] = [];
    const keys: [string, string][] = [
      ['osnap', 'osnapOn'],
      ['ortho', 'orthoOn'],
      ['grid', 'gridOn'],
      ['snap', 'snapOn'],
      ['polar', 'polarOn'],
      ['otrack', 'otrackOn'],
      ['dyn', 'dynOn'],
    ];
    for (const [key, prop] of keys) {
      const b = shell().statusBtns[key];
      if (!b) {
        fails.push(`${key}: 상태 막대 단추 없음`);
        continue;
      }
      const real = () => !!(app as unknown as Record<string, boolean>)[prop];
      const check = (when: string) => {
        const v = real();
        if (b.classList.contains('on') !== v) fails.push(`${key} ${when}: 켜짐 표시 ${b.classList.contains('on')} ≠ 실제 ${v}`);
        if (b.getAttribute('aria-pressed') !== String(v)) fails.push(`${key} ${when}: aria-pressed ${b.getAttribute('aria-pressed')} ≠ 실제 ${v}`);
      };
      const v0 = real();
      press(b, 1);
      await quiet();
      if (real() === v0) fails.push(`${key}: 한 번 눌러도 그대로`);
      check('한 번');
      tick(600);
      const v1 = real();
      await dbl(b);
      if (real() !== v1) fails.push(`${key}: 두 번 누르기 뒤 ${real()}(두 번 바뀌어 ${v1}이어야)`);
      check('두 번');
      tick(600);
      if (real() !== v0) press(b, 1);
      await quiet();
    }
    expect(fails).toEqual([]);
  });

  it('737차: 리본 「선가중치」도 켜짐 표시(on)와 aria-pressed가 실제와 같다 — 상태 막대로 켜도, 리본으로 켜고 꺼도(전에는 on만이라 화면 읽기에 눌림이 가지 않았다)', async () => {
    const fails: string[] = [];
    // 선가중치가 있는 리본 탭으로(고른 탭을 다시 누르면 리본을 접으므로 둘째 탭부터 — 가) 확대 꼴)
    const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('.ribbon-tabs [role="tab"]')];
    for (let i = 1; i < tabs().length && !ribbon('LWDISPLAY'); i++) {
      tabs()[i]!.click();
      await quiet();
    }
    const real = () => !!app.view.lwDisplay;
    const check = (when: string) => {
      const b = ribbon('LWDISPLAY');
      if (!b) return void fails.push(`${when}: 리본에 선가중치(LWDISPLAY) 단추가 없음`);
      const v = real();
      if (b.classList.contains('on') !== v) fails.push(`${when}: 리본 켜짐 표시 ${b.classList.contains('on')} ≠ 실제 ${v}`);
      if (b.getAttribute('aria-pressed') !== String(v)) fails.push(`${when}: 리본 aria-pressed ${b.getAttribute('aria-pressed')} ≠ 실제 ${v}`);
    };
    const v0 = real();
    check('처음');
    press(shell().statusBtns.lw!, 1);
    await quiet();
    if (real() === v0) fails.push('상태 막대 선가중치를 눌러도 그대로');
    check('상태 막대로 바꾼 뒤');
    tick(600);
    press(ribbon('LWDISPLAY')!, 1);
    await quiet();
    if (real() !== v0) fails.push('리본 선가중치를 눌러도 그대로');
    check('리본으로 되돌린 뒤');
    tick(600);
    tabs()[0]!.click();
    await quiet();
    expect(fails).toEqual([]);
  });

  it('738차: 리본 「배경색」은 같은 명령의 상태 막대 단추와 같이 흰 배경이면 켜짐(on·aria-pressed), 상태 막대 「주석 객체 표시」·「축척 추가」도 aria-pressed가 실제와 같다', async () => {
    const fails: string[] = [];
    const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('.ribbon-tabs [role="tab"]')];
    for (let i = 1; i < tabs().length && !ribbon('BACKGROUND'); i++) {
      tabs()[i]!.click();
      await quiet();
    }
    // 가짜 화면에는 배경색이 없다 — 진짜 화면의 처음 값(어두운 배경)으로
    const view = app.view as unknown as { modelBg: number };
    view.modelBg = 0x212830;
    app.ui.refreshStatus();
    await quiet();
    const white = () => view.modelBg === 0xffffff;
    const same = (when: string, b: HTMLButtonElement | null | undefined, what: string, v: boolean) => {
      if (!b) return void fails.push(`${when}: ${what} 단추가 없음`);
      if (b.classList.contains('on') !== v) fails.push(`${when}: ${what} 켜짐 표시 ${b.classList.contains('on')} ≠ 실제 ${v}`);
      if (b.getAttribute('aria-pressed') !== String(v)) fails.push(`${when}: ${what} aria-pressed ${b.getAttribute('aria-pressed')} ≠ 실제 ${v}`);
    };
    const checkBg = (when: string) => {
      same(when, ribbon('BACKGROUND'), '리본 배경색', white());
      same(when, shell().statusBtns.bg, '상태 막대 배경색', white());
    };
    checkBg('처음(어두운 배경)');
    press(shell().statusBtns.bg!, 1);
    await quiet();
    if (!white()) fails.push('상태 막대 배경색을 눌러도 흰 배경이 아님');
    checkBg('상태 막대로 흰 배경');
    tick(600);
    press(ribbon('BACKGROUND')!, 1);
    await quiet();
    if (white()) fails.push('리본 배경색을 눌러도 흰 배경 그대로');
    checkBg('리본으로 어두운 배경');
    tick(600);
    tabs()[0]!.click();
    await quiet();
    // 주석 축척 토글 둘(annoscale-status.ts — 도면이 있을 때 보임): 한 번 눌러 바꾸고 다시 눌러 되돌린다
    const st = app.active!;
    const annos: [string, () => boolean][] = [
      ['주석 객체 표시', () => tabAllVisible(st)],
      ['주석 축척 변경 시 축척 추가', () => annoAutoscale() > 0],
    ];
    for (const [label, real] of annos) {
      const b = document.querySelector<HTMLButtonElement>(`.statusbar button[aria-label="${label}"]`);
      const v0 = real();
      same(`${label} 처음`, b, label, v0);
      if (!b) continue;
      press(b, 1);
      await quiet();
      if (real() === v0) fails.push(`${label}: 눌러도 그대로`);
      same(`${label} 누른 뒤`, b, label, real());
      tick(600);
      press(b, 1);
      await quiet();
      if (real() !== v0) fails.push(`${label}: 다시 눌러도 제자리가 아님`);
      same(`${label} 되돌린 뒤`, b, label, real());
      tick(600);
    }
    expect(fails).toEqual([]);
  });

  it('740차: 「전체 화면」(제목 막대·리본 「표시」)은 전체 화면인 동안 켜짐(on·aria-pressed) — 단추로 들고 나도, 단추 밖(Esc — 브라우저가)에서 끝내도', async () => {
    const fails: string[] = [];
    const tabs = () => [...document.querySelectorAll<HTMLButtonElement>('.ribbon-tabs [role="tab"]')];
    for (let i = 1; i < tabs().length && !ribbon('FULLSCREEN'); i++) {
      tabs()[i]!.click();
      await quiet();
    }
    // jsdom에는 전체 화면이 없다 — 이 시험 동안만 브라우저 꼴(들고 나면 그 요소에서 fullscreenchange가 문서로 거품 — Fullscreen API 표준)로 두고 끝에 되돌린다
    const html = document.documentElement;
    let full: Element | null = null;
    const set = (el: Element | null) => {
      const at = el ?? full ?? html;
      full = el;
      at.dispatchEvent(new Event('fullscreenchange', { bubbles: true }));
    };
    const back: (() => void)[] = [];
    const own = (o: object, name: string, d: PropertyDescriptor) => {
      const had = Object.getOwnPropertyDescriptor(o, name);
      Object.defineProperty(o, name, { configurable: true, ...d });
      back.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
    };
    own(document, 'fullscreenElement', { get: () => full });
    own(html, 'requestFullscreen', { writable: true, value: async () => set(html) });
    own(document, 'exitFullscreen', { writable: true, value: async () => set(null) });
    try {
      const title = document.querySelector<HTMLButtonElement>('.title-right button[aria-label="전체 화면"]');
      const check = (when: string) => {
        const v = full !== null;
        for (const [what, b] of [
          ['제목 막대', title],
          ['리본', ribbon('FULLSCREEN')],
        ] as const) {
          if (!b) {
            fails.push(`${when}: ${what} 전체 화면 단추가 없음`);
            continue;
          }
          if (b.classList.contains('on') !== v) fails.push(`${when}: ${what} 켜짐 표시 ${b.classList.contains('on')} ≠ 실제 ${v}`);
          if (b.getAttribute('aria-pressed') !== String(v)) fails.push(`${when}: ${what} aria-pressed ${b.getAttribute('aria-pressed')} ≠ 실제 ${v}`);
        }
      };
      check('처음');
      press(ribbon('FULLSCREEN')!, 1);
      await quiet();
      if (!full) fails.push('리본 전체 화면을 눌러도 전체 화면이 아님');
      check('리본으로 들어간 뒤');
      tick(600);
      // Esc — 앱 명령 없이 브라우저가 끝낸다
      set(null);
      await quiet();
      check('Esc로 나온 뒤');
      press(title!, 1);
      await quiet();
      if (!full) fails.push('제목 막대 전체 화면을 눌러도 전체 화면이 아님');
      check('제목 막대로 들어간 뒤');
      tick(600);
      press(title!, 1);
      await quiet();
      if (full) fails.push('제목 막대 전체 화면을 다시 눌러도 전체 화면 그대로');
      check('제목 막대로 나온 뒤');
      tick(600);
    } finally {
      for (const f of back.reverse()) f();
    }
    tabs()[0]!.click();
    await quiet();
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 단추 CSS
// ---------------------------------------------------------------------------

describe('라) 단추 두 번 톡·두 번 누르기', () => {
  it('styles.css button 규칙: touch-action manipulation(두 번 톡 확대 없음)·user-select none(글 고르기 없음), 그리기 영역 캔버스는 touch-action none 그대로', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');
    const rule = /(?:^|\n)button \{([^}]*)\}/.exec(css)?.[1] ?? '';
    const fails: string[] = [];
    if (!/touch-action:\s*manipulation/.test(rule)) fails.push('button 규칙에 touch-action: manipulation 없음');
    if (!/(?:^|[^-])user-select:\s*none/.test(rule)) fails.push('button 규칙에 user-select: none 없음');
    if (!/-webkit-user-select:\s*none/.test(rule)) fails.push('button 규칙에 -webkit-user-select: none 없음');
    if (!/\.drawing canvas \{[^}]*touch-action:\s*none/.test(css)) fails.push('그리기 영역 캔버스 touch-action: none이 바뀜');
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 연타 뒤
// ---------------------------------------------------------------------------

describe('마) 연타 뒤 둘째 누름이 뒤의 단추를 누르지 않는다', () => {
  it('응용프로그램 메뉴 「저장」을 두 번 누르면 둘째 누름(그 뒤 리본 LINE)이 명령을 시작하지 않고 저장은 끝난다', async () => {
    const fails: string[] = [];
    app.cancel(true);
    await quiet();
    const g = gate();
    ctl.saveGate = g.wait;
    document.querySelector<HTMLButtonElement>('.app-button')!.click();
    await quiet();
    const item = [...document.querySelectorAll<HTMLButtonElement>('.menu [role="menuitem"]')].find((b) => (b.textContent ?? '').startsWith('저장'));
    if (!item) fails.push('응용프로그램 메뉴에 저장 항목 없음');
    else {
      const n0 = runLog.length;
      const dl0 = downloads;
      await dbl(item, () => ribbon('LINE'));
      const runs = runLog.slice(n0);
      if (runs.includes('LINE')) fails.push(`메뉴 저장 두 번 누르기: 둘째 누름이 그 뒤 리본 LINE을 시작함(${runs.join(',')})`);
      g.open();
      ctl.saveGate = null;
      await quiet();
      await quiet();
      if (downloads - dl0 !== 1) fails.push(`메뉴 저장 두 번 누르기: 내려받기 ${downloads - dl0}번`);
    }
    ctl.saveGate = null;
    app.cancel(true);
    await quiet();
    expect(fails).toEqual([]);
  });

  it('잡히지 않은 예외·약속 거부가 없다', () => {
    expect(unhandled).toEqual([]);
  });
});
