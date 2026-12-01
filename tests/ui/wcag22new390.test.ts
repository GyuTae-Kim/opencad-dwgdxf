// @vitest-environment jsdom
/**
 * 390차: WCAG 2.2 새 기준 넷 감사(STEP 277·SKP 280·NC 265차와 같은 주제 + DWG만 2.5.7). 표는 docs/CHANGELOG.md 390차 절.
 * 가) 3.3.7 중복 입력(A): 같은 과정에서 앞서 넣은 값을 다시 넣게 하지 않는다 — 상자를 닫았다 다시 열거나 명령을 다시 부르면 앞 값이 기본값.
 *     PLOT 프린터/플로터(브라우저 인쇄를 골라도 다음 PLOT이 PDF로 돌아갔다), POLYGON 면의 수(늘 4), DONUT 내부·외부 지름(늘 0.5·1),
 *     ARRAYCLASSIC 직사각형·원형 상자(늘 3 × 4·6·360), PDFIMPORT 축척·회전·칸(늘 처음 값). 값은 모듈 안(도면마다)에만 — 저장소에 새로 쓰지 않는다.
 * 나) 3.2.6 일관된 도움말(A): 도움 길(제목 막대 도움말 단추·앱 메뉴 「단축키·도움말」)이 시작 화면·도면 화면·휴대폰 보기 모드에서 같은 상대 차례.
 * 다) 1.3.4 화면 방향(AA): 매니페스트·CSS·코드가 방향을 잠그지 않고, 가로로 눕힌 휴대폰(낮은 창)에서도 겹침 리본·명령행이 그대로 쓰인다.
 * 라) 2.5.7 끌기 동작(AA): 끌어서만 되던 팔레트 크기(폭·휴대폰 시트 높이)는 손잡이를 누르기만 해도 다음 크기로, 디자인센터·블록 팔레트 옮기기는
 *     머리를 두 번 누르면 반대쪽으로(AutoCAD 팔레트 제목 막대 꼴). 도면 끌기(화면 이동·창 선택·그립)는 PAN 두 점·누르고 누르기·명령행 좌표가 대안.
 * 진짜 시작 길(src/editor.ts startEditor — print388 꼴), 가짜 화면·글꼴·엔진. 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 * 파일 끝에 앱이 건 시계(setTimeout·setInterval)를 모두 비운다(공용 규칙 18번). 셈 밖: 코어(캔버스 안 그림·엔진 워커), site-kit 안.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { presetPdfImportFile } from '../../src/app/pdfimport';
import { closeMenu } from '../../src/app/ui/dom';
import { layoutClasses, ribbonOverlay } from '../../src/app/ui/layout';
import { MODEL_SPACE, type Entity } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { createFakeIndexedDB } from '../app/fake-idb';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기와 플롯이 쓰는 GL 캔버스만 더한다(print388 꼴)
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(print388 꼴)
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
// 대화 상자·메뉴는 진짜, 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
// 모형 플롯 쪽은 빈 쪽(용지만 — print388 꼴)
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), modelPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }) }));
// PDF 읽기: 쪽 셋인 PDF처럼 세고, 쪽 읽기는 실패시켜 상자 값만 본다(가져오기 그림은 이 시험 밖)
vi.mock('../../src/app/pdfvector', () => ({
  pdfPageCount: async () => 3,
  extractPdfPage: async () => {
    throw new Error('가짜 PDF');
  },
}));

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${n}`;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

/** 앱이 건 시계(공용 규칙 18번 — 파일 끝에 모두 비운다) */
const timeouts: unknown[] = [];
const intervals: unknown[] = [];
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);
const printFn = vi.fn();
function setWindow(w: number, hgt: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: hgt });
}

let app: App;
let st: DocState;
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const dlg = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => (d.getAttribute('aria-label') ?? '').startsWith(label)) ?? null;
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.dialog-back footer button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
const field = <T extends HTMLElement = HTMLInputElement>(label: string) => q<T & HTMLElement>(`.dialog-back [aria-label="${label}"]`);
const model = (): Entity[] => st.doc.blocks.get(MODEL_SPACE)!.entities;
const prompt = () => (app as unknown as { request: { prompt?: string } | null }).request?.prompt ?? '';
/** 물음의 <기본값> 글 */
const shownDefault = () => /<([^>]*)>:?\s*$/.exec(prompt())?.[1] ?? '';

async function quiet(): Promise<void> {
  await settle();
  await settle();
}
async function start(cmd: string): Promise<void> {
  void app.run(cmd);
  await quiet();
}
async function send(...ts: string[]): Promise<void> {
  for (const t of ts) {
    app.submitInput(t);
    await quiet();
  }
}
/** 열린 상자를 「취소」로 닫는다(없으면 명령 취소) */
async function cancelDialog(): Promise<void> {
  const b = button('취소');
  if (b) b.click();
  await quiet();
  app.cancel(true);
  await quiet();
}
function setValue(el: HTMLInputElement | HTMLSelectElement | null, v: string | boolean): void {
  if (!el) return;
  if (typeof v === 'boolean') (el as HTMLInputElement).checked = v;
  else el.value = v;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
/** 포인터 사건(resize375 꼴 — jsdom에는 PointerEvent가 없다) */
function pointer(t: Element, type: string, x: number, y: number): void {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  t.dispatchEvent(ev);
}

/** 도움 길의 자리: 제목 막대 오른쪽(숨기지 않은 것)에서 도움말 단추의 앞·뒤, 앱 메뉴에서 「단축키·도움말」의 앞·뒤 */
function helpPlaces(): string {
  const right = q('.title-right');
  const bar = right ? [...right.children].filter((e) => !(e as HTMLElement).hidden).map((e) => e.getAttribute('aria-label') ?? (e.textContent ?? '').trim()) : [];
  const i = bar.findIndex((s) => s.startsWith('도움말'));
  q<HTMLButtonElement>('.app-button')?.click();
  const items = [...document.querySelectorAll('.menu [role="menuitem"]')].map((e) => (e.textContent ?? '').trim());
  closeMenu();
  const j = items.findIndex((s) => s.startsWith('단축키·도움말'));
  return `막대 ${i < 0 ? '없음' : `${bar[i - 1] ?? '(처음)'} < ${bar[i]} < ${bar[i + 1] ?? '(끝)'}`} · 메뉴 ${j < 0 ? '없음' : `${items[j - 1] ?? '(처음)'} < 단축키·도움말 < ${items[j + 1] ?? '(끝)'}`}`;
}
let helpAtStart = '';

beforeAll(async () => {
  // 여는 길·명령이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/pdfvector')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  const stt = globalThis.setTimeout as unknown as (...a: unknown[]) => unknown;
  const si = globalThis.setInterval as unknown as (...a: unknown[]) => unknown;
  for (const o of new Set<object>([globalThis, window])) {
    patch(o, 'setTimeout', (f: unknown, ms?: number, ...a: unknown[]) => {
      const id = stt(f, ms, ...a);
      timeouts.push(id);
      return id;
    });
    patch(o, 'setInterval', (f: unknown, ms?: number) => {
      const id = si(f, ms);
      intervals.push(id);
      return id;
    });
  }
  let made = 0;
  patch(URL, 'createObjectURL', () => `blob:w/${++made}`);
  patch(URL, 'revokeObjectURL', () => {});
  patch(window, 'print', printFn);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  for (const k of ['innerWidth', 'innerHeight']) {
    const had = Object.getOwnPropertyDescriptor(window, k);
    undo.push(() => (had ? Object.defineProperty(window, k, had) : Reflect.deleteProperty(window, k)));
  }
  setWindow(1600, 900);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  helpAtStart = helpPlaces();
  const bytes = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  const st0 = await app.openFile('wcag-sample.dxf', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'sample');
  expect(st0, '견본 도면 열기').toBeTruthy();
  st = st0!;
  await quiet();
  vi.spyOn(app, 'ensureScene').mockResolvedValue(undefined);
});

afterAll(async () => {
  closeMenu();
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  app.cancel(true);
  window.dispatchEvent(new Event('afterprint'));
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  document.body.replaceChildren();
  try {
    localStorage.removeItem('opencad.palette.width');
    localStorage.removeItem('opencad.palette.sheet');
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
  // 공용 규칙 18번: 환경이 닫힌 뒤 앱 시계가 울려 document·window를 찾지 않게 모두 비운다
  for (const id of intervals) clearInterval(id as never);
  for (const id of timeouts) clearTimeout(id as never);
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 3.3.7 중복 입력
// ---------------------------------------------------------------------------

describe('가) 3.3.7 중복 입력 — 다시 열면 앞서 넣은 값', () => {
  it('PLOT: 브라우저 인쇄를 골라 플롯한 뒤 다시 연 상자의 프린터/플로터는 브라우저 인쇄(전에는 PDF로 돌아갔다); 용지·매수는 전처럼 그대로', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const run = app.run('PLOT');
    await vi.waitFor(() => expect(dlg('플롯'), '플롯 상자').not.toBeNull(), { timeout: 5000 });
    setValue(dlg('플롯')!.querySelector<HTMLSelectElement>('select[aria-label="프린터/플로터 이름"]'), 'print');
    const copies = dlg('플롯')!.querySelector<HTMLInputElement>('input[aria-label="매수"]');
    if (copies) copies.value = '2';
    button('확인')!.click();
    await vi.waitFor(
      () => {
        for (const img of document.querySelectorAll('#mgr-print img')) img.dispatchEvent(new Event('load'));
        expect(printFn.mock.calls.length, 'window.print').toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    await run;
    window.dispatchEvent(new Event('afterprint'));
    await quiet();
    const again = app.run('PLOT');
    await vi.waitFor(() => expect(dlg('플롯'), '다시 연 플롯 상자').not.toBeNull(), { timeout: 5000 });
    const device = dlg('플롯')!.querySelector<HTMLSelectElement>('select[aria-label="프린터/플로터 이름"]')?.value;
    const n = dlg('플롯')!.querySelector<HTMLInputElement>('input[aria-label="매수"]')?.value;
    if (device !== 'print') fails.push(`프린터/플로터: ${device}(바람 print — 앞서 고른 브라우저 인쇄)`);
    if (n !== '2') fails.push(`매수: ${n}(바람 2 — 전처럼)`);
    await cancelDialog();
    await again;
    if (unhandled.length) fails.push(`잡히지 않은 예외 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('POLYGON 면의 수·DONUT 내부·외부 지름: 다시 부르면 앞서 넣은 값이 <기본값>(전에는 늘 4·0.5·1)', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const n0 = model().length;
    await start('POLYGON');
    await send('6', '0,0', 'I', '10');
    if (model().length !== n0 + 1) fails.push(`POLYGON: 다각형을 만들지 못함(시험 전제 — 물음 ${prompt()})`);
    app.cancel(true);
    await quiet();
    await start('POLYGON');
    if (prompt() !== '면의 수 입력 <6>:') fails.push(`POLYGON 다시: 「${prompt()}」(바람 「면의 수 입력 <6>:」)`);
    // Enter = 앞 값
    await send('');
    if (!prompt().startsWith('다각형의 중심')) fails.push(`POLYGON Enter 뒤: 「${prompt()}」(바람 중심 물음)`);
    app.cancel(true);
    await quiet();
    await start('DONUT');
    await send('2', '3', '50,50');
    app.cancel(true);
    await quiet();
    await start('DONUT');
    if (!prompt().startsWith('도넛의 내부 지름 지정') || Number.parseFloat(shownDefault()) !== 2) fails.push(`DONUT 다시 내부: 「${prompt()}」(바람 <2>)`);
    await send('');
    if (!prompt().startsWith('도넛의 외부 지름 지정') || Number.parseFloat(shownDefault()) !== 3) fails.push(`DONUT 다시 외부: 「${prompt()}」(바람 <3>)`);
    app.cancel(true);
    await quiet();
    if (unhandled.length) fails.push(`잡히지 않은 예외 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('ARRAYCLASSIC 직사각형·원형 상자: 다시 열면 앞서 넣은 행·열·간격·각도·항목 수·채울 각도·회전(전에는 3 × 4·6·360)', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const first = model()[0]!.handle;
    const rect = { '행 수': '2', '열 수': '5', '행 사이 간격': '7', '열 사이 간격': '9', '행 축 각도(도)': '15' };
    app.setSelection([first]);
    await start('ARRAYCLASSIC');
    await send('R');
    if (!field('행 수')) fails.push('직사각형 상자가 열리지 않음(시험 전제)');
    for (const [k, v] of Object.entries(rect)) setValue(field(k), v);
    setValue(field('연관'), false);
    button('배열')?.click();
    await quiet();
    app.setSelection([first]);
    await start('ARRAYCLASSIC');
    await send('R');
    for (const [k, v] of Object.entries(rect)) if (field(k)?.value !== v) fails.push(`직사각형 다시 ${k}: ${field(k)?.value}(바람 ${v})`);
    await cancelDialog();
    app.setSelection([first]);
    await start('ARRAYCLASSIC');
    await send('PO', '0,0');
    if (!field('항목 수')) fails.push('원형 상자가 열리지 않음(시험 전제)');
    setValue(field('항목 수'), '8');
    setValue(field('채울 각도(도, 음수는 시계 방향)'), '180');
    setValue(field('배열할 때 항목 회전'), false);
    setValue(field('연관'), false);
    button('배열')?.click();
    await quiet();
    app.setSelection([first]);
    await start('ARRAYCLASSIC');
    await send('PO', '0,0');
    if (field('항목 수')?.value !== '8') fails.push(`원형 다시 항목 수: ${field('항목 수')?.value}(바람 8)`);
    if (field('채울 각도(도, 음수는 시계 방향)')?.value !== '180') fails.push(`원형 다시 채울 각도: ${field('채울 각도(도, 음수는 시계 방향)')?.value}(바람 180)`);
    if (field('배열할 때 항목 회전')?.checked !== false) fails.push('원형 다시 항목 회전: 켜짐(바람 앞서 끈 값)');
    await cancelDialog();
    app.clearSelection();
    if (unhandled.length) fails.push(`잡히지 않은 예외 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('PDFIMPORT: 같은 PDF의 다른 쪽을 가져오려 다시 연 상자에 앞서 넣은 축척·회전·칸·도면층(쪽은 1부터)', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    const pdf = { name: 'plan.pdf', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;
    const scaleOf = () => q<HTMLInputElement>('.dialog-back input[aria-label^="축척"]');
    presetPdfImportFile(pdf);
    await start('PDFIMPORT');
    await vi.waitFor(() => expect(scaleOf(), 'PDF 가져오기 상자').not.toBeNull(), { timeout: 5000 });
    setValue(field('쪽(1~3)'), '2');
    setValue(scaleOf(), '2.5');
    setValue(field('회전(도)'), '30');
    setValue(field('솔리드 채우기'), false);
    setValue(field<HTMLSelectElement>('도면층') as HTMLSelectElement | null, 'current');
    button('확인')?.click();
    await quiet();
    app.cancel(true);
    await quiet();
    presetPdfImportFile(pdf);
    await start('PDFIMPORT');
    await vi.waitFor(() => expect(scaleOf(), '다시 연 PDF 가져오기 상자').not.toBeNull(), { timeout: 5000 });
    const got = {
      쪽: field('쪽(1~3)')?.value,
      축척: scaleOf()?.value,
      회전: field('회전(도)')?.value,
      솔리드: String(field('솔리드 채우기')?.checked),
      벡터: String(field('벡터 형상')?.checked),
      도면층: (field<HTMLSelectElement>('도면층') as HTMLSelectElement | null)?.value,
    };
    const want = { 쪽: '1', 축척: '2.5', 회전: '30', 솔리드: 'false', 벡터: 'true', 도면층: 'current' };
    for (const k of Object.keys(want) as (keyof typeof want)[]) if (got[k] !== want[k]) fails.push(`${k}: ${got[k]}(바람 ${want[k]})`);
    await cancelDialog();
    if (unhandled.length) fails.push(`잡히지 않은 예외 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 3.2.6 일관된 도움말
// ---------------------------------------------------------------------------

describe('나) 3.2.6 일관된 도움말', () => {
  it('제목 막대 도움말 단추·앱 메뉴 「단축키·도움말」은 시작 화면·도면 화면·휴대폰 보기 모드에서 같은 상대 차례', async () => {
    const fails: string[] = [];
    const doc = helpPlaces();
    q<HTMLButtonElement>('.mode-btn.edit-only')?.click();
    await quiet();
    const view = helpPlaces();
    q<HTMLButtonElement>('.mode-btn.view-only')?.click();
    await quiet();
    if (helpAtStart.includes('없음')) fails.push(`시작 화면: ${helpAtStart}`);
    if (doc !== helpAtStart) fails.push(`도면 화면: ${doc}(시작 화면 ${helpAtStart})`);
    if (view !== helpAtStart) fails.push(`휴대폰 보기 모드: ${view}(시작 화면 ${helpAtStart})`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 1.3.4 화면 방향
// ---------------------------------------------------------------------------

describe('다) 1.3.4 화면 방향', () => {
  it('매니페스트·viewport·CSS·코드가 방향을 잠그지 않는다', () => {
    const fails: string[] = [];
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as Record<string, unknown>;
    if ('orientation' in manifest) fails.push(`manifest orientation ${String(manifest.orientation)}`);
    if (/orientation/i.test(read('index.html'))) fails.push('index.html에 orientation');
    if (/@media[^{]*orientation/i.test(read('src/styles.css'))) fails.push('styles.css @media (orientation');
    for (const f of walk('src')) {
      const s = read(f);
      if (/screen\.orientation|orientationchange|lockOrientation/.test(s)) fails.push(`${f}: 방향 잠금·방향 사건`);
    }
    expect(fails).toEqual([]);
  });

  it('가로로 눕힌 휴대폰(844 × 390)·세운 휴대폰(390 × 844) 모두 겹침 리본이고 명령행이 남는다(창 크기를 바꿔도 앱이 그대로)', async () => {
    const fails: string[] = [];
    if (!ribbonOverlay(844, 390) || !layoutClasses(844, 390).includes('ribbon-overlay')) fails.push('844 × 390: 겹침 리본이 아님');
    if (!ribbonOverlay(390, 844)) fails.push('390 × 844: 겹침 리본이 아님');
    const rootEl = q('#app')!;
    for (const [w, hgt] of [
      [844, 390],
      [390, 844],
    ] as const) {
      setWindow(w, hgt);
      window.dispatchEvent(new Event('resize'));
      await quiet();
      if (!rootEl.classList.contains('ribbon-overlay')) fails.push(`${w} × ${hgt}: #app에 ribbon-overlay 없음`);
      const cmd = q('.cmdline');
      if (!cmd || (cmd as HTMLElement).hidden) fails.push(`${w} × ${hgt}: 명령행 없음`);
    }
    setWindow(1600, 900);
    window.dispatchEvent(new Event('resize'));
    await quiet();
    if (rootEl.classList.contains('ribbon-overlay')) fails.push('1600 × 900으로 돌아와도 겹침 리본');
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 2.5.7 끌기 동작
// ---------------------------------------------------------------------------

describe('라) 2.5.7 끌기 동작 — 끌지 않는 한 포인터 대안', () => {
  it('팔레트 크기 손잡이: 누르기만 하면 다음 폭(320 → 480 → 640 → 320)·휴대폰 시트 높이(50% → 80% → 25%), 끌기는 그대로', async () => {
    const fails: string[] = [];
    app.ui.openPalette('props');
    await quiet();
    const pal = q('.palette');
    const grip = q('.palette-resize');
    if (!pal || !grip) fails.push('팔레트·손잡이 없음(시험 전제)');
    else {
      const width = () => pal.style.getPropertyValue('--palette-w');
      const tap = (x: number, y: number) => {
        pointer(grip, 'pointerdown', x, y);
        pointer(grip, 'pointerup', x, y);
      };
      const seen = [width()];
      for (let i = 0; i < 3; i++) {
        tap(500, 300);
        seen.push(width());
      }
      if (seen.join(' ') !== '320px 480px 640px 320px') fails.push(`폭: ${seen.join(' → ')}(바람 320px → 480px → 640px → 320px)`);
      // 끌기(3px 넘게)는 전처럼 폭을 바꾼다 — jsdom 상자 폭 0 + 끈 거리 100 → 하한 240
      pointer(grip, 'pointerdown', 500, 300);
      pointer(grip, 'pointermove', 400, 300);
      pointer(grip, 'pointerup', 400, 300);
      if (width() !== '240px') fails.push(`끌기 뒤 폭: ${width()}(바람 240px)`);
      // 휴대폰 시트(760px 밑)
      setWindow(600, 800);
      window.dispatchEvent(new Event('resize'));
      await quiet();
      const host = pal.parentElement!;
      const sheet = () => host.style.getPropertyValue('--sheet-h');
      const hs = [sheet()];
      for (let i = 0; i < 2; i++) {
        tap(300, 400);
        hs.push(sheet());
      }
      if (hs.join(' ') !== '50% 80% 25%') fails.push(`시트 높이: ${hs.join(' → ')}(바람 50% → 80% → 25%)`);
      setWindow(1600, 900);
      window.dispatchEvent(new Event('resize'));
      await quiet();
    }
    expect(fails).toEqual([]);
  });

  it('디자인센터·블록 팔레트: 머리를 두 번 누르면 반대쪽으로 옮긴다(오른쪽 → 왼쪽 → 오른쪽), 머리 끌기는 그대로', async () => {
    const fails: string[] = [];
    unhandled.length = 0;
    void app.run('ADCENTER');
    await quiet();
    void app.run('BLOCKSPALETTE');
    await quiet();
    for (const [name, panelSel, headSel] of [
      ['디자인센터', '.dc-panel', '.dc-head'],
      ['블록 팔레트', '.bp-panel', '.bp-head'],
    ] as const) {
      const p = q(panelSel);
      const head = q(headSel);
      if (!p || !head) {
        fails.push(`${name}: 열리지 않음(시험 전제)`);
        continue;
      }
      const rect = vi.spyOn(p, 'getBoundingClientRect').mockImplementation(() => {
        const left = Number.parseFloat(p.style.left) || 1200;
        const top = Number.parseFloat(p.style.top) || 100;
        return { left, top, width: 300, height: 400, right: left + 300, bottom: top + 400, x: left, y: top, toJSON: () => ({}) } as DOMRect;
      });
      const title = head.querySelector('.t') ?? head;
      title.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      const a = `${p.style.left},${p.style.top}`;
      title.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      const b = `${p.style.left},${p.style.top}`;
      if (a !== '8px,100px') fails.push(`${name}: 두 번 누른 뒤 ${a}(바람 8px,100px — 왼쪽)`);
      if (b !== '1292px,100px') fails.push(`${name}: 다시 두 번 누른 뒤 ${b}(바람 1292px,100px — 오른쪽)`);
      // 머리 끌기는 그대로(누른 자리 → 놓은 자리)
      pointer(head, 'pointerdown', 1300, 110);
      pointer(head, 'pointermove', 900, 300);
      pointer(head, 'pointerup', 900, 300);
      if (p.style.left !== '892px') fails.push(`${name}: 끌기 뒤 ${p.style.left}(바람 892px)`);
      rect.mockRestore();
    }
    void app.run('BLOCKSPALETTECLOSE');
    await quiet();
    void app.run('ADCCLOSE');
    await quiet();
    if (unhandled.length) fails.push(`잡히지 않은 예외 ${unhandled.length}`);
    expect(fails).toEqual([]);
  });

  it('도면 끌기의 대안 명령(PAN 두 점·MOVE·COPY·STRETCH·ZOOM)이 있다 — 화면 이동·끌어 옮기기·그립·창 선택은 누르고 누르기·명령행 좌표로', () => {
    const missing = ['PAN', 'MOVE', 'COPY', 'STRETCH', 'ZOOM'].filter((n) => !app.commands.has(n));
    expect(missing).toEqual([]);
  });
});
