// @vitest-environment jsdom
/**
 * 594차: 배율 있는 블록 참조를 분해(EXPLODE)하면 안의 여러 줄 문자(MTEXT) 글 안 절대 높이(`\H5;` — x 없는 꼴)가 배율을 따르지 않던 꼴.
 * - 그리기(render/build.ts 블록 참조): 블록 내용을 참조 행렬(배율·회전·이동)로 그린다 — `\H5;` 조각도 행렬과 함께 커진다.
 *   글 안 높이 풀이(text/mtext.ts `\H`)는 x 없는 값을 그림 단위 절대 높이로 읽는다(`v / baseHeight`, baseHeight = MTEXT 높이 — layout.ts).
 * - 분해(explode.ts `explodeInsert` → xannot.ts `mapBlockContents` → transform.ts `transformEntity` → xtext.ts `xformMText`)는
 *   높이·폭·단만 배율로 바꾸고 글은 그대로 둬, 분해 뒤 `\H5;` 조각이 5 그대로(그림은 10) — 글자 크기가 바뀌었다.
 *   같은 `xformMText`를 축척(SCALE)·배열·정렬도 쓴다(축척 대조 — 그림에 같은 축척을 준 결과).
 * - 세는 길: 591차 시험(mtextdeco591) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), EXPLODE를 등록하고 블록 참조를 미리 고른 뒤 분해.
 *   그림은 분해 전·뒤 문서를 실제로 지은 장면(buildSpace, 단선 엔진)의 글리프 인스턴스(글자·변환·색) 전체.
 *   블록 정의·레코드 꼴은 579차 시험(mlexplode579) 틀.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, MTextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { affScale } from '../../src/edit/geom/math';
import { xformMText } from '../../src/edit/geom/xtext';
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

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** MTEXT(부착 1·폭 0·높이 2.5·Standard 스타일 — 덮어쓸 칸만 opt) */
function mt(handle: string, text: string, opt: Partial<MTextEntity> = {}): MTextEntity {
  return {
    ...entityDefaults(),
    type: 'MTEXT',
    handle,
    insert: P(3, 4),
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

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** MTEXT 하나인 블록 B594와 그 블록 참조 I594(배율 s·회전 rot) — 블록 정의·레코드 꼴은 mlexplode579 */
function setup(text: string, s: number, rot = 0): RealApp {
  const h = makeApp((doc) => {
    const recordHandle = 'B5941';
    const m = { ...mt('B594M', text), owner: recordHandle };
    const def: BlockDef = { name: 'B594', handle: 'B5942', recordHandle, basePoint: P(0, 0), flags: 0, entities: [m] };
    doc.blocks.set(tableKey('B594'), def);
    doc.blockRecords.set(tableKey('B594'), { name: 'B594', handle: recordHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
    const ins = {
      ...entityDefaults(),
      type: 'INSERT',
      handle: 'I594',
      block: 'B594',
      insert: P(10, 20),
      scale: P(s, s, 1),
      rotation: rot,
      columnCount: 1,
      rowCount: 1,
      columnSpacing: 0,
      rowSpacing: 0,
      attribs: [],
    } as InsertEntity;
    put(doc, ins);
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 그 객체만 고르고 EXPLODE — 모형 공간에 새로 생긴 객체(명령마다 고름을 먼저 비움) */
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

/** 글리프가 기대 그림과 같은지 — 글자·변환(1e-4 안)·색 */
function same(got: Glyph[], want: Glyph[]): void {
  expect(got.map((x) => x.ch)).toEqual(want.map((x) => x.ch));
  got.forEach((x, i) => x.m.forEach((v, k) => expect(v, `${i}:${x.ch} m${k}`).toBeCloseTo(want[i]!.m[k]!, 4)));
  expect(got.map((x) => `${x.ch} ${x.col}`)).toEqual(want.map((x) => `${x.ch} ${x.col}`));
}

const mtexts = (es: Entity[]) => es.filter((x) => x.type === 'MTEXT') as MTextEntity[];

/** 분해 전 그림을 뜨고 블록 참조를 분해한 뒤 같은지 — 새 MTEXT 하나의 글을 돌려줌 */
async function check(h: RealApp, wantChars: number): Promise<string> {
  const want = glyphs(h);
  expect(want).toHaveLength(wantChars);
  const es = await explode(h, 'I594');
  same(glyphs(h), want);
  expect(mtexts(es)).toHaveLength(1);
  return mtexts(es)[0]!.text;
}

describe('594차: 배율 있는 블록 참조 분해 — MTEXT 글 안 절대 높이(\\H)도 배율을 따름', () => {
  it('대조 — 글 안 높이 코드 없는 MTEXT(AB, 배율 2): 그림 그대로, 글 그대로', async () => {
    const h = setup('AB', 2);
    expect(await check(h, 2)).toBe('AB');
  });

  it('대조 — 상대 높이(A{\\H2x;B}, 배율 2): 그림 그대로, 글 그대로(비율은 배율에 바뀌지 않음)', async () => {
    const h = setup('A{\\H2x;B}', 2);
    expect(await check(h, 2)).toBe('A{\\H2x;B}');
  });

  it('절대 높이(A{\\H5;B}, 배율 2): B가 그림처럼 10 — 글 안 높이도 × 2', async () => {
    const h = setup('A{\\H5;B}', 2);
    expect(await check(h, 2)).toBe('A{\\H10;B}');
  });

  it('절대 높이 소수·회전(A{\\H3.75;B}C, 배율 0.5·30°): 그림 그대로 — × 0.5', async () => {
    const h = setup('A{\\H3.75;B}C', 0.5, Math.PI / 6);
    expect(await check(h, 3)).toBe('A{\\H1.875;B}C');
  });

  it('절대 뒤 상대(A{\\H5;B\\H2x;C}, 배율 2): 절대만 × 2, 상대 그대로 — C는 그림처럼 20', async () => {
    const h = setup('A{\\H5;B\\H2x;C}', 2);
    expect(await check(h, 3)).toBe('A{\\H10;B\\H2x;C}');
  });

  it('가드 — 이스케이프 역사선(A\\\\H5;B — 글자 그대로 「A\\H5;B」): 코드가 아니라 글 그대로', async () => {
    const h = setup('A\\\\H5;B', 2);
    expect(await check(h, 6)).toBe('A\\\\H5;B');
  });

  it('축척 대조 — 같은 xformMText를 쓰는 축척(원점 기준 2배): 그림에 2배를 준 결과와 같음', () => {
    const h = makeApp((doc) => put(doc, mt('M594', 'A{\\H5;B}')));
    const before = glyphs(h);
    expect(before).toHaveLength(2);
    const e = h.doc.entityIndex.get('M594') as MTextEntity;
    const out = xformMText(e, affScale(2), {}, h.doc);
    const list = ms(h);
    list[list.indexOf(e)] = out;
    h.doc.entityIndex.set(out.handle, out);
    same(
      glyphs(h),
      before.map((g) => ({ ...g, m: g.m.map((v) => v * 2) })),
    );
    expect(out.text).toBe('A{\\H10;B}');
  });
});
