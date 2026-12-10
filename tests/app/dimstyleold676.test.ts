// @vitest-environment jsdom
/**
 * 676차 — 675차 다음 후보 ⓑ: 편집 커널(`edit/dim/vars.ts` `rawDimVars`)은 스타일 값에 R14 이전 스타일의 옛 변수 옮기기(DIMUNIT → DIMLUNIT·DIMFRAC,
 * DIMFIT → DIMATFIT·DIMTMOVE)와 스타일 확장 자료(ACAD_DSTYLE_… — DIMLTYPE·DIMLTEX1·2·DIMTFILL)를 더하는데, 그리기(`render/build.ts` `dimVars`)와
 * 조회(`app/inquiry.ts` `dimVars` — 치수 표시 숫자 `dimDisplayText`)는 채운 값(`filledDimVars`)만 썼다(675차 셈 — 코드만).
 * 세는 꼴: R14 스타일(DIMUNIT 4·DIMFIT 4만, 선종류·채움은 스타일 확장 자료에만)과 같은 값을 새 변수로 적은 R2000 스타일(대조) —
 *   조회 값 ↔ 편집 커널 값(DIMLUNIT·DIMFRAC·DIMATFIT·DIMTMOVE·DIMLTYPE·DIMLTEX1·DIMTFILL), 조회 숫자(dimDisplayText formatted)·
 *   생성기 치수 글(블록 없는 치수 그림·편집 뒤 블록)이 R14 ↔ R2000에서 같은지.
 * 그리기 `dimVars`(공차·옛 지시선·간단한 치수)는 위 변수를 읽지 않는다(build.ts grep) — 그림 셈 0, 고친 뒤에도 같은 값 한 곳을 쓰는지만.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dimDisplayText, dimVars as inquiryVars } from '../../src/app/inquiry';
import type { CadDocument, DimStyle, DimensionEntity, MTextEntity } from '../../src/core/model';
import { createLinearDimension, generateDimensionGeometry, rawDimVars } from '../../src/edit/dim';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 시험이 끝난 뒤 명령을 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

/** 옮기거나 확장 자료로 읽는 변수 — R14 스타일 값에서 뺌 */
const MOVED = ['DIMLUNIT', 'DIMFRAC', 'DIMATFIT', 'DIMTMOVE', 'DIMLTYPE', 'DIMLTEX1', 'DIMLTEX2', 'DIMTFILL', 'DIMUNIT', 'DIMFIT'];
/** 조회 ↔ 편집 커널로 견줄 변수 */
const KEYS = ['DIMLUNIT', 'DIMFRAC', 'DIMATFIT', 'DIMTMOVE', 'DIMLTYPE', 'DIMLTEX1', 'DIMTFILL'];
/** 선종류 표에 더하는 선종류(스타일 확장 자료가 핸들로 가리킴) */
const LT_HANDLE = 'FFF1';

function app(): RealApp {
  const h = makeApp((doc) => {
    const std = doc.dimStyles.get('STANDARD');
    if (!std) return;
    doc.linetypes.set('DASHED', { name: 'DASHED', handle: LT_HANDLE, flags: 0, description: '', pattern: [], length: 0 } as never);
    const base: Record<string, number | string> = { ...std.vars };
    for (const k of MOVED) Reflect.deleteProperty(base, k);
    // R14 이전 스타일: 단위·맞춤은 옛 변수만, 선종류·글 채움은 스타일 확장 자료(ACAD_DSTYLE_…)에만
    const old: DimStyle = {
      name: 'OLD14',
      handle: 'FFE1',
      flags: 0,
      vars: { ...base, DIMUNIT: 4, DIMFIT: 4 },
      xdata: [
        { app: 'ACAD_DSTYLE_DIM_LINETYPE', items: [{ code: 1070, value: 380 }, { code: 1005, value: LT_HANDLE }] },
        { app: 'ACAD_DSTYLE_DIM_EXT1_LINETYPE', items: [{ code: 1070, value: 381 }, { code: 1005, value: LT_HANDLE }] },
        { app: 'ACAD_DSTYLE_DIMTEXT_FILL', items: [{ code: 1070, value: 376 }, { code: 1070, value: 1 }] },
      ],
    } as DimStyle;
    // 대조 — 같은 값을 새 변수로 적은 R2000 스타일(DIMUNIT 4 = 건축 단위·DIMFRAC 0, DIMFIT 4 = DIMATFIT 3·DIMTMOVE 1)
    const neu: DimStyle = {
      name: 'NEW2K',
      handle: 'FFE2',
      flags: 0,
      vars: { ...base, DIMLUNIT: 4, DIMFRAC: 0, DIMATFIT: 3, DIMTMOVE: 1, DIMLTYPE: 'DASHED', DIMLTEX1: 'DASHED', DIMTFILL: 1 },
    } as DimStyle;
    doc.dimStyles.set('OLD14', old);
    doc.dimStyles.set('NEW2K', neu);
  });
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
  });
  return h;
}

/** 길이 10.123456의 선형 치수(모형 공간에 넣지 않음) */
function dim(doc: CadDocument, style: string): DimensionEntity {
  return createLinearDimension(doc, { x: 0, y: 0, z: 0 }, { x: 10.123456, y: 0, z: 0 }, { x: 5, y: 5, z: 0 }, { style });
}

/** 생성기(블록 없는 치수 그림·편집 뒤 블록)가 지은 치수 글 */
function generatedText(doc: CadDocument, d: DimensionEntity): string {
  const t = generateDimensionGeometry(doc, d).entities.filter((e): e is MTextEntity => e.type === 'MTEXT');
  expect(t.length, '치수 글(시험 전제)').toBe(1);
  return t[0]!.text;
}

describe('676차: R14 이전 스타일 옛 변수·스타일 확장 자료 — 조회 ↔ 편집 커널이 같은 값', () => {
  it('조회 값 = 편집 커널 값, 조회 숫자·생성기 글이 R14 스타일과 R2000 스타일(대조)에서 같음', () => {
    const h = app();
    expect(h.doc.dimStyles.get('OLD14'), 'R14 스타일(시험 전제)').toBeTruthy();
    expect(rawDimVars(h.doc, dim(h.doc, 'NEW2K')).DIMLUNIT, '대조 스타일 건축 단위(시험 전제)').toBe(4);
    const bad: string[] = [];
    const rows: string[] = [];
    for (const style of ['OLD14', 'NEW2K']) {
      const d = dim(h.doc, style);
      expect(d.dimStyle, '치수 스타일 이름(시험 전제)').toBe(style);
      const q = inquiryVars(h.doc, d);
      const k = rawDimVars(h.doc, d);
      rows.push(`${style}: ${KEYS.map((n) => `${n} 조회 ${String(q[n])}/커널 ${String(k[n])}`).join(' · ')}`);
      for (const n of KEYS) if (String(q[n]) !== String(k[n])) bad.push(`${style}: ${n} 조회 ${String(q[n])} ≠ 편집 커널 ${String(k[n])}`);
    }
    const shown = (s: string) => dimDisplayText(h.doc, dim(h.doc, s)).formatted;
    const gen = (s: string) => generatedText(h.doc, dim(h.doc, s));
    rows.push(`조회 숫자 R14 ${shown('OLD14')} · R2000 ${shown('NEW2K')} · 생성기 글 R14 ${gen('OLD14')} · R2000 ${gen('NEW2K')}`);
    if (shown('OLD14') !== shown('NEW2K')) bad.push(`조회 숫자: R14 ${shown('OLD14')} ≠ R2000 ${shown('NEW2K')}`);
    if (gen('OLD14') !== gen('NEW2K')) bad.push(`생성기 글: R14 ${gen('OLD14')} ≠ R2000 ${gen('NEW2K')}`);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});
