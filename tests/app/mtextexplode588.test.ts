// @vitest-environment jsdom
/**
 * 588차: 여러 줄 문자(MTEXT)를 분해하면 줄 나눔·줄 자리·글자가 그림과 다르던 꼴.
 * - 그리기(build.ts `mtext` 1752~1770줄): 배치 엔진 `layoutMText`(text/layout.ts — 높이 `drawnTextHeight`, 서식 해석 `parseMText`,
 *   빈칸 또는 한글·한자 뒤에서 끊는 줄 나누기, 문단 정렬·들여쓰기·줄 간격)로 줄을 짓는다.
 * - 분해(explode.ts `mtextToTexts`)는 서식을 지운 글(`plainText` — `\~` 빈칸도 지움)을 빈칸에서만 나누고, 가로 자리는 부착점 열만,
 *   높이는 객체 높이 → 스타일 높이 → 2.5(마지막 높이 빠짐)로 따로 지었다.
 * - 세는 길: 587차 시험(mlineexplode587) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를 등록하고
 *   MTEXT를 미리 고른 뒤(PICKFIRST) 분해한다. 그림은 분해 전·뒤 문서를 실제로 지은 장면(buildSpace, 단선 엔진)의 글리프 인스턴스
 *   (글자·변환 a b c d e f) 전체 — 장면에 그 객체만 있으므로 장면 글리프 = 그 객체 그림.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, MTextEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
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

/** 진짜 App — 주어진 MTEXT 하나(prep으로 문서를 더 고침) */
function setup(e: MTextEntity, prep?: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    prep?.(doc);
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

type Glyph = { ch: string; m: number[] };

/** 지금 문서의 장면 글리프 전체(글자, 변환 a b c d e f — e·f는 hi + lo) — 자리 차례(위 줄부터, 왼쪽부터) */
function glyphs(h: RealApp): Glyph[] {
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  const g = scene.list.glyphs;
  const f = new Float32Array(g.instances);
  const out: Glyph[] = [];
  for (const r of g.runs)
    for (let i = r.start; i < r.start + r.count; i++) {
      const o = i * GLYPH_STRIDE;
      out.push({ ch: g.glyphs[r.glyph]!.ch ?? `#${r.glyph}`, m: [f[o]!, f[o + 1]!, f[o + 2]!, f[o + 3]!, f[o + 4]! + f[o + 5]!, f[o + 6]! + f[o + 7]!] });
    }
  return out.sort((a, b) => b.m[5]! - a.m[5]! || a.m[4]! - b.m[4]!);
}

/** 줄 수(글리프 기준선 f가 다른 수) */
const rows = (gs: Glyph[]) => new Set(gs.map((x) => x.m[5]!.toFixed(3))).size;

/** 분해 뒤 글리프가 분해 전 그림과 같은지 — 글자·변환(1e-4 안) */
function same(got: Glyph[], want: Glyph[]): void {
  expect(got.map((x) => x.ch)).toEqual(want.map((x) => x.ch));
  got.forEach((x, i) => x.m.forEach((v, k) => expect(v, `${i}:${x.ch} m${k}`).toBeCloseTo(want[i]!.m[k]!, 4)));
}

const texts = (es: Entity[]) => es.filter((x) => x.type === 'TEXT') as TextEntity[];

describe('588차: 여러 줄 문자(MTEXT) 분해 — 그리기와 같은 배치 엔진의 줄', () => {
  it('대조 — 서식 없는 두 문단(부착 1, 폭 0): 그림과 같음', async () => {
    const h = setup(mt('M1', 'AB\\PCD'));
    const want = glyphs(h);
    expect(want).toHaveLength(4);
    const es = await explode(h, 'M1');
    expect(texts(es).map((t) => t.text)).toEqual(['AB', 'CD']);
    same(glyphs(h), want);
  });

  it('대조 — 가운데 부착(5)·폭 0 세 문단: 그림과 같음', async () => {
    const h = setup(mt('M2', 'AB\\PCDEF\\PG', { attachment: 5 }));
    const want = glyphs(h);
    expect(rows(want)).toBe(3);
    await explode(h, 'M2');
    same(glyphs(h), want);
  });

  it('폭 있는 한글(빈칸 없음): 그리기처럼 글자 사이에서 줄을 나눔', async () => {
    const h = setup(mt('M3', '가나다라마바사아자차', { width: 10 }));
    const want = glyphs(h);
    expect(want).toHaveLength(10);
    expect(rows(want)).toBeGreaterThan(1);
    const es = await explode(h, 'M3');
    expect(texts(es).length).toBe(rows(want));
    same(glyphs(h), want);
  });

  it('문단 가운데 정렬(\\pxqc;) — 부착 1, 폭 20: 줄이 그림처럼 가운데', async () => {
    const h = setup(mt('M4', '\\pxqc;AB\\PABCDEF', { width: 20 }));
    const want = glyphs(h);
    expect(want).toHaveLength(8);
    await explode(h, 'M4');
    same(glyphs(h), want);
  });

  it('줄 바꿈 없는 빈칸(\\~): 분해한 글에도 빈칸이 남고 자리가 그림과 같음', async () => {
    const h = setup(mt('M5', 'A\\~B'));
    const want = glyphs(h);
    expect(want).toHaveLength(2);
    const es = await explode(h, 'M5');
    expect(texts(es).map((t) => t.text)).toEqual(['A B']);
    same(glyphs(h), want);
  });

  it('높이 0 MTEXT·스타일 고정 높이 0·마지막 높이 4: 그리기 대신 높이(548차 drawnTextHeight)로 분해', async () => {
    const h = setup(mt('M6', 'AB', { height: 0 }), (doc) => {
      const st = doc.textStyles.get(tableKey('Standard'));
      expect(st, 'Standard 문자 스타일').toBeTruthy();
      Object.assign(st!, { height: 0, lastHeight: 4 });
    });
    const want = glyphs(h);
    expect(want).toHaveLength(2);
    const es = await explode(h, 'M6');
    expect(texts(es).map((t) => t.height)).toEqual([4]);
    same(glyphs(h), want);
  });
});
