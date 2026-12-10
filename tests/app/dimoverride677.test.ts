// @vitest-environment jsdom
/**
 * 677차 — 676차 다음 후보 ⓑ: 편집 커널(`edit/dim/vars.ts` `rawDimVars` — 블록 없는 치수 그림·편집 뒤 블록을 다시 짓는 생성기)은 치수 객체의
 * 재지정을 풀어 씀 — 핸들 코드(340 DIMTXSTY·345 DIMLTYPE 등 핸들 → 이름)·옛 DIMUNIT 재지정(270 → DIMLUNIT·DIMFRAC)·객체 확장 자료
 * (ACAD_DSTYLE_DIM_LINETYPE 등 → DIMLTYPE). 조회(`app/inquiry.ts` `dimVars` — 치수 표시 숫자 `dimDisplayText`·분해의 `drawnDimVars`)는
 * `DIM_VAR_CODES`로 날 값만 덮어(676차 셈 — 코드만) 같은 치수의 조회 숫자 꼴·이름이 편집 커널과 달랐다.
 * 세는 꼴: 재지정 270 = 4(옛 DIMUNIT 건축)·대조 277 = 4·276 = 0(새 변수)·340 = Standard 글 스타일 핸들·345 = DASHED 선종류 핸들·
 *   객체 확장 자료 DIMLTYPE = DASHED·재지정 없음(대조) — 조회 값 ↔ 편집 커널 값(DIMLUNIT·DIMFRAC·DIMTXSTY·DIMLTYPE),
 *   조회 숫자(dimDisplayText formatted)가 270 꼴과 277 꼴에서 같은지.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dimDisplayText, dimVars as inquiryVars } from '../../src/app/inquiry';
import type { CadDocument, DimensionEntity } from '../../src/core/model';
import { createLinearDimension, rawDimVars } from '../../src/edit/dim';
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

/** 선종류 표에 더하는 선종류(재지정·확장 자료가 핸들로 가리킴) */
const LT_HANDLE = 'FFF1';
/** 조회 ↔ 편집 커널로 견줄 변수 */
const KEYS = ['DIMLUNIT', 'DIMFRAC', 'DIMTXSTY', 'DIMLTYPE'];

function app(): RealApp {
  const h = makeApp((doc) => {
    doc.linetypes.set('DASHED', { name: 'DASHED', handle: LT_HANDLE, flags: 0, description: '', pattern: [], length: 0 } as never);
    const std = doc.dimStyles.get('STANDARD');
    if (std) {
      std.vars.DIMLUNIT = 2;
      std.vars.DIMDEC = 4;
    }
  });
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
  });
  return h;
}

/** 길이 10.123456의 선형 치수(모형 공간에 넣지 않음) — 재지정·확장 자료는 만든 뒤 씀 */
function dim(doc: CadDocument, overrides?: Record<number, string | number>, xdata?: DimensionEntity['xdata']): DimensionEntity {
  const d = createLinearDimension(doc, { x: 0, y: 0, z: 0 }, { x: 10.123456, y: 0, z: 0 }, { x: 5, y: 5, z: 0 }, { style: 'STANDARD' });
  if (overrides) d.overrides = overrides;
  if (xdata) d.xdata = [...(d.xdata ?? []), ...xdata];
  return d;
}

describe('677차 ⓑ: 조회 dimVars가 객체 재지정(핸들 코드·옛 DIMUNIT·객체 확장 자료)을 편집 커널과 같은 한 곳으로 풂', () => {
  it('조회 값 = 편집 커널 값, 조회 숫자가 옛 DIMUNIT(270)과 새 DIMLUNIT(277) 재지정에서 같음', () => {
    const h = app();
    const txHandle = h.doc.textStyles.get('STANDARD')?.handle;
    expect(txHandle, 'Standard 글 스타일 핸들(시험 전제)').toBeTruthy();
    expect(h.doc.linetypes.get('DASHED')?.handle, 'DASHED 선종류(시험 전제)').toBe(LT_HANDLE);
    const cases: [string, DimensionEntity][] = [
      ['옛 DIMUNIT 재지정 270=4', dim(h.doc, { 270: 4 })],
      ['대조 — 새 DIMLUNIT 재지정 277=4·276=0', dim(h.doc, { 277: 4, 276: 0 })],
      ['글 스타일 핸들 재지정 340', dim(h.doc, { 340: txHandle! })],
      ['선종류 핸들 재지정 345', dim(h.doc, { 345: LT_HANDLE })],
      ['객체 확장 자료 DIMLTYPE', dim(h.doc, undefined, [{ app: 'ACAD_DSTYLE_DIM_LINETYPE', items: [{ code: 1070, value: 380 }, { code: 1005, value: LT_HANDLE }] }])],
      ['대조 — 재지정 없음', dim(h.doc)],
    ];
    expect(rawDimVars(h.doc, cases[0]![1]).DIMLUNIT, '편집 커널이 옛 DIMUNIT을 건축 단위로 옮김(시험 전제)').toBe(4);
    const bad: string[] = [];
    const rows: string[] = [];
    for (const [name, d] of cases) {
      const q = inquiryVars(h.doc, d);
      const k = rawDimVars(h.doc, d);
      rows.push(`${name}: ${KEYS.map((n) => `${n} 조회 ${String(q[n])}/커널 ${String(k[n])}`).join(' · ')}`);
      for (const n of KEYS) if (String(q[n] ?? '') !== String(k[n] ?? '')) bad.push(`${name}: ${n} 조회 ${String(q[n])} ≠ 편집 커널 ${String(k[n])}`);
    }
    const old = dimDisplayText(h.doc, cases[0]![1]).formatted;
    const neu = dimDisplayText(h.doc, cases[1]![1]).formatted;
    rows.push(`조회 숫자 270 꼴 ${old} · 277 꼴 ${neu}`);
    if (old !== neu) bad.push(`조회 숫자: 옛 DIMUNIT 270 꼴 ${old} ≠ 새 DIMLUNIT 277 꼴 ${neu}`);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});
