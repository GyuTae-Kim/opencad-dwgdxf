// @vitest-environment jsdom
/**
 * 439차: 끼어듦 감사(WCAG 2.2.4 Interruptions — AAA라 판단 거리, NC 317·STEP 328차와 같은 주제). 표는 docs/CHANGELOG.md 439차 절.
 * 화면 낭독기·주의력·인지 장애 사용자는 하던 일 가운데 말하기·알림·초점 이동이 끼어들면 하던 자리를 잃는다. 4.1.3 상태 메시지 표(399·356차)는 다시 만들지
 * 않고 「너무 자주·너무 급하게 끼어드는지와 끌 수 있는지」만 본다:
 * 가) 알림 자리 표(소스 글): aria-live는 polite 셋(명령행 기록·알림 칸·휴대폰 카드)과 끄기(off — 기록 넘침 줄)뿐, assertive 0, role=status·log 자리는 표 그대로
 *     (alert 자리 셈은 liveregion399 다) — 새 자리는 급함·끄는 길을 판정하고 이 표를 고친다. 실제 앱(진짜 시작 길)에서도 같은 값.
 * 나) 잦은 말하기: 도면을 여는 동안 진척 20걸음(읽기·글꼴·그리기·문서 — 덮개 글·막대)·명령행에 치는 10글자·화면 이동 30번에 알림 칸이 바뀌지 않고,
 *     열기가 끝나면 기록이 한 번(세 묶음 안) 말한다. 끌기·긴 출력은 liveregion399 가).
 * 라) 스스로 옮기는 초점: 뒤에서 끝난 일(엔진 워커 열기·저장소 지우기·새 판·되돌리기·경고 알림·다시 그리기)이 사용자가 옮긴 초점을 빼앗지 않는다 —
 *     여는 동안 연 응용프로그램 메뉴·명령행에 치던 글은 그대로, 최근 문서 ✕는 지우는 동안 사용자가 옮긴 초점·마우스로 눌러 초점을 받지 않은 ✕(Safari)면
 *     그대로(439차가 고침 — shell.ts, 모두 지우기와 같은 refocusStuck 꼴), 키보드로 누른 ✕는 지금처럼 다음 줄로.
 * 마) CI 산출물(439차 (B)): 워크플로의 upload-artifact는 모두 retention-days 1~7(받아 쓰는 download-artifact 0 — 기본 90일로 쌓이지 않게).
 * 진짜 시작 길(src/editor.ts startEditor — concurrent436 꼴 가짜: 화면·엔진·글꼴). 엔진 열기는 문(hold)을 두어 여는 동안을 만든다. 어긴 것 목록 전체를 메시지로 낸다.
 * 파일 끝에 관찰자·가짜·감싼 것을 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { closeMenu, toast, undoToast } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 엔진 열기의 문: hold가 있으면 진척을 보내고 문이 열릴 때까지 기다린다(stages = 보낸 진척 수) */
const ctl = vi.hoisted(() => ({ hold: null as Promise<void> | null, stages: 0 }));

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
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    aiming = false;
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기(bypass431 꼴). 문이 있으면 app.ts openFile 진척(읽기 8·글꼴·그리기 8·장면·문서 2 = 20걸음)을 일 차례마다 보내고 문을 기다린다
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer, stage?: (s: string, f: number) => void) {
      const doc = readDxf(new Uint8Array(data));
      if (ctl.hold) {
        const steps: [string, number][] = [];
        for (let i = 0; i < 8; i++) steps.push(['read', i / 8]);
        steps.push(['fonts', 0]);
        for (let i = 0; i < 8; i++) steps.push(['build', i / 8]);
        steps.push(['scene', 1], ['document', 0.5], ['document', 1]);
        for (const [s, f] of steps) {
          stage?.(s, f);
          ctl.stages++;
          await new Promise((r) => setTimeout(r, 0));
        }
        await ctl.hold;
      }
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();

// ---------------------------------------------------------------------------
// 알림 칸 바뀜 세기(liveregion399 꼴을 줄인 것 — 묶음 = 관찰자 부름 한 번)
// ---------------------------------------------------------------------------

const LIVE_SEL = '[aria-live],[role=log],[role=status],[role=alert]';
interface Said {
  batch: number;
  region: string;
  text: string;
}
const heard: Said[] = [];
let batchSeq = 0;
const words = (n: Node): string => (n.textContent ?? '').replace(/\s+/g, ' ').trim();
function liveRoot(n: Node | null): Element | null {
  const e = n instanceof Element ? n : (n?.parentElement ?? null);
  return e?.closest(LIVE_SEL) ?? null;
}
/** 화면 낭독기에 없는 마디: 문서 밖·aria-hidden·숨김·끈 알림 칸·보기 모드의 명령행 */
function unseen(n: Node): boolean {
  if (!n.isConnected) return true;
  for (let e = n instanceof Element ? n : n.parentElement; e; e = e.parentElement) {
    if (e.getAttribute('aria-hidden') === 'true' || e.getAttribute('aria-live') === 'off' || (e instanceof HTMLElement && e.hidden)) return true;
    if (e.classList.contains('cmdline') && e.closest('.view-mode')) return true;
  }
  return false;
}
function regionName(root: Element): string {
  const c = typeof root.className === 'string' ? root.className.split(' ')[0] : '';
  return c || `${root.parentElement?.className.split(' ')[0] ?? ''}>${root.getAttribute('role') ?? 'live'}`;
}
const observer = new MutationObserver((recs) => {
  const batch = ++batchSeq;
  const say = (n: Node): void => {
    const root = liveRoot(n);
    if (!root || unseen(n) || !words(n)) return;
    heard.push({ batch, region: regionName(root), text: words(n).slice(0, 60) });
  };
  for (const r of recs) {
    if (r.type === 'childList') for (const n of Array.from(r.addedNodes)) say(n);
    else if (r.type === 'characterData') say(r.target);
    else if (r.type === 'attributes' && r.attributeName === 'hidden' && !(r.target as HTMLElement).hidden && r.oldValue !== null) say(r.target);
  }
});
const mark = (): number => heard.length;
const since = (i: number): Said[] => heard.slice(i);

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
/** 조건을 마감 안에서 기다린다(공용 규칙 13번 — 횟수가 아니라 시간) */
async function until(cond: () => boolean, ms = 3000): Promise<boolean> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 5));
  }
  return true;
}

let app: App;
const shell = (): Shell => app.ui as unknown as Shell;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const events = (): Record<string, (...a: unknown[]) => void> => (app.view as unknown as { events: Record<string, (...a: unknown[]) => void> }).events;
/** 칸 이름(메시지) */
function label(el: Element | null): string {
  if (!el) return '(없음)';
  if (el === document.body) return '(문서 body)';
  const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
  const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return `${el.tagName.toLowerCase()}${cls}「${text}」`;
}
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

/** 문을 둔 열기: 진척 20걸음을 다 보낸 뒤(여는 동안) during을 하고 문을 연다. 여는 동안·끝난 뒤의 알림 칸 바뀜을 돌려준다 */
async function gatedOpen(name: string, during: () => void | Promise<void>, fails: string[]): Promise<{ while: Said[]; after: Said[] }> {
  let release: () => void = () => {};
  ctl.hold = new Promise<void>((r) => (release = r));
  ctl.stages = 0;
  const i = mark();
  const p = app.openFile(name, sample(), 'sample');
  if (!(await until(() => ctl.stages >= 20))) fails.push(`${name}: 진척 20걸음을 다 보내지 못함(${ctl.stages} — 시험 전제)`);
  await quiet();
  if (q('.busy')?.hidden !== false) fails.push(`${name}: 여는 동안 덮개가 보이지 않음(시험 전제)`);
  await during();
  const j = mark();
  ctl.hold = null;
  release();
  if (!(await p)) fails.push(`${name}: 열기 실패(시험 전제)`);
  await quiet();
  return { while: heard.slice(i, j), after: since(j) };
}

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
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
  for (const k of ['innerWidth', 'innerHeight']) {
    const had = Object.getOwnPropertyDescriptor(window, k);
    undo.push(() => (had ? Object.defineProperty(window, k, had) : Reflect.deleteProperty(window, k)));
  }
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  expect(await app.openFile('interrupt439.dxf', sample(), 'sample'), '견본 도면 열기').toBeTruthy();
  await quiet();
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
});

afterAll(async () => {
  observer.disconnect();
  ctl.hold = null;
  if (app) {
    closeMenu();
    app.cancel(true);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  frames.clear();
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 알림 자리 표
// ---------------------------------------------------------------------------

describe('439차 끼어듦 — 가) 알림 자리 표', () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : n.endsWith('.ts') ? [p] : [];
    });
  const SRC = new Map(walk(join(ROOT, 'src/app')).map((p) => [relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8')]));
  const count = (re: RegExp): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const [f, t] of [...SRC].sort(([a], [b]) => a.localeCompare(b))) {
      const n = [...t.matchAll(re)].length;
      if (n) out[f] = n;
    }
    return out;
  };
  /** 판정(docs/CHANGELOG.md 439차 표): polite 알림 칸 셋 — 기록(사용자 명령·뒤에서 끝난 열기 요약), 알림 칸(정보·경고 — 시간으로 닫힘), 휴대폰 카드(재기·정보·안내 — ✕) */
  const POLITE: Record<string, number> = { 'src/app/commandline.ts': 1, 'src/app/ui/dom.ts': 1, 'src/app/ui/mobileview.ts': 1 };
  /** role=status(암묵 polite): 알림 칸·휴대폰 카드·도면층 수(수가 바뀔 때만)·상자 안 안내 셋(사용자 동작 뒤) */
  const STATUS: Record<string, number> = {
    'src/app/annot2-leader.ts': 1,
    // 790차: 여러 도면 바꾸기의 상태 — 파일을 넣은 뒤와 일의 시작 · 끝에만 바꾼다(파일마다 알리지 않는다)
    'src/app/batch-ui.ts': 1,
    // 791차: 여러 도면 비교의 상태 — 파일을 넣은 뒤와 일의 시작 · 끝에만 바꾼다(도면마다 알리지 않는다)
    'src/app/compareset-ui.ts': 1,
    // 793차: 여러 도면 점검의 상태 — 파일을 넣은 뒤, 일의 시작 · 끝, 갈래나 표준을 바꾼 뒤에만 바꾼다(도면마다 알리지 않는다)
    'src/app/checkset-ui.ts': 1,
    // 795차: 보낼 묶음의 상태 — 파일을 넣은 뒤, 읽기와 만들기의 끝, 저장한 뒤에만 바꾼다(도면마다 알리지 않는다)
    'src/app/sendset-ui.ts': 1,
    // 797차: 모형에 든 도면의 상태 — 찾기와 일의 시작 · 끝에만 바꾼다(도면마다 알리지 않는다)
    'src/app/modelsheets-ui.ts': 1,
    // 798차: 면적 산출 근거의 상태 — 사람이 누른 일의 끝에만 바꾼다
    'src/app/basis-ui.ts': 1,
    // 794차: 여러 도면 수량의 상태 — 파일을 넣은 뒤, 읽기의 끝, 규칙을 바꾼 뒤에만 바꾼다(도면마다 알리지 않는다)
    'src/app/qtyset-ui.ts': 1,
    // 792차: 표제란 고치기의 상태 — 파일을 넣은 뒤와 일의 시작 · 끝, 채우기나 CSV 들이기를 누른 뒤에만 바꾼다(칸을 칠 때마다 알리지 않는다)
    // 801차: 배치 한꺼번에 만들기 창의 결과 — 자리를 넣거나 배치를 만들거나 틀을 넣은 뒤에만
    'src/app/layoutset-ui.ts': 1,
    // 800차: 두 말 도면 창의 진행과 결과(표제란 고치기와 같다 — 일이 시작하고 끝날 때만)
    'src/app/wordset-ui.ts': 1,
    'src/app/titleset-ui.ts': 1,
    // 806차: 개정 표시 창의 진행과 결과(위와 같다)
    'src/app/reviseset-ui.ts': 1,
    'src/app/layerfilter-ui.ts': 1,
    'src/app/polar-addlist.ts': 1,
    // 777차: 방 면적표의 합계 — 사용자가 방을 더하거나 도면을 고친 뒤, 글이 달라졌을 때만 바꾼다
    'src/app/roompanel.ts': 1,
    // 802차: 평면 치수 판의 결과 — 치수를 넣거나 틀린 수를 넣었을 때만. 셈이 바뀔 때마다 알리지 않는다
    'src/app/plandim-ui.ts': 1,
    // 803차: 점 번호 판의 결과 — 점을 넣거나 빼고, 도면과 파일에 적고, 틀린 값을 넣었을 때만. 셈이 바뀔 때마다 알리지 않는다
    'src/app/pointset-ui.ts': 1,
    // 804차: 배관 · 배선 수량 판의 결과 — 표나 구역이나 기호를 넣었을 때와 틀린 값을 넣었을 때만. 도면이 바뀌어 다시 센 것은 알리지 않는다
    'src/app/runqty-ui.ts': 1,
    // 808차: 기호 세기 판의 결과 — 기호나 구역이나 표를 넣고 블록으로 바꿨을 때와 틀린 이름을 넣었을 때만. 도면이 바뀌어 다시 찾은 것은 알리지 않는다
    'src/app/symbolcount-ui.ts': 1,
    // 810차: 주차 구획 판의 결과 — 놓거나 다시 매기거나 표를 넣었을 때와 틀린 수를 넣었을 때만. 도면이 바뀌어 다시 센 것은 알리지 않는다
    'src/app/parking-ui.ts': 1,
    // 811차: 계단 판의 결과 — 넣거나 다시 그렸을 때, 드는 꼴을 찾았을 때, 틀린 수를 넣었을 때만
    'src/app/stairs-ui.ts': 1,
    // 812차: 관로 판의 결과 — 넣거나 맞췄을 때, 틀린 값을 넣었을 때만
    'src/app/sewer-ui.ts': 1,
    // 813차: 철근 판의 결과 — 읽거나 넣거나 맞췄을 때, 틀린 값을 넣었을 때만
    'src/app/rebar-ui.ts': 1,
    // 815차: 보 · 기둥 판의 결과 — 표를 넣거나 맞췄을 때, 한계를 벗어난 수를 넣었을 때만
    'src/app/frame-ui.ts': 1,
    'src/app/steel-ui.ts': 1,
    // 816차: 벽 물량 판의 결과 — 위와 같다
    'src/app/wallqty-ui.ts': 1,
    // 818차: 물량 내역서 판의 결과(단가표를 읽은 줄 수 · 표를 넣음) — 위와 같다
    'src/app/bill-ui.ts': 1,
    // 833차: 두 판의 물량 견주기 — 표나 그림을 넣었을 때와 틀린 수를 넣었을 때만
    'src/app/billdiff-ui.ts': 1,
    // 834차: 평면에서 IFC 만들기 — 저장했을 때와 저장하지 않았을 때, 틀린 수를 넣었을 때만
    'src/app/bim-ui.ts': 1,
    // 819차: 전개도 판의 결과(넣음 · 맞춤 · 앞의 값으로 둠) — 위와 같다
    'src/app/elev-ui.ts': 1,
    // 820차: 타일 나누기 판의 결과(그음 · 맞춤 · 표를 넣음 · 앞의 값으로 둠) — 위와 같다
    'src/app/tile-ui.ts': 1,
    // 822차: 전기 회로 판의 결과(분전반을 정함 · 묶음 · 넣음 · 맞춤 · 앞의 값으로 둠) — 위와 같다
    'src/app/circuit-ui.ts': 1,
    // 823차: 조도 계산 판의 결과(방을 더함 · 등을 넣음 · 표와 배광 파일을 읽음 · 앞의 값으로 둠) — 위와 같다
    'src/app/light-ui.ts': 1,
    // 824차: 덮는 범위 판의 결과(방이나 기호를 더함 · 둘레와 표를 넣음 · 앞의 값으로 둠) — 위와 같다
    'src/app/cover-ui.ts': 1,
    // 817차: 기초 · 슬래브 물량 판의 결과 — 위와 같다
    'src/app/slab-ui.ts': 1,
    // 827차: 지붕 물량 판의 결과(선을 고름 · 표를 넣고 맞춤 · 앞의 값으로 둠) — 위와 같다
    'src/app/roof-ui.ts': 1,
    // 828차: 포장 · 경계석 물량 판의 결과(선을 고름 · 표를 넣고 맞춤 · 앞의 값으로 둠) — 위와 같다
    'src/app/pave-ui.ts': 1,
    // 829차: 방수 · 단열 · 미장 물량 판의 결과(표를 넣고 맞춤 · 앞의 값으로 둠) — 위와 같다
    'src/app/coat-ui.ts': 1,
    // 830차: 천장 나누기 판의 결과(긋고 표를 넣고 맞춤 · 앞의 값으로 둠) — 위와 같다
    'src/app/ceil-ui.ts': 1,
    // 805차: 지반 판의 결과 — 파일이나 그림이나 표를 넣었을 때와 틀린 값을 넣었을 때만. 도면이 바뀌어 다시 셈한 것은 알리지 않는다
    'src/app/terrain-ui.ts': 1,
    // 783차: 도면층 물량표의 합계 — 명령이나 고친 뒤 다시 셌을 때, 글이 달라졌을 때만 바꾼다
    'src/app/layerqty-panel.ts': 1,
    // 785차 둘: 비교의 바뀐 것 목록 — 「견주는 중입니다」(명령이나 다시 비교한 뒤 한 번)와 고른 줄의 온 글(사용자가 누른 뒤). 글이 달라졌을 때만 바꾼다
    'src/app/comparelist-panel.ts': 2,
    'src/app/ui/dom.ts': 1,
    'src/app/ui/mobileview.ts': 1,
    'src/app/ui/palettes.ts': 1,
  };

  it('소스 글: aria-live polite 셋·role=status 열·role=log 하나(명령행 기록), assertive·다른 aria-live 값 0 — 첫 화면 편집기 준비 줄 하나', () => {
    const fails: string[] = [];
    const same = (name: string, got: Record<string, number>, want: Record<string, number>) => {
      for (const f of new Set([...Object.keys(got), ...Object.keys(want)]))
        if (got[f] !== want[f]) fails.push(`${name}: ${f} ${got[f] ?? 0}자리(표 ${want[f] ?? 0}) — 새 알림 자리는 급함·잦음·끄는 길을 판정하고 표에`);
    };
    same("aria-live 'polite'", count(/'aria-live'(?::|,) 'polite'/g), POLITE);
    same("role: 'status'", count(/\brole: 'status'/g), STATUS);
    same("role 'log'", count(/'role', 'log'/g), { 'src/app/commandline.ts': 1 });
    const other = count(/'aria-live'(?::|,) '(?!polite'|off')/g);
    if (Object.keys(other).length) fails.push(`polite·off 밖의 aria-live 값: ${Object.keys(other).join('·')}`);
    const loud = count(/assertive/g);
    if (Object.keys(loud).length) fails.push(`assertive: ${Object.keys(loud).join('·')}(급하지 않은 말을 끊어 읽음 — 오류만 role=alert)`);
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    if ((html.match(/aria-live=/g) ?? []).length !== 1 || !html.includes('class="boot-status" role="status" aria-live="polite"')) fails.push('index.html 알림 칸이 편집기 준비 줄(polite) 하나가 아님');
    if (/assertive/.test(html)) fails.push('index.html에 assertive');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('실제 앱: 기록 log·알림 칸·휴대폰 카드 감싼 칸은 polite, assertive 0, role=alert는 오류 칸(알림 오류·시작 화면 열기 실패·입력 오류)뿐', async () => {
    const fails: string[] = [];
    const want = (sel: string, el: Element | null | undefined, role: string, live: string) => {
      if (!el) fails.push(`${sel} 없음`);
      else if (el.getAttribute('role') !== role || el.getAttribute('aria-live') !== live) fails.push(`${sel}: role ${el.getAttribute('role')}·aria-live ${el.getAttribute('aria-live')}(${role}·${live}이어야)`);
    };
    want('.cmd-history', q('.cmd-history'), 'log', 'polite');
    want('.toast-wrap', q('.toast-wrap'), 'status', 'polite');
    want('.mview-card 감싼 칸', q('.mview-card')?.parentElement, 'status', 'polite');
    toast('저장해 둔 파일을 지금 읽지 못했습니다. 잠시 뒤 다시 눌러 보십시오.', 'warn', 0);
    await quiet();
    for (const el of document.querySelectorAll('[aria-live]')) if (!['polite', 'off'].includes(el.getAttribute('aria-live') ?? '')) fails.push(`${label(el)}: aria-live ${el.getAttribute('aria-live')}`);
    for (const el of document.querySelectorAll('[role="alert"]')) if (!el.matches('.toast.error, .start-error, .form-error')) fails.push(`오류 칸 밖의 role=alert: ${label(el)}`);
    if (q('.toast.warn')?.getAttribute('role')) fails.push('경고 알림에 role(급하지 않은 말 — 칸의 polite로)');
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 잦은 말하기
// ---------------------------------------------------------------------------

describe('439차 끼어듦 — 나) 잦은 말하기', () => {
  it('여는 동안 진척 20걸음·명령행에 치는 10글자·화면 이동 30번에 알림 칸이 바뀌지 않고, 열기가 끝나면 기록이 한 번(세 묶음 안·10줄 안) 말한다', async () => {
    const fails: string[] = [];
    const opened = await gatedOpen('progress439.dxf', () => undefined, fails);
    if (opened.while.length) fails.push(`여는 동안 진척 20걸음에 알림 칸 ${opened.while.length}번 바뀜: ${opened.while.map((s) => `${s.region}「${s.text}」`).join(' · ')}`);
    const end = opened.after.filter((s) => s.region === 'cmd-history');
    const batches = new Set(opened.after.map((s) => s.batch)).size;
    if (!end.some((s) => s.text.includes('progress439.dxf'))) fails.push(`열기가 끝나도 기록이 요약 줄을 말하지 않음(${opened.after.map((s) => s.text).join(' / ')})`);
    if (batches > 3 || opened.after.length > 10) fails.push(`열기 끝에 알림 칸이 ${batches}묶음·${opened.after.length}번 말함(세 묶음·10줄 안)`);
    // 명령행에 치기: 자동 완성 목록은 알림 칸 밖
    let i = mark();
    app.cmd.input.focus();
    for (const ch of 'LINETYPESX') app.cmd.typeChar(ch);
    await quiet();
    if (since(i).length) fails.push(`명령행에 10글자를 치는 동안 알림 칸 ${since(i).length}번 바뀜: ${since(i).map((s) => s.region).join('·')}`);
    app.cmd.clearInput();
    // 화면 이동·확대(카메라가 바뀔 때마다)
    i = mark();
    for (let k = 0; k < 30; k++) events().viewChanged?.();
    await quiet();
    if (since(i).length) fails.push(`화면 이동 30번에 알림 칸 ${since(i).length}번 바뀜`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 스스로 옮기는 초점
// ---------------------------------------------------------------------------

describe('439차 끼어듦 — 라) 뒤에서 끝난 일이 초점을 빼앗지 않는다', () => {
  it('여는 동안 연 응용프로그램 메뉴·명령행에 치던 글은 열기가 끝나도 그대로', async () => {
    const fails: string[] = [];
    const held: { item: Element | null } = { item: null };
    await gatedOpen('menu439.dxf', async () => {
      q<HTMLButtonElement>('.app-button')!.click();
      await quiet();
      held.item = document.activeElement;
      if (!held.item?.closest('[role="menu"]')) fails.push(`응용프로그램 메뉴를 열어도 초점이 메뉴 밖(${label(held.item)} — 시험 전제)`);
    }, fails);
    if (!held.item?.isConnected || !held.item.closest('[role="menu"]')) fails.push('여는 동안 연 응용프로그램 메뉴가 열기 끝에 닫힘');
    if (document.activeElement !== held.item) fails.push(`열기 끝에 메뉴 항목의 초점이 ${label(document.activeElement)}(으)로 옮겨짐`);
    closeMenu();
    await quiet();
    const input = app.cmd.input;
    await gatedOpen('typing439.dxf', () => {
      input.focus();
      for (const ch of 'LIN') app.cmd.typeChar(ch);
    }, fails);
    if (document.activeElement !== input) fails.push(`열기 끝에 명령행 초점이 ${label(document.activeElement)}(으)로 옮겨짐`);
    if (input.value !== 'LIN') fails.push(`열기 끝에 명령행에 치던 글이 「${input.value}」(LIN 그대로여야)`);
    app.cmd.clearInput();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('뒤에서 뜨는 알림(새 판·되돌리기·경고)과 다시 그리기(글꼴·재생성 뒤 상태 막대·탭·팔레트)는 명령행 초점을 옮기지 않는다 — 알림은 polite 칸', async () => {
    const fails: string[] = [];
    const input = app.cmd.input;
    input.focus();
    const notes = [
      toast('새 버전이 있습니다.', 'info', 0, { label: '새로 고침', run: () => undefined }),
      undoToast('최근 문서 2개를 모두 지웠습니다.', () => undefined),
      toast('저장해 둔 파일을 지금 읽지 못했습니다. 잠시 뒤 다시 눌러 보십시오.', 'warn', 0),
    ];
    await quiet();
    if (document.activeElement !== input) fails.push(`알림이 뜬 뒤 초점이 ${label(document.activeElement)}`);
    for (const t of notes) {
      if (t.getAttribute('role')) fails.push(`${label(t)}: role ${t.getAttribute('role')}(급하지 않은 알림 — polite 칸)`);
      if (t.closest('[aria-live]')?.getAttribute('aria-live') !== 'polite') fails.push(`${label(t)}: polite 칸 밖`);
    }
    shell().refreshStatus();
    shell().refreshTabs();
    shell().refreshPalette();
    await quiet();
    if (document.activeElement !== input) fails.push(`다시 그린 뒤 초점이 ${label(document.activeElement)}`);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('최근 문서 ✕: 키보드로 누른 ✕는 다음 줄로(지금 꼴), 지우는 동안 사용자가 옮긴 초점·마우스로 눌러 초점을 받지 않은 ✕는 그대로(439차)', async () => {
    const fails: string[] = [];
    app.activate(null);
    await quiet();
    if (q('.start')?.hidden !== false) fails.push('시작 화면이 아님(시험 전제)');
    for (const n of ['r439-a.dxf', 'r439-b.dxf', 'r439-c.dxf', 'r439-d.dxf']) if (!(await shell().recent.add(n, sample()))) fails.push(`최근 문서 ${n} 넣기 실패(시험 전제)`);
    await (shell() as unknown as { refreshRecent(): Promise<void> }).refreshRecent();
    await quiet();
    const names = () => [...document.querySelectorAll('.recent-row .recent-name')].map((e) => e.textContent ?? '');
    const del = (name: string) => [...document.querySelectorAll('.recent-row')].find((r) => r.querySelector('.recent-name')?.textContent === name)?.querySelector<HTMLButtonElement>('.recent-del') ?? null;
    const gone = async (name: string) => {
      if (!(await until(() => !names().includes(name)))) fails.push(`${name}: ✕ 뒤에도 목록에 남음(시험 전제)`);
      await quiet();
    };
    // 1. 키보드: ✕에 초점 → 누름 → 다음 줄 열기 단추(289차 꼴 그대로)
    const d1 = del('r439-b.dxf');
    d1?.focus();
    d1?.click();
    await gone('r439-b.dxf');
    if (!document.activeElement?.classList.contains('recent-open')) fails.push(`키보드 ✕ 뒤 초점이 ${label(document.activeElement)} — 다음 줄 열기 단추여야(지금 꼴)`);
    // 2. ✕를 누르고 지우기가 끝나기 전에 사용자가 끌어 놓기 칸으로 옮김
    const zone = q('.start .dropzone');
    const d2 = del('r439-c.dxf');
    d2?.focus();
    d2?.click();
    zone?.focus();
    if (document.activeElement !== zone) fails.push('끌어 놓기 칸이 초점을 받지 못함(시험 전제)');
    await gone('r439-c.dxf');
    if (document.activeElement !== zone) fails.push(`지우는 동안 옮긴 초점(끌어 놓기 칸)을 ✕ 끝이 ${label(document.activeElement)}(으)로 빼앗음`);
    // 3. 마우스로 눌러 ✕가 초점을 받지 않는 브라우저(Safari) — 명령행에 있던 초점
    const input = app.cmd.input;
    input.focus();
    del('r439-a.dxf')?.click();
    await gone('r439-a.dxf');
    if (document.activeElement !== input) fails.push(`초점 없이 누른 ✕ 끝이 명령행 초점을 ${label(document.activeElement)}(으)로 빼앗음`);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) CI 산출물 보관(439차 (B))
// ---------------------------------------------------------------------------

describe('439차 (B) 산출물 올리기', () => {
  it('워크플로의 upload-artifact는 모두 retention-days 1~7이고 받아 쓰는 download-artifact는 없다(받는 곳이 생기면 보관 기간을 다시 정한다)', () => {
    const fails: string[] = [];
    const dir = join(ROOT, '.github/workflows');
    let uploads = 0;
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
      const text = readFileSync(join(dir, f), 'utf8');
      if (/^\s*-?\s*uses:\s*actions\/download-artifact@/m.test(text)) fails.push(`${f}: download-artifact — 받아 쓰는 곳이 생김(보관 기간 판단을 다시)`);
      for (const s of text.split(/\n(?= {6}- )/)) {
        if (!/^ {6}- uses: actions\/upload-artifact@/m.test(s)) continue;
        uploads++;
        const name = /^ {10}name:\s*(.+?)\s*$/m.exec(s)?.[1] ?? '?';
        const days = Number(/^ {10}retention-days:\s*(\d+)\s*$/m.exec(s)?.[1] ?? NaN);
        if (!(days >= 1 && days <= 7)) fails.push(`${f} ${name}: retention-days ${Number.isNaN(days) ? '없음(기본 90일)' : days}`);
      }
    }
    if (uploads !== 3) fails.push(`upload-artifact 단계 ${uploads}개(표 3 — content-history·mobile-validation·browser-check)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
