// @vitest-environment jsdom
/**
 * 549차: 높이가 0·음수인 TEXT·MTEXT(규격 밖 — 548차 판단: TEXT·MTEXT 높이 물음은 양수만 받고 SCALE 배율도 양수만, MIRROR는 높이 부호를
 * 바꾸지 않아 어떤 명령도 만들지 않는 값)는 그리기가 스타일 고정 높이 → 마지막 높이(STYLE 42) → 2.5 차례의 대신 높이로 그린다(548차
 * `drawnTextHeight`). 제자리 글 편집(TEXTEDIT·두 번 누르기)의 처음 높이는 그 대신 높이가 아니라 2.5로 열려(editor.ts 생성자)
 * 편집 상자 글자가 그린 글과 크기가 달랐고, MTEXT는 고친 뒤 높이 2.5가 저장되어 그린 글이 줄었다.
 * - 진짜 App(가짜 보기의 축척을 2로 — 편집 상자 글자 크기 = 높이 × 2 / 0.7 px, 12~72 px)에서 마지막 높이 7인 도면으로 센다.
 * - (나) 548차가 그대로 둔 사본 셋(textFrame·xformText·textfit)이 drawnTextHeight와 같은 값인지 셈(모으지 않음).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, MTextEntity, TextEntity } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerEditCommands } from '../../src/app/editcmds';
import { registerTextCommands } from '../../src/app/textedit/commands';
import { activeEditor } from '../../src/app/textedit/editor';
import { drawnTextHeight } from '../../src/text/layout';
import { textFrame } from '../../src/edit/geom/textjust';
import { xformText } from '../../src/edit/geom/xtext';
import { affScale } from '../../src/edit/geom/math';
import { fitBaseline } from '../../src/edit/express/textfit';
import { text as mkText } from '../edit/make';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  document.body.replaceChildren();
});

/** 진짜 App — 문자 스타일 고정 높이 0 · 마지막 높이 last, 보기 축척 2 */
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

function add(h: ReturnType<typeof setup>, e: Entity): Entity {
  e.handle = h.st.session.newHandle();
  h.st.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: h.st.space, entity: e }] });
  return h.doc.entityIndex.get(e.handle)!;
}

const mtext = (t: string, height: number): MTextEntity => ({ ...entityDefaults(), type: 'MTEXT', handle: '', insert: { x: 0, y: 0, z: 0 }, height, width: 50, attachment: 1, drawingDirection: 1, text: t, style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 });
const text = (t: string, height: number): TextEntity => ({ ...entityDefaults(), type: 'TEXT', handle: '', insert: { x: 0, y: 0, z: 0 }, height, text: t, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 });

/** 열린 편집기의 첫 글자 마디를 바꾸고 입력 이벤트(annotedit/app.test.ts와 같은 꼴) */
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

/** 열린 편집기의 처음 높이·편집 상자 글자 크기·(MTEXT면) 높이 칸 */
function opened(): { height: number; fontSize: string; field: string | null } {
  const ed = activeEditor();
  expect(ed).toBeTruthy();
  const box = document.querySelector('.te-box') as HTMLElement;
  const hi = document.querySelector('.te-bar [aria-label="문자 높이"]') as HTMLInputElement | null;
  return { height: ed!.result().height, fontSize: box.style.fontSize, field: hi ? hi.value : null };
}

describe('549차: 높이 0·음수 문자를 제자리에서 고칠 때 편집기 처음 높이는 그린 높이(스타일 높이 → 마지막 높이 → 2.5)', () => {
  it('대조 — 높이 5 MTEXT는 높이 5로 열린다(글자 크기 5 × 2 / 0.7 px)', async () => {
    const h = setup(7);
    const e = add(h, mtext('abc', 5));
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: 5, fontSize: '14.29px', field: '5' });
  });

  it.each<[string, number]>([
    ['MTEXT 높이 음수', -5],
    ['MTEXT 높이 0', 0],
  ])('%s(마지막 높이 7) — 편집기가 그린 높이 7로 열린다', async (_, height) => {
    const h = setup(7);
    const e = add(h, mtext('abc', height));
    expect(drawnTextHeight(height, h.doc.textStyles.get(tableKey('Standard')))).toBe(7);
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: 7, fontSize: '20.00px', field: '7' });
  });

  it.each<[string, number]>([
    ['MTEXT 높이 음수', -5],
    ['MTEXT 높이 0', 0],
  ])('%s(마지막 높이 7) — 글만 고친 뒤에도 그린 높이 7(높이 2.5가 저장되어 줄지 않음)', async (_, height) => {
    const h = setup(7);
    const e = add(h, mtext('abc', height));
    const style = h.doc.textStyles.get(tableKey('Standard'));
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    typeInto('바뀜');
    key('Enter', { ctrlKey: true });
    await settle();
    const after = h.doc.entityIndex.get(e.handle) as MTextEntity;
    expect(after.text).toBe('바뀜');
    expect(drawnTextHeight(after.height, style)).toBe(7);
  });

  it.each<[string, number]>([
    ['TEXT 높이 음수', -5],
    ['TEXT 높이 0', 0],
  ])('%s(마지막 높이 7) — 편집기가 그린 높이 7로 열린다', async (_, height) => {
    const h = setup(7);
    const e = add(h, text('abc', height));
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: 7, fontSize: '20.00px', field: null });
  });

  it.each<[string, number]>([
    ['TEXT 높이 음수', -5],
    ['TEXT 높이 0', 0],
  ])('대조 — %s를 고친 뒤 높이는 그대로(TEXT는 글만 바꿈)', async (_, height) => {
    const h = setup(7);
    const e = add(h, text('abc', height));
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    typeInto('xyz');
    key('Enter');
    await settle();
    const after = h.doc.entityIndex.get(e.handle) as TextEntity;
    expect(after.text).toBe('xyz');
    expect(after.height).toBe(height);
  });

  it('대조 — 스타일 높이·마지막 높이가 모두 0이면 2.5(옛 값 그대로)', async () => {
    const h = setup(0);
    const e = add(h, mtext('abc', -5));
    void h.app.run('TEXTEDIT', e.handle);
    await settle();
    expect(opened()).toEqual({ height: 2.5, fontSize: '12.00px', field: '2.5' });
  });
});

/** 스타일 고정 높이 sh · 마지막 높이 last인 새 도면 */
function docWith(sh: number, last: number): CadDocument {
  const d = createNewDocument('metric');
  for (const s of d.textStyles.values()) {
    s.height = sh;
    s.lastHeight = last;
  }
  return d;
}

describe('549차 (나): 548차가 둔 사본 셋은 drawnTextHeight와 같은 값(셈만)', () => {
  it.each<[number, number, number]>([
    [0, 7, -5],
    [0, 7, 0],
    [3, 7, -5],
    [0, 0, 0],
    [0, 0, -5],
  ])('스타일 높이 %d · 마지막 높이 %d · 글 높이 %d', (sh, last, height) => {
    const doc = docWith(sh, last);
    const want = drawnTextHeight(height, doc.textStyles.get(tableKey('Standard')));
    const bad = mkText(0, 0, 'ABCD', height) as TextEntity;
    const ok = mkText(0, 0, 'ABCD', want) as TextEntity;
    expect(textFrame(bad, doc).h).toBe(want);
    expect(textFrame(xformText(bad, affScale(1), {}, doc), doc).h).toBe(want);
    const m = { unitWidth: 0.6, descent: 0.2 };
    expect(fitBaseline(bad, doc, m).length).toBeCloseTo(fitBaseline(ok, doc, m).length, 9);
  });
});
