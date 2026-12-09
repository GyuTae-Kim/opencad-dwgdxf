// @vitest-environment jsdom
/**
 * 608차: 분해(EXPLODE) 결과가 그리기와 갈리는 자리 — ROADMAP 587차 다음 후보 줄(해치·블록 없는 치수·MTEXT 줄 간격·감싸기).
 * - 해치: 그리기(build.ts `hatch`)와 분해(explode.ts `explodeHatch`)는 같은 도우미(`hatchRings` + `islandLoops` = `hatchLoops`,
 *   객체의 `patternLines` 또는 `userPattern`, `patternSegments`)를 쓴다 — 무늬 선이 그림과 같은지 가드(섬 스타일·대시·OCS).
 * - 블록 없는 치수(다른 프로그램이 만든 DXF 등): 그리기(build.ts `dimension`)는 치수를 만들 때와 같은 생성기(`generateDimensionGeometry`)로
 *   지어 그리는데, 분해(explode.ts DIMENSION 갈래)는 블록이 없으면 「분해할 수 없음」이었다.
 * - MTEXT: 그리기(build.ts `mtext`)와 분해(`mtextToTexts`)는 같은 값으로 `layoutMText`를 부른다 — 줄 간격(정확·최소)·감싸기 가드.
 * - 세는 길: 587·588차 시험 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를 등록하고 그 객체를
 *   미리 고른 뒤(PICKFIRST) 분해한다. 그림은 분해 전·뒤 문서를 실제로 지은 장면(buildSpace, 단선 엔진)의 선분·삼각형·글리프 전체
 *   (장면에 그 객체만 있으므로 장면 = 그 객체 그림).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, DimensionEntity, Entity, HatchEntity, HatchPath, MTextEntity, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packBulge } from '../../src/core/lwpoly';
import { registerModifyCommands } from '../../src/app/modify';
import { createLinearDimension, generateDimensionGeometry } from '../../src/edit/dim';
import { GLYPH_STRIDE, SEG_STRIDE, TRI_STRIDE } from '../../src/render/displaylist';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const V = (x: number, y: number): Vec3 => ({ x, y, z: 0 });

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 진짜 App — make가 지은 객체 하나 */
function setup(make: (doc: CadDocument) => Entity): RealApp {
  const h = makeApp((doc) => put(doc, make(doc)));
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 그 객체만 고르고 EXPLODE — 분해됐는지 보고 모형 공간에 새로 생긴 객체(명령마다 고름을 먼저 비움) */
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
interface Picture {
  /** 세계 선분 [x0, y0, x1, y1] */
  segs: number[][];
  /** 세계 삼각형 [x0, y0, x1, y1, x2, y2] */
  tris: number[][];
  glyphs: Glyph[];
  warnings: string[];
}

/** 지금 문서를 실제로 지은 장면의 선분(투명 포함)·삼각형·글리프 전체 */
function picture(h: RealApp): Picture {
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  const segs: number[][] = [];
  const tris: number[][] = [];
  for (const c of scene.list.chunks) {
    for (const [buf, count] of [
      [c.segs, c.segCount],
      [c.tsegs, c.tsegCount],
    ] as const) {
      const f = new Float32Array(buf);
      for (let i = 0; i < count; i++) {
        const o = i * SEG_STRIDE;
        segs.push([f[o]! + c.ox, f[o + 1]! + c.oy, f[o + 2]! + c.ox, f[o + 3]! + c.oy]);
      }
    }
    for (const [buf, count] of [
      [c.tris, c.triCount],
      [c.ttris, c.ttriCount],
    ] as const) {
      const f = new Float32Array(buf);
      for (let i = 0; i < count; i++) {
        const t: number[] = [];
        for (let k = 0; k < 3; k++) {
          const o = (i * 3 + k) * TRI_STRIDE;
          t.push(f[o]! + c.ox, f[o + 1]! + c.oy);
        }
        tris.push(t);
      }
    }
  }
  const g = scene.list.glyphs;
  const f = new Float32Array(g.instances);
  const glyphs: Glyph[] = [];
  for (const r of g.runs)
    for (let i = r.start; i < r.start + r.count; i++) {
      const o = i * GLYPH_STRIDE;
      glyphs.push({ ch: g.glyphs[r.glyph]!.ch ?? `#${r.glyph}`, m: [f[o]!, f[o + 1]!, f[o + 2]!, f[o + 3]!, f[o + 4]! + f[o + 5]!, f[o + 6]! + f[o + 7]!] });
    }
  glyphs.sort((a, b) => Math.round(b.m[5]! * 1e3) - Math.round(a.m[5]! * 1e3) || a.m[4]! - b.m[4]!);
  return { segs, tris, glyphs, warnings: scene.warnings.map((w) => w.code) };
}

const near = (s: number[], t: number[], tol: number) => s.every((v, k) => Math.abs(v - t[k]!) <= tol);

/** 선분의 같은 꼴(거꾸로) */
const segForms = (t: number[]) => [t, [t[2]!, t[3]!, t[0]!, t[1]!]];
/** 삼각형의 같은 꼴(꼭짓점 차례를 돌림·뒤집음) */
const triForms = (t: number[]) => {
  const p = [0, 2, 4].map((i) => [t[i]!, t[i + 1]!]);
  const out: number[][] = [];
  for (let r = 0; r < 3; r++) {
    out.push([...p[r]!, ...p[(r + 1) % 3]!, ...p[(r + 2) % 3]!]);
    out.push([...p[r]!, ...p[(r + 2) % 3]!, ...p[(r + 1) % 3]!]);
  }
  return out;
};

/**
 * a 가운데 b에서 짝(같은 꼴, tol 안)을 못 찾은 것. 장면 좌표는 묶음 원점 기준 float32라(displaylist.ts 머리 주석) 묶음이 크면
 * 같은 점도 1e-4쯤 갈린다(고치기 전 시험에서 블록 있는 치수 화살촉 0.41699 ↔ 0.416656·기운 해치 0.8999 ↔ 0.9000) — 그래서 1e-3
 */
function unmatched(a: number[][], b: number[][], forms: (t: number[]) => number[][], tol = 1e-3): number[][] {
  const used = b.map(() => false);
  const left: number[][] = [];
  for (const s of a) {
    const j = b.findIndex((t, k) => !used[k] && forms(t).some((u) => near(s, u, tol)));
    if (j < 0) left.push(s);
    else used[j] = true;
  }
  return left;
}

/** 분해 전·뒤 한쪽에만 있는 것(앞 셋씩) */
const diff = (got: number[][], want: number[][], forms: (t: number[]) => number[][]) => ({
  before: unmatched(want, got, forms).slice(0, 3),
  after: unmatched(got, want, forms).slice(0, 3),
});

/** 분해 뒤 그림이 분해 전 그림과 같은지 — 선분·삼각형(짝 맞춤 1e-3)·글리프(글자·변환 1e-4 안) */
function same(got: Picture, want: Picture): void {
  expect(diff(got.segs, want.segs, segForms), '선분 — 분해 전(before)·뒤(after)에만 있는 것').toEqual({ before: [], after: [] });
  expect(got.segs.length, '선분 수').toBe(want.segs.length);
  expect(diff(got.tris, want.tris, triForms), '삼각형 — 분해 전(before)·뒤(after)에만 있는 것').toEqual({ before: [], after: [] });
  expect(got.tris.length, '삼각형 수').toBe(want.tris.length);
  expect(got.glyphs.map((x) => x.ch)).toEqual(want.glyphs.map((x) => x.ch));
  got.glyphs.forEach((x, i) => x.m.forEach((v, k) => expect(v, `${i}:${x.ch} m${k}`).toBeCloseTo(want.glyphs[i]!.m[k]!, 4)));
}

/** 사각 고리 경로(폴리선 꼴 — flags 2, 바깥이면 1을 더함) */
function sq(x0: number, y0: number, x1: number, y1: number, outer = false): HatchPath {
  return { flags: outer ? 3 : 2, polyline: { closed: true, verts: packBulge([V(x0, y0), V(x1, y0), V(x1, y1), V(x0, y1)]) } } as HatchPath;
}

/** 모형 공간 무늬 해치(사용자 무늬 — 덮어쓸 칸만 opt) */
function hatch(handle: string, opt: Partial<HatchEntity>): HatchEntity {
  return {
    ...entityDefaults(),
    type: 'HATCH',
    handle,
    patternName: '_USER',
    solid: false,
    associative: false,
    hatchStyle: 0,
    patternType: 0,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: [sq(0, 0, 10, 10, true)],
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
    ...opt,
  } as HatchEntity;
}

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

/** 해치·MTEXT·치수 하나를 분해하고 그림을 견줌 — 분해 전 그림을 돌려줌 */
async function check(h: RealApp, handle: string): Promise<Picture> {
  const want = picture(h);
  await explode(h, handle);
  same(picture(h), want);
  return want;
}

describe('608차: 분해 결과 = 분해 전 그림(해치·블록 없는 치수·MTEXT 줄 간격)', () => {
  it('해치 — 사용자 무늬(선 정의 없음)·겹 무늬·각 30°·고리 셋 바깥만(스타일 1): 무늬 선이 그림과 같음', async () => {
    const h = setup(() =>
      hatch('H1', { hatchStyle: 1, patternAngle: Math.PI / 6, patternScale: 1.3, patternDouble: true, paths: [sq(0, 0, 12, 12, true), sq(2, 2, 10, 10), sq(4, 4, 8, 8)] }),
    );
    const want = await check(h, 'H1');
    expect(want.segs.length).toBeGreaterThan(10);
  });

  it('해치 — 대시 무늬 선 둘(미리 정의 꼴)·홀짝 스타일·섬 하나: 대시 조각이 그림과 같음', async () => {
    const h = setup(() =>
      hatch('H2', {
        patternName: 'DASHX',
        patternType: 1,
        paths: [sq(0, 0, 10, 8, true), sq(3, 2, 6, 5)],
        patternLines: [
          { angle: Math.PI / 4, base: { x: 0.3, y: 0.1 }, offset: { x: -0.9, y: 0.9 }, dashes: [1.2, -0.4] },
          { angle: 0, base: { x: 0, y: 0 }, offset: { x: 0.25, y: 1.1 }, dashes: [0.8, -0.3] },
        ],
      }),
    );
    const want = await check(h, 'H2');
    expect(want.segs.length).toBeGreaterThan(20);
  });

  it('해치 — 돌출 방향 (0, 0, −1)·고도 2(거울 OCS): 무늬 선이 그림과 같음', async () => {
    const h = setup(() => hatch('H3', { patternAngle: Math.PI / 5, patternScale: 0.9, extrusion: { x: 0, y: 0, z: -1 }, elevation: 2 }));
    const want = await check(h, 'H3');
    expect(want.segs.length).toBeGreaterThan(5);
  });

  it('해치 — 기운 돌출 방향 (0, 0.6, 0.8)·고도 1.5: 평면도의 무늬 선이 그림과 같음', async () => {
    const h = setup(() => hatch('H4', { patternAngle: Math.PI / 3, patternScale: 1.1, extrusion: { x: 0, y: 0.6, z: 0.8 }, elevation: 1.5 }));
    const want = await check(h, 'H4');
    expect(want.segs.length).toBeGreaterThan(5);
  });

  it('대조 — 블록이 있는 선형 치수: 분해 뒤 그림이 그대로', async () => {
    const h = setup((doc) => {
      const a = createLinearDimension(doc, V(0, 0), V(100, 0), V(50, 20));
      const g = generateDimensionGeometry(doc, a);
      doc.blocks.set('*D9', { name: '*D9', handle: '', recordHandle: '', basePoint: V(0, 0), flags: 1, entities: g.entities });
      return { ...a, handle: 'D0', block: '*D9', textMid: g.textMid } as DimensionEntity;
    });
    const want = await check(h, 'D0');
    expect(want.warnings).not.toContain('dimension.generated');
    expect(want.tris.length).toBeGreaterThan(0);
    expect(want.glyphs.map((x) => x.ch).join('')).toBe('100');
  });

  it('블록 없는 선형 치수: 그리기처럼 생성기로 지은 선·화살촉·글로 분해 — 그림과 같음', async () => {
    const h = setup((doc) => ({ ...createLinearDimension(doc, V(0, 0), V(100, 0), V(50, 20)), handle: 'D1' }));
    const want = picture(h);
    expect(want.warnings).toContain('dimension.generated');
    expect(want.tris.length).toBeGreaterThan(0);
    expect(want.glyphs.map((x) => x.ch).join('')).toBe('100');
    await explode(h, 'D1');
    same(picture(h), want);
  });

  it('블록 없는 회전 선형 치수(30°)·정의점 고도 3: 분해 뒤 그림이 그대로', async () => {
    const h = setup((doc) => {
      const d = createLinearDimension(doc, { x: 10, y: 5, z: 3 }, { x: 60, y: 40, z: 3 }, { x: 20, y: 50, z: 3 }, { rotation: Math.PI / 6 });
      return { ...d, handle: 'D2' };
    });
    const want = picture(h);
    expect(want.warnings).toContain('dimension.generated');
    await explode(h, 'D2');
    same(picture(h), want);
  });

  it('블록 없는 선형 치수·건축 눈금 화살촉(_ARCHTICK — 도면에 없는 기본 화살촉 블록): 분해 뒤 그림이 그대로·그 블록이 도면에 생김', async () => {
    const h = setup((doc) => {
      doc.dimStyles.set(tableKey('ARCH'), { name: 'ARCH', handle: 'D608', flags: 0, vars: { DIMASZ: 2.5, DIMSCALE: 1, DIMBLK: '_ARCHTICK', DIMLDRBLK: '' } });
      return { ...createLinearDimension(doc, V(0, 0), V(80, 0), V(40, 15), { style: 'ARCH' }), handle: 'D3' };
    });
    expect(h.doc.blocks.has(tableKey('_ARCHTICK'))).toBe(false);
    const want = picture(h);
    expect(want.warnings).toContain('dimension.generated');
    expect(want.segs.length).toBeGreaterThan(4);
    await explode(h, 'D3');
    same(picture(h), want);
    expect(h.doc.blocks.has(tableKey('_ARCHTICK'))).toBe(true);
  });

  it('MTEXT 줄 간격 정확(2)·배수 1.5·폭 12 감싸기·부착 7: 줄 자리가 그림과 같음', async () => {
    const h = setup(() => mt('T1', 'AAA BBB CCC DDD EEE', { width: 12, lineSpacingStyle: 2, lineSpacingFactor: 1.5, attachment: 7 }));
    const want = await check(h, 'T1');
    expect(new Set(want.glyphs.map((x) => x.m[5]!.toFixed(3))).size).toBeGreaterThan(1);
  });

  it('MTEXT 줄 간격 최소(1)·배수 2·문단 셋·폭 6·부착 9: 줄 자리가 그림과 같음', async () => {
    const h = setup(() => mt('T2', 'AB\\PCD EF GH\\PIJ', { width: 6, lineSpacingFactor: 2, attachment: 9 }));
    const want = await check(h, 'T2');
    expect(new Set(want.glyphs.map((x) => x.m[5]!.toFixed(3))).size).toBeGreaterThan(2);
  });
});
