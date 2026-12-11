// @vitest-environment jsdom
/**
 * 678차 — 677차 다음 후보 ⓒ: 그리기(`render/build.ts` `dimVars` — 블록 없는 치수의 간단 그리기 `simpleDimension`·옛 지시선·공차가 씀)는
 * 676차부터 스타일 쪽은 `dimStyleOf`·`dimStyleVars` 한 곳이지만 객체 재지정은 `DIM_VAR_CODES`로 날 값만 덮었다(677차 셈 — 코드만).
 * 편집 커널(`edit/dim/vars.ts` `rawDimVars` — 생성기·조회)은 핸들 코드(340 DIMTXSTY 등 핸들 → 이름)·옛 DIMUNIT(270)·객체 확장 자료를 푼다.
 * 세는 꼴(진짜 App 문서 — 글 스타일 WIDE·화살 블록 ARW를 핸들로 가리킴; 그림은 글 엔진 `layoutMText`를 감싸 받은 글 스타일·글과 선·삼각형 수):
 *   간단 그리기(생성기가 빈 결과 — 종류 7은 그대로, 회전 치수는 생성기를 빈 결과로 바꿈 — dimsimple535 틀) 340 = WIDE 핸들 → 그린 글 스타일 ↔
 *   편집 커널 DIMTXSTY · 342 = ARW 레코드 핸들 ↔ 342 = 이름 ARW 그림 · 270 = 4 ↔ 277 = 4 그린 글 · 확장 자료 DIMLTYPE ↔ 재지정 없음 그림 ·
 *   옛 지시선 341 = ARW 레코드 핸들 ↔ 341 = 이름 ARW 그림 · 대조(재지정 없음) 그린 글 스타일 ↔ 편집 커널.
 *   공차(`ToleranceEntity`)는 재지정 칸이 없어(읽기가 DIMENSION·LEADER의 DSTYLE만 풂) 이 셈에 없다.
 * 고치기 전: 7자리 가운데 2 틀림 — 340 핸들 재지정의 간단 그리기 글(종류 7·회전)이 글 스타일 「(없음)」(기본 글꼴) ↔ 편집 커널·조회 WIDE.
 *   셈 0: 342·341 핸들(그리기 `arrowAt`이 레코드 핸들로 찾음)·270(간단 그리기는 DIMLUNIT을 안 읽음)·확장 자료 DIMLTYPE(선종류를 안 읽음).
 * 고친 것: 그리기 `dimVars`가 편집 커널 `rawDimVars` 한 곳을 부름(준비 일 셈은 그대로). 치수 2천·옛 지시선 2천 장면 짓기 41.7 → 45.9 ms(1.1배).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dimVars as inquiryVars } from '../../src/app/inquiry';
import { type CadDocument, type DimensionEntity, type Entity, type LeaderEntity, MODEL_SPACE as MS, type TextStyle, entityDefaults } from '../../src/core/model';
import { createLinearDimension, rawDimVars } from '../../src/edit/dim';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 켜면 치수 생성기가 빈 결과를 돌려준다(간단 그리기 길을 부르려고 — dimsimple535 틀) */
const g = vi.hoisted(() => ({ empty: false }));
vi.mock('../../src/edit/dim/generate', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../src/edit/dim/generate')>();
  return {
    ...mod,
    generateDimensionGeometry: (...a: Parameters<typeof mod.generateDimensionGeometry>) => {
      const r = mod.generateDimensionGeometry(...a);
      return g.empty ? { ...r, entities: [], arrowBlocks: [] } : r;
    },
  };
});

/** 시험이 끝난 뒤 명령을 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  g.empty = false;
  for (const f of cleanups.splice(0)) f();
  await settle();
});

/** 글 스타일 WIDE(너비 비율 2)의 핸들 — 재지정 340이 가리킴 */
const WIDE_H = 'FFE4';
/** 화살 블록 ARW(선 하나)의 블록 레코드 핸들 — 재지정 341·342가 가리킴 */
const ARW_REC = 'FFE2';
/** 선종류 DASHED 핸들 — 객체 확장 자료가 가리킴 */
const LT_H = 'FFF1';

function app(): RealApp {
  const h = makeApp((doc) => {
    doc.textStyles.set('WIDE', { name: 'WIDE', handle: WIDE_H, flags: 0, height: 0, widthFactor: 2, oblique: 0, generation: 0, lastHeight: 2.5, font: 'txt', bigFont: '' } as TextStyle);
    doc.linetypes.set('DASHED', { name: 'DASHED', handle: LT_H, flags: 0, description: '', pattern: [], length: 0 } as never);
    const line = { type: 'LINE', ...entityDefaults(), handle: 'FFE3', start: { x: 0, y: 0, z: 0 }, end: { x: -1, y: 0.5, z: 0 } } as Entity;
    doc.blocks.set('ARW', { name: 'ARW', handle: 'FFE1', recordHandle: ARW_REC, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [line] });
  });
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
  });
  return h;
}

let seq = 0x30000;
/** 블록 없는 회전 치수(길이 10.123456) — kind 7이면 종류 7(생성기가 빈 결과) */
function dim(doc: CadDocument, overrides?: Record<number, string | number>, xdata?: DimensionEntity['xdata'], kind?: number): DimensionEntity {
  const d = createLinearDimension(doc, { x: 0, y: 0, z: 0 }, { x: 10.123456, y: 0, z: 0 }, { x: 5, y: 5, z: 0 }, { style: 'STANDARD' });
  d.block = '';
  d.handle = (seq++).toString(16).toUpperCase();
  if (kind !== undefined) d.dimType = (d.dimType & ~7) | kind;
  if (overrides) d.overrides = overrides;
  if (xdata) d.xdata = [...(d.xdata ?? []), ...xdata];
  return d;
}

/** 화살촉이 있는 옛 지시선(꼭짓점 둘) */
function leader(overrides?: Record<number, string | number>): LeaderEntity {
  return {
    type: 'LEADER', ...entityDefaults(), handle: (seq++).toString(16).toUpperCase(), dimStyle: 'STANDARD', verts: Float64Array.of(10, 10, 0, 20, 20, 0),
    arrowHead: true, pathType: 0, creation: 3, hooklineDirection: 0, hookline: false, textHeight: 0, textWidth: 0, ...(overrides ? { overrides } : {}),
  } as LeaderEntity;
}

type Drawn = { styles: string[]; texts: string[]; segs: number; tris: number };
/** 모형 공간에 e 하나만 두고 그림 — 글 엔진을 감싸 그림이 쓴 글 스타일·글을 받음 */
function draw(doc: CadDocument, e: Entity, simple: boolean): Drawn {
  const ms = doc.blocks.get(MS)!;
  const keep = ms.entities.splice(0);
  ms.entities.push(e);
  doc.entityIndex.set(e.handle, e);
  const te = new TextEngine(null);
  const styles: string[] = [];
  const texts: string[] = [];
  const orig = te.layoutMText.bind(te);
  te.layoutMText = ((o: Parameters<TextEngine['layoutMText']>[0]) => {
    styles.push(o.style?.name ?? '(없음)');
    texts.push(o.text);
    return orig(o);
  }) as TextEngine['layoutMText'];
  g.empty = simple;
  try {
    const L = buildSpace(doc, MS, { text: te }).list;
    return { styles, texts, segs: L.chunks.reduce((a, c) => a + c.segCount, 0), tris: L.chunks.reduce((a, c) => a + c.triCount, 0) };
  } finally {
    g.empty = false;
    ms.entities.splice(0, ms.entities.length, ...keep);
    doc.entityIndex.delete(e.handle);
  }
}
const shape = (d: Drawn): string => `선 ${d.segs}·삼각형 ${d.tris}`;

describe('678차: 그리기 dimVars가 객체 재지정(핸들 코드·옛 DIMUNIT·객체 확장 자료)을 편집 커널과 같은 한 곳으로 풂', () => {
  it('간단 그리기·옛 지시선의 그림 값 = 편집 커널(조회) 값', () => {
    const h = app();
    const doc = h.doc;
    expect(doc.textStyles.get('WIDE')?.handle, 'WIDE 글 스타일(시험 전제)').toBe(WIDE_H);
    const bad: string[] = [];
    const rows: string[] = [];
    // 글 스타일 핸들 재지정 340 — 종류 7(생성기 그대로)·회전 치수(간단 그리기 강제)
    for (const [name, d, simple] of [
      ['종류 7 + 340 WIDE 핸들', dim(doc, { 340: WIDE_H }, undefined, 7), false],
      ['회전 + 340 WIDE 핸들', dim(doc, { 340: WIDE_H }), true],
      ['대조 — 회전·재지정 없음', dim(doc), true],
    ] as const) {
      const got = draw(doc, d, simple);
      const k = String(rawDimVars(doc, d).DIMTXSTY ?? '');
      const q = String(inquiryVars(doc, d).DIMTXSTY ?? '');
      rows.push(`${name}: 그린 글 스타일 ${got.styles.join(',')} · 편집 커널 ${k} · 조회 ${q}`);
      if (got.styles.length !== 1) bad.push(`${name}: 그린 글 ${got.styles.length}개(1개여야)`);
      else if (got.styles[0]!.toUpperCase() !== k.toUpperCase()) bad.push(`${name}: 그린 글 스타일 ${got.styles[0]} ≠ 편집 커널 DIMTXSTY ${k}`);
    }
    // 화살 블록 핸들 재지정 342(치수)·341(지시선) ↔ 이름 재지정
    const plain = draw(doc, dim(doc), true);
    const byH = draw(doc, dim(doc, { 342: ARW_REC }), true);
    const byN = draw(doc, dim(doc, { 342: 'ARW' }), true);
    rows.push(`치수 화살: 재지정 없음 ${shape(plain)} · 342 핸들 ${shape(byH)} · 342 이름 ${shape(byN)} · 편집 커널 ${String(rawDimVars(doc, dim(doc, { 342: ARW_REC })).DIMBLK)}`);
    if (shape(byH) !== shape(byN)) bad.push(`치수 342 핸들 그림 ${shape(byH)} ≠ 이름 그림 ${shape(byN)}`);
    const lPlain = draw(doc, leader(), false);
    const lH = draw(doc, leader({ 341: ARW_REC }), false);
    const lN = draw(doc, leader({ 341: 'ARW' }), false);
    rows.push(`지시선 화살: 재지정 없음 ${shape(lPlain)} · 341 핸들 ${shape(lH)} · 341 이름 ${shape(lN)} · 편집 커널 ${String(rawDimVars(doc, { ...leader({ 341: ARW_REC }), subtype: 'LEADER' }).DIMLDRBLK)}`);
    if (shape(lH) !== shape(lN)) bad.push(`지시선 341 핸들 그림 ${shape(lH)} ≠ 이름 그림 ${shape(lN)}`);
    // 옛 DIMUNIT 270 ↔ 새 DIMLUNIT 277 — 간단 그리기 글
    const u270 = draw(doc, dim(doc, { 270: 4 }), true);
    const u277 = draw(doc, dim(doc, { 277: 4, 276: 0 }), true);
    rows.push(`단위: 270=4 글 ${u270.texts.join(',')} · 277=4 글 ${u277.texts.join(',')}`);
    if (u270.texts.join() !== u277.texts.join()) bad.push(`간단 그리기 글: 270=4 ${u270.texts.join()} ≠ 277=4 ${u277.texts.join()}`);
    // 객체 확장 자료 DIMLTYPE — 간단 그리기는 선종류를 읽지 않음(대조)
    const xd = draw(doc, dim(doc, undefined, [{ app: 'ACAD_DSTYLE_DIM_LINETYPE', items: [{ code: 1070, value: 380 }, { code: 1005, value: LT_H }] }]), true);
    rows.push(`확장 자료 DIMLTYPE: ${shape(xd)} · 재지정 없음 ${shape(plain)}`);
    if (shape(xd) !== shape(plain)) bad.push(`확장 자료 DIMLTYPE 그림 ${shape(xd)} ≠ 재지정 없음 ${shape(plain)}`);
    // 342는 핸들·이름이 같은 그림인지만 본다(694차부터 간단 그리기도 블록 화살을 부모 객체째 그림 — 블록 그림은 dimsimple694가 셈)
    expect(shape(lH) !== shape(lPlain), `지시선 화살 블록 ARW가 기본 화살과 다르게 그려짐(시험 전제)\n${rows.join('\n')}`).toBe(true);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});
