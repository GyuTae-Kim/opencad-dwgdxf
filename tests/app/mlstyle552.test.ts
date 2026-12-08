// @vitest-environment jsdom
/**
 * 552차: 문자 스타일 핸들은 있는데 그 핸들이 문자 스타일 표에 없는 다중 지시선(MLEADER)을 제자리에서 고칠 때(TEXTEDIT),
 * 편집기의 스타일·편집 상자 글꼴이 그리기가 쓴 스타일과 같은지, 글만 고친 뒤 그린 스타일이 그대로인지 센다.
 * - 그리기(build.ts mleader)는 문자 핸들 → 객체 핸들 차례로 표에서 찾고, 둘 다 없으면 스타일 없이 그린다.
 * - 그린 스타일: 그리기(`buildSpace`)가 layoutMText에 넘긴 스타일 이름(없으면 null).
 * - Standard 글꼴 arial.ttf, NOTE 글꼴 times.ttf · 폭 비율 0.8(두 스타일의 그린 글꼴·폭이 다름).
 * - 진짜 App(annoheight551과 같은 틀 — 가짜 보기·명령행·엔진·글꼴).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, MLeaderEntity, TextStyle } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { registerEditCommands } from '../../src/app/editcmds';
import { registerTextCommands } from '../../src/app/textedit/commands';
import { activeEditor } from '../../src/app/textedit/editor';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  document.body.replaceChildren();
});

/** 문자 스타일 표에 없는 핸들 둘 */
const LOST1 = 'FFFF1';
const LOST2 = 'FFFF2';

/** 진짜 App — Standard(arial.ttf)와 NOTE(times.ttf · 폭 0.8), 보기 축척 2 */
function setup() {
  const h = makeApp();
  registerEditCommands(h.app);
  registerTextCommands(h.app);
  // 시험의 가짜 글꼴로는 배치하지 못한다: 문자 범위만 대략(annoheight551과 같은 꼴)
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  (h.app.view as unknown as { camera: () => object }).camera = () => ({ cx: 0, cy: 0, scale: 2 });
  const std = h.doc.textStyles.get(tableKey('Standard'))!;
  std.font = 'arial.ttf';
  std.fontFamily = undefined;
  const note: TextStyle = { ...std, name: 'NOTE', handle: h.st.session.newHandle(), font: 'times.ttf', fontFamily: undefined, widthFactor: 0.8 };
  h.doc.textStyles.set(tableKey('NOTE'), note);
  return h;
}
type H = ReturnType<typeof setup>;

/** 'NOTE'는 NOTE 스타일의 핸들로, 그 밖은 그대로 */
const handleOf = (h: H, x: string | undefined) => (x === 'NOTE' ? h.doc.textStyles.get(tableKey('NOTE'))!.handle : x);

function add(h: H, e: Entity): Entity {
  e.handle = h.st.session.newHandle();
  h.st.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: h.st.space, entity: e }] });
  return h.doc.entityIndex.get(e.handle)!;
}

/** 그리기가 여러 줄 문자에 쓴 스타일 이름(없으면 null) — layoutMText 인자 */
function drawnStyles(h: H): (string | null)[] {
  const eng = new TextEngine(null);
  const orig = eng.layoutMText.bind(eng);
  const seen: (string | null)[] = [];
  eng.layoutMText = ((p: Parameters<TextEngine['layoutMText']>[0]) => {
    seen.push(p.style?.name ?? null);
    return orig(p);
  }) as TextEngine['layoutMText'];
  buildSpace(h.doc, h.st.space, { text: eng });
  return seen;
}

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 여러 줄 문자 내용 다중 지시선(annoheight551 꼴) — 문자 핸들·객체 핸들을 따로 */
const mleader = (textHandle: string | undefined, objHandle: string | undefined): MLeaderEntity =>
  ({
    ...entityDefaults(),
    type: 'MULTILEADER',
    handle: '',
    contentType: 2,
    landing: true,
    dogleg: false,
    doglegLength: 0,
    arrowSize: 1,
    leaderLineType: 1,
    leaderLineColor: { aci: 0 },
    textStyleHandle: objHandle,
    context: { leaders: [], contentBase: P(0, 0), basePoint: P(0, 0), text: { text: 'abc', location: P(0, 0), attachment: 1, width: 0, lineSpacingFactor: 1, lineSpacingStyle: 1, styleHandle: textHandle }, textHeight: 5, arrowSize: 1 },
  }) as unknown as MLeaderEntity;

/** 열린 편집기의 첫 글자 마디를 바꾸고 입력 이벤트(annoheight551과 같은 꼴) */
function typeInto(t: string): void {
  const box = document.querySelector('.te-box') as HTMLElement;
  const span = box.querySelector('.te-r');
  if (span) span.firstChild!.nodeValue = t;
  else box.firstElementChild!.replaceChildren(document.createTextNode(t));
  box.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

function key(k: string, opt: KeyboardEventInit = {}): void {
  (document.querySelector('.te-box') as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opt }));
}

/** 열린 편집기의 스타일 이름·편집 상자 글꼴 */
function opened(): { style: string; font: string } {
  const ed = activeEditor();
  expect(ed).toBeTruthy();
  const box = document.querySelector('.te-box') as HTMLElement;
  return { style: ed!.result().style, font: box.style.fontFamily };
}

const fam = (f: string) => `"${f}", var(--font)`;

describe('552차: 표에 없는 문자 스타일 핸들의 다중 지시선 — 편집기가 그린 스타일로 열림', () => {
  it.each<[string, string | undefined, string | undefined]>([
    ['대조 — 문자 핸들 NOTE', 'NOTE', undefined],
    ['문자 핸들 표에 없음 · 객체 핸들 NOTE', LOST1, 'NOTE'],
    ['문자 핸들 없음 · 객체 핸들 NOTE', undefined, 'NOTE'],
  ])('%s — 편집기 스타일·상자 글꼴 = 그린 스타일(NOTE · times)', async (_, th, oh) => {
    const h = setup();
    const e = add(h, mleader(handleOf(h, th), handleOf(h, oh)));
    expect(drawnStyles(h)).toEqual(['NOTE']);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ style: 'NOTE', font: fam('times') });
  });

  it.each<[string, string | undefined, string | undefined]>([
    ['문자·객체 핸들 모두 표에 없음', LOST1, LOST2],
    ['문자 핸들 없음 · 객체 핸들 표에 없음', undefined, LOST2],
  ])('%s(셈만) — 그리기는 스타일 없이, 편집기는 고를 스타일이 없어 Standard로 엶', async (_, th, oh) => {
    const h = setup();
    const e = add(h, mleader(th, oh));
    expect(drawnStyles(h)).toEqual([null]);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ style: 'Standard', font: fam('arial') });
  });
});

describe('552차: 표에 없는 문자 스타일 핸들의 다중 지시선 — 글만 고친 뒤 그린 스타일 그대로', () => {
  it.each<[string, string | undefined, string | undefined, string | null]>([
    ['대조 — 문자 핸들 NOTE', 'NOTE', undefined, 'NOTE'],
    ['문자 핸들 표에 없음 · 객체 핸들 NOTE', LOST1, 'NOTE', 'NOTE'],
    ['문자 핸들 없음 · 객체 핸들 NOTE', undefined, 'NOTE', 'NOTE'],
    ['문자·객체 핸들 모두 표에 없음', LOST1, LOST2, null],
    ['문자 핸들 없음 · 객체 핸들 표에 없음', undefined, LOST2, null],
  ])('%s — 고친 뒤 그린 스타일 = 고치기 전', async (_, th, oh, want) => {
    const h = setup();
    const e = add(h, mleader(handleOf(h, th), handleOf(h, oh)));
    expect(drawnStyles(h)).toEqual([want]);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    typeInto('바뀜');
    key('Enter', { ctrlKey: true });
    await settle();
    const after = h.doc.entityIndex.get(e.handle) as MLeaderEntity;
    expect(after.context.text!.text).toBe('바뀜');
    expect(drawnStyles(h)).toEqual([want]);
  });

  it('문자 핸들 표에 없음 · 객체 핸들 NOTE — 편집기에서 스타일을 Standard로 바꾸면 Standard로 저장', async () => {
    const h = setup();
    const e = add(h, mleader(LOST1, handleOf(h, 'NOTE')));
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    const sel = document.querySelector('select[aria-label="문자 스타일"]') as HTMLSelectElement;
    expect(sel).toBeTruthy();
    sel.value = 'Standard';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    typeInto('바뀜');
    key('Enter', { ctrlKey: true });
    await settle();
    expect(drawnStyles(h)).toEqual(['Standard']);
  });
});
