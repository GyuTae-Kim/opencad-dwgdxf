// @vitest-environment jsdom
/**
 * 703차: 702차 보고 「다음 후보」 셋을 AutoCAD 근거로 풂(리드가 고름).
 * ① 잠긴 도면층의 PDF 언더레이 — Autodesk 「About Locking the Objects on a Layer」: 잠긴 도면층의 객체는 잠금을 풀 때까지 바꿀 수 없다
 *    (「none of the objects on that layer can be modified」). PDF 도면층 재지정은 그 언더레이 객체의 특성(「Layer Display Override」 — 702차)이라
 *    PDFLAYERS 확인은 객체를 바꾼다 → 잠긴 도면층의 언더레이는 고르기에서 빼고 알린다(643·644차 `unlockedOnly` 한 곳 — 이미 있는 알림 글).
 * ② `layerOff`를 파일에 쓸 자리 — Autodesk 「UNDERLAY (DXF)」 그룹 코드 표(0·100·340·10·41~43·50·210·280·281·282·11)에 도면층 켬끔 코드가 없다 →
 *    결정(12-11 — 원칙: 저장 위치 근거가 없는 값은 파일에 짓지 않음 — 640차 HIDEXREFSCALES와 같음). 가드: DXF·DWG 쓰기가 재지정이 있든 없든 같다.
 * ③ 블록 팔레트 최근 항목(638·639차 ③) — Autodesk 「Blocks Palette」 Recent: 「These blocks can come from various drawings.」 —
 *    항목이 원본 도면을 쥐고 넣을 때 원본 정의를 들여옴(ADCADD 길) → 풀림 — 같음, 가드.
 * 세는 길: 702차 openitems702(PDF 해석기 가짜·두 문서)·516차 ulclip516(DXF 왕복)·151차 roundtrip151(DWG 왕복)·366차 latecallbacks366(블록 팔레트 — 여기는 가짜 시계 없이).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, UnderlayDefObject, UnderlayEntity } from '../../src/core/model';
import { MODEL_SPACE as MS, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerEditCmds2Image } from '../../src/app/editcmds2-image';
import { registerBlkPaletteCommands } from '../../src/app/blkcmds-palette';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { linkPdfFiles } from '../../src/app/refs';
import { bindCommitHooks } from '../../src/app/hooks';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** PDF 해석기 가짜: 도면층 둘(모두 처음엔 켬) */
const ctl = vi.hoisted(() => ({
  layers: [
    { id: 'L1', name: 'A', visible: true },
    { id: 'L2', name: 'B', visible: true },
  ],
}));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => ({ pdf: { numPages: 1 }, close: async () => {} }),
  pdfLayers: async () => ctl.layers,
  rasterPage: async (_pdf: unknown, _n: number, _max: number, hidden?: ReadonlySet<string>) => ({
    bitmap: { off: hidden ? [...hidden].sort().join(',') : '', close() {} },
    width: 100,
    height: 50,
  }),
}));

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** 조건을 마감(3초) 안에서 기다림 — 시험 파일은 시계를 읽지 않음(vi.waitFor) */
async function until(cond: () => boolean, what: string): Promise<void> {
  await vi.waitFor(() => expect(cond(), what).toBe(true), { timeout: 3000, interval: 5 });
}

// ---------------------------------------------------------------------------
// ① 잠긴 도면층의 PDF 언더레이
// ---------------------------------------------------------------------------

const BOX = '.dialog-back input[type="checkbox"]';
const LOCKED_LINE = '잠긴 도면층의 객체 1개는 뺐습니다.';

const pdfFile = (name: string): File => {
  const f = new File(['%PDF-1.4'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => new TextEncoder().encode('%PDF-1.4').buffer });
  return f;
};

/** 도면 하나에 plan703.pdf 1쪽 정의와 도면층 0의 언더레이 하나 — PDF를 이어 둠 */
async function setupPdf(): Promise<{ h: RealApp; st: DocState; u: string }> {
  const h = makeApp();
  registerCommands(h.app);
  registerEditCmds2Image(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  Object.assign(h.app.view.renderer as object, { gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 }, setImage: () => {} });
  Object.assign(h.app.engine as object, { images: () => {} });
  const st = h.st;
  st.doc.objects.set('F703', { type: 'PDFDEFINITION', handle: 'F703', fileName: 'C:\\plans\\plan703.pdf', name: '1' } as never);
  const u = {
    ...entityDefaults(),
    type: 'PDFUNDERLAY',
    handle: st.session.newHandle(),
    layer: '0',
    definition: 'F703',
    insert: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    flags: 0,
    contrast: 50,
    fade: 0,
    clipBoundary: [],
  } as UnderlayEntity;
  st.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: st.space, entity: u }] });
  await linkPdfFiles(h.app, [pdfFile('plan703.pdf')]);
  await settle();
  return { h, st, u: u.handle };
}

/** 도면층 0을 잠그거나 풂 */
const lock = (st: DocState, on: boolean): void => void Object.assign(st.doc.layers.get('0')!, { locked: on });
const offOf = (st: DocState, handle: string): string[] | undefined => (st.doc.entityIndex.get(handle) as UnderlayEntity).layerOff;

/**
 * PDFLAYERS로 그 언더레이의 도면층 A를 끄려 함 — how: 'pre'(미리 고름) · 'pick'(「PDF 언더레이 선택:」 물음에 그 객체).
 * 상자가 뜨면 A를 끄고 확인, 상자 없이 다시 물으면 취소. 상자가 떴는지·잠금 알림이 나왔는지 돌려줌
 */
async function tryLayers(t: { h: RealApp; st: DocState }, handle: string, how: 'pre' | 'pick'): Promise<{ dialog: boolean; line: boolean }> {
  const { h, st } = t;
  st.selection.clear();
  if (how === 'pre') st.selection.add(handle);
  const before = h.out().length;
  void h.app.run('PDFLAYERS');
  let first: unknown = null;
  if (how === 'pick') {
    await until(() => h.app.pendingInput?.kind === 'entity', 'PDF 언더레이 선택 물음');
    first = h.app.pendingInput;
    (first as { resolve: (v: unknown) => void }).resolve({ handle, point: { x: 0, y: 0 } });
    await settle();
  }
  await until(() => document.querySelectorAll(BOX).length > 0 || (h.app.pendingInput?.kind === 'entity' && h.app.pendingInput !== first), 'PDFLAYERS 상자 또는 다시 물음');
  const boxes = Array.from(document.querySelectorAll<HTMLInputElement>(BOX));
  const dialog = boxes.length > 0;
  if (dialog) {
    for (const c of boxes) c.checked = c.getAttribute('aria-label') !== 'A';
    Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog-back button'))
      .find((b) => b.textContent === '확인')!
      .click();
  } else h.app.cancel();
  await until(() => !h.app.busyCommand, 'PDFLAYERS 끝남');
  await settle();
  document.body.replaceChildren();
  return { dialog, line: h.out().slice(before).some((l) => l.includes(LOCKED_LINE)) };
}

describe('703차 ①: 잠긴 도면층의 PDF 언더레이는 PDFLAYERS가 고치지 않음(잠긴 도면층 객체는 바꿀 수 없음)', () => {
  it('ㄱ 미리 고른 잠긴 도면층 언더레이 — 상자 없이 잠금 알림, 재지정·gen 그대로', async () => {
    const t = await setupPdf();
    lock(t.st, true);
    const gen = t.st.gen;
    const r = await tryLayers(t, t.u, 'pre');
    expect({ ...r, layerOff: offOf(t.st, t.u), gen: t.st.gen }).toEqual({ dialog: false, line: true, layerOff: undefined, gen });
  });

  it('ㄴ 「PDF 언더레이 선택:」 물음으로 고른 잠긴 도면층 언더레이 — 상자 없이 잠금 알림 뒤 다시 물음, 재지정 그대로', async () => {
    const t = await setupPdf();
    lock(t.st, true);
    const r = await tryLayers(t, t.u, 'pick');
    expect({ ...r, layerOff: offOf(t.st, t.u) }).toEqual({ dialog: false, line: true, layerOff: undefined });
  });

  it('ㄷ 대조: 잠기지 않은 도면층이면 상자가 뜨고 A를 끔(잠금 알림 0)', async () => {
    const t = await setupPdf();
    const r = await tryLayers(t, t.u, 'pre');
    expect({ ...r, layerOff: offOf(t.st, t.u) }).toEqual({ dialog: true, line: false, layerOff: ['L1'] });
  });

  it('ㄹ 대조: 잠갔다 풀면 다시 고칠 수 있음(물음 길)', async () => {
    const t = await setupPdf();
    lock(t.st, true);
    lock(t.st, false);
    const r = await tryLayers(t, t.u, 'pick');
    expect({ ...r, layerOff: offOf(t.st, t.u) }).toEqual({ dialog: true, line: false, layerOff: ['L1'] });
  });
});

// ---------------------------------------------------------------------------
// ② `layerOff`는 DXF·DWG에 쓰지 않음(결정 — 가드)
// ---------------------------------------------------------------------------

/** 모형 공간에 PDF 정의·언더레이 하나(도면층 A를 끈 재지정) */
function underlayDoc(): { doc: CadDocument; u: UnderlayEntity } {
  const doc = createNewDocument('metric');
  const def = { type: 'PDFDEFINITION', handle: 'D703', fileName: 'sheet703.pdf', name: '1' } as UnderlayDefObject;
  doc.objects.set(def.handle, def);
  const u = {
    ...entityDefaults(),
    handle: 'E703',
    layer: '0',
    type: 'PDFUNDERLAY',
    definition: def.handle,
    insert: { x: 5, y: 6, z: 0 },
    scale: { x: 2, y: 2, z: 1 },
    rotation: 0,
    flags: 2,
    contrast: 60,
    fade: 10,
    clipBoundary: [],
    layerOff: ['L1'],
  } as UnderlayEntity;
  doc.blocks.get(MS)!.entities.push(u);
  return { doc, u };
}

/** DXF 글의 ENTITIES 안 PDFUNDERLAY 한 개의 「코드=값」 차례 */
function dxfUnderlay(text: string): string[] {
  const ls = text.split('\n').map((l) => l.trim());
  const from = ls.indexOf('ENTITIES');
  const at = ls.findIndex((l, i) => i > from && l === 'PDFUNDERLAY' && ls[i - 1] === '0');
  const out: string[] = [];
  for (let j = at + 1; at > 0 && j + 1 < ls.length && ls[j] !== '0'; j += 2) out.push(`${ls[j]}=${ls[j + 1]}`);
  return out;
}

const dxfText = (doc: CadDocument): string => {
  const data = writeDxf(doc).data;
  return typeof data === 'string' ? data : new TextDecoder().decode(data);
};
const underlays = (doc: CadDocument): UnderlayEntity[] => doc.blocks.get(MS)!.entities.filter((e): e is UnderlayEntity => e.type === 'PDFUNDERLAY');
/** 다시 읽은 언더레이의 비교 칸(핸들·정의 연결은 쓰기가 정함) */
const view = (e: UnderlayEntity | undefined) =>
  e && { insert: e.insert, scale: e.scale, flags: e.flags, contrast: e.contrast, fade: e.fade, clip: e.clipBoundary.length, layerOff: e.layerOff };

describe('703차 ②: PDF 도면층 재지정(`layerOff`)은 DXF·DWG에 짓지 않음 — UNDERLAY 그룹 코드 표에 자리가 없음(결정)', () => {
  it('DXF: 재지정이 있든 없든 언더레이 태그가 같고(도면층 식별자 0), 다시 읽으면 재지정 없음', () => {
    const { doc, u } = underlayDoc();
    const withOff = dxfText(doc);
    delete u.layerOff;
    const without = dxfText(doc);
    const tags = dxfUnderlay(withOff);
    const back = underlays(readDxf(new TextEncoder().encode(withOff)));
    expect({
      n: tags.length > 0,
      same: tags.join('|') === dxfUnderlay(without).join('|'),
      l1: tags.some((x) => x.endsWith('=L1')),
      back: back.map(view),
    }).toEqual({ n: true, same: true, l1: false, back: [{ insert: { x: 5, y: 6, z: 0 }, scale: { x: 2, y: 2, z: 1 }, flags: 2, contrast: 60, fade: 10, clip: 0, layerOff: undefined }] });
  });

  // 726차: PDF 밑그림은 R2010부터 — R2004 DWG에는 DXF처럼 쓰지 않으므로 R2010 DWG로 본다
  it('DWG(2010): 재지정이 있든 없든 다시 읽은 언더레이가 같고 재지정 없음', () => {
    const { doc, u } = underlayDoc();
    const withOff = underlays(readDwg(writeDwg(doc, { version: 'AC1024' }).data)).map(view);
    delete u.layerOff;
    const without = underlays(readDwg(writeDwg(doc, { version: 'AC1024' }).data)).map(view);
    expect({ withOff, same: JSON.stringify(withOff) === JSON.stringify(without) }).toEqual({
      withOff: [{ insert: { x: 5, y: 6, z: 0 }, scale: { x: 2, y: 2, z: 1 }, flags: 2, contrast: 60, fade: 10, clip: 0, layerOff: undefined }],
      same: true,
    });
  });
});

// ---------------------------------------------------------------------------
// ③ 블록 팔레트 최근 항목(풀림 — 같음, 가드)
// ---------------------------------------------------------------------------

/** 블록 B(선 하나)가 든 도면(366차 꼴) */
function addBlockB(doc: CadDocument): void {
  const line = { type: 'LINE', handle: 'B1', owner: 'B0', layer: '0', start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } } as unknown as Entity;
  doc.blocks.set('B', { name: 'B', handle: 'B2', recordHandle: 'B0', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities: [line], endHandle: 'B3' } as never);
  doc.blockRecords.set('B', { name: 'B', handle: 'B0', flags: 0, insertUnits: 0, explodable: true, scalable: true } as never);
}

/** 도면 A(블록 B 있음)·도면 B(블록 없음)와 연 블록 팔레트 */
async function setupPalette(): Promise<{ h: RealApp; a: DocState; b: DocState }> {
  // 미리보기(캔버스 그리기)는 셈 밖
  vi.stubGlobal('requestAnimationFrame', () => 0);
  const h = makeApp(addBlockB);
  registerDesignCenterCommands(h.app);
  registerBlkPaletteCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  (h.view as unknown as { el: HTMLElement }).el = document.createElement('div');
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  const b = new DocState(2, createNewDocument('metric'), 'b703.dwg', 0, 0);
  h.app.edits.attach(b);
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  await h.app.run('BLOCKSPALETTE');
  await settle();
  return { h, a: h.st, b };
}

/** 팔레트 탭을 고르고 그 이름의 항목을 눌러 삽입점 (0,0)에 넣음 */
async function insertFromPalette(h: RealApp, tab: string, name: string): Promise<void> {
  Array.from(document.querySelectorAll<HTMLButtonElement>('button[role="tab"]'))
    .find((x) => x.textContent === tab)!
    .click();
  await settle();
  const item = Array.from(document.querySelectorAll<HTMLElement>('.bp-item')).find((x) => x.textContent === name);
  expect(item, `${tab} 탭의 ${name} 항목`).toBeTruthy();
  item!.click();
  await until(() => h.app.pendingInput?.kind === 'point', 'ADCADD 삽입점 물음');
  h.app.submitInput('0,0');
  await until(() => !h.app.busyCommand, 'ADCADD 끝남');
  await settle();
}

const insertsOf = (st: DocState, name: string): number =>
  (st.doc.blocks.get(st.space)?.entities ?? []).filter((e) => e.type === 'INSERT' && (e as { block?: string }).block === name).length;

describe('703차 ③: 블록 팔레트 최근 항목은 원본 도면을 쥐고 넣을 때 원본 정의를 들여옴(AutoCAD Recent — 여러 도면의 블록)', () => {
  it('도면 A에서 넣은 블록 B를 도면 B의 최근 탭에서 넣음 → 도면 B에 정의가 생기고 참조 하나, A는 그대로', async () => {
    const { h, a, b } = await setupPalette();
    await insertFromPalette(h, '현재 도면', 'B');
    const inA = insertsOf(a, 'B');
    h.app.activate(b);
    await settle();
    expect({ active: h.app.active === b, defBefore: b.doc.blocks.has('B') }, '시험 전제(도면 B에 블록 B 없음)').toEqual({ active: true, defBefore: false });
    await insertFromPalette(h, '최근 사용', 'B');
    expect({ inA, afterA: insertsOf(a, 'B'), def: b.doc.blocks.has('B'), inB: insertsOf(b, 'B') }).toEqual({ inA: 1, afterA: 1, def: true, inB: 1 });
    await h.app.run('BLOCKSPALETTECLOSE');
  });
});
