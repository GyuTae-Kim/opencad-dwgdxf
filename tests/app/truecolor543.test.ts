// @vitest-environment jsdom
/**
 * 543차: 542차가 COLOR에서 고친 「친 빨강,초록,파랑(트루컬러) 값의 색 번호 칸이 늘 7」과 같은 꼴이 남은 넷.
 * - 저장소 관례(core/color.ts rawColorToCad 0xC2·io/dwg/color.ts·542차 parseColorInput)는 트루컬러의 색 번호 칸이 nearestAci(rgb)다.
 *   그런데 다음 넷은 늘 7(흰색)을 넣었다:
 *   가) GRADIENT 설정(T) 「색 1·색 2」(hatchcmd.ts parseColor) — 만든 해치의 그라데이션 색 번호 칸이 7
 *   나) EATTEDIT 「향상된 속성 편집기」 특성 탭 색상(blockinsert.ts parseColor) — 친 R,G,B가 7. 파일에서 읽은 트루컬러 속성
 *       (색 번호 칸 = 가까운 색)을 아무것도 바꾸지 않고 확인해도 칸에 보인 R,G,B를 다시 읽어 색 번호 칸이 7로 바뀌었다
 *   다) 특성 고르기 색 값(select.ts parseColor — testProp·배경 가리기 색·SSX가 함께 씀) — 크고 작음 비교가 친 R,G,B를 7과 견줬다
 *   라) 프록시 그림 트루컬러 조각(proxygeom.ts proxyEntities — DXF·DWG로 쓸 때 그림을 객체로) — 쓴 객체의 색 번호 칸이 7
 * - 가드: 번호·이름·BYLAYER는 전처럼, 0~255 밖은 null, = / <> 비교는 전처럼 트루컬러 값끼리만, 프록시 색 번호 조각은 그 번호.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, UnknownEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerBlockCommands } from '../../src/app/blocks';
import { registerHatchCommands } from '../../src/app/hatchcmd';
import { proxyEntities } from '../../src/edit/geom/proxygeom';
import { parseColor, testProp } from '../../src/edit/util/select';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { lw as lw0 } from '../edit/make';
import { makeHarness, modelEntities } from '../cmds2/harness';

const getContext = HTMLCanvasElement.prototype.getContext;
const dlg = () => document.querySelector('.dialog') as HTMLElement;
// 명령이 나눠 받는 모듈을 기다린 뒤 상자를 연다 — 조건 기다림(공용 규칙 13번, numof488 꼴)
const dialogReady = (label: RegExp) => vi.waitFor(() => expect(dlg()?.getAttribute('aria-label') ?? '').toMatch(label), { timeout: 10_000, interval: 5 });
const input = (aria: string) => dlg().querySelector(`[aria-label="${aria}"]`) as HTMLInputElement;
const ok = () => (dlg().querySelector('footer .btn.primary') as HTMLButtonElement).click();
const square = (x: number, y: number, s: number): Entity => ({ ...lw0([[x, y], [x + s, y], [x + s, y + s], [x, y + s]], true), handle: '' });

afterEach(() => {
  vi.restoreAllMocks();
  HTMLCanvasElement.prototype.getContext = getContext;
  document.body.replaceChildren();
});

describe('가) GRADIENT 설정(T) 색 1·색 2', () => {
  it('「255,0,0」·「0,0,255」 → 만든 해치의 그라데이션 색 번호 칸 1·5(트루컬러 값 그대로)', async () => {
    // 내부 점 미리보기 쉼(단조 시계)은 미리보기만 바꾸고 클릭으로 고른 경계와 무관 — 시계를 멈추지 않는다(clock466 한쪽 시계 표 밖)
    const h = makeHarness();
    registerHatchCommands(h.app);
    h.add(square(0, 0, 10));
    const run = h.run('GRADIENT', ['T', { click: [5, 5] }, '']);
    await dialogReady(/^그라데이션 설정$/);
    input('색 1(번호 또는 r,g,b)').value = '255,0,0';
    input('한 가지 색').checked = false;
    input('색 2(두 가지 색일 때)').value = '0,0,255';
    ok();
    await run;
    const g = (modelEntities(h.doc, 'HATCH')[0] as unknown as { gradient: { color1: unknown; color2: unknown } }).gradient;
    expect([g.color1, g.color2]).toEqual([
      { aci: 1, rgb: 0xff0000 },
      { aci: 5, rgb: 0x0000ff },
    ]);
  });
});

describe('나) EATTEDIT 특성 탭 색상', () => {
  async function insertWithAttrib() {
    // jsdom에는 캔버스가 없다(블록 미리보기는 그리지 않고 넘어간다)
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    const h = makeHarness();
    registerBlockCommands(h.app);
    let run = h.run('ATTDEF', [{ click: [0, 0] }]);
    await dialogReady(/^속성 정의$/);
    input('태그').value = 'no';
    input('기본값').value = '1';
    ok();
    await run;
    for (const a of h.doc.blocks.get(MODEL_SPACE)!.entities) h.st.selection.add(a.handle);
    run = h.run('BLOCK', []);
    await dialogReady(/^블록 정의$/);
    input('이름').value = 'TAG';
    ok();
    await run;
    run = h.run('INSERT', [{ click: [50, 50] }]);
    await dialogReady(/^삽입$/);
    ok();
    await dialogReady(/^속성 편집$/);
    ok();
    await run;
    const ins = h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'INSERT').at(-1) as { handle: string };
    const attrib = () => (h.doc.entityIndex.get(ins.handle) as unknown as { attribs: { color: { aci: number; rgb?: number } }[] }).attribs[0]!;
    const edit = async (color?: string) => {
      const r = h.run('EATTEDIT', [{ pick: ins.handle, at: [50, 50] }]);
      await dialogReady(/^향상된 속성 편집기/);
      if (color !== undefined) input('색상').value = color;
      ok();
      await r;
    };
    return { attrib, edit };
  }

  it('「255,0,0」 → 속성 색 번호 칸 1(트루컬러 값 그대로), 「128,128,128」 → 8', async () => {
    const { attrib, edit } = await insertWithAttrib();
    await edit('255,0,0');
    expect(attrib().color).toEqual({ aci: 1, rgb: 0xff0000 });
    await edit('128,128,128');
    expect(attrib().color).toEqual({ aci: 8, rgb: 0x808080 });
  });

  it('파일에서 읽은 트루컬러 속성(색 번호 칸 = 가까운 색)을 바꾸지 않고 확인하면 색이 그대로', async () => {
    const { attrib, edit } = await insertWithAttrib();
    attrib().color = { aci: 5, rgb: 0x0000ff };
    await edit();
    expect(attrib().color).toEqual({ aci: 5, rgb: 0x0000ff });
  });

  it('번호 「3」·「BYLAYER」는 전처럼(가드)', async () => {
    const { attrib, edit } = await insertWithAttrib();
    await edit('3');
    expect(attrib().color).toEqual({ aci: 3 });
    await edit('BYLAYER');
    expect(attrib().color).toEqual({ aci: 256 });
  });
});

describe('다) 특성 고르기 색 값(select.ts parseColor·testProp)', () => {
  const line = (color: Entity['color']): Entity => ({ ...lw0([[0, 0], [1, 0]]), color, handle: '1' });

  it('R,G,B의 색 번호 칸은 nearestAci — 트루컬러 값은 그대로', () => {
    expect(parseColor('255,0,0')).toEqual({ aci: 1, rgb: 0xff0000 });
    expect(parseColor('0, 0, 255')).toEqual({ aci: 5, rgb: 0x0000ff });
    expect(parseColor('128,128,128')).toEqual({ aci: 8, rgb: 0x808080 });
  });

  it('크고 작음 비교는 친 R,G,B의 가까운 색 번호와 견준다(전에는 7과)', () => {
    expect(testProp(line({ aci: 3 }), 'color', 'lt', '255,0,0')).toBe(false);
    expect(testProp(line({ aci: 3 }), 'color', 'gt', '255,0,0')).toBe(true);
    expect(testProp(line({ aci: 7 }), 'color', 'lt', '128,128,128')).toBe(true);
  });

  it('번호·이름·BYLAYER·0~255 밖은 전처럼, = 비교는 트루컬러 값끼리만(가드)', () => {
    expect(parseColor('3')).toEqual({ aci: 3 });
    expect(parseColor('red')).toEqual({ aci: 1 });
    expect(parseColor('bylayer')).toEqual({ aci: 256 });
    expect(parseColor('256,0,0')).toBeNull();
    expect(testProp(line({ aci: 1, rgb: 0xff0000 }), 'color', 'eq', '255,0,0')).toBe(true);
    expect(testProp(line({ aci: 1 }), 'color', 'eq', '255,0,0')).toBe(false);
    expect(testProp(line({ aci: 7 }), 'color', 'eq', '255,0,0')).toBe(false);
  });
});

describe('라) 프록시 그림 트루컬러 조각 → DXF로 쓴 객체', () => {
  /** 프록시 그림 묶음(saveloss 꼴 — ODA 명세 29장): 색 조각 하나 뒤 원 (1,2) r3 */
  function graphics(color: { type: 14; aci: number } | { type: 22; rgb: [number, number, number] }): Uint8Array {
    const chunks: { type: number; size: number; body: (dv: DataView, o: number) => void }[] = [
      color.type === 14
        ? { type: 14, size: 4, body: (dv, o) => dv.setInt32(o, color.aci, true) }
        : { type: 22, size: 4, body: (dv, o) => color.rgb.forEach((v, i) => dv.setUint8(o + i, v)) },
      {
        type: 2,
        size: 24 + 8 + 24,
        body: (dv, o) => {
          [1, 2, 0].forEach((v, i) => dv.setFloat64(o + i * 8, v, true));
          dv.setFloat64(o + 24, 3, true);
          [0, 0, 1].forEach((v, i) => dv.setFloat64(o + 32 + i * 8, v, true));
        },
      },
    ];
    const total = 8 + chunks.reduce((a, c) => a + 8 + c.size, 0);
    const dv = new DataView(new ArrayBuffer(total));
    dv.setUint32(0, total, true);
    dv.setUint32(4, chunks.length, true);
    let p = 8;
    for (const c of chunks) {
      dv.setUint32(p, 8 + c.size, true);
      dv.setUint32(p + 4, c.type, true);
      c.body(dv, p + 8);
      p += 8 + c.size;
    }
    return new Uint8Array(dv.buffer);
  }
  const proxy = (g: Uint8Array) => ({ ...entityDefaults(), handle: '7A0', layer: '0', type: 'UNKNOWN', originalType: 'MYCUSTOM', graphics: g }) as unknown as UnknownEntity;
  const circleColor = (g: Uint8Array) => {
    const doc = createNewDocument('metric');
    doc.blocks.get(MODEL_SPACE)!.entities.push(proxy(g) as Entity);
    const ms = readDxf(writeDxf(doc, { version: 'AC1032' }).data).blocks.get(MODEL_SPACE)!.entities;
    return ms.find((e) => e.type === 'CIRCLE')!.color;
  };

  it('트루컬러 255,0,0 → 객체 색 번호 칸 1(그림 객체·DXF로 쓰고 읽은 원 모두)', () => {
    const g = graphics({ type: 22, rgb: [255, 0, 0] });
    expect(proxyEntities(proxy(g))[0]!.color).toEqual({ aci: 1, rgb: 0xff0000 });
    expect(circleColor(g)).toMatchObject({ aci: 1, rgb: 0xff0000 });
  });

  it('색 번호 조각 3은 전처럼 3(가드)', () => {
    const g = graphics({ type: 14, aci: 3 });
    expect(proxyEntities(proxy(g))[0]!.color).toEqual({ aci: 3 });
    expect(circleColor(g).aci).toBe(3);
  });
});
