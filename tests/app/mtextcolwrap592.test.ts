// @vitest-environment jsdom
/**
 * 592차: 확장 자료 단(R2000~R2013 꼴 — 단 정보가 확장 자료에만 있는 여러 단 MTEXT)을 분해하면 줄을 전체 폭(41)으로 나누던 꼴.
 * - 그리기(render/build.ts `mtext`): `columnWrapWidth`(edit/util/mtextcols.ts)로 단 폭을 읽어 `layoutMText`의 폭에 준다 —
 *   첫 단(단 정보에 다른 단 목록이 있거나 단 수 둘 이상)은 제 단 정보의 단 폭, 다른 단(정한 높이만)은 `memberColumnWidths`(첫 단의 단 폭).
 *   AutoCAD는 다른 단 41에 전체 폭을 쓰므로 41로 나누면 단 사이로 글이 넘친다.
 * - 분해(edit/geom/explode.ts `mtextToTexts`, 588~591차)는 폭에 41만 줘서 긴 글의 줄 나눔·줄 자리가 그림과 갈렸다.
 *   R2018 꼴 `columns` 칸 단은 588차부터 그리기와 같은 값을 넘김(대조), 단 없는 MTEXT도 대조.
 * - 세는 길: 591차 시험(mtextdeco591) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), EXPLODE를 등록하고 단 묶음 전체를 미리 고른 뒤
 *   분해(고를 때 단 묶음은 함께 고름 — util2-select `expandByMTextColumns`). 그림은 분해 전·뒤 문서를 실제로 지은 장면(buildSpace, 단선 엔진)의
 *   글리프 인스턴스(글자·변환·색) 전체. 단 자료는 tests/text/mtextcols-fixture.ts(AutoCAD R2007 배치를 따른 합성 자료).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, MTextEntity, TextEntity, XData } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { GLYPH_STRIDE } from '../../src/render/displaylist';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { DH, INFO, links, mtext } from '../text/mtextcols-fixture';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

/** 단 정보(INFO — 동적 3단·폭 20·간격 5)의 단 수만 바꾼 것 */
const infoCount = (count: number): XData['items'] => INFO.map((x, i) => (i === 6 ? { ...x, value: count } : x));

/** 단 폭 20을 넘기는 긴 글(41 = 70이면 한 줄) */
const LONG = ['Alpha Beta Gamma Delta', 'Epsilon Zeta Eta Theta', 'Iota Kappa Lambda Mu'];

/** 진짜 App — 주어진 MTEXT들 */
function setup(...es: MTextEntity[]): RealApp {
  const h = makeApp((doc) => {
    for (const e of es) {
      doc.blocks.get(MODEL_SPACE)!.entities.push(e);
      doc.entityIndex.set(e.handle, e);
    }
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 주어진 MTEXT들만 고르고 EXPLODE — 모형 공간에 새로 생긴 객체(명령마다 고름을 먼저 비움) */
async function explode(h: RealApp, handles: string[]): Promise<Entity[]> {
  const before = new Set(ms(h).map((e) => e.handle));
  const n = h.out().length;
  h.st.selection.clear();
  for (const x of handles) h.st.selection.add(x);
  await h.app.run('EXPLODE');
  expect(h.out().slice(n).join('\n')).toMatch(new RegExp(`${handles.length}개를 분해해 객체 [1-9]\\d*개를 만들었습니다`));
  for (const x of handles) expect(h.doc.entityIndex.has(x)).toBe(false);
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

/** 분해 전 그림(글리프)을 뜨고 분해한 뒤 같은지 — 분해 TEXT 수(줄 수)를 돌려줌 */
async function check(h: RealApp, handles: string[]): Promise<TextEntity[]> {
  const want = glyphs(h);
  expect(want.length).toBeGreaterThan(0);
  const es = await explode(h, handles);
  same(glyphs(h), want);
  return texts(es);
}

describe('592차: 확장 자료 단 MTEXT 분해 — 그림과 같은 단 폭으로 줄을 나눔', () => {
  it('대조 — 단 없는 MTEXT(41 = 20): 41로 나눔 그대로', async () => {
    const e = mtext('E0', 0, LONG[0]!);
    e.width = 20;
    const h = setup(e);
    const ts = await check(h, ['E0']);
    expect(ts.length).toBeGreaterThan(1);
  });

  it('대조 — R2018 꼴 columns 칸 단 둘(588차가 이미 넘김): 그림 그대로', async () => {
    const e = mtext('E1', 0, `${LONG[0]} ${LONG[1]}`);
    e.width = 45;
    e.rectHeight = 8;
    e.columns = { type: 2, count: 2, width: 20, gutter: 5, autoHeight: false, flowReversed: false, heights: [] };
    const h = setup(e);
    const ts = await check(h, ['E1']);
    expect(ts.length).toBeGreaterThan(1);
  });

  it('확장 자료 3단 묶음(첫 단 단 정보·목록·정한 높이, 다른 단 정한 높이만, 41 = 70): 단마다 단 폭 20으로 나눈 그림과 같음', async () => {
    const h = setup(
      mtext('E2', 0, `${LONG[0]}\\P`, [{ app: 'ACAD', items: [...INFO, ...links('E3', 'E4'), ...DH] }]),
      mtext('E3', 25, `${LONG[1]}\\P`, [{ app: 'ACAD', items: DH }]),
      mtext('E4', 50, LONG[2]!, [{ app: 'ACAD', items: DH }]),
    );
    const ts = await check(h, ['E2', 'E3', 'E4']);
    expect(ts.length).toBeGreaterThan(3);
  });

  it('확장 자료 수동 높이 2단(다른 단 확장 자료 없음·41 = 45): 첫 단은 단 폭 20, 다른 단은 제 41 그대로 — 그림과 같음', async () => {
    const head = mtext('E5', 0, `${LONG[0]}\\P`, [{ app: 'ACAD', items: [...infoCount(2), ...links('E6')] }]);
    const m = mtext('E6', 25, LONG[1]!);
    head.rectHeight = 0;
    m.rectHeight = 0;
    m.width = 45;
    const h = setup(head, m);
    const ts = await check(h, ['E5', 'E6']);
    expect(ts.length).toBeGreaterThan(2);
  });

  it('단 정보만 있고 다른 단 목록 없는 MTEXT(단 수 2): 단 폭 20으로 나눈 그림과 같음', async () => {
    const h = setup(mtext('E7', 0, LONG[0]!, [{ app: 'ACAD', items: infoCount(2) }]));
    const ts = await check(h, ['E7']);
    expect(ts.length).toBeGreaterThan(1);
  });

  it('가드 — 단 정보 단 수 1·목록 없음: 그리기도 41(70)로 나눠 한 줄 — 분해도 한 줄', async () => {
    const h = setup(mtext('E8', 0, LONG[0]!, [{ app: 'ACAD', items: infoCount(1) }]));
    const ts = await check(h, ['E8']);
    expect(ts.map((t) => t.text)).toEqual([LONG[0]]);
  });
});
