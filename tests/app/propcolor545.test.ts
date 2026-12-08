// @vitest-environment jsdom
/**
 * 545차: 특성 창(PROPERTIES)·빠른 특성의 색상 「*여러 개*」 판정 — 트루컬러 갈래(541~544차) 닫기.
 * - DXF에 62(색 번호)와 420(트루컬러)이 함께 있으면 색은 420이고 62는 옛 판 호환 근삿값이다(544차 similarcolor544 머리말 —
 *   543차 전 이 앱과 다른 프로그램은 트루컬러의 62를 가장 가까운 색이 아닌 값(7 등)으로 썼다). 유사 선택(544차 similarKey)·
 *   QSELECT(select.ts sameColor)·그리기(render/build.ts colorSpec)는 트루컬러 값만 보는데, 특성 창·빠른 특성이 함께 쓰는
 *   propedit.ts commonValue는 색 객체를 통째 JSON으로 견줘, 같은 빨강(255,0,0)인데 62가 7인 선과 1인 선을 함께 고르면 색상 칸이 「*여러 개*」였다.
 * - 가드(전처럼 「*여러 개*」): 색 번호가 같고 트루컬러가 다른 둘, 색 번호 1(트루컬러 없음)과 트루컬러 255,0,0,
 *   도면층별·블록별에 남은 rgb(그리기와 고르기가 달리 보는 자리 — 544차처럼 옛 판정 그대로), 같은 rgb에 색상표 이름이 다른 둘.
 * 진짜 DXF 쓰기·읽기(62·420 왕복)와 진짜 특성 팔레트(Palette — numfmt417 꼴), 화면·명령행·엔진·글꼴은 가짜.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { GENERAL_FIELDS, commonValue } from '../../src/app/propedit';
import { Palette } from '../../src/app/ui/palettes';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { lw } from '../edit/make';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

type Color = Entity['color'];
const COLOR = GENERAL_FIELDS.find((f) => f.label === '색상')!;
const VARIES = '*여러 개*';

/** 시험이 끝난 뒤 팔레트가 다시 그리지 않게 떼어 낸다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

/** 같은 도면층의 가로선 여럿을 DXF로 쓰고 읽은 것(62·420 왕복 — 읽은 색을 먼저 단언한다) */
function viaDxf(colors: Color[]): Entity[] {
  const doc = createNewDocument('metric');
  const ms = doc.blocks.get(MODEL_SPACE)!.entities;
  colors.forEach((color, i) => ms.push({ ...lw([[0, i], [10, i]]), color, layer: '0', handle: `A${i}0` } as Entity));
  const ents = readDxf(writeDxf(doc, { version: 'AC1032' }).data)
    .blocks.get(MODEL_SPACE)!
    .entities.filter((e) => e.type === 'LWPOLYLINE');
  expect(ents.map((e) => e.color)).toEqual(colors);
  return ents;
}

/** 파일 없이 만든 선(도면층별·블록별 + rgb·색상표 이름 — DXF 왕복을 거치지 않는 가드) */
function plain(colors: Color[]): Entity[] {
  return colors.map((color, i) => ({ ...lw([[0, i], [10, i]]), color, layer: '0', handle: `B${i}0` }) as Entity);
}

/** 특성 창·빠른 특성이 함께 쓰는 판정(propedit.ts commonValue) */
function common(ents: Entity[]): { value: unknown; varies: boolean } {
  return commonValue(COLOR, ents, createNewDocument('metric'));
}

/** 진짜 특성 팔레트: 선들을 도면에 넣고 모두 골라 「특성」을 연 뒤 색상 단추 글 */
async function paletteColor(ents: Entity[]): Promise<string> {
  const h = makeApp();
  const root = document.body.appendChild(document.createElement('div'));
  const pal = new Palette(h.app, root);
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    root.remove();
  });
  const owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  const handles = ents.map((e) => {
    const n = { ...e, handle: h.st.session.newHandle(), owner } as Entity;
    h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: n }] });
    return n.handle;
  });
  h.app.setSelection(handles, 'replace');
  pal.open('props');
  await settle();
  return pal.el.querySelector('.prop-color')?.textContent ?? '(색상 단추 없음)';
}

describe('특성 창 색상 — 트루컬러는 트루컬러 값으로 견준다', () => {
  it('같은 255,0,0인데 62가 7(옛 판)·1인 둘 → 한 색', () => {
    const r = common(viaDxf([{ aci: 7, rgb: 0xff0000 }, { aci: 1, rgb: 0xff0000 }]));
    expect(r.varies).toBe(false);
    expect((r.value as Color).rgb).toBe(0xff0000);
  });

  it('회색 128,128,128을 62 7·8로 — 한 색', () => {
    expect(common(viaDxf([{ aci: 7, rgb: 0x808080 }, { aci: 8, rgb: 0x808080 }])).varies).toBe(false);
  });

  it('진짜 특성 팔레트: 두 선을 함께 고르면 색상 단추가 「255,0,0」(「*여러 개*」 아님)', async () => {
    expect(await paletteColor(viaDxf([{ aci: 7, rgb: 0xff0000 }, { aci: 1, rgb: 0xff0000 }]))).toBe('255,0,0');
  });
});

describe('가드 — 전처럼 「*여러 개*」·한 색', () => {
  it('색 번호 1(트루컬러 없음)과 트루컬러 255,0,0 → 여러 개(팔레트도)', async () => {
    const ents = viaDxf([{ aci: 1 }, { aci: 1, rgb: 0xff0000 }]);
    expect(common(ents).varies).toBe(true);
    expect(await paletteColor(ents)).toBe(VARIES);
  });

  it('트루컬러 값이 다르면(255,0,0·254,0,0 — 가까운 색 번호는 둘 다 1) 여러 개', () => {
    expect(common(viaDxf([{ aci: 1, rgb: 0xff0000 }, { aci: 1, rgb: 0xfe0000 }])).varies).toBe(true);
  });

  it('도면층별·블록별에 남은 rgb는 옛 판정 그대로(도면층별과 도면층별+rgb, 블록별과 블록별+rgb는 여러 개)', () => {
    expect(common(plain([{ aci: 256 }, { aci: 256, rgb: 0x00ff00 }])).varies).toBe(true);
    expect(common(plain([{ aci: 0 }, { aci: 0, rgb: 0x00ff00 }])).varies).toBe(true);
    expect(common(plain([{ aci: 256, rgb: 0x00ff00 }, { aci: 256, rgb: 0x00ff00 }])).varies).toBe(false);
  });

  it('같은 rgb에 색상표 이름이 다른 둘 → 여러 개(이름은 견줌에 남김)', () => {
    expect(common(plain([{ aci: 1, rgb: 0xff0000, name: 'BOOK$RED' }, { aci: 1, rgb: 0xff0000 }])).varies).toBe(true);
  });

  it('같은 색 번호끼리(트루컬러 없음)·도면층별끼리 → 한 색', async () => {
    expect(common(viaDxf([{ aci: 3 }, { aci: 3 }])).varies).toBe(false);
    expect(common(plain([{ aci: 256 }, { aci: 256 }])).varies).toBe(false);
    expect(await paletteColor(viaDxf([{ aci: 3 }, { aci: 3 }]))).not.toBe(VARIES);
  });
});
