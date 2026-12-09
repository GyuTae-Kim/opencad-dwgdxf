// @vitest-environment jsdom
/**
 * 589차: 여러 줄 문자(MTEXT) 한 줄 안의 서식 조각(\H 높이·\C 색·\W 폭 비율·\Q 기울기·\A 세로 정렬·\f 글꼴)을 분해하면
 * 줄마다 TEXT 하나(기본 서식)로 뭉쳐 그림과 다르던 꼴.
 * - 그리기(text/layout.ts `layoutMText`): `glyphItem`이 조각마다 높이 h × st.height·폭 × st.widthFactor로, `emitItem`이 기울기
 *   (st.oblique + 스타일)·글리프 색 st.color로, \A는 줄 높이 안 기준선으로 짓는다. 글리프 색은 build.ts `emitText` → `styleWithColor`
 *   (BYBLOCK(0)이면 그 객체 색).
 * - 분해(explode.ts `mtextToTexts`, 588차)는 배치 엔진의 줄(`textLines`)마다 TEXT 하나 — 높이·폭 비율·기울기는 스타일 값, 색은 MTEXT 색.
 * - 세는 길: 588차 시험(mtextexplode588) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를 등록하고
 *   MTEXT를 미리 고른 뒤(PICKFIRST) 분해한다. 그림은 분해 전·뒤 문서를 실제로 지은 장면(buildSpace, 단선 엔진)의 글리프 인스턴스
 *   (글자·변환 a b c d e f·색 — 인스턴스 스타일 번호의 색 종류·값) 전체 — 장면에 그 객체만 있으므로 장면 글리프 = 그 객체 그림.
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

type Glyph = { ch: string; m: number[]; col: string };

/** 지금 문서의 장면 글리프 전체(글자, 변환 a b c d e f — e·f는 hi + lo, 색 종류:값) — 자리 차례(위 줄부터, 왼쪽부터) */
function glyphs(h: RealApp): Glyph[] {
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  const g = scene.list.glyphs;
  const f = new Float32Array(g.instances);
  const out: Glyph[] = [];
  for (const r of g.runs)
    for (let i = r.start; i < r.start + r.count; i++) {
      const o = i * GLYPH_STRIDE;
      const spec = scene.styles.specs[f[o + 9]!]!;
      out.push({
        ch: g.glyphs[r.glyph]!.ch ?? `#${r.glyph}`,
        m: [f[o]!, f[o + 1]!, f[o + 2]!, f[o + 3]!, f[o + 4]! + f[o + 5]!, f[o + 6]! + f[o + 7]!],
        col: `${spec.colorKind}:${spec.color}`,
      });
    }
  return out.sort((a, b) => b.m[5]! - a.m[5]! || a.m[4]! - b.m[4]!);
}

/** 분해 뒤 글리프가 분해 전 그림과 같은지 — 글자·변환(1e-4 안)·색 */
function same(got: Glyph[], want: Glyph[]): void {
  expect(got.map((x) => x.ch)).toEqual(want.map((x) => x.ch));
  got.forEach((x, i) => x.m.forEach((v, k) => expect(v, `${i}:${x.ch} m${k}`).toBeCloseTo(want[i]!.m[k]!, 4)));
  expect(got.map((x) => `${x.ch} ${x.col}`)).toEqual(want.map((x) => `${x.ch} ${x.col}`));
}

const texts = (es: Entity[]) => es.filter((x) => x.type === 'TEXT') as TextEntity[];

describe('589차: MTEXT 한 줄 안 서식 조각 분해 — 조각마다 그 서식의 TEXT', () => {
  it('대조 — 서식 없는 줄(588차 그대로): 줄마다 TEXT 하나, 그림과 같음', async () => {
    const h = setup(mt('R1', 'AB CD\\PEF'));
    const want = glyphs(h);
    expect(want).toHaveLength(6);
    const es = await explode(h, 'R1');
    expect(texts(es).map((t) => t.text)).toEqual(['AB CD', 'EF']);
    same(glyphs(h), want);
  });

  it('높이 조각(\\H2x;): 조각 높이가 그림처럼 두 배', async () => {
    const h = setup(mt('R2', 'A{\\H2x;BC}D'));
    const want = glyphs(h);
    expect(want).toHaveLength(4);
    const es = await explode(h, 'R2');
    same(glyphs(h), want);
    expect(texts(es).map((t) => [t.text, t.height])).toEqual([
      ['A', 2.5],
      ['BC', 5],
      ['D', 2.5],
    ]);
  });

  it('색 조각(\\C1;·\\C0;) — MTEXT 색 5: 빨강 조각은 빨강, BYBLOCK 조각은 그리기처럼 MTEXT 색', async () => {
    const h = setup(mt('R3', 'A{\\C1;B}{\\C0;C}D', { color: { aci: 5 } }));
    const want = glyphs(h);
    expect(want).toHaveLength(4);
    const [a, b, c, d] = want.map((x) => x.col);
    expect(b, '빨강 조각').not.toBe(a);
    expect([c, d], 'BYBLOCK 조각·서식 없는 조각은 MTEXT 색').toEqual([a, a]);
    await explode(h, 'R3');
    same(glyphs(h), want);
  });

  it('한 줄 통째 색(\\C3; — 조각 하나인 줄): 줄 하나 TEXT가 그 색', async () => {
    const h = setup(mt('R4', '\\C3;AB\\PCD'));
    const want = glyphs(h);
    expect(want).toHaveLength(4);
    const es = await explode(h, 'R4');
    expect(texts(es).map((t) => t.text)).toEqual(['AB', 'CD']);
    same(glyphs(h), want);
  });

  it('폭 비율·기울기 조각(\\W0.5;\\Q15;): 조각 글리프가 그림처럼 좁고 기욺', async () => {
    const h = setup(mt('R5', 'A{\\W0.5;\\Q15;BC}D'));
    const want = glyphs(h);
    expect(want).toHaveLength(4);
    await explode(h, 'R5');
    same(glyphs(h), want);
  });

  it('세로 정렬(\\A1;) 줄 안 작은 조각(\\H0.5x;): 조각 기준선이 그림처럼 줄 가운데', async () => {
    const h = setup(mt('R6', '\\A1;A{\\H0.5x;B}C'));
    const want = glyphs(h);
    expect(want).toHaveLength(3);
    await explode(h, 'R6');
    same(glyphs(h), want);
  });

  it('글꼴·굵게 조각(\\fArial|b1;) — 단선 엔진 그림은 기본 글꼴과 같음(셈): 분해 뒤도 같음', async () => {
    const h = setup(mt('R7', 'A{\\fArial|b1;BC}D'));
    const want = glyphs(h);
    expect(want).toHaveLength(4);
    await explode(h, 'R7');
    same(glyphs(h), want);
  });

  it('문단 가운데 정렬(\\pxqc;, 폭 20) 줄 안 높이 조각: 조각 자리가 그림과 같음', async () => {
    const h = setup(mt('R8', '\\pxqc;A{\\H2x;B}C\\PABCDEF', { width: 20 }));
    const want = glyphs(h);
    expect(want).toHaveLength(9);
    await explode(h, 'R8');
    same(glyphs(h), want);
  });
});
