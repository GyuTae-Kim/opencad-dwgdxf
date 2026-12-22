/**
 * 754차: 선종류 무늬의 실제 길이와 폭 있는 폴리선을 손으로 센 값과 견준다. 표는 docs/CHANGELOG.md 754차 절.
 * 고친 것 — 무늬가 양 끝 대시로 끝난다(전에는 시작점에서 무늬를 재고 끝에서 잘려 틈으로 끝나기도 했다), 원은 주기가 딱 떨어진다, 글자 든 선종류의 글이
 * 대시가 아니라 틈에 놓인다, 폭 있는 폴리선에도 무늬가 입히고 이웃한 곧은 세그먼트의 모서리가 맞대어진다.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, Entity, LinetypeElement } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { buildSpace } from '../../src/render/build';
import { SEG_STRIDE, TRI_STRIDE } from '../../src/render/displaylist';
import { dashPolyline } from '../../src/render/linetype';
import { TextEngine } from '../../src/text/layout';
import { arc, circle, line, lw } from '../edit/make';

const plain = (length: number): LinetypeElement => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } });
const D = (e: Entity, o: Record<string, unknown> = {}): Entity => ({ ...e, linetype: 'D', ...o }) as Entity;
const r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;

/** 그림: 선 조각과 삼각형(월드 좌표) */
function draw(ents: Entity[], opt: { header?: Record<string, number>; lt?: LinetypeElement[]; ltFactor?: number } = {}) {
  const doc: CadDocument = createNewDocument('metric');
  const elements = opt.lt ?? [plain(10), plain(-5)];
  doc.linetypes.set('D', { name: 'D', handle: 'A0', flags: 0, description: '', patternLength: elements.reduce((a, e) => a + Math.abs(e.length), 0), elements });
  for (const [k, v] of Object.entries(opt.header ?? {})) doc.header.set(k, v);
  doc.blocks.get(MODEL_SPACE)!.entities.push(...ents);
  const { list } = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null), ltFactor: opt.ltFactor });
  const segs: number[][] = [];
  const tris: number[][] = [];
  for (const c of list.chunks) {
    const S = new Float32Array(c.segs);
    for (let i = 0; i < c.segCount; i++) segs.push([0, 1, 2, 3].map((k) => S[i * SEG_STRIDE + k]! + (k % 2 ? c.oy : c.ox)));
    const T = new Float32Array(c.tris);
    for (let i = 0; i < c.triCount; i++) tris.push([0, 1, 2].flatMap((k) => [T[(i * 3 + k) * TRI_STRIDE]! + c.ox, T[(i * 3 + k) * TRI_STRIDE + 1]! + c.oy]));
  }
  const area = tris.reduce((a, t) => a + Math.abs((t[2]! - t[0]!) * (t[5]! - t[1]!) - (t[4]! - t[0]!) * (t[3]! - t[1]!)) / 2, 0);
  return { segs, tris, area };
}
/** 가로선의 대시 [시작, 끝](X) */
const xs = (d: { segs: number[][] }) => d.segs.map((s) => [r3(s[0]!), r3(s[2]!)]);
const len = (s: number[]) => Math.hypot(s[2]! - s[0]!, s[3]! - s[1]!);

describe('무늬는 양 끝이 대시(대시 10·틈 5 — 한 주기 15)', () => {
  it('선 100: 주기 여섯에 남는 10을 나눠 양 끝 대시가 10, 사이는 10·5 그대로', () => {
    expect(xs(draw([D(line(0, 0, 100, 0))]))).toEqual([
      [0, 10],
      [15, 25],
      [30, 40],
      [45, 55],
      [60, 70],
      [75, 85],
      [90, 100],
    ]);
  });

  it('선 30: 주기 둘이 꼭 맞으면 양 끝은 대시의 반(5)씩', () => {
    expect(xs(draw([D(line(0, 0, 30, 0))]))).toEqual([
      [0, 5],
      [10, 20],
      [25, 30],
    ]);
  });

  it('선 44: 양 끝 대시를 12로 늘인다 — 전에는 [30, 40] 뒤가 틈으로 끝났다', () => {
    expect(xs(draw([D(line(0, 0, 44, 0))]))).toEqual([
      [0, 12],
      [17, 27],
      [32, 44],
    ]);
  });

  it('실선이 되는 경계는 한 주기: 14.9는 실선, 15는 대시 5·틈 5·대시 5', () => {
    expect(xs(draw([D(line(0, 0, 14.9, 0))]))).toEqual([[0, 14.9]]);
    expect(xs(draw([D(line(0, 0, 15, 0))]))).toEqual([
      [0, 5],
      [10, 15],
    ]);
  });

  it('LTSCALE 2 × CELTSCALE 0.5는 1과 같고, 둘 다 2면 한 주기 60', () => {
    const a = xs(draw([D(line(0, 0, 100, 0), { ltscale: 0.5 })], { header: { $LTSCALE: 2 } }));
    expect(a).toEqual(xs(draw([D(line(0, 0, 100, 0))])));
    expect(xs(draw([D(line(0, 0, 100, 0), { ltscale: 2 })], { header: { $LTSCALE: 2 } }))).toEqual([
      [0, 40],
      [60, 100],
    ]);
  });

  it('PSLTSCALE 1의 1:2 뷰포트(배율 2): 모형 100은 종이 50이라 한 주기가 모형 30', () => {
    expect(xs(draw([D(line(0, 0, 100, 0))], { ltFactor: 2 }))).toEqual([
      [0, 15],
      [25, 45],
      [55, 75],
      [85, 100],
    ]);
  });

  it('호도 양 끝이 대시다: 반지름 40의 90도(62.832)는 첫 대시와 끝 대시가 (62.832 − 60 + 10) / 2', () => {
    const d = draw([D(arc(0, 0, 40, 0, 90))]);
    // 조각은 짧은 현이라 이어진 것을 모은다
    const runs: number[] = [];
    let prev: number[] | null = null;
    for (const s of d.segs) {
      if (prev && Math.hypot(prev[2]! - s[0]!, prev[3]! - s[1]!) < 1e-3) runs[runs.length - 1]! += len(s);
      else runs.push(len(s));
      prev = s;
    }
    expect(runs).toHaveLength(5);
    expect(runs[0]).toBeCloseTo(6.416, 1);
    expect(runs[4]).toBeCloseTo(6.416, 1);
    expect(runs[2]).toBeCloseTo(10, 1);
    expect(d.segs[0]!.slice(0, 2).map(r3)).toEqual([40, 0]);
    expect(d.segs[d.segs.length - 1]!.slice(2).map(r3)).toEqual([0, 40]);
  });

  it('원은 끝이 없어 주기가 딱 떨어진다: 둘레 62.832(주기 4.19)는 네 주기로 — 대시 10.47·틈 5.24가 이음매 없이', () => {
    const d = draw([D(circle(0, 0, 10))]);
    const total = d.segs.reduce((a, s) => a + len(s), 0);
    expect(total / (2 * Math.PI * 10)).toBeCloseTo(2 / 3, 2);
    // (10, 0)에서 시작하고, 거기 닿는 앞쪽(4사분면 끝)은 틈
    expect(d.segs[0]!.slice(0, 2).map(r3)).toEqual([10, 0]);
    const last = d.segs[d.segs.length - 1]!;
    expect(Math.atan2(last[3]!, last[2]!) * 10).toBeCloseTo(-20 * Math.PI / 4 / 3, 1);
  });

  it('PLINEGEN 0은 정점마다 대시로 시작하고 끝나며, 1은 정점을 지나 이어진다', () => {
    const pl = (plinegen: boolean) => draw([D(lw([[0, 0], [22, 0], [44, 0]]), { plinegen })]);
    expect(xs(pl(false))).toEqual([
      [0, 8.5],
      [13.5, 22],
      [22, 30.5],
      [35.5, 44],
    ]);
    // 이어진 무늬는 선 44와 같다(가운데 대시만 정점에서 두 조각)
    expect(xs(pl(true))).toEqual([
      [0, 12],
      [17, 22],
      [22, 27],
      [32, 44],
    ]);
  });

  it('점으로 시작하는 무늬는 시작점에 점이 있다(전과 같음)', () => {
    expect(xs(draw([D(line(0, 0, 11, 0))], { lt: [plain(0), plain(-5)] }))).toEqual([
      [0, 0],
      [5, 5],
      [10, 10],
    ]);
  });
});

describe('글자 든 선종류', () => {
  /** acad.lin의 GAS_LINE 꼴: A,10,-4,["GAS",S=2,X=-2,Y=-1],-5 */
  const texts = [{ at: 14, text: 'GAS', scale: 2, rotation: 0, absolute: false, dx: -2, dy: -1 }];
  const place = (pts: number[], scale = 1) => {
    const out: number[][] = [];
    const dash: number[][] = [];
    dashPolyline(pts, false, { dashes: [10, -4, -5], period: 19, texts }, (x0, y0, x1, y1) => dash.push([x0, y0, x1, y1].map(r3)), (x, y, a, t) => out.push([x, y, a, t.scale, t.dx].map(r3)), undefined, scale);
    return { out, dash };
  };

  it('글은 붙은 틈이 끝나는 자리에서 X만큼 — 틈 [10, 19]의 14, 곧 글의 왼쪽이 12(전에는 대시 위 8)', () => {
    // 48 = 19 × 2 + 10: 대시 [0, 10] · [19, 29] · [38, 48]
    const { out, dash } = place([0, 0, 48, 0]);
    expect(dash).toEqual([
      [0, 0, 10, 0],
      [19, 0, 29, 0],
      [38, 0, 48, 0],
    ]);
    expect(out).toEqual([
      [14, 0, 0, 2, -2],
      [33, 0, 0, 2, -2],
    ]);
  });

  it('축척은 글 크기와 X·Y에도 들고, 세로선에서는 방향이 90도', () => {
    const { out } = place([0, 0, 0, 96], 2);
    expect(out).toEqual([
      [0, 28, r3(Math.PI / 2), 4, -4],
      [0, 66, r3(Math.PI / 2), 4, -4],
    ]);
  });

  it('도면의 선종류에서도: 틈 요소에 붙은 글이 그 틈의 끝(5 + 4 = 9)에서 놓인다', () => {
    const doc = createNewDocument('metric');
    doc.linetypes.set('D', { name: 'D', handle: 'A0', flags: 0, description: '', patternLength: 20, elements: [plain(10), { length: -4, flags: 2, text: 'I', scale: 2, rotation: 0, offset: { x: 0, y: -1 } }, plain(-6)] });
    doc.blocks.get(MODEL_SPACE)!.entities.push(D(line(0, 0, 20, 0)));
    const { glyphs } = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) }).list;
    expect(glyphs.instanceCount).toBe(1);
    const f = new Float32Array(glyphs.instances);
    expect([f[4]! + f[5]!, f[6]! + f[7]!].map(r3)).toEqual([9, -1]);
  });
});

describe('폭 있는 폴리선', () => {
  it('폭 10의 ㄱ자(100 + 100): 바깥 모서리가 비지 않아 넓이가 2000(전에는 모서리가 비고 안쪽이 겹쳤다)', () => {
    const d = draw([lw([[0, 0], [100, 0], [100, 100]], false, undefined, 10)]);
    expect(d.area).toBeCloseTo(2000, 3);
    // 바깥 모서리 (105, -5)와 안쪽 모서리 (95, 5)
    const pts = d.tris.flatMap((t) => [0, 1, 2].map((k) => `${r3(t[k * 2]!)},${r3(t[k * 2 + 1]!)}`));
    expect(pts).toContain('105,-5');
    expect(pts).toContain('95,5');
  });

  it('닫힌 네모 100 × 50, 폭 10: 바깥 110 × 60에서 안 90 × 40을 뺀 3000', () => {
    expect(draw([lw([[0, 0], [100, 0], [100, 50], [0, 50]], true, undefined, 10)]).area).toBeCloseTo(3000, 3);
  });

  it('폭이 0에서 20으로 변하는 세그먼트 100은 삼각형 1000', () => {
    const e = lw([[0, 0], [100, 0]]) as Extract<Entity, { type: 'LWPOLYLINE' }>;
    expect(draw([{ ...e, widths: new Float64Array([0, 20, 0, 0]) }]).area).toBeCloseTo(1000, 3);
  });

  it('아주 뾰족한 모서리와 곧게 이어진 정점은 맞대지 않는다', () => {
    // 5.7도로 되돌아오는 세그먼트: 맞대면 점이 폭의 열 배 넘게 나간다
    const sharp = draw([lw([[0, 0], [100, 0], [0, 10]], false, undefined, 10)]);
    expect(Math.max(...sharp.tris.flatMap((t) => [t[0]!, t[2]!, t[4]!]))).toBeLessThan(101);
    expect(draw([lw([[0, 0], [40, 0], [100, 0]], false, undefined, 10)]).area).toBeCloseTo(1000, 3);
  });

  it('무늬가 있으면 대시마다 띠: 폭 4의 100은 대시 일곱 × 10 × 4 = 280(전에는 이어진 400)', () => {
    const d = draw([D(lw([[0, 0], [100, 0]], false, undefined, 4))]);
    expect(d.tris).toHaveLength(14);
    expect(d.area).toBeCloseTo(280, 3);
  });

  it('PLINEGEN 1이면 띠의 무늬도 정점을 지나고, 폭이 변하는 세그먼트가 있으면 정점마다 다시', () => {
    const two = (o: Record<string, unknown>) => draw([D(lw([[0, 0], [22, 0], [44, 0]], false, undefined, 2), { plinegen: true, ...o })]);
    // 이어진 무늬: 대시 12 + 10 + 12 = 34
    expect(two({}).area).toBeCloseTo(68, 3);
    // 둘째 세그먼트의 폭이 2 → 0: 세그먼트마다 8.5·틈 5·8.5. 첫째 17 × 2, 둘째는 0부터 8.5와 13.5부터 22의 띠
    const w = (x: number) => 2 * (1 - x / 22);
    const taper = 17 * 2 + ((w(0) + w(8.5)) / 2) * 8.5 + ((w(13.5) + w(22)) / 2) * 8.5;
    expect(two({ constantWidth: 0, widths: new Float64Array([2, 2, 2, 0, 0, 0]) }).area).toBeCloseTo(taper, 3);
  });

  it('점 무늬의 점은 폭을 가로지르는 선', () => {
    const d = draw([D(lw([[0, 0], [10, 0]], false, undefined, 4))], { lt: [plain(6), plain(-2), plain(0), plain(-2)] });
    expect(d.segs.map((s) => s.map(r3))).toEqual([[5, -2, 5, 2]]);
  });
});
