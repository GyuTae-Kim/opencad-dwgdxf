// @vitest-environment jsdom
/**
 * 544차: 트루컬러 갈래(541~543차) 닫기 — SELECTSIMILAR(유사 선택) 「색상」 비교가 트루컬러 객체의 색 번호 칸까지 견줘,
 * 눈에 같은 트루컬러를 다른 색으로 갈랐다.
 * - DXF에 62(색 번호)와 420(트루컬러)이 함께 있으면 색은 420이고 62는 옛 판 호환 근삿값이다. 543차 전 이 앱(COLOR T·GRADIENT 등 —
 *   541~543차)과 다른 프로그램은 트루컬러의 62를 가장 가까운 색이 아닌 값(7 등)으로 썼다. 같은 파일 select.ts sameColor(QSELECT·FILTER =)와
 *   그리기(render/build.ts colorSpec)는 트루컬러 값만 본다. 그런데 similarKey는 `c${aci}:${rgb}`로 색 번호 칸까지 열쇠에 넣어
 *   같은 빨강(255,0,0)인데 62가 7인 것과 1인 것이 서로 「비슷하지 않다」고 했다.
 * - 가드: 색 번호 1(트루컬러 없음)과 트루컬러 255,0,0은 다른 색(전처럼), 트루컬러 값이 다르면 가까운 색 번호가 같아도 다른 색,
 *   도면층별·블록별에 남은 rgb는 열쇠 그대로(그리기와 고르기가 달리 보는 자리 — 건드리지 않음), 색상을 끈 설정은 색을 보지 않음.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { lw } from '../edit/make';
import { makeHarness } from '../cmds2/harness';

const MODE_KEY = 'opencad.selectsimilarmode';
type Color = Entity['color'];

afterEach(() => {
  localStorage.removeItem(MODE_KEY);
});

/** 같은 도면층의 가로선 여럿을 DXF로 쓰고 읽은 것(62·420 왕복 — 읽은 색을 먼저 단언한다) */
function viaDxf(colors: Color[]): Entity[] {
  const doc = createNewDocument('metric');
  const ms = doc.blocks.get(MODEL_SPACE)!.entities;
  colors.forEach((color, i) => ms.push({ ...lw([[0, i], [10, i]]), color, layer: '0', handle: `A${i}0` } as Entity));
  return readDxf(writeDxf(doc, { version: 'AC1032' }).data)
    .blocks.get(MODEL_SPACE)!
    .entities.filter((e) => e.type === 'LWPOLYLINE');
}

/** 진짜 SELECTSIMILAR 명령: 설정(SELECTSIMILARMODE 비트)을 저장해 두고 ref번째 선을 골라 찾은 수 줄을 돌려준다 */
async function similar(ents: Entity[], ref: number, mode: number): Promise<string | undefined> {
  localStorage.setItem(MODE_KEY, String(mode));
  const h = makeHarness();
  registerUtil2SelectCommands(h.app);
  const added = ents.map((e) => h.add({ ...e, handle: '' }));
  await h.run('SELECTSIMILAR', [{ sel: [added[ref]!.handle] }]);
  return h.printed.at(-1);
}

describe('SELECTSIMILAR 색상 — 트루컬러는 트루컬러 값으로 견준다', () => {
  it('같은 255,0,0인데 62가 7(옛 판)·1인 둘 → 서로 비슷함(2개), 색 번호 1만인 선은 빠짐', async () => {
    const colors: Color[] = [{ aci: 7, rgb: 0xff0000 }, { aci: 1, rgb: 0xff0000 }, { aci: 1 }];
    const ents = viaDxf(colors);
    expect(ents.map((e) => e.color)).toEqual(colors);
    expect(await similar(ents, 0, 1)).toBe('2개를 찾음');
    expect(await similar(ents, 1, 1)).toBe('2개를 찾음');
  });

  it('회색 128,128,128을 62 7·8로 — 비슷함(2개)', async () => {
    const ents = viaDxf([{ aci: 7, rgb: 0x808080 }, { aci: 8, rgb: 0x808080 }]);
    expect(await similar(ents, 1, 1)).toBe('2개를 찾음');
  });

  it('색상과 도면층을 함께 켜도(1+2) 같은 트루컬러면 비슷함', async () => {
    const ents = viaDxf([{ aci: 7, rgb: 0x0000ff }, { aci: 5, rgb: 0x0000ff }]);
    expect(await similar(ents, 0, 3)).toBe('2개를 찾음');
  });
});

describe('가드 — 전처럼', () => {
  it('색 번호 1(트루컬러 없음)을 고르면 트루컬러 255,0,0은 빠짐', async () => {
    const ents = viaDxf([{ aci: 1 }, { aci: 1, rgb: 0xff0000 }, { aci: 1 }]);
    expect(await similar(ents, 0, 1)).toBe('2개를 찾음');
  });

  it('트루컬러 값이 다르면(255,0,0·254,0,0 — 가까운 색 번호는 둘 다 1) 다른 색', async () => {
    const ents = viaDxf([{ aci: 1, rgb: 0xff0000 }, { aci: 1, rgb: 0xfe0000 }]);
    expect(await similar(ents, 0, 1)).toBe('1개를 찾음');
  });

  it('도면층별·블록별에 남은 rgb는 열쇠 그대로(도면층별과 도면층별+rgb는 서로 다름)', async () => {
    const ents: Entity[] = [{ aci: 256 }, { aci: 256, rgb: 0x00ff00 }, { aci: 0 }, { aci: 0, rgb: 0x00ff00 }].map((color, i) => ({ ...lw([[0, i], [10, i]]), color, layer: '0', handle: '' }) as Entity);
    expect(await similar(ents, 0, 1)).toBe('1개를 찾음');
    expect(await similar(ents, 2, 1)).toBe('1개를 찾음');
  });

  it('색상을 끈 설정(도면층만 = 2)은 색을 보지 않음 — 셋 모두', async () => {
    const ents = viaDxf([{ aci: 7, rgb: 0xff0000 }, { aci: 1, rgb: 0xff0000 }, { aci: 1 }]);
    expect(await similar(ents, 0, 2)).toBe('3개를 찾음');
  });
});
