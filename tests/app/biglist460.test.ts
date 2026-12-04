// @vitest-environment jsdom
/**
 * 460차 (A) 큰 목록 DOM 크기 감사(NC 338·STEP 349·SKP 352차와 같은 주제 — 공통 기준 topic-nc338). 표는 docs/CHANGELOG.md 460차 절.
 * 파일이 커서 항목이 많아지는 목록이 ① 항목 수에 비례해 마디를 한꺼번에 다 만드는지(두 크기로 셈 — 비례), ② 잘라 그린 목록이면 전체 수를 알리는지,
 * ③ 끝 항목까지 닿는지, ④ 자료·찾기 결과를 크기로 자르는 한도가 없는지(2026-11-02 사용자 「처리는 로컬이니 파일 크기로 거절하거나 자르지 말 것」)를
 * 실제 앱(jsdom)에서 시험 안에서 만든 큰 DXF(도면층 1,000·문자 2,500·블록 1,000 — 파일 픽스처 0)로 본다. DWG 화면 목록은 모두 전부 그림
 * (가상화·잘라 그림 0 — 가상화로 바꾸는 큰 일은 결정 거리, 표).
 *  가) 도면층 판: 100·1,001줄 — 줄당 마디가 같고(비례), 칩·꼬리 줄이 전체 수, 끝 줄(L0999)까지 DOM에
 *  나) 찾기 결과(FIND 탭): 250·2,500개 — 비례, 셈 글이 전체 수. 460차가 고친 것: findTargets가 객체 2,001개에서 멈춰 셈 글이 틀리고
 *      「모두 대치」가 뒤 499개를 조용히 남겼다 — 한도를 거둠
 *  다) 블록 팔레트: 100·1,000개 — 비례, 상태 글이 전체 수, 끝 블록까지
 *  라) 도면층 행 메뉴 「그룹 필터에 추가」: 460차가 고친 것 — 그룹 필터 앞 12개만 보이고 13번째부터 안내 없이 빠졌다 → 모두(메뉴는 굴림 — .menu max-height)
 *  마) 소스: 고친 두 자리에 자르는 한도가 다시 생기지 않음
 * 가짜(화면·엔진·글꼴·알림·전역)와 붙인 마디는 파일 끝에 되돌린다(공용 규칙 18·19번). 이 파일은 시계를 읽지 않고 고정 기다림이 없다(clock450·sleeps458).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { saveLayerFilter } from '../../src/app/layerfilter-core';
import { closeMenu } from '../../src/app/ui/dom';
import { MODEL_SPACE } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(reserved459 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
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
// 메뉴·팔레트는 진짜. 알림(toast)만 가짜(시험 뒤 알림 시계가 돌지 않게)
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

// ---------------------------------------------------------------------------
// 시험 안에서 만드는 큰 DXF(파일 픽스처 0)
// ---------------------------------------------------------------------------

const LAYERS = 1000;
const TEXTS = 2500;
const BLOCKS = 1000;
const GROUP_FILTERS = 15;
const pad = (n: number, w: number): string => String(n).padStart(w, '0');

function bigDxf(): ArrayBuffer {
  const rows: (string | number)[] = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC'];
  rows.push('0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', LAYERS + 1);
  rows.push('0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS');
  for (let i = 0; i < LAYERS; i++) rows.push('0', 'LAYER', '2', `L${pad(i, 4)}`, '70', '0', '62', String(1 + (i % 7)), '6', 'CONTINUOUS');
  rows.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'BLOCKS');
  for (let i = 0; i < BLOCKS; i++) {
    const name = `B${pad(i, 3)}`;
    rows.push('0', 'BLOCK', '8', '0', '2', name, '70', '0', '10', 0, '20', 0, '30', 0, '3', name);
    rows.push('0', 'LINE', '8', '0', '10', 0, '20', 0, '30', 0, '11', 1 + (i % 9), '21', 1, '31', 0);
    rows.push('0', 'ENDBLK', '8', '0');
  }
  rows.push('0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  // 문자 하나마다 「ALL」 하나, 열 번째마다 「TEN」 하나(찾기 결과 2,500·250)
  for (let i = 0; i < TEXTS; i++)
    rows.push('0', 'TEXT', '8', `L${pad(i % LAYERS, 4)}`, '10', (i % 50) * 10, '20', Math.floor(i / 50) * 10, '30', 0, '40', 2.5, '1', `T${i} ALL${i % 10 === 0 ? ' TEN' : ''}`);
  rows.push('0', 'ENDSEC', '0', 'EOF');
  const b = new TextEncoder().encode(`${rows.join('\n')}\n`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

// ---------------------------------------------------------------------------
// 실제 앱 세우기·거두기(reserved459 꼴)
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
/** 마디(요소) 수 */
const nodes = (el: Element | null): number => (el ? el.querySelectorAll('*').length : 0);
/** 보이지 않는 가둠 글자·꾸밈을 뺀 글(도면 글 표시 ft — 낱말 글자만 견줌) */
const word = (el: Element): string => (el.textContent ?? '').replace(/[^\w]/g, '');
/** 셈 표(보고·진행 기록 몫 — 시험 끝에 한 번 찍음) */
const table: string[] = [];
function note(list: string, small: [number, number], large: [number, number]): void {
  table.push(`${list}: ${small[0]}개 → 마디 ${small[1]} · ${large[0]}개 → 마디 ${large[1]} (항목당 ${(large[1] / large[0]).toFixed(1)})`);
}
/** 두 크기의 항목당 마디가 같다(N에 비례 — 고정 몫 5% 안) */
function proportional(small: [number, number], large: [number, number]): void {
  const a = small[1] / small[0];
  const b = large[1] / large[0];
  expect(Math.abs(a - b) / b, `항목당 마디 ${a.toFixed(2)} ↔ ${b.toFixed(2)}`).toBeLessThan(0.05);
}
function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
function click(el: Element | undefined): void {
  expect(el, '누를 단추').toBeTruthy();
  (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

let app: App;

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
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
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  expect(await app.openFile('biglist460.dxf', bigDxf(), 'sample')).toBeTruthy();
  await quiet();
  // 그룹 필터 15개(행 메뉴 라) — 팔레트를 열기 전에 만든다(열린 팔레트는 저장마다 다시 그림)
  for (let i = 1; i <= GROUP_FILTERS; i++) expect(saveLayerFilter(app, { name: `G${pad(i, 2)}`, kind: 'group', parent: null, rows: [], layers: [] })).toBeNull();
  await quiet();
});

afterAll(async () => {
  if (table.length) console.info(`biglist460 셈\n${table.join('\n')}`);
  if (app) {
    closeMenu();
    await app.run('BLOCKSPALETTECLOSE');
    app.cancel(true);
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가) 도면층 판 · 라) 도면층 행 메뉴
// ---------------------------------------------------------------------------

const body = (): HTMLElement => document.querySelector<HTMLElement>('.palette-body')!;
const layerRows = (): HTMLTableRowElement[] => [...body().querySelectorAll<HTMLTableRowElement>('.layer-table tbody tr')];

describe('460차 가) 도면층 판은 전부 그림 — 줄 수에 비례, 전체 수와 끝 줄', () => {
  it('1,001줄(도면층 0 + L0000~L0999)과 찾기로 거른 100줄의 줄당 마디가 같고, 칩·꼬리 줄이 전체 수, 끝 줄까지 DOM에 있다', async () => {
    app.ui.openPalette('layers');
    await quiet();
    const all = layerRows();
    expect(all.length).toBe(LAYERS + 1);
    expect(all.at(-1)!.dataset.layer, '끝 줄(이름 자연 차례)').toBe(`L${pad(LAYERS - 1, 4)}`);
    const large: [number, number] = [all.length, nodes(body().querySelector('.layer-table tbody'))];
    expect(body().querySelector('.layer-bar .chip')!.textContent).toBe(`${LAYERS + 1} / ${LAYERS + 1}`);
    type(body().querySelector<HTMLInputElement>('input[aria-label="도면층 찾기"]')!, 'L00');
    await quiet();
    const some = layerRows();
    expect(some.length).toBe(100);
    const small: [number, number] = [some.length, nodes(body().querySelector('.layer-table tbody'))];
    expect(body().querySelector('.layer-bar .chip')!.textContent, '칩 「보인 / 전체」').toBe(`100 / ${LAYERS + 1}`);
    expect(body().querySelector('.lf-foot')!.textContent, '꼬리 줄이 전체 수').toContain(String(LAYERS + 1));
    proportional(small, large);
    note('도면층 판(표 몸)', small, large);
  });

  it(`라) 행 메뉴 「그룹 필터에 추가」가 그룹 필터 ${GROUP_FILTERS}개를 모두 보인다(460차 전: 앞 12개만 — 안내 없이 빠짐)`, async () => {
    const row = layerRows()[0]!;
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
    const menu = document.querySelector('.menu');
    expect(menu, '행 메뉴').toBeTruthy();
    const groups = [...menu!.querySelectorAll('[role="menuitem"]')].map(word).filter((t) => /^G\d\d$/.test(t));
    closeMenu();
    expect(groups, '메뉴에 든 그룹 필터').toEqual(Array.from({ length: GROUP_FILTERS }, (_, i) => `G${pad(i + 1, 2)}`));
  });
});

// ---------------------------------------------------------------------------
// 나) 찾기 결과(FIND 탭)
// ---------------------------------------------------------------------------

const panel = (): HTMLElement => document.querySelector<HTMLElement>('.find-panel')!;
const field = (name: string): HTMLInputElement => panel().querySelector<HTMLInputElement>(`input[data-field="${name}"]`)!;
const button = (label: string): HTMLElement | undefined => [...panel().querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === label);
const resultRows = (): HTMLTableRowElement[] => [...panel().querySelectorAll<HTMLTableRowElement>('table.grid tbody tr')];
const panelText = (): string => panel().textContent ?? '';

async function find(q: string): Promise<[number, number]> {
  type(field('find-query'), q);
  click(button('찾기'));
  await quiet();
  return [resultRows().length, nodes(panel().querySelector('table.grid tbody'))];
}

describe('460차 나) 찾기 결과는 전부 그림 — 결과 수에 비례, 셈 글이 전체 수(④ 한도 거둠)', () => {
  it('「TEN」 250개·「ALL」 2,500개의 줄당 마디가 같고, 셈 글이 객체 2,500개(460차 전: 2,001개에서 멈춤)', async () => {
    app.ui.openPalette('find');
    await quiet();
    const small = await find('TEN');
    expect(small[0]).toBe(TEXTS / 10);
    expect(panelText()).toContain(`객체 ${TEXTS / 10}개에서 ${TEXTS / 10}개를 찾았습니다.`);
    const large = await find('ALL');
    expect(large[0], '찾은 객체 줄 — 자르지 않음').toBe(TEXTS);
    expect(panelText(), '셈 글이 전체 수').toContain(`객체 ${TEXTS}개에서 ${TEXTS}개를 찾았습니다.`);
    expect(word(resultRows().at(-1)!), '끝 줄(마지막 문자)').toContain(`T${TEXTS - 1}ALL`);
    proportional(small, large);
    note('찾기 결과(표 몸)', small, large);
  });

  it('「모두 대치」가 2,500개 모두 바꾼다(460차 전: 앞 2,001개만 — 뒤 499개가 조용히 남음)', async () => {
    type(field('find-query'), 'ALL');
    type(field('find-replace'), 'EVERY');
    click(button('모두 대치'));
    await quiet();
    // 대치 요약은 명령행 기록에도 찍힌다(바뀐 도면으로 팔레트가 다시 그려지면 탭 몸의 요약 줄은 새 몸에 없다)
    expect(app.cmd.historyText(), '대치 요약').toContain(`${TEXTS}개를 대치했습니다.`);
    expect(panelText(), '다시 찾으면 남은 것 0').toContain('찾은 문자가 없습니다.');
    const texts = app.active!.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'TEXT') as { text: string }[];
    expect(texts.length).toBe(TEXTS);
    expect(texts.filter((e) => e.text.includes('ALL')).length, '남은 「ALL」').toBe(0);
    expect(texts.filter((e) => e.text.includes('EVERY')).length).toBe(TEXTS);
  });
});

// ---------------------------------------------------------------------------
// 다) 블록 팔레트
// ---------------------------------------------------------------------------

describe('460차 다) 블록 팔레트는 전부 그림 — 블록 수에 비례, 상태 글이 전체 수', () => {
  it('1,000개·이름 필터 100개의 항목당 마디가 같고, 상태 글이 전체 수, 끝 블록(B999)까지 DOM에 있다', async () => {
    await app.run('BLOCKSPALETTE');
    await quiet();
    const grid = document.querySelector('.bp-grid')!;
    const items = () => [...grid.querySelectorAll('.bp-item')];
    expect(items().length).toBe(BLOCKS);
    expect(word(items().at(-1)!)).toBe(`B${pad(BLOCKS - 1, 3)}`);
    expect(document.querySelector('.bp-foot .st')!.textContent).toContain(`블록 ${BLOCKS}개`);
    const large: [number, number] = [items().length, nodes(grid)];
    type(document.querySelector<HTMLInputElement>('.bp-panel input[type="search"]')!, 'B0');
    await quiet();
    expect(items().length).toBe(100);
    expect(document.querySelector('.bp-foot .st')!.textContent).toContain('블록 100개');
    const small: [number, number] = [items().length, nodes(grid)];
    proportional(small, large);
    note('블록 팔레트(격자)', small, large);
    await app.run('BLOCKSPALETTECLOSE');
    await quiet();
  });
});

// ---------------------------------------------------------------------------
// 마) 소스 — 고친 두 자리
// ---------------------------------------------------------------------------

describe('460차 마) 고친 두 자리에 자르는 한도가 다시 생기지 않음(소스 글)', () => {
  it('findTargets(찾기·모두 대치)는 찾은 수로 멈추지 않고, 행 메뉴는 그룹 필터를 자르지 않는다', () => {
    const fails: string[] = [];
    const finder = readFileSync(join(ROOT, 'src/app/textedit/findreplace.ts'), 'utf8');
    const body = finder.slice(finder.indexOf('export function findTargets'), finder.indexOf('export interface ReplaceSummary'));
    if (!body.includes('scopeEntities(app, q.scope)')) fails.push('findTargets 몸을 찾지 못함(시험 전제)');
    if (/out\.length\s*>=?\s*\d/.test(body)) fails.push('findTargets: 찾은 수 한도(out.length > N)');
    const ui = readFileSync(join(ROOT, 'src/app/layerfilter-ui.ts'), 'utf8');
    const menu = ui.slice(ui.indexOf('rowMenu(layerName)'), ui.indexOf('draggable(row, layerName)'));
    if (!menu.includes('그룹 필터에 추가')) fails.push('rowMenu 몸을 찾지 못함(시험 전제)');
    if (/groups\.slice\(/.test(menu)) fails.push('rowMenu: 그룹 필터 자름(groups.slice)');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
