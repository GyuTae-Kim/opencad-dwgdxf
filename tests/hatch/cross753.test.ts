/**
 * 753차: 서로 걸친 해치 고리의 그림이 752차에 정한 넓이와 같은지 — 점을 품은 고리 수가 일반은 홀수, 외부는 딱 하나, 무시는 하나 이상인 곳만 칠한다.
 * 전에는 단색이 겹친 곳도 칠하고(40 × 30 네모 둘이 20 × 20 겹치면 2,400), 무시 방식의 무늬가 겹친 곳을 비웠다.
 * 걸치지 않은 해치(떨어짐·섬·맞닿음)는 ringsCross가 거짓이라 그리는 길이 전과 같다.
 */
import { describe, expect, it } from 'vitest';
import { hatchArea } from '../../src/app/inquiry';
import { packBulge } from '../../src/core/lwpoly';
import { type Entity, type HatchEntity, type LineEntity, MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { explodeEntity } from '../../src/edit/geom/explode';
import { buildSpace } from '../../src/render/build';
import { SEG_STRIDE, TRI_STRIDE } from '../../src/render/displaylist';
import { patternSegments } from '../../src/render/hatch';
import { coverTriangles, coveredArea, ringsCross } from '../../src/render/hatchcover';
import { TextEngine } from '../../src/text/layout';
import { add, newDoc } from './helpers';

const box = (x: number, y: number, w: number, h: number): number[] => [x, y, x + w, y, x + w, y + h, x, y + h];
const disc = (cx: number, cy: number, r: number, n = 48): number[] => Array.from({ length: n * 2 }, (_, i) => (i % 2 ? cy + r * Math.sin(((i >> 1) / n) * 2 * Math.PI) : cx + r * Math.cos(((i >> 1) / n) * 2 * Math.PI)));
const turn = (l: readonly number[], a: number, ox = 0, oy = 0): number[] => l.map((_, i) => (i % 2 ? oy + l[i - 1]! * Math.sin(a) + l[i]! * Math.cos(a) : ox + l[i]! * Math.cos(a) - l[i + 1]! * Math.sin(a)));
const triArea = (t: readonly number[]): number => {
  let a = 0;
  for (let i = 0; i + 5 < t.length; i += 6) a += Math.abs((t[i + 2]! - t[i]!) * (t[i + 5]! - t[i + 1]!) - (t[i + 4]! - t[i]!) * (t[i + 3]! - t[i + 1]!)) / 2;
  return a;
};
const inRing = (x: number, y: number, c: readonly number[]): boolean => {
  let r = false;
  for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) if (c[i + 1]! > y !== c[j + 1]! > y && x < ((c[j]! - c[i]!) * (y - c[i + 1]!)) / (c[j + 1]! - c[i + 1]!) + c[i]!) r = !r;
  return r;
};
/** 점을 덮은 삼각형 수 */
const covers = (x: number, y: number, t: readonly number[]): number => {
  let n = 0;
  for (let i = 0; i + 5 < t.length; i += 6) {
    const d = (a: number, b: number) => (t[i + b]! - t[i + a]!) * (y - t[i + a + 1]!) - (t[i + b + 1]! - t[i + a + 1]!) * (x - t[i + a]!);
    const [p, q, r] = [d(0, 2), d(2, 4), d(4, 0)];
    if ((p > 0 && q > 0 && r > 0) || (p < 0 && q < 0 && r < 0)) n++;
  }
  return n;
};
const wanted = (style: number) => (c: number) => (style === 1 ? c === 1 : style === 2 ? c > 0 : c % 2 === 1);
const hatch = (rings: number[][], style: number, pattern = false): HatchEntity =>
  ({
    type: 'HATCH',
    ...entityDefaults(),
    handle: 'H',
    patternName: pattern ? 'P' : 'SOLID',
    solid: !pattern,
    associative: false,
    hatchStyle: style,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: rings.map((r) => ({ flags: 3, polyline: { closed: true, verts: packBulge(Array.from({ length: r.length / 2 }, (_, i) => ({ x: r[i * 2]!, y: r[i * 2 + 1]!, bulge: 0 }))) }, sources: [] })),
    // 간격 1, y가 0.5씩 어긋난 가로 선
    patternLines: pattern ? [{ angle: 0, base: { x: 0, y: 0.5 }, offset: { x: 0, y: 1 }, dashes: [] }] : [],
    seedPoints: [],
  }) as unknown as HatchEntity;
const scene = (h: HatchEntity) => {
  const doc = newDoc();
  add(doc, h as Entity);
  return buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
};
const drawn = (h: HatchEntity) => {
  const tris: number[] = [];
  let len = 0;
  for (const c of scene(h).list.chunks) {
    const f = new Float32Array(c.tris);
    for (let i = 0; i + 3 < f.length; i += TRI_STRIDE) tris.push(f[i]! + c.ox, f[i + 1]! + c.oy);
    const s = new Float32Array(c.segs);
    for (let i = 0; i + 3 < s.length; i += SEG_STRIDE) len += Math.hypot(s[i + 2]! - s[i]!, s[i + 3]! - s[i + 1]!);
  }
  return { tris, len };
};

const crossed: [string, number[][], [number, number, number]][] = [
  ['네모 둘이 20 × 20 겹침', [box(0, 0, 40, 30), box(20, 10, 40, 30)], [1600, 1600, 2000]],
  ['변을 함께 쓰며 20 × 30 겹침', [box(0, 0, 40, 30), box(20, 0, 40, 30)], [1200, 1200, 1800]],
  ['십자로 가로지름', [box(0, 10, 60, 10), box(20, 0, 10, 40)], [800, 800, 900]],
  // 셋이 겹친 곳 5 × 20: 일반은 칠하고 외부는 비운다
  ['셋이 겹침', [box(0, 0, 40, 30), box(20, 10, 40, 30), box(30, 0, 5, 50)], [1650, 1550, 2050]],
  ['바깥 안의 겹친 섬 둘', [box(0, 0, 100, 60), box(10, 10, 30, 20), box(30, 20, 30, 20)], [5000, 4900, 6000]],
  ['같은 네모 둘과 걸친 네모', [box(0, 0, 40, 30), box(0, 0, 40, 30), box(20, 10, 40, 30)], [1200, 800, 2000]],
];

describe('걸친 고리의 그림 = 넓이', () => {
  it.each(crossed)('%s: 단색·무늬·넓이가 손으로 센 값(일반·외부·무시)', (_, rings, want) => {
    expect(ringsCross(rings)).toBe(true);
    for (const s of [0, 1, 2]) {
      expect(hatchArea(hatch(rings, s)), `넓이 ${s}`).toBeCloseTo(want[s]!, 4);
      expect(triArea(drawn(hatch(rings, s)).tris), `단색 ${s}`).toBeCloseTo(want[s]!, 2);
      // 간격 1인 가로 선이라 선 길이의 합이 넓이다
      expect(drawn(hatch(rings, s, true)).len, `무늬 ${s}`).toBeCloseTo(want[s]!, 2);
      const lines = (explodeEntity(hatch(rings, s, true), newDoc()).add ?? []) as LineEntity[];
      expect(lines.reduce((n, l) => n + Math.abs(l.end.x - l.start.x), 0), `분해 ${s}`).toBeCloseTo(want[s]!, 4);
    }
  });

  it('원 둘(r 10, 사이 10)이 걸친 단색은 활꼴 넓이로 센 값', () => {
    const lens = 2 * 100 * Math.acos(0.5) - 5 * Math.sqrt(300);
    const ring = (x: number) => ({ flags: 3, polyline: { closed: true, verts: packBulge([{ x: x - 10, y: 0, bulge: 1 }, { x: x + 10, y: 0, bulge: 1 }]) }, sources: [] });
    for (const [s, want] of [[0, 200 * Math.PI - 2 * lens], [1, 200 * Math.PI - 2 * lens], [2, 200 * Math.PI - lens]] as const) {
      const h = { ...hatch([], s), paths: [ring(0), ring(10)] } as unknown as HatchEntity;
      expect(hatchArea(h)).toBeCloseTo(want, 4);
      expect(Math.abs(triArea(drawn(h).tris) - want) / want).toBeLessThan(4e-3);
    }
  });

  it('무작위로 걸친 고리: 점마다 규칙대로 한 번만 덮고, 삼각형·훑은 넓이가 같다', () => {
    let seed = 753;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let n = 0;
    for (let t = 0; t < 30; t++) {
      const rings = Array.from({ length: 2 + Math.floor(rnd() * 4) }, () => {
        const [x, y, r] = [rnd() * 60, rnd() * 60, 8 + rnd() * 20];
        return rnd() < 0.4 ? disc(x, y, r, 7 + Math.floor(rnd() * 20)) : turn(box(-r, -r / 2, 2 * r, r), rnd() * 3, x, y);
      });
      if (!ringsCross(rings)) continue;
      n++;
      for (const s of [0, 1, 2]) {
        const tris = coverTriangles(rings, s)!;
        expect(triArea(tris)).toBeCloseTo(coveredArea(rings, s), 6);
        let bad = 0;
        for (let i = 0; i < 25; i++)
          for (let j = 0; j < 25; j++) {
            const [x, y] = [-20 + (i + 0.371) * 4, -20 + (j + 0.613) * 4];
            if (covers(x, y, tris) !== (wanted(s)(rings.filter((r) => inRing(x, y, r)).length) ? 1 : 0)) bad++;
          }
        expect(bad, `${t}번째, 섬 방식 ${s}`).toBe(0);
      }
    }
    expect(n).toBeGreaterThan(20);
  });

  it('위아래로 맞닿은 칸의 꼭짓점은 서로의 변에 들어 있다(돌려 보아도 벌어지지 않음)', () => {
    const tris = coverTriangles([box(0, 0, 40, 30), box(20, 10, 40, 30), box(5, 30, 10, 10)], 2)!;
    const pts = new Set<string>();
    for (let i = 0; i < tris.length; i += 2) pts.add(`${tris[i]},${tris[i + 1]}`);
    const all = [...pts].map((p) => p.split(',').map(Number) as [number, number]);
    let bad = 0;
    for (let i = 0; i + 5 < tris.length; i += 6)
      for (const [a, b] of [[0, 2], [2, 4], [4, 0]] as const) {
        const [x0, y0, x1, y1] = [tris[i + a]!, tris[i + a + 1]!, tris[i + b]!, tris[i + b + 1]!];
        const L = Math.hypot(x1 - x0, y1 - y0);
        bad += all.filter(([x, y]) => {
          const u = ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / (L * L);
          return u > 1e-9 && u < 1 - 1e-9 && Math.abs((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / L < 1e-9;
        }).length;
      }
    expect(bad).toBe(0);
  });

  it('일이 한도를 넘으면 null(부른 쪽이 전처럼 깊이로 고른 고리를 채운다)', () => {
    expect(coverTriangles([box(0, 0, 40, 30), box(20, 10, 40, 30)], 0, { n: 0, limit: 5 })).toBeNull();
  });
});

describe('걸치지 않은 고리는 전 그대로', () => {
  const plain: [string, number[][]][] = [
    ['떨어진 둘', [box(0, 0, 40, 30), box(50, 0, 40, 30)]],
    ['섬 안의 섬', [box(0, 0, 100, 60), box(10, 10, 60, 40), box(20, 20, 10, 10)]],
    ['변이 맞닿은 둘', [box(0, 0, 40, 30), box(40, 0, 40, 30)]],
    ['변의 일부가 맞닿은 둘', [box(0, 0, 40, 30), box(40, 10, 40, 50)]],
    ['꼭짓점만 맞닿은 둘', [box(0, 0, 40, 30), box(40, 30, 40, 30)]],
    ['바깥 변에 붙은 섬', [box(0, 0, 100, 60), box(0, 10, 20, 20)]],
    ['바깥 구석에 붙은 섬', [box(0, 0, 100, 60), box(0, 0, 20, 20)]],
    ['바깥에 꼭짓점이 닿은 마름모 섬', [box(0, 0, 40, 40), [20, 0, 40, 20, 20, 40, 0, 20]]],
    ['같은 네모 둘', [box(0, 0, 40, 30), box(0, 0, 40, 30)]],
    ['오목한 고리의 홈에 든 고리', [[0, 0, 50, 0, 50, 50, 40, 50, 40, 10, 10, 10, 10, 50, 0, 50], box(10, 10, 30, 30)]],
    ['벽돌 쌓기', Array.from({ length: 24 }, (_, i) => box((i % 6) * 20 + (i < 12 ? 0 : 10), Math.floor(i / 6) * 8, 20, 8))],
    ['원 구멍 격자', [box(0, 0, 100, 100), ...Array.from({ length: 81 }, (_, i) => disc(10 + (i % 9) * 10, 10 + Math.floor(i / 9) * 10, 4, 16))]],
  ];
  it.each(plain)('%s', (_, rings) => {
    for (const a of [0, 0.5, 1.2]) {
      const at = rings.map((r) => turn(r, a, 1000, -2000));
      expect(ringsCross(at), `${a} 라디안 돌림`).toBe(false);
    }
  });
  it('곡선을 다르게 펴 조금 어긋난 맞닿음은 그 여유 안에서 걸친 것이 아니다', () => {
    // 반지름 20 원과 그 원을 구멍으로 둔 고리(펴는 수가 다르다)
    const rings = [disc(0, 0, 20, 48), disc(0, 0, 20, 36), box(-40, -40, 80, 80)];
    expect(ringsCross(rings, 0.2)).toBe(false);
  });
  it('홀짝 무늬는 고리 수로 고른 구간과 전의 구간이 같다', () => {
    const rings = [box(0, 0, 100, 60), box(10, 10, 60, 40), box(20, 20, 10, 10)];
    const lines = hatch(rings, 0, true).patternLines;
    expect(patternSegments(lines, rings, undefined, undefined, undefined, 0)).toEqual(patternSegments(lines, rings));
  });
});
