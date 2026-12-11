// @vitest-environment jsdom
/**
 * 702차: 열린 항목 셋을 AutoCAD 근거로 풂(리드가 고름 — 701차 보고 「다음 후보」).
 * ① HIDEXREFSCALES(640차 ②) — 도움말의 「Saved in」을 찾지 못함 → 결정(12-11 — 원칙: 저장 위치 근거가 없는 변수는 옮기지 않음 —
 *    이 브라우저 설정 그대로). 값의 뜻(1 = 외부 참조 축척 숨김)은 Autodesk 포럼 요지와 같음 → 가드.
 * ② 날짜 필드(639차 ②) — Autodesk FIELDEVAL 도움말 Note: 「The Date field is updated by UPDATEFIELD」 —
 *    FIELDEVAL 자동 갱신(열기·저장·플롯·재생성)은 날짜 및 시간 갈래의 Date 필드를 고치지 않는다. 시스템 변수 갈래(소문자 이름)는 그대로 고침.
 * ③ PDF 언더레이 도면층 켬끔(638·639차 ①) — Autodesk 「Underlay Layers Dialog Box」 Reference Name:
 *    「Select the reference whose layers you want to manage.」 + 언더레이 특성 「Layer Display Override」 → 참조(객체)마다.
 *    전에는 PDF 파일·쪽 열쇠 하나(모듈 Map·앱 전역 그림)라 도면 A에서 끈 도면층이 같은 PDF를 붙인 도면 B·같은 도면의 다른 참조에 번졌다.
 * 세는 길: 639차 fieldevaldocs639(필드)·449차 race449(PDF 해석기 가짜)·668차 annopastesame668(두 문서 — 문서마다 `edits.attach`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TextEntity, UnderlayEntity } from '../../src/core/model';
import { entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerFieldCommands, updateFieldsOn } from '../../src/app/fieldcmds';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { hideXrefScales, listedScales, setHideXrefScales } from '../../src/app/annoscale-core';
import { registerEditCmds2Image } from '../../src/app/editcmds2-image';
import { linkPdfFiles } from '../../src/app/refs';
import { bindCommitHooks } from '../../src/app/hooks';
import { encodeFieldXData } from '../../src/edit/field/store';
import { pdfUnderlayKey } from '../../src/render/build';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** PDF 해석기 가짜: 도면층 둘(모두 처음엔 켬), 그린 페이지는 끈 도면층 목록을 품은 가짜 그림 */
const ctl = vi.hoisted(() => ({
  layers: [
    { id: 'L1', name: 'A', visible: true },
    { id: 'L2', name: 'B', visible: true },
  ],
  rasters: 0,
}));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => ({ pdf: { numPages: 1 }, close: async () => {} }),
  pdfLayers: async () => ctl.layers,
  rasterPage: async (_pdf: unknown, _n: number, _max: number, hidden?: ReadonlySet<string>) => {
    ctl.rasters++;
    return { bitmap: { off: hidden ? [...hidden].sort().join(',') : '', close() {} }, width: 100, height: 50 };
  },
}));

afterEach(() => {
  document.body.replaceChildren();
  setHideXrefScales(true);
});

interface Two {
  h: RealApp;
  a: DocState;
  b: DocState;
  /** 그림 열쇠 → 그 그림이 끈 PDF 도면층(쉼표, 없으면 빈 글) — 화면에 올린 차례대로 덮음 */
  images: Map<string, string>;
}

function setup(): Two {
  const h = makeApp();
  registerCommands(h.app);
  // U(명령 취소)는 그리기 명령 모듈이 등록한다
  registerDrawCommands(h.app);
  registerFieldCommands(h.app);
  registerAnnoScaleCommands(h.app);
  registerEditCmds2Image(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // 문서마다 `App.addDocument`와 같은 잇기(668차 꼴 — 확정이 문서 gen을 움직임)
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  const b = new DocState(2, createNewDocument('metric'), 'b702.dwg', 0, 0);
  h.app.edits.attach(b);
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  // 가짜 화면에 그림 올리기 자리(PDF 페이지)와 엔진 그림 목록 자리
  const images = new Map<string, string>();
  Object.assign(h.app.view.renderer as object, {
    gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 },
    setImage: (key: string, bmp: { off: string }) => void images.set(key, bmp.off),
  });
  Object.assign(h.app.engine as object, { images: () => {} });
  return { h, a: h.st, b, images };
}

async function use(t: Two, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
}

async function send(h: RealApp, text: string): Promise<void> {
  h.app.submitInput(text);
  await settle();
}

/** 명령을 띄우고 글을 차례로 친 뒤 명령이 끝났는지 본다 */
async function feed(h: RealApp, cmd: string, steps: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    await send(h, s);
  }
  await settle();
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

/** 조건을 마감 시간(3초) 안에서 기다림 — 횟수가 아니라 시간과 조건(공용 13번 — vi.waitFor, 시험 파일은 시계를 읽지 않음) */
async function until(cond: () => boolean, what: string): Promise<void> {
  await vi.waitFor(() => expect(cond(), what).toBe(true), { timeout: 3000, interval: 5 });
}

// ---------------------------------------------------------------------------
// ② 날짜 필드
// ---------------------------------------------------------------------------

/** 필드가 든 TEXT(표시 값 text) — 그 도면의 활성 공간에 */
function addField(st: DocState, template: string, text: string): string {
  const e = {
    ...entityDefaults(),
    type: 'TEXT',
    handle: st.session.newHandle(),
    insert: { x: 0, y: 0, z: 0 },
    height: 2.5,
    text,
    rotation: 0,
    widthFactor: 1,
    oblique: 0,
    style: 'Standard',
    generation: 0,
    halign: 0,
    valign: 0,
    xdata: [encodeFieldXData(template, text)],
  } as TextEntity;
  st.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: st.space, entity: e }] });
  return e.handle;
}

const textOf = (st: DocState, handle: string): string => (st.doc.entityIndex.get(handle) as TextEntity).text;
/** 지금 날짜로 고친 연도(네 자리 — 시험은 시계·지역 API를 읽지 않고 꼴과 옛 값 1999가 아님만 봄) */
const NOW_YEAR = /^(?!1999)\d{4}$/;
const DATE_YYYY = '%<\\AcVar Date \\f "yyyy">%';

describe('702차 ②: 날짜 및 시간 Date 필드는 FIELDEVAL 자동 갱신이 고치지 않고 UPDATEFIELD만 고침', () => {
  it('ㄱ 재생성(REGEN, FIELDEVAL 31) — Date 필드는 지난 값 1999 그대로', async () => {
    const t = setup();
    await use(t, t.a);
    const f = addField(t.a, DATE_YYYY, '1999');
    await feed(t.h, 'REGEN', []);
    expect(textOf(t.a, f)).toBe('1999');
  });

  it('ㄴ 한 글에 Date와 도면 이름 필드 — 재생성은 도면 이름만 고치고 Date는 그대로', async () => {
    const t = setup();
    await use(t, t.a);
    const f = addField(t.a, `${DATE_YYYY}-%<\\AcVar Filename \\f "%fn6">%`, '1999-old.dwg');
    await feed(t.h, 'REGEN', []);
    expect(textOf(t.a, f)).toBe('1999-t.dwg');
  });

  it('ㄷ 저장·플롯 앞 자동 갱신(updateFieldsOn) — Date는 그대로', async () => {
    const t = setup();
    await use(t, t.a);
    const f = addField(t.a, `${DATE_YYYY} %<\\AcVar Filename \\f "%fn6">%`, '1999 old.dwg');
    updateFieldsOn(t.h.app, 'save', { fileName: 'new702.dwg' });
    const saved = textOf(t.a, f);
    updateFieldsOn(t.h.app, 'plot');
    expect({ saved, plotted: textOf(t.a, f) }).toEqual({ saved: '1999 new702.dwg', plotted: '1999 t.dwg' });
  });

  it('ㄹ 대조: UPDATEFIELD는 Date 필드를 지금 날짜로 고침', async () => {
    const t = setup();
    await use(t, t.a);
    const f = addField(t.a, DATE_YYYY, '1999');
    await feed(t.h, 'UPDATEFIELD', ['ALL', '']);
    expect(textOf(t.a, f)).toMatch(NOW_YEAR);
  });

  it('ㅁ 대조: 시스템 변수 갈래(소문자 이름 date)는 재생성이 고침(FIELDEVAL대로)', async () => {
    const t = setup();
    await use(t, t.a);
    const f = addField(t.a, '%<\\AcVar date \\f "yyyy">%', '1999');
    await feed(t.h, 'REGEN', []);
    expect(textOf(t.a, f)).toMatch(NOW_YEAR);
  });

  it('ㅂ 대조: FIELDEVAL 0이면 재생성은 아무 필드도 고치지 않음 · UPDATEFIELD 한 번은 명령 취소 한 단계', async () => {
    const t = setup();
    await use(t, t.a);
    const f = addField(t.a, `${DATE_YYYY}-%<\\AcVar Filename \\f "%fn6">%`, '1999-old.dwg');
    await feed(t.h, 'FIELDEVAL', ['0']);
    await feed(t.h, 'REGEN', []);
    const off = textOf(t.a, f);
    await feed(t.h, 'UPDATEFIELD', ['ALL', '']);
    const upd = textOf(t.a, f);
    await feed(t.h, 'U', []);
    const [year, rest] = upd.split('-');
    expect({ off, year: NOW_YEAR.test(year ?? ''), rest, undo: textOf(t.a, f) }).toEqual({ off: '1999-old.dwg', year: true, rest: 't.dwg', undo: '1999-old.dwg' });
  });
});

// ---------------------------------------------------------------------------
// ③ PDF 언더레이 도면층 켬끔
// ---------------------------------------------------------------------------

const pdfFile = (name: string): File => {
  const f = new File(['%PDF-1.4'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => new TextEncoder().encode('%PDF-1.4').buffer });
  return f;
};

/** 그 도면에 plan702.pdf 1쪽 정의(처음 한 번)와 언더레이 하나 — 언더레이 핸들 */
function addPdf(st: DocState): string {
  if (!st.doc.objects.has('F702')) st.doc.objects.set('F702', { type: 'PDFDEFINITION', handle: 'F702', fileName: 'C:\\plans\\plan702.pdf', name: '1' } as never);
  const u = {
    ...entityDefaults(),
    type: 'PDFUNDERLAY',
    handle: st.session.newHandle(),
    definition: 'F702',
    insert: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    flags: 0,
    contrast: 50,
    fade: 0,
    clipBoundary: [],
  } as UnderlayEntity;
  st.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: st.space, entity: u }] });
  return u.handle;
}

/** 두 도면에 같은 PDF — A에 참조 둘(a1·a2), B에 하나(b1). PDF를 이어 처음 그림을 올림 */
async function setupPdf(): Promise<Two & { a1: string; a2: string; b1: string }> {
  const t = setup();
  const a1 = addPdf(t.a);
  const a2 = addPdf(t.a);
  const b1 = addPdf(t.b);
  await linkPdfFiles(t.h.app, [pdfFile('plan702.pdf')]);
  await settle();
  expect(t.images.get('pdf:plan702.pdf#1'), '처음 그림(시험 전제 — 도면층 모두 켬)').toBe('');
  return { ...t, a1, a2, b1 };
}

/** 그 참조를 고른 채 PDFLAYERS — 상자의 처음 체크 상태를 돌려주고, off가 있으면 그 이름을 끄고 확인(없으면 취소) */
async function pdfLayers(t: Two, st: DocState, handle: string, off?: string[]): Promise<Record<string, boolean>> {
  await use(t, st);
  st.selection.clear();
  st.selection.add(handle);
  void t.h.app.run('PDFLAYERS');
  await until(() => document.querySelectorAll('.dialog-back input[type="checkbox"]').length > 0, 'PDFLAYERS 상자');
  const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('.dialog-back input[type="checkbox"]'));
  const first = Object.fromEntries(boxes.map((c) => [c.getAttribute('aria-label') ?? '', c.checked]));
  if (off) for (const c of boxes) c.checked = !off.includes(c.getAttribute('aria-label') ?? '');
  const btn = Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog-back button')).find((b) => b.textContent === (off ? '확인' : '취소'));
  btn!.click();
  await until(() => !t.h.app.busyCommand, 'PDFLAYERS 끝남');
  await settle();
  document.body.replaceChildren();
  return first;
}

const keyOf = (st: DocState, handle: string): string => pdfUnderlayKey(st.doc, st.doc.entityIndex.get(handle) as UnderlayEntity);
/** 그 참조가 화면에 쓰는 그림이 끈 도면층(그림이 없으면 null) */
const shownOff = (t: Two, st: DocState, handle: string): string | null => t.images.get(keyOf(st, handle)) ?? null;

describe('702차 ③: PDF 언더레이 도면층 켬끔은 참조(객체)마다', () => {
  it('ㄱ 도면 A의 참조에서 A를 끔 → 도면 B 참조의 상자는 A·B 모두 켬, B 화면 그림도 모두 켬', async () => {
    const t = await setupPdf();
    await pdfLayers(t, t.a, t.a1, ['A']);
    const boxB = await pdfLayers(t, t.b, t.b1);
    expect({ boxB, shownB: shownOff(t, t.b, t.b1) }).toEqual({ boxB: { A: true, B: true }, shownB: '' });
  });

  it('ㄴ 같은 도면 A의 다른 참조(a2)도 번지지 않음 — 상자·화면 그림 모두 켬', async () => {
    const t = await setupPdf();
    await pdfLayers(t, t.a, t.a1, ['A']);
    const boxA2 = await pdfLayers(t, t.a, t.a2);
    expect({ boxA2, shownA2: shownOff(t, t.a, t.a2) }).toEqual({ boxA2: { A: true, B: true }, shownA2: '' });
  });

  it('ㄷ 끈 참조(a1) 자신은 그 그림 — 화면은 L1을 끈 그림, 다시 연 상자는 A 끔(대조 — 같은 참조 안 기억)', async () => {
    const t = await setupPdf();
    await pdfLayers(t, t.a, t.a1, ['A']);
    const shown = shownOff(t, t.a, t.a1);
    const box = await pdfLayers(t, t.a, t.a1);
    expect({ shown, box, line: t.h.out().some((l) => l.includes('PDF 도면층 2개 중 1개를 켜고 1개를 껐습니다.')) }).toEqual({ shown: 'L1', box: { A: false, B: true }, line: true });
  });

  it('ㄹ 명령 취소(U) 한 번이 도면층 끔을 되돌림 — 참조는 남고 상자·화면 그림 모두 켬', async () => {
    const t = await setupPdf();
    await pdfLayers(t, t.a, t.a1, ['A']);
    await feed(t.h, 'U', []);
    const there = t.a.doc.entityIndex.has(t.a1);
    const box = await pdfLayers(t, t.a, t.a1);
    expect({ there, box, shown: shownOff(t, t.a, t.a1) }).toEqual({ there: true, box: { A: true, B: true }, shown: '' });
  });

  it('ㅁ 대조: 상자를 취소하면 아무것도 바뀌지 않음(확정 0·그림 다시 그리기 0)', async () => {
    const t = await setupPdf();
    const before = { gen: t.a.gen, rasters: ctl.rasters };
    await pdfLayers(t, t.a, t.a1);
    expect({ gen: t.a.gen, rasters: ctl.rasters }).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// ① HIDEXREFSCALES
// ---------------------------------------------------------------------------

const SCALES = [{ name: '1:1' }, { name: '1:2_XREF' }] as never[];
const listed = (): string[] => listedScales(SCALES).map((s) => (s as { name: string }).name);

describe('702차 ①: HIDEXREFSCALES — 1이면 외부 참조 축척 숨김(포럼 요지와 같음), 저장 위치는 그대로(결정 12-11)', () => {
  it('처음 1(숨김) · 0으로 바꾸면 보임 · 다른 도면으로 가도 같은 값(이 브라우저 설정 — 옮기지 않음)', async () => {
    const t = setup();
    await use(t, t.a);
    void t.h.app.run('HIDEXREFSCALES');
    await settle();
    const prompt = t.h.cmd.prompt;
    await send(t.h, '');
    const first = { on: hideXrefScales(), listed: listed() };
    await feed(t.h, 'HIDEXREFSCALES', ['0']);
    const off = { on: hideXrefScales(), listed: listed() };
    await use(t, t.b);
    expect({ prompt: prompt.includes('<1>'), first, off, b: hideXrefScales() }).toEqual({
      prompt: true,
      first: { on: true, listed: ['1:1'] },
      off: { on: false, listed: ['1:1', '1:2_XREF'] },
      b: false,
    });
  });
});
