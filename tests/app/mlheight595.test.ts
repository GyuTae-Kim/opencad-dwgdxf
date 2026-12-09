// @vitest-environment jsdom
/**
 * 595차: 배율 있는 블록 참조를 분해(EXPLODE)하거나 다중 지시선(MLEADER)을 축척하면 다중 지시선 글 내용의 글 안 절대 높이
 * (`\H5;` — x 없는 꼴)가 배율을 따르지 않던 꼴(594차 MTEXT 꼴의 짝).
 * - 그리기(render/build.ts `mleader` 2260~2284줄): 글 내용을 `context.textHeight`로 블록 단위에서 배치하고(`layoutMText`) 참조 행렬
 *   (배율·회전·이동)을 곱한 `world`로 그린다 — `\H5;` 조각도 행렬과 함께 커진다.
 * - 변환(edit/geom/xannot.ts `xformMLeader`)은 문맥 글 높이(`c.textHeight`)·글 상자 폭·높이만 배율로 바꾸고 글은 그대로 둬,
 *   분해·축척 뒤 `\H5;` 조각이 5 그대로(그림은 10) — 글자 크기가 바뀌었다. 같은 함수를 축척(SCALE)·배열·정렬도 쓴다.
 * - 세는 길: 594차 시험(mtextheight594) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), EXPLODE를 등록하고 블록 참조를
 *   미리 고른 뒤 분해. 그림은 분해 전·뒤 문서를 실제로 지은 장면(buildSpace, 단선 엔진)의 글리프 인스턴스(글자·변환·색) 전체.
 *   다중 지시선 꼴은 579차 시험(mlexplode579) 틀에 글 내용(contentType 2 — model.ts `context.text`)을 더함.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, MLeaderEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { affScale } from '../../src/edit/geom/math';
import { xformMLeader } from '../../src/edit/geom/xannot';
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

/** 글 내용 다중 지시선(문맥 글 높이 2.5·부착 1·폭 0, 글 자리 (3,4)) — 지시선 하나((−10,−10) → (0,0)), 꼴은 mlexplode579 */
function mleader(handle: string, text: string, owner?: string): MLeaderEntity {
  return {
    ...entityDefaults(),
    type: 'MULTILEADER',
    handle,
    ...(owner ? { owner } : {}),
    contentType: 2,
    leaderLineType: 1,
    leaderLineColor: { aci: 0 },
    leaderLineWeight: -1,
    landing: true,
    dogleg: false,
    doglegLength: 0,
    arrowSize: 1,
    textColor: { aci: 0 },
    textFrame: false,
    blockColor: { aci: 0 },
    blockScale: P(1, 1, 1),
    blockRotation: 0,
    blockConnection: 0,
    scale: 1,
    context: {
      scale: 1,
      contentBase: P(3, 4),
      textHeight: 2.5,
      arrowSize: 1,
      landingGap: 0,
      leaders: [{ lines: [{ vertices: [P(-10, -10)] }], lastLeaderPoint: P(0, 0), doglegLength: 0 }],
      text: {
        text,
        location: P(3, 4),
        direction: P(1, 0),
        normal: P(0, 0, 1),
        rotation: 0,
        width: 0,
        height: 0,
        lineSpacingFactor: 1,
        lineSpacingStyle: 1,
        color: { aci: 0 },
        attachment: 1,
        flowDirection: 1,
        backgroundFill: false,
        backgroundScale: 1.5,
      },
      basePoint: P(0, 0),
      baseDirection: P(1, 0),
      baseVertical: P(0, 1),
      normal: P(0, 0, 1),
    },
  } as unknown as MLeaderEntity;
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 다중 지시선 하나인 블록 B595와 그 블록 참조 I595(배율 s·회전 rot) — 블록 정의·레코드 꼴은 mtextheight594 */
function setup(text: string, s: number, rot = 0): RealApp {
  const h = makeApp((doc) => {
    const recordHandle = 'B5951';
    const def: BlockDef = { name: 'B595', handle: 'B5952', recordHandle, basePoint: P(0, 0), flags: 0, entities: [mleader('B595L', text, recordHandle)] };
    doc.blocks.set(tableKey('B595'), def);
    doc.blockRecords.set(tableKey('B595'), { name: 'B595', handle: recordHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
    const ins = {
      ...entityDefaults(),
      type: 'INSERT',
      handle: 'I595',
      block: 'B595',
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

const mls = (es: Entity[]) => es.filter((x) => x.type === 'MULTILEADER') as MLeaderEntity[];

/** 분해 전 그림을 뜨고 블록 참조를 분해한 뒤 같은지 — 새 다중 지시선 하나의 글 내용을 돌려줌 */
async function check(h: RealApp, wantChars: number): Promise<string> {
  const want = glyphs(h);
  expect(want).toHaveLength(wantChars);
  const es = await explode(h, 'I595');
  same(glyphs(h), want);
  expect(mls(es)).toHaveLength(1);
  return mls(es)[0]!.context.text!.text;
}

describe('595차: 배율 있는 블록 참조 분해·다중 지시선 축척 — 글 내용의 글 안 절대 높이(\\H)도 배율을 따름', () => {
  it('대조 — 글 안 높이 코드 없는 글(AB, 배율 2): 그림 그대로, 글 그대로', async () => {
    const h = setup('AB', 2);
    expect(await check(h, 2)).toBe('AB');
  });

  it('대조 — 배율 1(A{\\H5;B}): 그림 그대로, 글 그대로', async () => {
    const h = setup('A{\\H5;B}', 1);
    expect(await check(h, 2)).toBe('A{\\H5;B}');
  });

  it('대조 — 상대 높이(A{\\H2x;B}, 배율 2): 그림 그대로, 글 그대로(비율은 배율에 바뀌지 않음)', async () => {
    const h = setup('A{\\H2x;B}', 2);
    expect(await check(h, 2)).toBe('A{\\H2x;B}');
  });

  it('대조 — 회전만(A{\\H5;B}, 배율 1·30°): 그림 그대로, 글 그대로', async () => {
    const h = setup('A{\\H5;B}', 1, Math.PI / 6);
    expect(await check(h, 2)).toBe('A{\\H5;B}');
  });

  it('절대 높이(A{\\H5;B}, 배율 2): B가 그림처럼 10 — 글 안 높이도 × 2', async () => {
    const h = setup('A{\\H5;B}', 2);
    expect(await check(h, 2)).toBe('A{\\H10;B}');
  });

  it('절대 높이 소수·회전(A{\\H3.75;B}C, 배율 0.5·30°): 그림 그대로 — × 0.5', async () => {
    const h = setup('A{\\H3.75;B}C', 0.5, Math.PI / 6);
    expect(await check(h, 3)).toBe('A{\\H1.875;B}C');
  });

  it('축척 — 같은 xformMLeader를 쓰는 축척(원점 기준 2배): 그림에 2배를 준 결과와 같음', () => {
    const h = makeApp((doc) => put(doc, mleader('L595', 'A{\\H5;B}')));
    const before = glyphs(h);
    expect(before).toHaveLength(2);
    const e = h.doc.entityIndex.get('L595') as MLeaderEntity;
    const out = xformMLeader(e, affScale(2), {}, h.doc);
    const list = ms(h);
    list[list.indexOf(e)] = out;
    h.doc.entityIndex.set(out.handle, out);
    same(
      glyphs(h),
      before.map((g) => ({ ...g, m: g.m.map((v) => v * 2) })),
    );
    expect(out.context.text!.text).toBe('A{\\H10;B}');
  });
});
