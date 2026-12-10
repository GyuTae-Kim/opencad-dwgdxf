// @vitest-environment jsdom
/**
 * 671차: 여러 줄 문자(MTEXT) 분해가 한 줄 문자(TEXT)로 담을 수 없는 꼴을 버리는 지금 동작을 굳힘(가드 — 앱 코드 0).
 * - 588~592차가 남긴 결정 거리 다섯: 배경 채움(`backgroundFlags` 1·2)·테두리(16)·양쪽 정렬(4) 빈칸 늘림·자간 `\T`·글꼴 조각 `\f`.
 * - 근거(AutoCAD EXPLODE 도움말): Multiline Text 「Explodes into text objects.」, 같은 쪽 2D Polyline 「Discards any associated
 *   width or tangent information.」(분해 결과 객체가 담지 못하는 특성은 그림이 바뀌어도 버림). 배경 마스크는 「A background mask can
 *   only be applied to multiline text objects」, 테두리는 MTEXT의 특성(「set Text Frame to Yes」). 분해가 WIPEOUT·선·새 문자 스타일을
 *   만든다는 문장은 없음 → 결정(12-10 — 그대로): 분해 결과는 줄·서식 조각마다 TEXT만, 못 담는 꼴은 버림.
 * - 세는 길: 591차 시험(mtextdeco591) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), EXPLODE를 등록하고 MTEXT를 미리 고른 뒤 분해.
 *   그림은 분해 전·뒤 문서를 실제로 지은 장면(buildSpace, 단선 엔진)의 글리프 인스턴스와 선분 수.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, MTextEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { GLYPH_STRIDE } from '../../src/render/displaylist';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

/** 모형 공간 MTEXT(부착 1·폭 0·Standard 스타일 — 덮어쓸 칸만 opt) */
function mt(handle: string, text: string, opt: Partial<MTextEntity> = {}): MTextEntity {
  return {
    ...entityDefaults(),
    type: 'MTEXT',
    handle,
    insert: { x: 3, y: 4, z: 0 },
    height: 2.5,
    width: 0,
    attachment: 1,
    drawingDirection: 1,
    text,
    style: 'Standard',
    rotation: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
    backgroundFlags: 0,
    backgroundScale: 1.5,
    ...opt,
  } as MTextEntity;
}

/** 진짜 App — 주어진 MTEXT 하나 */
function setup(e: MTextEntity): RealApp {
  const h = makeApp((doc) => {
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 그 MTEXT만 고르고 EXPLODE — 모형 공간에 새로 생긴 객체(명령마다 고름을 먼저 비움) */
async function explode(h: RealApp, handle: string): Promise<Entity[]> {
  const before = new Set(ms(h).map((e) => e.handle));
  const n = h.out().length;
  h.st.selection.clear();
  h.st.selection.add(handle);
  await h.app.run('EXPLODE');
  expect(h.out().slice(n).join('\n')).toMatch(/1개를 분해해 객체 [1-9]\d*개를 만들었습니다/);
  expect(h.doc.entityIndex.has(handle)).toBe(false);
  return ms(h).filter((e) => !before.has(e.handle));
}

type Glyph = { ch: string; x: number; y: number };

/** 지금 문서의 장면 글리프 전체(글자, 자리 x·y — hi + lo) — 자리 차례(위 줄부터, 왼쪽부터) */
function glyphs(h: RealApp): Glyph[] {
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  const g = scene.list.glyphs;
  const f = new Float32Array(g.instances);
  const out: Glyph[] = [];
  for (const r of g.runs)
    for (let i = r.start; i < r.start + r.count; i++) {
      const o = i * GLYPH_STRIDE;
      out.push({ ch: g.glyphs[r.glyph]!.ch ?? `#${r.glyph}`, x: f[o + 4]! + f[o + 5]!, y: f[o + 6]! + f[o + 7]! });
    }
  return out.sort((a, b) => b.y - a.y || a.x - b.x);
}

/** 지금 문서의 장면 선분 수 */
function segCount(h: RealApp): number {
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  return scene.list.chunks.reduce((n, c) => n + c.segCount, 0);
}

const texts = (es: Entity[]) => es.filter((x) => x.type === 'TEXT') as TextEntity[];

describe('671차: MTEXT 분해가 TEXT로 못 담는 꼴은 버림(AutoCAD EXPLODE 「Explodes into text objects」 — 결정 그대로)', () => {
  it('대조 — 서식·배경 없는 MTEXT: TEXT 하나', async () => {
    const h = setup(mt('M0', 'Plain'));
    const es = await explode(h, 'M0');
    expect(es.map((e) => e.type)).toEqual(['TEXT']);
    expect(texts(es).map((t) => t.text)).toEqual(['Plain']);
  });

  it('배경 채움(backgroundFlags 1·색 1): 분해 결과는 TEXT 하나뿐 — 배경 마스크는 버림(WIPEOUT·채움 0)', async () => {
    const h = setup(mt('M1', 'Mask', { backgroundFlags: 1, backgroundColor: { aci: 1 } as MTextEntity['backgroundColor'] }));
    const es = await explode(h, 'M1');
    expect(es.map((e) => e.type)).toEqual(['TEXT']);
    expect(texts(es).map((t) => t.text)).toEqual(['Mask']);
  });

  it('배경 채움 그리기 창 색(backgroundFlags 3): 분해 결과는 TEXT 하나뿐', async () => {
    const h = setup(mt('M2', 'Mask', { backgroundFlags: 3 }));
    const es = await explode(h, 'M2');
    expect(es.map((e) => e.type)).toEqual(['TEXT']);
  });

  it('배경 채움 + 테두리(backgroundFlags 17): 그림의 테두리 선은 분해 뒤 사라짐 — 분해 결과는 TEXT 하나뿐(선 0)', async () => {
    const h = setup(mt('M3', 'Frame', { backgroundFlags: 17, backgroundColor: { aci: 1 } as MTextEntity['backgroundColor'] }));
    expect(segCount(h)).toBeGreaterThanOrEqual(4);
    const es = await explode(h, 'M3');
    expect(es.map((e) => e.type)).toEqual(['TEXT']);
    expect(segCount(h)).toBe(0);
  });

  it('테두리만(backgroundFlags 16): 분해 결과는 TEXT 하나뿐(선 0)', async () => {
    const h = setup(mt('M7', 'Frame', { backgroundFlags: 16 }));
    const es = await explode(h, 'M7');
    expect(es.map((e) => e.type)).toEqual(['TEXT']);
  });

  it('양쪽 정렬(\\pxqj;): 줄마다 TEXT 하나(낱말마다 나누지 않음)·빈칸 하나 — 늘린 빈칸은 버려 첫 줄 끝 글자가 왼쪽으로', async () => {
    const h = setup(mt('M4', '\\pxqj;aa bb cc dd ee ff gg hh ii jj', { width: 30 }));
    const want = glyphs(h);
    const top = Math.max(...want.map((g) => g.y));
    const lastX = (gs: Glyph[]) => Math.max(...gs.filter((g) => Math.abs(g.y - top) < 1e-6).map((g) => g.x));
    const rows = new Set(want.map((g) => g.y.toFixed(4))).size;
    expect(rows).toBeGreaterThan(1);
    const ts = texts(await explode(h, 'M4'));
    expect(ts).toHaveLength(rows);
    expect(ts[0]!.text).toMatch(/^\S+( \S+)+$/);
    for (const t of ts) expect(t.text).not.toMatch(/ {2}/);
    const got = glyphs(h);
    expect(got.map((g) => g.ch)).toEqual(want.map((g) => g.ch));
    expect(lastX(got)).toBeLessThan(lastX(want) - 1e-3);
  });

  it('자간(\\T2;): 자간 조각은 TEXT 하나(글자마다 나누지 않음) — 조각 첫 자리·뒤 조각은 그대로, 조각 안 글자 사이는 버림', async () => {
    const h = setup(mt('M5', 'A{\\T2;BCD}E'));
    const want = glyphs(h);
    const ts = texts(await explode(h, 'M5'));
    expect(ts.map((t) => t.text)).toEqual(['A', 'BCD', 'E']);
    const got = glyphs(h);
    expect(got.map((g) => g.ch)).toEqual(['A', 'B', 'C', 'D', 'E']);
    const x = (gs: Glyph[], ch: string) => gs.find((g) => g.ch === ch)!.x;
    for (const ch of ['A', 'B', 'E']) expect(x(got, ch), ch).toBeCloseTo(x(want, ch), 4);
    for (const ch of ['C', 'D']) expect(x(got, ch), ch).toBeLessThan(x(want, ch) - 1e-3);
  });

  it('글꼴 조각(\\fArial|b1;): 조각마다 TEXT지만 문자 스타일은 MTEXT 스타일 그대로 — 새 문자 스타일 0', async () => {
    const h = setup(mt('M6', 'A{\\fArial|b1;BC}D'));
    const styles = [...h.doc.textStyles.keys()];
    const ts = texts(await explode(h, 'M6'));
    expect(ts.map((t) => t.text)).toEqual(['A', 'BC', 'D']);
    expect(new Set(ts.map((t) => t.style))).toEqual(new Set(['Standard']));
    expect([...h.doc.textStyles.keys()]).toEqual(styles);
  });
});
