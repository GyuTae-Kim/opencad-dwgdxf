/**
 * 532차(NC 418차에서 온 꼴): 그리지 않을 객체에 그리기 알림이 먼저 붙지 않는다.
 * 그리기 알림(「차수 25로 계산해 그렸습니다」·「점을 잇는 꺾은선으로 그렸습니다」·「치수 스타일대로 다시 만들어 그렸습니다」·
 * 「실선으로 그렸습니다」)은 객체를 그리는 동안 세는데, 494·497차 판정(dropIfBeyond — 최상위 객체를 마감할 때 ±1E300 밖이거나
 * 유한하지 않은 좌표면 그 객체를 통째로 빼고 entity.failed)이 그 뒤에 와서, 빼는 객체에도 「그렸습니다」가 함께 세어졌다.
 * 같은 판정으로: 그리기 알림은 객체를 마감할 때 그 객체가 표시 목록에 들어갈 때만 센다.
 */
import { describe, expect, it } from 'vitest';
import { type CadDocument, MODEL_SPACE } from '../../src/core/model';
import { createLinearDimension } from '../../src/edit/dim';
import { readDxf } from '../../src/io/dxf/reader';
import { type BuildOptions, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { makeDoc } from '../dim/doc';
import { bytesOf, dxfText } from './corrupt35';

const load = (ents: string[][], blocks: string[][] = [], tables: string[] = []): CadDocument => readDxf(bytesOf(dxfText(ents, blocks, tables)));
const scene = (doc: CadDocument, opt: Partial<BuildOptions> = {}) => buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null), ...opt });
const count = (s: ReturnType<typeof scene>, code: string) => s.warnings.find((w) => w.code === code)?.count ?? 0;
const drawn = (s: ReturnType<typeof scene>, h: string) => s.list.entities.some((b) => b.handle === h);
const V = (x: number, y: number) => ({ x, y, z: 0 });

/** 차수 30·조정점 31개 스플라인(실제 차수 30 > 25 — spline.degree_limited). 조정점 x = x0 + i × dx */
function spline30(handle: string, x0: number, dx: number): string[] {
  const out = ['0', 'SPLINE', '5', handle, '100', 'AcDbEntity', '8', '0', '100', 'AcDbSpline', '70', '8', '71', '30', '72', '0', '73', '31', '74', '0'];
  for (let i = 0; i < 31; i++) out.push('10', String(x0 + i * dx), '20', String((i * 7) % 5), '30', '0');
  return out;
}

/** 정점 6000개 스플라인 지시선(맞춤점이 한도를 넘어 꺾은선 — spline.fit_limited). 정점 x = x0 + i × dx */
function fitLeader(handle: string, x0: number, dx: number): string[] {
  const v: string[] = [];
  for (let i = 0; i < 6000; i++) v.push('10', String(x0 + i * dx), '20', String((i * 7) % 5), '30', '0');
  return ['0', 'LEADER', '5', handle, '100', 'AcDbEntity', '8', '0', '100', 'AcDbLeader', '3', 'Standard', '71', '1', '72', '1', '73', '3', '76', '6000', ...v];
}

/** 선종류 D(대시 1)로 그린 선 x0 → x0 + len(대시 수가 대시 일 한도를 넘어 실선 — linetype.dash_limited) */
function dashed(handle: string, x0: number, len: number): string[] {
  return ['0', 'LINE', '5', handle, '8', '0', '6', 'D', '10', String(x0), '20', '0', '30', '0', '11', String(x0 + len), '21', '0', '31', '0'];
}

/** 치수 블록이 없는 선형 치수 하나(dimension.generated)가 든 도면 */
function dimDoc(handle: string, x0: number, len: number): CadDocument {
  const doc = makeDoc();
  if (!doc.blocks.has(MODEL_SPACE)) doc.blocks.set(MODEL_SPACE, { name: '*Model_Space', handle: '', recordHandle: '', basePoint: V(0, 0), flags: 0, entities: [] });
  const a = createLinearDimension(doc, V(x0, 0), V(x0 + len, 0), V(x0 + len / 2, len / 5));
  a.handle = handle;
  doc.blocks.get(MODEL_SPACE)!.entities.push(a);
  return doc;
}

describe('그리지 않을 객체에 그리기 알림이 붙지 않는다(532차)', () => {
  it('±1E300 밖 스플라인: 객체를 빼면 「차수 25로 계산해 그렸습니다」를 세지 않는다', () => {
    const s = scene(load([spline30('F1', 2e300, 1e298)]));
    expect(drawn(s, 'F1')).toBe(false);
    expect(count(s, 'entity.failed')).toBe(1);
    expect(count(s, 'spline.degree_limited')).toBe(0);
  });

  it('대조: 같은 스플라인을 보통 좌표에 두면 그리고 알린다 — 빼는 것과 그리는 것이 함께면 그리는 것만 센다', () => {
    const near = scene(load([spline30('N1', 0, 1)]));
    expect(drawn(near, 'N1')).toBe(true);
    expect(count(near, 'entity.failed')).toBe(0);
    expect(count(near, 'spline.degree_limited')).toBe(1);
    const mixed = scene(load([spline30('F1', 2e300, 1e298), spline30('N1', 0, 1), spline30('N2', 0, 2)]));
    expect(drawn(mixed, 'F1')).toBe(false);
    expect(drawn(mixed, 'N1')).toBe(true);
    expect(count(mixed, 'entity.failed')).toBe(1);
    expect(count(mixed, 'spline.degree_limited')).toBe(2);
  });

  it('배율 1E300 블록 참조 안 스플라인: 참조를 빼면 블록 안 그리기 알림도 세지 않는다', () => {
    const blk = ['0', 'BLOCK', '8', '0', '2', 'S', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'S', ...spline30('2B', 0, 1), '0', 'ENDBLK', '8', '0'];
    const ins = ['0', 'INSERT', '5', '6A', '8', '0', '2', 'S', '10', '0', '20', '0', '30', '0', '41', '1e300', '42', '1e300', '43', '1'];
    const s = scene(load([ins], [blk]));
    expect(drawn(s, '6A')).toBe(false);
    expect(count(s, 'entity.failed')).toBe(1);
    expect(count(s, 'spline.degree_limited')).toBe(0);
    // 대조: 배율 1이면 그리고 알린다
    const one = scene(load([['0', 'INSERT', '5', '6B', '8', '0', '2', 'S', '10', '0', '20', '0', '30', '0']], [blk]));
    expect(drawn(one, '6B')).toBe(true);
    expect(count(one, 'spline.degree_limited')).toBe(1);
  });

  it('±1E300 밖 스플라인 지시선: 「점을 잇는 꺾은선으로 그렸습니다」를 세지 않는다(대조: 보통 좌표는 알림)', () => {
    const far = scene(load([fitLeader('8A', 2e300, 1e296)]));
    expect(drawn(far, '8A')).toBe(false);
    expect(count(far, 'entity.failed')).toBe(1);
    expect(count(far, 'spline.fit_limited')).toBe(0);
    const near = scene(load([fitLeader('8B', 0, 1)]));
    expect(drawn(near, '8B')).toBe(true);
    expect(count(near, 'spline.fit_limited')).toBe(1);
  });

  it('±1E300 밖 치수(블록 없음): 「치수 스타일대로 다시 만들어 그렸습니다」를 세지 않는다(대조: 보통 좌표는 알림)', () => {
    const far = scene(dimDoc('D1', 2e300, 1e300));
    expect(drawn(far, 'D1')).toBe(false);
    expect(count(far, 'entity.failed')).toBe(1);
    expect(count(far, 'dimension.generated')).toBe(0);
    const near = scene(dimDoc('D2', 0, 100));
    expect(drawn(near, 'D2')).toBe(true);
    expect(count(near, 'dimension.generated')).toBe(1);
  });

  it('±1E300 밖 대시 선: 「실선으로 그렸습니다」를 세지 않는다(대조: 보통 좌표는 알림)', () => {
    // draw-limits 꼴: 요소 1000개(대시·빈칸 ±unit) 선종류 D를 장면 조각 한도 1000으로 — 요소를 밟는 일이 예산을 넘어 실선
    const ltype = (unit: number): string[] => {
      const out = ['0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LTYPE', '70', '1', '0', 'LTYPE', '2', 'D', '70', '0', '3', 'd', '72', '65', '73', '1000', '40', String(1000 * unit)];
      for (let i = 0; i < 500; i++) out.push('49', String(unit), '74', '0', '49', String(-unit), '74', '0');
      out.push('0', 'ENDTAB', '0', 'ENDSEC');
      return out;
    };
    const far = scene(load([dashed('L1', 2e300, 1000 * 19999 * 1e293)], [], ltype(1e293)), { scenePieceLimit: 1000 });
    expect(drawn(far, 'L1')).toBe(false);
    expect(count(far, 'entity.failed')).toBe(1);
    expect(count(far, 'linetype.dash_limited')).toBe(0);
    const near = scene(load([dashed('L2', 0, 1000 * 19999)], [], ltype(1)), { scenePieceLimit: 1000 });
    expect(drawn(near, 'L2')).toBe(true);
    expect(count(near, 'linetype.dash_limited')).toBe(1);
  });
});
