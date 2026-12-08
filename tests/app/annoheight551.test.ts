// @vitest-environment jsdom
/**
 * 551차: 치수 문자·다중 지시선(MLEADER) 문자를 제자리에서 고칠 때(TEXTEDIT·두 번 누르기) 높이 0·음수(치수 DIMTXT, MLEADER 문자 높이)가
 * 549차가 고친 편집기 생성자(`drawnTextHeight`)를 거쳐 그린 글과 같은 높이로 열리는지, 고친 뒤 그린 높이가 그대로인지 센다.
 * - 그린 높이: 그리기(`buildSpace`)가 layoutMText에 넘긴 높이·스타일을 `drawnTextHeight`로 셈(그리기 쪽 대신 높이).
 * - MLEADER 그리기는 문자 스타일을 핸들(문자 → 객체 차례)로만 찾고 없으면 스타일 없이(대신 높이 2.5) 그린다(build.ts).
 * - 진짜 App(가짜 보기의 축척 2 — 편집 상자 글자 크기 = 높이 × 2 / 0.7 px, 12~72 px), 문자 스타일 고정 높이 0 · 마지막 높이 7.
 * - (나) 인치 도면(새 도면 마지막 높이 0.2)에서 높이 0 TEXT를 여는 경우(셈만).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DimensionEntity, Entity, MLeaderEntity, TextEntity } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerEditCommands } from '../../src/app/editcmds';
import { registerTextCommands } from '../../src/app/textedit/commands';
import { activeEditor } from '../../src/app/textedit/editor';
import { dimVars } from '../../src/edit/dim/vars';
import { buildSpace } from '../../src/render/build';
import { TextEngine, drawnTextHeight } from '../../src/text/layout';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  document.body.replaceChildren();
});

/** 진짜 App — 문자 스타일 고정 높이 0 · 마지막 높이 last, 보기 축척 2(editheight549와 같은 틀) */
function setup(last: number) {
  const h = makeApp();
  registerEditCommands(h.app);
  registerTextCommands(h.app);
  // 시험의 가짜 글꼴로는 배치하지 못한다: 문자 범위만 대략(annotedit/app.test.ts와 같은 꼴)
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  (h.app.view as unknown as { camera: () => object }).camera = () => ({ cx: 0, cy: 0, scale: 2 });
  for (const s of h.doc.textStyles.values()) {
    s.height = 0;
    s.lastHeight = last;
  }
  return h;
}
type H = ReturnType<typeof setup>;

function add(h: H, e: Entity): Entity {
  e.handle = h.st.session.newHandle();
  h.st.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: h.st.space, entity: e }] });
  return h.doc.entityIndex.get(e.handle)!;
}

/** 그리기가 여러 줄 문자에 쓴 높이(그리기 쪽 대신 높이) — layoutMText 인자를 drawnTextHeight로 */
function drawn(h: H): number[] {
  const eng = new TextEngine(null);
  const orig = eng.layoutMText.bind(eng);
  const seen: number[] = [];
  eng.layoutMText = ((p: Parameters<TextEngine['layoutMText']>[0]) => {
    seen.push(drawnTextHeight(p.height, p.style));
    return orig(p);
  }) as TextEngine['layoutMText'];
  buildSpace(h.doc, h.st.space, { text: eng });
  return seen;
}

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 블록 없는 회전 치수(clone-except98 꼴) — 재정의 140 = DIMTXT */
const dim = (dimtxt: number): DimensionEntity =>
  ({
    ...entityDefaults(),
    type: 'DIMENSION',
    handle: '',
    block: '',
    dimStyle: 'Standard',
    dimType: 0,
    defPoint: P(0, 10),
    textMid: P(5, 12),
    defPoint2: P(0, 0),
    defPoint3: P(10, 0),
    defPoint4: P(0, 0),
    defPoint5: P(0, 0),
    text: '',
    measurement: 10,
    rotation: 0,
    obliqueAngle: 0,
    textRotation: 0,
    horizontalDirection: 0,
    attachment: 5,
    leaderLength: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
    overrides: { 140: dimtxt },
  }) as DimensionEntity;

/** 여러 줄 문자 내용 다중 지시선(help444 꼴) — styleHandle이 없으면 문자·객체 모두 핸들 없음 */
const mleader = (height: number, styleHandle?: string): MLeaderEntity =>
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
    textStyleHandle: styleHandle,
    context: { leaders: [], contentBase: P(0, 0), basePoint: P(0, 0), text: { text: 'abc', location: P(0, 0), attachment: 1, width: 0, lineSpacingFactor: 1, lineSpacingStyle: 1, styleHandle }, textHeight: height, arrowSize: 1 },
  }) as unknown as MLeaderEntity;

const text = (t: string, height: number): TextEntity => ({ ...entityDefaults(), type: 'TEXT', handle: '', insert: { x: 0, y: 0, z: 0 }, height, text: t, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 });

/** 열린 편집기의 첫 글자 마디를 바꾸고 입력 이벤트(editheight549와 같은 꼴) */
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

/** 열린 편집기의 처음 높이·편집 상자 글자 크기 */
function opened(): { height: number; fontSize: string } {
  const ed = activeEditor();
  expect(ed).toBeTruthy();
  const box = document.querySelector('.te-box') as HTMLElement;
  return { height: ed!.result().height, fontSize: box.style.fontSize };
}

const px = (height: number) => `${Math.min(72, Math.max(12, (height * 2) / 0.7)).toFixed(2)}px`;

describe('551차: 치수 문자를 제자리에서 고칠 때 DIMTXT 0·음수는 그린 높이로 열리고, 고친 뒤 그린 높이 그대로', () => {
  it('대조 — DIMTXT 5는 높이 5로 열린다', async () => {
    const h = setup(7);
    const e = add(h, dim(5));
    expect(drawn(h)).toEqual([5]);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: 5, fontSize: px(5) });
  });

  it.each<[string, number]>([
    ['DIMTXT 음수', -2],
    ['DIMTXT 0', 0],
  ])('%s(마지막 높이 7) — 편집기 높이 = 그린 높이', async (_, dimtxt) => {
    const h = setup(7);
    const e = add(h, dim(dimtxt)) as DimensionEntity;
    expect(dimVars(h.doc, e).txt).toBe(dimtxt);
    const want = drawn(h);
    expect(want).toEqual([7]);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: want[0], fontSize: px(want[0]) });
  });

  it.each<[string, number]>([
    ['DIMTXT 음수', -2],
    ['DIMTXT 0', 0],
  ])('%s(마지막 높이 7) — 글을 고친 뒤에도 그린 높이 그대로', async (_, dimtxt) => {
    const h = setup(7);
    const e = add(h, dim(dimtxt));
    const before = drawn(h);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    typeInto('바뀜');
    key('Enter', { ctrlKey: true });
    await settle();
    const after = h.doc.entityIndex.get(e.handle) as DimensionEntity;
    expect(after.text).toBe('바뀜');
    expect(drawn(h)).toEqual(before);
  });
});

describe('551차: 다중 지시선 문자를 제자리에서 고칠 때 문자 높이 0·음수는 그린 높이로 열리고, 고친 뒤 그린 높이 그대로', () => {
  const standard = (h: H) => h.doc.textStyles.get(tableKey('Standard'))!.handle;

  it('대조 — 문자 높이 5는 높이 5로 열린다', async () => {
    const h = setup(7);
    const e = add(h, mleader(5, standard(h)));
    expect(drawn(h)).toEqual([5]);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: 5, fontSize: px(5) });
  });

  it.each<[string, number, boolean]>([
    ['문자 높이 음수 · 스타일 핸들 있음', -2, true],
    ['문자 높이 0 · 스타일 핸들 있음', 0, true],
    ['문자 높이 음수 · 스타일 핸들 없음', -2, false],
    ['문자 높이 0 · 스타일 핸들 없음', 0, false],
  ])('%s(마지막 높이 7) — 편집기 높이 = 그린 높이', async (_, height, withStyle) => {
    const h = setup(7);
    const e = add(h, mleader(height, withStyle ? standard(h) : undefined));
    const want = drawn(h);
    expect(want).toEqual([withStyle ? 7 : 2.5]);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: want[0], fontSize: px(want[0]) });
  });

  it.each<[string, number, boolean]>([
    ['문자 높이 음수 · 스타일 핸들 있음', -2, true],
    ['문자 높이 0 · 스타일 핸들 있음', 0, true],
    ['문자 높이 음수 · 스타일 핸들 없음', -2, false],
    ['문자 높이 0 · 스타일 핸들 없음', 0, false],
  ])('%s(마지막 높이 7) — 글만 고친 뒤에도 그린 높이 그대로', async (_, height, withStyle) => {
    const h = setup(7);
    const e = add(h, mleader(height, withStyle ? standard(h) : undefined));
    const before = drawn(h);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    typeInto('바뀜');
    key('Enter', { ctrlKey: true });
    await settle();
    const after = h.doc.entityIndex.get(e.handle) as MLeaderEntity;
    expect(after.context.text!.text).toBe('바뀜');
    expect(drawn(h)).toEqual(before);
  });
});

describe('551차 (나): 인치 도면(새 도면 마지막 높이 0.2)의 높이 0 TEXT(셈만)', () => {
  it('편집기가 그린 높이 0.2로 열리고 편집 상자 글자는 아래 한도 12 px', async () => {
    const last = createNewDocument('imperial').textStyles.get(tableKey('Standard'))!.lastHeight;
    expect(last).toBe(0.2);
    const h = setup(last!);
    const e = add(h, text('abc', 0));
    expect(drawnTextHeight(0, h.doc.textStyles.get(tableKey('Standard')))).toBe(0.2);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: 0.2, fontSize: '12.00px' });
  });
});
