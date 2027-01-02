// @vitest-environment jsdom
/**
 * 426차: 한 손가락·한 번 누름으로 다 되는지 감사(WCAG 2.5.1 포인터 몸짓·2.5.4 움직임 작동 — NC 304·STEP 315차와 같은 주제). 표는 docs/CHANGELOG.md 426차 절.
 * 한 손만 쓰거나 손 떨림·보조 기구(스타일러스 하나·스위치·머리 마우스)·화면 낭독기를 쓰는 사람은 두 손가락 벌리기·오므리기·끌기를 못 한다.
 * 편집 화면은 리본 뷰 탭(「확대」·「축소」·「윈도우」·「초점이동」)·명령행 ZOOM·PAN이 한 번 누름 길이지만, 휴대폰 보기 모드는 리본·명령행을 숨겨 「전체 보기」뿐이었다:
 *  가) 휴대폰 보기 모드 더 보기 메뉴 「확대」·「축소」·「초점이동」(426차가 더함) — 한 번 누름으로 리본과 같은 명령(ZOOMIN·ZOOMOUT — 화면 가운데 2배·½배,
 *      PAN — 기준점·둘째 점을 한 번씩 누름, 측정 띠가 물음·취소를 보임), 재는 중에도 재기를 끝내지 않는다(투명 명령),
 *  나) 진짜 CadView에서 두 손가락 벌리기·오므리기·두 손가락 이동·한 손가락 끌기가 만든 보기(배율·가운데)가 그 한 손가락 길(zoomCenter·PAN 두 점의 panWorld)과 같다,
 *  다) 소스 글: 기기 움직임(devicemotion·deviceorientation)·Safari gesture·touch 사건 듣기 0, 여러 손가락 몸짓은 view.ts 하나(새 자리는 한 손가락 길과 함께 이 표를 고친다),
 *  라) 더 보기 단추 이름이 새 셋을 이르고(화면 낭독기는 두 손가락 벌리기를 쓰지 못한다) 항목은 이름 든 menuitem, 과녁 24px 넘음, 마) 이름·항목이 네 언어 사전으로.
 * 진짜 시작 길(src/editor.ts startEditor — names424·undo425 꼴 — 가짜 화면은 확대·이동 부름을 적는다), 나)는 진짜 CadView(vi.importActual — zoominput392·inputswitch391 꼴).
 * 어긴 것 목록 전체를 메시지로 낸다. 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { closeMenu } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { translate } from '../../site/i18n.mjs';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것 */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
});
/** 가짜 화면이 받은 확대·이동 부름(가 — 메뉴 항목이 돌린 명령이 화면에 닿았는지) */
const rec = vi.hoisted(() => ({ calls: [] as string[] }));

vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return gl.noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    aiming = false;
    setLoadPreview(): void {}
    zoomCenter(f: number): void {
      rec.calls.push(`zoomCenter ${f}`);
    }
    panWorld(dx: number, dy: number): void {
      rec.calls.push(`panWorld ${dx},${dy}`);
    }
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(names424 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(_name: string, doc: unknown) {
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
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

let app: App;
const ROOT = process.cwd();
const shell = () => app.ui as unknown as Shell;
const sample = (() => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(Element.prototype, 'releasePointerCapture', () => {});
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
  await quiet();
});

afterAll(async () => {
  if (app) {
    closeMenu();
    for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
    app.cancel(true);
    if (app.viewOnly) shell().mobile.setMode('edit');
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  localStorage.removeItem('opencad-dwgdxf.mobile-mode');
  frames.clear();
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

/** 고친 뒤 더 보기 단추 이름(안의 항목 — 새 셋을 이른다) */
const MORE_NAME = '더 보기: 빠른 측정·방 면적표·도면층 물량표·배관·기호·회로·조도·덮는 범위·주차·계단·전개도·타일·천장·지반·관로·철근·보·철골·벽·기초·지붕·방수·포장·내역서·IFC·좌표·찾기·참조 파일·보기 링크·확대·축소·초점이동';
/** 한 손가락 길 셋(리본 뷰 탭과 같은 낱말) */
const ONE_FINGER = ['확대', '축소', '초점이동'];
const HANGUL = /[가-힣]/;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;

const menu = () => document.querySelector<HTMLElement>('.menu[role="menu"]');
const items = () => [...(menu()?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? [])];
/** 메뉴 항목의 이름(아이콘·단축키를 뺀 글 마디 — menufocus262 꼴) */
const label = (b: Element) =>
  [...b.childNodes]
    .filter((n) => n.nodeType === 3)
    .map((n) => n.textContent)
    .join('')
    .trim();
const more = () => document.querySelector<HTMLButtonElement>('.viewbar .vb-more');
const prompt = () => document.querySelector('.mview-card .mv-prompt')?.textContent ?? '';
/** 도면 위 손가락 톡(화면이 손가락을 뗄 때 앱에 넘기는 누르기 — 가짜 화면은 화면 점 = 도면 점) */
const tap = (x: number, y: number) =>
  (app.view as unknown as { events: Record<string, (...a: unknown[]) => void> }).events.click!({ x, y }, { x, y }, {
    pointerType: 'touch',
    button: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    clientX: x,
    clientY: y,
  } as unknown as PointerEvent);

/** 조건을 시간 안에서 기다린다(공용 규칙 13번). 못 이루면 어김 목록에 적고 false */
async function until(what: string, ok: () => boolean, fails: string[], timeout = 3000): Promise<boolean> {
  try {
    await vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout, interval: 10 },
    );
    return true;
  } catch {
    fails.push(`기다림 끝남: ${what}`);
    return false;
  }
}

/** 보기 모드로(도면 하나를 연 채) */
async function viewMode(): Promise<void> {
  if (!app.active) {
    const st = await app.openFile('gesture426.dxf', sample.slice(0), 'sample');
    expect(st, '견본 도면 열기').toBeTruthy();
    await quiet();
  }
  shell().palette.close();
  shell().mobile.setMode('view');
  await quiet();
}

/**
 * 더 보기를 열고 이름이 name인 항목을 한 번 누른다. 없으면(고치기 전) 어김을 적고 메뉴를 닫은 뒤 같은 명령을 바로 돌린다 —
 * 뒤 단언(화면 부름·측정 띠 물음)이 같은 길을 지나게
 */
async function fromMore(name: string, cmd: string, fails: string[]): Promise<void> {
  const b = more();
  if (!b || b.disabled) {
    fails.push(`보기 모드 더 보기 단추가 없거나 꺼짐(${name})`);
    void app.run(cmd);
    await quiet();
    return;
  }
  b.click();
  await quiet();
  const it = items().find((x) => label(x) === name);
  if (!it) {
    fails.push(`더 보기 메뉴에 「${name}」 없음(항목: ${items().map(label).join('·')}) — 보기 모드에서 한 번 누름 길이 없다`);
    closeMenu();
    void app.run(cmd);
  } else it.click();
  await quiet();
}

// ---------------------------------------------------------------------------
// 나) 진짜 CadView
// ---------------------------------------------------------------------------

type View = InstanceType<typeof import('../../src/app/view').CadView>;
type Cam = { cx: number; cy: number; scale: number };
type Pt = { x: number; y: number };
const CAM0: Cam = { cx: 100, cy: 50, scale: 2 };
async function makeView(): Promise<View> {
  const { CadView } = await vi.importActual<typeof import('../../src/app/view')>('../../src/app/view');
  const host = document.body.appendChild(document.createElement('div'));
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => gl.noop) as never;
  let v: View;
  try {
    v = new CadView(host);
  } finally {
    HTMLCanvasElement.prototype.getContext = get;
  }
  Object.defineProperty(v.el, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }),
  });
  v.resize();
  const st = new DocState(1, createNewDocument('metric'), 't.dxf', 0, 0);
  st.cameras.set(MODEL_SPACE, { ...CAM0 });
  v.setState(st);
  return v;
}
function dropView(v: View): void {
  v.setState(null);
  v.el.parentElement?.remove();
  frames.clear();
}
/** 손가락 포인터 사건(jsdom — MouseEvent에 pointerId·pointerType, inputswitch391 꼴) */
function finger(v: View, type: 'pointerdown' | 'pointermove' | 'pointerup', id: number, p: Pt): void {
  const ev = new MouseEvent(type, { clientX: p.x, clientY: p.y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: id });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  v.el.dispatchEvent(ev);
}
const at = (c: Pt, dx: number, dy: number): Pt => ({ x: c.x + dx, y: c.y + dy });
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const sameCam = (a: Cam, b: Cam) => near(a.cx, b.cx) && near(a.cy, b.cy) && near(a.scale, b.scale);
const show = (c: Cam) => `(${c.cx.toPrecision(10)}, ${c.cy.toPrecision(10)}) × ${c.scale.toPrecision(10)}`;
/** PAN 두 점(기준점 a → 둘째 점 b — 화면 점을 그 보기의 도면 점으로) */
const panTwoPoints = (v: View, a: Pt, b: Pt) => {
  const wa = v.screenToWorld(a.x, a.y);
  const wb = v.screenToWorld(b.x, b.y);
  v.panWorld(wb.x - wa.x, wb.y - wa.y);
};

// ---------------------------------------------------------------------------
// 다) 소스 글
// ---------------------------------------------------------------------------

function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((n) => {
    const p = `${dir}/${n}`;
    if (statSync(join(ROOT, p)).isDirectory()) return walk(p);
    return /\.ts$/.test(n) ? [p] : [];
  });
}

describe('426차 한 손가락·한 번 누름으로 다 되는지(WCAG 2.5.1·2.5.4)', () => {
  it('가) 휴대폰 보기 모드 더 보기 「확대」·「축소」·「초점이동」 — 한 번 누름으로 리본과 같은 명령, 재는 중에도 재기를 끝내지 않는다', async () => {
    const fails: string[] = [];
    await viewMode();
    if (!app.viewOnly) fails.push('보기 모드로 들지 않음');
    if (document.querySelector('.viewbar')?.getAttribute('role') !== 'toolbar') fails.push('보기 단추 줄(.viewbar toolbar)이 없음');

    // 확대·축소: 두 손가락 벌리기·오므리기 대신(리본 뷰 탭 「확대」·「축소」와 같은 ZOOMIN·ZOOMOUT — 화면 가운데 2배·½배)
    rec.calls.length = 0;
    await fromMore('확대', 'ZOOMIN', fails);
    await fromMore('축소', 'ZOOMOUT', fails);
    if (rec.calls.join(' | ') !== 'zoomCenter 2 | zoomCenter 0.5') fails.push(`확대·축소: 화면 부름 「${rec.calls.join(' | ')}」(바람 zoomCenter 2 | zoomCenter 0.5)`);
    if (menu()) fails.push('항목을 고른 뒤 메뉴가 남음');
    if (app.busyCommand) fails.push(`확대·축소 뒤 명령이 남음(${app.busyCommand})`);

    // 초점이동: 한 손가락 끌기·두 손가락 이동 대신 기준점·둘째 점을 한 번씩 누른다(측정 띠가 물음과 취소 ✕를 보인다)
    rec.calls.length = 0;
    const osnap = app.osnapOn;
    // 견본 도면의 선 끝에 붙지 않게(누른 두 점 사이만큼 옮기는지 본다)
    app.osnapOn = false;
    await fromMore('초점이동', 'PAN', fails);
    if (app.busyCommand !== 'PAN') fails.push(`초점이동: 도는 명령 ${app.busyCommand ?? '없음'}(PAN이어야)`);
    if (await until('초점이동 첫 물음이 측정 띠에', () => prompt() === '기준점 지정:', fails)) {
      if (!document.querySelector('.mview-card .mv-close[aria-label="취소"]')) fails.push('초점이동: 측정 띠에 취소 단추 없음');
      tap(10, 20);
      if (await until('초점이동 둘째 물음', () => prompt() === '두 번째 점 지정:', fails)) {
        tap(70, 60);
        await until('초점이동 끝', () => !app.busyCommand, fails);
      }
    }
    if (rec.calls.join(' | ') !== 'panWorld 60,40') fails.push(`초점이동: 화면 부름 「${rec.calls.join(' | ')}」(바람 panWorld 60,40 — 두 점 사이만큼, 배율 그대로)`);
    app.osnapOn = osnap;

    // 재는 중(거리 — 첫 점을 기다림)에도 「확대」는 투명 명령이라 재기를 끝내지 않는다
    rec.calls.length = 0;
    const dist = [...document.querySelectorAll<HTMLButtonElement>('.viewbar .vb-btn')].find((b) => b.querySelector('.vb-lbl')?.textContent === '거리');
    dist?.click();
    await quiet();
    if (app.busyCommand !== 'DIST') fails.push(`거리 단추 뒤 도는 명령 ${app.busyCommand ?? '없음'}(DIST여야)`);
    await fromMore('확대', 'ZOOMIN', fails);
    if (rec.calls.join(' | ') !== 'zoomCenter 2') fails.push(`재는 중 「확대」: 화면 부름 「${rec.calls.join(' | ')}」`);
    if (app.busyCommand !== 'DIST') fails.push(`재는 중 「확대」 뒤 재기가 끝남(도는 명령 ${app.busyCommand ?? '없음'})`);
    if (!(await until('재는 중 「확대」 뒤 거리 물음 그대로', () => prompt() === '첫 번째 점 지정:', fails))) fails.push(`측정 띠 물음 「${prompt()}」`);
    app.cmd.escape();
    await quiet();
    shell().mobile.setMode('edit');
    await quiet();
    expect(fails).toEqual([]);
  });

  it('나) 진짜 CadView: 두 손가락 벌리기·오므리기·두 손가락 이동·한 손가락 끌기가 만든 보기 = 한 손가락 길(확대·축소 zoomCenter, 초점이동 두 점 panWorld)', async () => {
    const fails: string[] = [];
    const check = async (name: string, gesture: (v: View, c: Pt) => void, path: (v: View, c: Pt) => void) => {
      const a = await makeView();
      const b = await makeView();
      try {
        // 보기 가운데(카메라 가운데의 화면 점)
        gesture(a, a.worldToScreen(CAM0.cx, CAM0.cy));
        path(b, b.worldToScreen(CAM0.cx, CAM0.cy));
        const ga = { ...a.camera() };
        const pb = { ...b.camera() };
        if (sameCam(ga, CAM0)) fails.push(`${name}: 몸짓이 보기를 바꾸지 않음 ${show(ga)}`);
        if (!sameCam(ga, pb)) fails.push(`${name}: 몸짓 ${show(ga)} ≠ 한 손가락 길 ${show(pb)}`);
      } finally {
        dropView(a);
        dropView(b);
      }
    };
    // 두 손가락 벌리기(사이 100 → 200, 가운데 그대로) = 「확대」(ZOOMIN — 화면 가운데 2배)
    await check(
      '두 손가락 벌리기 ↔ 확대',
      (v, c) => {
        finger(v, 'pointerdown', 1, at(c, -50, 0));
        finger(v, 'pointerdown', 2, at(c, 50, 0));
        finger(v, 'pointermove', 1, at(c, -100, 0));
        finger(v, 'pointermove', 2, at(c, 100, 0));
        finger(v, 'pointerup', 1, at(c, -100, 0));
        finger(v, 'pointerup', 2, at(c, 100, 0));
      },
      (v) => v.zoomCenter(2),
    );
    // 두 손가락 오므리기(200 → 100) = 「축소」(ZOOMOUT — ½배)
    await check(
      '두 손가락 오므리기 ↔ 축소',
      (v, c) => {
        finger(v, 'pointerdown', 3, at(c, -100, 0));
        finger(v, 'pointerdown', 4, at(c, 100, 0));
        finger(v, 'pointermove', 3, at(c, -50, 0));
        finger(v, 'pointermove', 4, at(c, 50, 0));
        finger(v, 'pointerup', 3, at(c, -50, 0));
        finger(v, 'pointerup', 4, at(c, 50, 0));
      },
      (v) => v.zoomCenter(0.5),
    );
    // 두 손가락을 함께 (40, 30) 옮김 = 「초점이동」 두 점(같은 화면 거리)
    await check(
      '두 손가락 이동 ↔ 초점이동',
      (v, c) => {
        finger(v, 'pointerdown', 5, at(c, -100, 0));
        finger(v, 'pointerdown', 6, at(c, 100, 0));
        finger(v, 'pointermove', 5, at(c, -60, 30));
        finger(v, 'pointermove', 6, at(c, 140, 30));
        finger(v, 'pointerup', 5, at(c, -60, 30));
        finger(v, 'pointerup', 6, at(c, 140, 30));
      },
      (v, c) => panTwoPoints(v, at(c, -100, 0), at(c, -60, 30)),
    );
    // 한 손가락 끌기(길 몸짓 — (60, 40)) = 「초점이동」 두 점
    await check(
      '한 손가락 끌기 ↔ 초점이동',
      (v, c) => {
        finger(v, 'pointerdown', 7, at(c, -100, -50));
        finger(v, 'pointermove', 7, at(c, -95, -47));
        finger(v, 'pointermove', 7, at(c, -40, -10));
        finger(v, 'pointerup', 7, at(c, -40, -10));
      },
      (v, c) => panTwoPoints(v, at(c, -100, -50), at(c, -40, -10)),
    );
    expect(fails).toEqual([]);
  });

  it('다) 소스 글: 기기 움직임·Safari 몸짓·touch 사건 듣기 0, 여러 손가락 몸짓은 view.ts 하나(새 자리는 한 손가락 길과 함께 이 표를 고친다)', () => {
    const files = walk('src');
    const text = new Map(files.map((f) => [f, readFileSync(join(ROOT, f), 'utf8')]));
    const hits = (re: RegExp) => files.filter((f) => re.test(text.get(f)!));
    const fails: string[] = [];
    const motion = hits(/devicemotion|deviceorientation|DeviceMotionEvent|DeviceOrientationEvent/i);
    if (motion.length) fails.push(`기기 움직임 듣기(2.5.4 — 끄는 길과 단추 길이 있어야): ${motion.join(', ')}`);
    const gesture = hits(/['"]gesture(start|change|end)['"]/);
    if (gesture.length) fails.push(`Safari 몸짓 사건 듣기(여러 손가락 — 한 손가락 길을 표에): ${gesture.join(', ')}`);
    // 751차: 몸짓이 아니라 길게 누르기로 연 메뉴 뒤의 click만 막는 자리(view.ts touchend — 몸통이 preventDefault 하나)는 뺀다. 다른 일을 하면 걸린다
    const guard = /'touchend',\s*\(ev\) => \{\s*if \(this\.holdMenu && ev\.cancelable\) ev\.preventDefault\(\);\s*\},/;
    const touch = files.filter((f) => /['"]touch(start|move|end|cancel)['"]/.test(f === 'src/app/view.ts' ? text.get(f)!.replace(guard, '') : text.get(f)!));
    if (touch.length) fails.push(`touch 사건 듣기(쓸어 넘기기 등 — 한 번 누름 길을 표에): ${touch.join(', ')}`);
    const multi = hits(/touches\.size\s*(===|>=)\s*2|\.touches\.length|targetTouches|changedTouches/);
    if (multi.join() !== 'src/app/view.ts') fails.push(`여러 손가락 몸짓 자리 「${multi.join(', ')}」(view.ts 하나 — 새 자리는 한 손가락 길과 함께)`);
    expect(files.length).toBeGreaterThan(100);
    expect(fails).toEqual([]);
  });

  it('라)·마) 더 보기 이름이 한 손가락 길 셋을 이르고, 항목은 이름 든 menuitem·과녁 24px 넘음, 이름·항목이 네 언어 사전으로', async () => {
    const fails: string[] = [];
    await viewMode();
    const b = more();
    const name = b?.getAttribute('aria-label') ?? '';
    for (const w of ONE_FINGER) if (!name.includes(w)) fails.push(`더 보기 이름에 「${w}」 없음 — 화면 낭독기 사용자가 확대·이동 길을 찾지 못함: ${name}`);
    if (b && b.title !== name) fails.push(`더 보기 제목 풍선 「${b.title}」 ≠ 이름`);
    if (b?.getAttribute('aria-haspopup') !== 'menu') fails.push('더 보기가 메뉴를 연다고 알리지 않음');
    b?.click();
    await quiet();
    for (const w of ONE_FINGER) {
      const it = items().find((x) => label(x) === w);
      if (!it) fails.push(`메뉴 항목 「${w}」 없음(${items().map(label).join('·')})`);
      else if (it.disabled) fails.push(`메뉴 항목 「${w}」가 꺼짐`);
    }
    closeMenu();
    await quiet();
    // 과녁(2.5.8): 메뉴 항목 위아래 여백 + 글 한 줄(16px) ≥ 24px(손가락 기기는 더 큼)
    const css = readFileSync(join(ROOT, 'src/styles.css'), 'utf8');
    const pad = Number(/\.menu button \{[^}]*?padding: (\d+)px/.exec(css)?.[1] ?? 0);
    if (pad * 2 + 16 < 24) fails.push(`메뉴 항목 높이 어림 ${pad * 2 + 16}px < 24px`);
    // 마) 네 언어(이름·항목)
    for (const p of [MORE_NAME, ...ONE_FINGER]) {
      const miss = LANGS.filter((lang) => [translate(p, lang), translate(p, lang, true)].every((t) => HANGUL.test(String(t))));
      if (miss.length) fails.push(`「${p}」 — ${miss.join('·')} 사전 밖`);
    }
    if (name && name !== MORE_NAME) fails.push(`더 보기 이름 「${name}」(바람 「${MORE_NAME}」 — 사전 열쇠)`);
    shell().mobile.setMode('edit');
    await quiet();
    expect(fails).toEqual([]);
  });
});
