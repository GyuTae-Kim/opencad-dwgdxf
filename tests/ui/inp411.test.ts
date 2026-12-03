// @vitest-environment jsdom
/**
 * 411차: 긴 동기 일이 입력을 막는 자리 견딤 감사 — 큰 도면에서 누름·키 반응(INP). 표는 docs/CHANGELOG.md 411차 절.
 * 큰 도면(객체 수십만·도면층 수천·블록 수천)을 열고 바로 도면층 팔레트·특성 팔레트·명령행·블록 팔레트·찾기 바꾸기·상태 막대를 누르면, 입력 하나가 부르는
 * 메인 스레드 일이 객체·도면층 수에 비례하면 그 사이 누른 것이 늦게 반응한다. 진짜 시작 길(src/editor.ts startEditor — storedvalues410 꼴)에
 * 가짜 화면·엔진(문서를 메모리에서 만들어 주고 장면 상자는 문서에서 셈)을 얹어 연다.
 * 큰 도면 재기(INP411_BIG=1일 때만 — CI에서는 건너뜀)는 입력마다 앱 함수 시간을 performance.now로 한 번씩 재어 콘솔에 표로 낸다(저부하 — 꼴마다 한 번).
 * 파일 끝에 가짜·감시를 모두 되돌린다.
 */
import { appendFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import type { DocState } from '../../src/app/docstate';
import { layerUsage } from '../../src/app/layers';
import { type Field, GENERAL_FIELDS, applyField, commonValue } from '../../src/app/propedit';
import { sameSelection } from '../../src/app/docstate';
import type { BlockDef, CadDocument, Entity, Layer } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { line, text } from '../edit/make';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from '../app/fake-idb';

/** 그리기 틀(GL) 대신 무엇이든 받아 주는 빈 객체와, 가짜 엔진이 다음 열기에 돌려줄 문서·장면 */
const fake = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  type P = { x: number; y: number };
  type E = { handle: string; start?: P; end?: P; insert?: P; center?: P };
  type L = { name: string; color: { aci: number; rgb?: number }; off: boolean; frozen: boolean; lineweight: number; transparency: number; plot: boolean };
  /** 모형 공간 장면 메시지(워커 대신 — 객체 상자는 문서 좌표로 어림) */
  const scene = (doc: { blocks: Map<string, { entities: E[] }>; layers: Map<string, L> }) => {
    const boxes = (doc.blocks.get('*MODEL_SPACE')?.entities ?? []).map((e) => {
      const a = e.start ?? e.insert ?? e.center ?? { x: 0, y: 0 };
      const b = e.end ?? { x: a.x + 10, y: a.y + 2.5 };
      return { handle: e.handle, minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
    });
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const b of boxes) {
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    const layers = [...doc.layers.values()].map((l) => ({ name: l.name, rgb: l.color.rgb ?? 0, aci: l.color.aci, hasRgb: l.color.rgb !== undefined, on: !l.off, frozen: l.frozen, lineweight: l.lineweight, transparency: l.transparency, plot: l.plot }));
    return { list: { chunks: [], glyphs: {}, entities: boxes, minX, minY, maxX, maxY, xlines: [], xlineHandles: [] }, styles: [], layers, layerIndex: [], warnings: [], ms: 0 };
  };
  return { noop, scene, next: null as unknown };
});

vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return fake.noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    override renderer = fake.noop as never;
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  let nextId = 0;
  class DocEngine extends FakeEngine {
    async open() {
      const doc = fake.next as Parameters<typeof fake.scene>[0];
      fake.next = null;
      return { docId: ++nextId, doc, readMs: 0, model: fake.scene(doc) };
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
  return { ...(await orig<object>()), EngineClient: DocEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const BIG = process.env.INP411_BIG === '1';

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

const frames = new Map<number, FrameRequestCallback>();
let frameSeq = 0;
async function quiet(): Promise<void> {
  await settle();
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
  await settle();
}

const unhandled: string[] = [];
const onRejection = (e: unknown) => void unhandled.push(`약속 거절: ${String(e)}`);
const onError = (e: ErrorEvent) => void unhandled.push(`오류: ${String(e.error ?? e.message)}`);

let app: App;
type Ui = { openPalette(tab: string): void; refreshStatus(): void; refreshPalette(): void };
const ui = () => app.ui as unknown as Ui;
const body = () => document.querySelector('.palette-body') as HTMLElement;

// ---------------------------------------------------------------------------
// 도면 만들기(메모리 — 핸들은 문서 표 핸들과 겹치지 않게 0x100000부터)
// ---------------------------------------------------------------------------

let serial = 0x100000;
const hx = () => (serial++).toString(16).toUpperCase();

interface Shape {
  lines: number;
  texts: number;
  layers: number;
  blocks: number;
}

/** 도면층 n개(L00000…)·선·문자(객체 i는 도면층 i % n)·블록 정의(선 하나씩)의 문서 */
function makeDoc(s: Shape): CadDocument {
  const doc = createNewDocument('metric');
  const l0 = doc.layers.get('0')!;
  const pad = (i: number) => String(i).padStart(5, '0');
  for (let i = 0; i < s.layers; i++) {
    const name = `L${pad(i)}`;
    doc.layers.set(tableKey(name), { ...structuredClone(l0), name, handle: hx(), color: { aci: 1 + (i % 7) } } as Layer);
  }
  const ms = doc.blocks.get(MODEL_SPACE)!;
  const put = (e: Entity, list: Entity[]) => {
    list.push(e);
    doc.entityIndex.set(e.handle, e);
  };
  const n = s.lines + s.texts;
  for (let i = 0; i < n; i++) {
    const x = (i % 400) * 10;
    const y = Math.floor(i / 400) * 10;
    const layer = `L${pad(i % s.layers)}`;
    const e = i < s.lines ? line(x, y, x + 8, y + 5) : text(x, y, `T${i}`, 2.5);
    put({ ...e, handle: hx(), layer } as Entity, ms.entities);
  }
  for (let i = 0; i < s.blocks; i++) {
    const b: BlockDef = { name: `B${pad(i)}`, handle: hx(), recordHandle: hx(), basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [] };
    put({ ...line(0, 0, 10, i % 10), handle: hx(), layer: '0' } as Entity, b.entities);
    doc.blocks.set(tableKey(b.name), b);
  }
  doc.header.set('$HANDSEED', hx());
  return doc;
}

async function openDoc(name: string, doc: CadDocument): Promise<DocState> {
  fake.next = doc;
  const st = (await app.openFile(name, new ArrayBuffer(16), 'sample')) as DocState | null;
  expect(st, `${name} 열기`).toBeTruthy();
  await quiet();
  return st!;
}

/** 객체 하나의 도면층 칸 읽기를 센다(객체를 모두 훑는 일 — layerUsage·도면층 고르기 등 — 이 몇 번 돌았는지) */
function watchLayerReads(e: Entity): { n: number } {
  const c = { n: 0 };
  let v = e.layer;
  Object.defineProperty(e, 'layer', {
    configurable: true,
    enumerable: true,
    get() {
      c.n++;
      return v;
    },
    set(x: string) {
      v = x;
    },
  });
  return c;
}

function typeInto(el: HTMLInputElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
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
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
});

afterAll(async () => {
  app.cancel(true);
  await app.run('BLOCKSPALETTECLOSE');
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
  document.body.replaceChildren();
});

// ---------------------------------------------------------------------------
// 일의 수(CI — 시간 문턱이 아니라 객체 훑기·다시 그리기·정렬·글 바꿈 수를 센다. 어긴 것을 모두 모아 한 번에 낸다)
// ---------------------------------------------------------------------------

/** 길이가 min 이상인 배열 정렬(Array.prototype.sort) 수를 센다 — 고른 핸들을 정렬하는지 */
async function countBigSorts(min: number, f: () => Promise<void>): Promise<number> {
  const orig = Array.prototype.sort;
  let n = 0;
  Array.prototype.sort = function (this: unknown[], cmp?: (a: unknown, b: unknown) => number) {
    if (this.length >= min) n++;
    return orig.call(this, cmp);
  } as typeof orig;
  try {
    await f();
  } finally {
    Array.prototype.sort = orig;
  }
  return n;
}

/** f 동안 JSON.stringify에 넘긴 값마다(객체는 그 객체, 수·글은 그 값) 부른 수 */
function stringifyCounts(f: () => void): Map<unknown, number> {
  const orig = JSON.stringify;
  const seen = new Map<unknown, number>();
  JSON.stringify = ((v: unknown, ...rest: unknown[]) => {
    seen.set(v, (seen.get(v) ?? 0) + 1);
    return (orig as (...a: unknown[]) => string)(v, ...rest);
  }) as typeof JSON.stringify;
  try {
    f();
  } finally {
    JSON.stringify = orig;
  }
  return seen;
}

describe('작은 도면(객체 400·도면층 60) — 입력마다 같은 큰 일을 되풀이하지 않는다(라)·결과는 그대로(마)', () => {
  const N = 400;
  let st: DocState;
  let reads: { n: number };
  let handles: string[];

  beforeAll(async () => {
    const doc = makeDoc({ lines: 300, texts: 100, layers: 60, blocks: 20 });
    const list = doc.blocks.get(MODEL_SPACE)!.entities;
    reads = watchLayerReads(list[0]!);
    handles = list.map((e) => e.handle);
    st = await openDoc('small411.dxf', doc);
  });

  it('고른 것 바뀜: 도면층·치수 탭은 고른 것에 기대지 않아 다시 그리지 않고, 어느 탭이든 고른 핸들을 정렬하지 않는다', async () => {
    const bad: string[] = [];
    for (const tab of ['layers', 'dims', 'props', 'find'] as const) {
      ui().openPalette(tab);
      await quiet();
      const first = body().firstElementChild;
      const sorts = await countBigSorts(N - 1, async () => {
        app.setSelection(handles);
        app.setSelection([handles[0]!], 'remove');
        app.setSelection([handles[1]!, handles[2]!]);
        app.clearSelection();
        await quiet();
      });
      const redrawn = !first?.isConnected;
      if ((tab === 'layers' || tab === 'dims') && redrawn) bad.push(`${tab} 탭: 고른 것 바뀜에 탭 몸을 통째 다시 그림(탭 글은 고른 것에 기대지 않는다)`);
      if (tab === 'props' && !redrawn) bad.push('props 탭: 고른 것 바뀜에 특성을 다시 그리지 않음');
      if (sorts) bad.push(`${tab} 탭: 고른 것 바뀜 넷에 고른 수(${N - 1}개 이상) 크기 정렬 ${sorts}번`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('특성 탭: 칸마다 같은 값은 객체마다 다시 글로 바꾸지 않는다 — 보이는 값(같으면 그 값, 다르면 *여러 개*)은 그대로', async () => {
    ui().openPalette('props');
    await quiet();
    const seen = stringifyCounts(() => app.setSelection(handles));
    await quiet();
    const bad = [...seen].filter(([, n]) => n > 4).map(([v, n]) => `같은 값을 ${n}번 글로 바꿈: ${String(JSON.stringify(v)).slice(0, 40)}`);
    const color = body().querySelector('[data-field="pf-색상"]')?.textContent ?? '';
    if (!color.includes('ByLayer')) bad.push(`색상 칸 「${color}」(바람: ByLayer — 모두 같음)`);
    const layer = body().querySelector('select[data-field="pf-도면층"]') as HTMLSelectElement | null;
    if (!layer || layer.value !== '') bad.push(`도면층 칸 값 「${layer?.value}」(바람: 여러 개)`);
    const lts = body().querySelector('input[data-field="pf-선종류 축척"]') as HTMLInputElement | null;
    if (!lts || lts.value !== '1') bad.push(`선종류 축척 칸 「${lts?.value}」(바람: 1 — 모두 같음)`);
    app.clearSelection();
    await quiet();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('특성 칸에 치던 글: 같은 고른 것(차례만 다름)이면 다시 그려도 남고, 같은 수의 다른 객체로 바꾸면 새 도면 값으로(257차 그대로)', async () => {
    ui().openPalette('props');
    const field = () => body().querySelector('input[data-field="pf-선종류 축척"]') as HTMLInputElement;
    app.setSelection([handles[0]!, handles[1]!]);
    await quiet();
    field().focus();
    field().value = '7';
    const bad: string[] = [];
    ui().refreshPalette();
    if (field().value !== '7') bad.push(`같은 고른 것 다시 그림: 「${field().value}」(바람 7)`);
    app.setSelection([handles[1]!, handles[0]!]);
    if (field().value !== '7') bad.push(`같은 집합을 다른 차례로 고름: 「${field().value}」(바람 7)`);
    app.setSelection([handles[2]!, handles[3]!]);
    if (field().value !== '1') bad.push(`같은 수의 다른 객체: 「${field().value}」(바람 1 — 새 도면 값)`);
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    app.clearSelection();
    await quiet();
    for (const h of handles.slice(0, 4)) if (st.doc.entityIndex.get(h)?.ltscale !== 1) bad.push(`친 글이 도면에 들어감(${h})`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('도면층 팔레트: 거르기 칸 글자·행 누름은 객체를 다시 훑지 않고(편집 세대가 같으면 쥔 셈), 편집 뒤에는 새로 세어 같은 수를 보인다', async () => {
    ui().openPalette('layers');
    await quiet();
    const bad: string[] = [];
    const search = () => body().querySelector('input.search') as HTMLInputElement;
    const step = (name: string, f: () => void, want: number) => {
      const r0 = reads.n;
      f();
      const got = reads.n - r0;
      if (got !== want) bad.push(`${name}: 객체 훑기 ${got}번(바람 ${want})`);
    };
    /** 행마다 「객체」 칸이 문서를 새로 센 수와 같은지 */
    const counts = (when: string) => {
      const fresh = new Map<string, number>();
      for (const b of st.doc.blocks.values()) for (const e of b.entities) fresh.set(tableKey(e.layer), (fresh.get(tableKey(e.layer)) ?? 0) + 1);
      for (const tr of body().querySelectorAll<HTMLElement>('tr[data-layer]')) {
        const shown = tr.lastElementChild?.textContent;
        const want = String(fresh.get(tr.dataset.layer!) ?? 0);
        if (shown !== want) bad.push(`${when}: ${tr.dataset.layer} 객체 ${shown}(바람 ${want})`);
      }
    };
    counts('처음');
    step('거르기 칸 「L」', () => typeInto(search(), 'L'), 0);
    step('거르기 칸 「L0」', () => typeInto(search(), 'L0'), 0);
    step('거르기 칸 지움', () => typeInto(search(), ''), 0);
    step('행 누름', () => (body().querySelector('tr[data-layer]') as HTMLElement).click(), 0);
    counts('글자·행 누름 뒤');
    const moved = st.doc.entityIndex.get(handles[5]!)!;
    const from = tableKey(moved.layer);
    step('객체 하나의 도면층 바꿈(명령 — 새로 셈)', () => applyField(app, [handles[5]!], GENERAL_FIELDS[0]!, 'L00059'), 1);
    if (tableKey(st.doc.entityIndex.get(handles[5]!)!.layer) !== 'L00059') bad.push(`도면층 바꿈이 들지 않음(${from})`);
    counts('도면층 바꿈 뒤');
    await app.run('U');
    await quiet();
    counts('명령 취소 뒤');
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 큰 도면 재기(INP411_BIG=1 — 저부하: 꼴마다 한 번)
// ---------------------------------------------------------------------------

describe.runIf(BIG)('큰 도면 재기(INP411_BIG=1)', () => {
  it('객체 10만(선 8만·문자 2만)·도면층 5천·블록 2천 — 입력마다 메인 스레드 시간 한 번씩', async () => {
    const out: string[] = [];
    // 잰 줄은 재는 그 자리에서 INP411_OUT 파일에 덧붙인다(도중에 끊겨도 남게 — 콘솔 출력은 시험 보고에 실리지 않을 수 있다)
    const file = process.env.INP411_OUT;
    const note = (input: string, ms: number, scans: number, extra = '') => {
      const row = `INP411 | ${input} | ${ms.toFixed(1)} ms | 객체 훑기 ${scans} | ${extra}`;
      out.push(row);
      if (file) appendFileSync(file, `${row}\n`);
      process.stdout.write(`${row}\n`);
    };
    const doc = makeDoc({ lines: 80_000, texts: 20_000, layers: 5_000, blocks: 2_000 });
    const ms = doc.blocks.get(MODEL_SPACE)!.entities;
    const reads = watchLayerReads(ms[0]!);
    const time = async (input: string, f: () => unknown, extra?: () => string) => {
      const r0 = reads.n;
      const t0 = performance.now();
      await f();
      const t = performance.now() - t0;
      note(input, t, reads.n - r0, extra?.() ?? '');
      await quiet();
    };
    let st!: DocState;
    await time('열기(문서·장면을 받은 뒤 탭을 열기까지)', async () => {
      fake.next = doc;
      st = (await app.openFile('big.dxf', new ArrayBuffer(16), 'sample')) as DocState;
    });
    expect(st).toBeTruthy();
    await time('도면층 팔레트 열기(5천 행)', () => ui().openPalette('layers'), () => `행 ${body().querySelectorAll('tr[data-layer]').length}`);
    const search = () => body().querySelector('input.search') as HTMLInputElement;
    await time('도면층 거르기 칸 글자 하나(L1 — 1111행)', () => typeInto(search(), 'L1'), () => `행 ${body().querySelectorAll('tr[data-layer]').length}`);
    await time('도면층 거르기 칸 지움(5천 행)', () => typeInto(search(), ''), () => `행 ${body().querySelectorAll('tr[data-layer]').length}`);
    await time('layerUsage 한 번(따로)', () => layerUsage(app));
    await time('도면층 행 누름(고르기)', () => (body().querySelector('tr[data-layer]') as HTMLElement).click());
    await time('도면층 켜고 끄기 단추', () => (body().querySelector('tr[data-layer] button[data-act="off"]') as HTMLElement).click());
    await time('도면층 켜고 끄기 되돌림(명령 취소)', () => app.run('U'));
    const small = makeDoc({ lines: 10, texts: 0, layers: 3, blocks: 0 });
    const other = await openDoc('small.dxf', small);
    await time('도면 탭 바꾸기(작은 → 큰, 도면층 탭 열림)', () => app.activate(st));
    await time('도면 탭 바꾸기(큰 → 작은)', () => app.activate(other));
    app.activate(st);
    await quiet();
    ui().openPalette('props');
    await quiet();
    const all = ms.map((e) => e.handle);
    await time('모두 고르기(10만 — 특성 탭 열림)', () => app.setSelection(all));
    await time('고른 것 하나 빼기(99,999 — 특성 탭)', () => app.setSelection([all[1]!], 'remove'));
    ui().openPalette('layers');
    await quiet();
    await time('도면층 거르기 칸 글자 하나(99,999 고른 채)', () => typeInto(search(), 'L2'), () => `행 ${body().querySelectorAll('tr[data-layer]').length}`);
    typeInto(search(), '');
    app.clearSelection();
    await quiet();
    await time('명령행 글자 하나(L)', () => typeInto(app.cmd.input, 'L'));
    typeInto(app.cmd.input, '');
    await time('고르개 짓기(처음 창 고르기 전)', () => app.picker());
    const sc = st.scenes.get(MODEL_SPACE)!.bounds!;
    let hits = 0;
    await time('창 고르기 셈(전체 사각형)', () => (hits = app.picker()!.select([sc.minX - 1, sc.minY - 1, sc.maxX + 1, sc.maxY + 1], false).length), () => `고른 ${hits}`);
    await time('창 고르기 뒤 고르기 반영(특성 탭 아님)', () => app.setSelection(all.slice(0, hits)));
    app.clearSelection();
    await quiet();
    await time('블록 팔레트 열기(2천)', () => app.run('BLOCKSPALETTE'), () => `칸 ${document.querySelectorAll('.bp-item').length}`);
    const bp = document.querySelector('.bp-panel input[type="search"]') as HTMLInputElement;
    await time('블록 거르기 칸 글자 하나(B1)', () => typeInto(bp, 'B1'), () => `칸 ${document.querySelectorAll('.bp-item').length}`);
    await app.run('BLOCKSPALETTECLOSE');
    ui().openPalette('find');
    await quiet();
    const fq = body().querySelector('input[data-field="find-query"]') as HTMLInputElement;
    typeInto(fq, 'T1');
    await time('찾기(Enter — 문자 2만)', () => fq.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })), () => `결과 행 ${body().querySelectorAll('.find-panel tr').length}`);
    await time('찾기 결과를 연 채 고르기 바뀜(찾기 탭)', () => app.setSelection([all[3]!]));
    app.clearSelection();
    await quiet();
    await time('상태 막대 갱신', () => ui().refreshStatus());
    // 따로 — 411차가 고친 셈의 옛 꼴과 새 꼴(같은 고른 핸들 10만·같은 객체 10만)
    const sel = new Set(all);
    await time('따로: 옛 특성 팔레트 targetKey 꼴(고른 핸들 정렬·JSON 글)', () => JSON.stringify([...sel].sort()));
    await time('따로: 옛 빠른 특성 열쇠 꼴(정렬·이음)', () => [...sel].sort().join(','));
    await time('따로: 새 꼴(사본 둘 + sameSelection)', () => sameSelection([...sel], [...sel]));
    const oldCommon = (f: Field, list: Entity[]) => {
      let first: unknown;
      let has = false;
      for (const e of list) {
        const v = f.get(e, doc);
        if (!has) {
          first = v;
          has = true;
        } else if (JSON.stringify(v) !== JSON.stringify(first)) return true;
      }
      return false;
    };
    await time('따로: 옛 commonValue 꼴(일반 칸 모두, 객체 10만)', () => GENERAL_FIELDS.map((f) => oldCommon(f, ms)));
    await time('따로: 새 commonValue(일반 칸 모두, 객체 10만)', () => GENERAL_FIELDS.map((f) => commonValue(f, ms, doc).varies));
    expect(out.length).toBeGreaterThan(20);
    expect(unhandled).toEqual([]);
  });
});
