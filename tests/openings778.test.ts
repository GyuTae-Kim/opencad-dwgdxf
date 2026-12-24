/**
 * 778차: 벽 끝 사이의 열린 자리를 어림해 막는 셈(src/edit/hatch/openings.ts)을 닫힌 자리 찾기(QuickLook.region)로 돌린다.
 * 넓이는 모두 치수에서 손으로 셈한 답이고 단위는 mm다. 막아야 할 것과 막지 말아야 할 것을 따로 본다
 */
import { describe, expect, it } from 'vitest';
import { Placed, QuickLook } from '../src/app/quickmeasure';
import { type Entity, entityDefaults } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { pickerOf, put } from './app/nestmodel';

type XY = readonly [number, number];
let serial = 0xc000;
const base = (type: string) => ({ ...entityDefaults(), type, handle: (serial++).toString(16).toUpperCase() });
/** 이은 선 */
const run = (...p: XY[]) => (dx: number, dy: number): Entity[] => p.slice(1).map((b, i) => ({ ...base('LINE'), start: { x: p[i]![0] + dx, y: p[i]![1] + dy, z: 0 }, end: { x: b[0] + dx, y: b[1] + dy, z: 0 } }) as unknown as Entity);
const box = (x0: number, y0: number, x1: number, y1: number) => run([x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]);
const arc = (x: number, y: number, r: number, from: number, to: number) => (dx: number, dy: number): Entity[] => [{ ...base('ARC'), center: { x: x + dx, y: y + dy, z: 0 }, radius: r, startAngle: (from * Math.PI) / 180, endAngle: (to * Math.PI) / 180 } as unknown as Entity];
type Part = (dx: number, dy: number) => Entity[];

/** at에서 누르고 잰 넓이(안쪽 도형을 뺀 것, m²)와 막은 자리의 길이들(mm). 닫히지 않으면 '열림' */
function measure(parts: readonly Part[], at: XY, limit: number, off: XY = [0, 0]): string {
  const doc = createNewDocument('metric');
  put(doc, ...parts.flatMap((f) => f(...off)));
  const [x, y] = [at[0] + off[0], at[1] + off[1]];
  const look = new QuickLook({ doc, gen: 0, picker: pickerOf(doc), view: [x - 30000, y - 30000, x + 30000, y + 30000], px: 5, tol: 0, ax: { x: 1, y: 0 }, ...(limit ? { closing: { limit, cap: Math.max(400, 0.4 * limit) } } : {}) }, new Placed());
  const r = look.region({ x, y });
  if (!r) return '열림';
  const sizes = (r.openings ?? []).map((o) => Math.round(o.reduce((s, p, i) => (i ? s + Math.hypot(p.x - o[i - 1]!.x, p.y - o[i - 1]!.y) : 0), 0))).sort((a, b) => a - b);
  return `${(r.a / 1e6).toFixed(3)} ${sizes.join('+')}`.trim();
}
/** [이름, 도형, 누른 자리, 한도, 답] */
type Row = [string, Part[], XY, number, string];
const wrong = (rows: Row[], off?: XY): string[] => rows.flatMap(([name, parts, at, limit, want]) => {
  const got = measure(parts, at, limit, off);
  return got === want ? [] : [`${name}: ${got} (답 ${want})`];
});

// 한 줄 벽의 두 방(6 × 4 m, 4 × 4 m)과 그 사이의 900 문 자리
const SINGLE = [run([6000, 1000], [6000, 0], [0, 0], [0, 4000], [6000, 4000], [6000, 1900]), run([6000, 0], [10000, 0], [10000, 4000], [6000, 4000])];
// 두께 200의 두 줄 벽: 왼 방 6 × 4 m, 오른 방 4 × 4 m, 사이 벽(6000~6200)의 문 자리 1000~1900에는 마구리 둘
const DOUBLE = [box(-200, -200, 10400, 4200), run([6000, 1000], [6000, 0], [0, 0], [0, 4000], [6000, 4000], [6000, 1900], [6200, 1900], [6200, 4000], [10200, 4000], [10200, 0], [6200, 0], [6200, 1000], [6000, 1000])];
// 사이 벽이 옆벽을 만나는 자리의 문: 마구리에서 옆벽(y = 0)까지 900
const BESIDE = [box(-200, -200, 10400, 4200), run([0, 0], [10200, 0], [10200, 4000], [6200, 4000], [6200, 900], [6000, 900], [6000, 4000], [0, 4000], [0, 0])];
// 네 벽이 모서리에서 만나지 않는다: 오른쪽 위 구석이 가로 600 · 세로 500 열렸다
const CORNER = [run([4400, 4000], [0, 4000], [0, 0], [5000, 0], [5000, 3500])];
// 오른 벽이 호이고 그 위에 500쯤 열린 자리가 있다
const CURVED = [run([5000, 0], [0, 0], [0, 4000], [5000, 4000]), arc(5000, 2000, 2000, -90, 60)];

describe('벽 끝 사이의 열린 자리(778차)', () => {
  const doors: Row[] = [
    ['막지 않으면 두 방이 하나로', SINGLE, [1000, 1000], 0, '40.000'],
    ['한 줄 벽의 문', SINGLE, [1000, 1000], 900, '24.000 900'],
    ['한 줄 벽의 문, 옆 방', SINGLE, [7000, 500], 900, '16.000 900'],
    ['한도보다 넓은 문은 그대로', SINGLE, [1000, 1000], 899, '40.000'],
    ['두 줄 벽의 문은 이 방 쪽 벽면에서', DOUBLE, [1000, 1000], 1000, '24.000 900'],
    ['두 줄 벽의 문, 옆 방', DOUBLE, [7000, 500], 1000, '16.000 900'],
    ['두 줄 벽의 문 사이(벽 두께)', DOUBLE, [6100, 1500], 1000, '0.180 900+900'],
    ['두 줄 벽, 한도보다 넓은 문', DOUBLE, [1000, 1000], 800, '40.180'],
    ['옆벽 앞의 문', BESIDE, [1000, 1000], 1000, '24.000 900'],
    ['옆벽 앞의 문, 옆 방', BESIDE, [7000, 500], 1000, '16.000 900'],
    ['열린 모서리는 두 벽을 늘여 만나는 데까지', CORNER, [1000, 1000], 1200, '20.000 1100'],
  ];
  it('마주 본 벽 끝 · 두 줄 벽 · 옆벽 · 모서리: 한도 안이면 막은 넓이와 막은 길이, 밖이면 막지 않은 넓이', () => {
    expect(wrong(doors)).toEqual([]);
  });
  it('측량 좌표(4,000,000쯤)에서도 같은 답이다', () => {
    expect(wrong(doors, [4_000_000.125, 3_800_000.375])).toEqual([]);
  });
  it('방을 가르지 않는 자리는 한도 안이어도 막지 않는다', () => {
    const room = box(0, 0, 8000, 6000);
    expect(
      wrong([
        ['벽에서 600 떨어진 기둥', [room, box(600, 2000, 1100, 2500)], [4000, 1000], 900, '47.750'],
        ['ㄷ자 붙박이장', [room, run([3000, 6000], [3000, 5400], [3800, 5400], [3800, 6000])], [4000, 1000], 900, '47.520'],
        ['ㄷ자 가구의 오목한 자리', [room, run([3000, 3000], [5000, 3000], [5000, 4000], [4600, 4000], [4600, 3400], [3400, 3400], [3400, 4000], [3000, 4000], [3000, 3000])], [4000, 1000], 1500, '46.720'],
        ['따로 선 칸막이', [room, box(3000, 2000, 3100, 4000)], [1000, 1000], 900, '47.800'],
        ['삐져나온 꼬리', [run([0, 0], [8020, 0]), run([8000, 0], [8000, 6000], [0, 6000], [0, 0])], [1000, 1000], 900, '48.000'],
        ['방 안의 닫힌 방', [room, box(2000, 2000, 4000, 4000)], [1000, 1000], 900, '44.000'],
        ['그 안쪽', [room, box(2000, 2000, 4000, 4000)], [3000, 3000], 900, '4.000'],
      ]),
    ).toEqual([]);
  });
  it('열린 문짝은 벽 끝으로 보지 않는다: 문짝이 벽과 한 도면층이어도 벽 사이를 막는다', () => {
    const leaf = run([6000, 1000], [6900, 1000]);
    expect(
      wrong([
        ['한 줄 벽의 문짝', [...SINGLE, leaf], [1000, 1000], 1000, '24.000 900'],
        ['한 줄 벽의 문짝, 문이 열린 방', [...SINGLE, leaf], [7000, 500], 1000, '16.000 900'],
      ]),
    ).toEqual([]);
  });
  it('방 안에 따로 선 길고 얇은 벽도 안쪽 도형이다(막지 않을 때도)', () => {
    const wall = [box(0, 0, 10000, 6000), box(2000, 3000, 8000, 3100)];
    expect(wrong([0, 900].map((limit): Row => [`한도 ${limit}`, wall, [1000, 1000], limit, '59.400']))).toEqual([]);
  });
  it('기둥과 벽 사이를 눌러도 방을 잰다', () => {
    const corner = [box(0, 0, 8000, 6000), box(300, 5300, 700, 5700)];
    expect(wrong(([[150, 5600], [150, 5850], [500, 5850], [4000, 1000]] as const).map((at): Row => [at.join(), corner, at, 900, '47.840']))).toEqual([]);
  });
  it('모서리가 덜 닿은 창고와, 벽 너머로 이어 그은 막음은 버리지 않는다', () => {
    const store = [box(0, 0, 8000, 6000), run([1300, 24], [1300, 1500], [24, 1500])];
    // 세로 벽(두께 200)에 왼쪽 칸막이는 24 못 미치고 오른쪽은 900 문이다. 왼쪽은 양쪽이 한 방이고 오른쪽 아래는 다른 방이다
    const across = [box(0, 0, 10000, 6000), box(5000, 0, 5200, 4500), box(1500, 3000, 4976, 3200), run([10000, 3000], [6100, 3000], [6100, 3200], [10000, 3200])];
    expect(
      wrong([
        ['창고', store, [600, 600], 1000, '1.950 24+24'],
        ['창고 바깥', store, [4000, 1000], 1000, '46.050 24+24'],
        // 60 - 14.4(오른쪽 아래 방) - 0.9 - 0.6952 - 0.78(벽) - 0.18(문 자리의 벽 두께)
        ['벽 너머', across, [1000, 1000], 1200, '43.045 900'],
        ['오른쪽 아래 방', across, [7000, 1000], 1200, '14.400 900'],
      ]),
    ).toEqual([]);
  });
  it('짧게 남은 벽은 문짝이 아니다: 마구리 없는 두 줄 벽과, 민벽 앞에서 끝난 벽', () => {
    // 왼쪽 위 방은 6 × 1.3 m. 사이 벽(6000~6200)이 600 올라가 마구리 없이 끝나고 옆벽까지 700
    const bare = [box(-200, -200, 10400, 4700), box(0, 0, 6000, 3000), run([6000, 3800], [6000, 3200], [0, 3200], [0, 4500], [10200, 4500], [10200, 3200], [6700, 3200], [6700, 3000], [10200, 3000], [10200, 0], [6200, 0], [6200, 3800])];
    const leaf = run([6200, 3800], [6900, 3800]);
    // ㄱ자 벽이 두 옆벽에 600씩 못 미친다
    const bent = [box(0, 0, 5000, 4000), run([600, 2700], [3500, 2700], [3500, 3400])];
    expect(
      wrong([
        ['마구리 없음', bare, [1000, 4000], 850, '7.800 700'],
        ['마구리 없음, 문짝', [...bare, leaf], [1000, 4000], 850, '7.800 700'],
        ['마구리 없음, 옆 방', [...bare, leaf], [9000, 4400], 850, '5.200 500+700'],
        ['ㄱ자 벽', bent, [1000, 1000], 700, '15.450 600+600'],
        ['ㄱ자 벽 안', bent, [1000, 3500], 700, '4.550 600+600'],
      ]),
    ).toEqual([]);
  });
  it('휜 두 줄 벽의 문은 안쪽 줄끼리 잇는다', () => {
    const on = (r: number, t: number): XY => [5000 + r * Math.cos((t * Math.PI) / 180), 2000 + r * Math.sin((t * Math.PI) / 180)];
    const wall = [3000, 3100].flatMap((r) => [arc(5000, 2000, r, -90, 20), arc(5000, 2000, r, 34, 90), run([5000, 2000 + r], [3000 - r, 2000 + r], [3000 - r, 2000 - r], [5000, 2000 - r])]);
    // 5 × 6 m + 반원 - 14°의 활꼴, 막은 길이는 현 2 × 3000 × sin 7°
    const area = 30 + 4.5 * (Math.PI - (14 * Math.PI) / 180 + Math.sin((14 * Math.PI) / 180));
    expect(measure([...wall, run(on(3000, 20), on(3100, 20)), run(on(3000, 34), on(3100, 34))], [1000, 1000], 800)).toBe(`${area.toFixed(3)} 731`);
  });
  it('호로 휜 벽의 끝도 곧게 늘여 막는다', () => {
    // 반지름 2000의 60°에서 (5000, 4000)까지: 막지 않으면 열림
    expect(measure(CURVED, [1000, 1000], 0)).toBe('열림');
    const got = measure(CURVED, [1000, 1000], 1200).split(' ');
    expect(got).toHaveLength(2);
    expect(Math.abs(Number(got[0]) - (20 + 2 * Math.PI))).toBeLessThan(0.5);
  });
});
