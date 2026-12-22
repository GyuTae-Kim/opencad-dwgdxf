/** 표시 목록 자르기(XCLIP): 선분·삼각형·글자·반전 */
import { describe, expect, it } from 'vitest';
import { DisplayListBuilder, pointInPolygon } from '../../src/render/displaylist';

const square = [0, 0, 10, 0, 10, 10, 0, 10];

function segs(b: DisplayListBuilder): number[][] {
  // 내부 임시 그림을 읽어 확인한다(시험 전용): x = [x0, y0, x1, y1, depth]×n
  const { x, n } = (b as unknown as { tempSegs: { x: ArrayLike<number>; n: number } }).tempSegs;
  const out: number[][] = [];
  for (let i = 0; i < n * 5; i += 5) out.push([x[i]!, x[i + 1]!, x[i + 2]!, x[i + 3]!].map((v) => +v.toFixed(6)));
  return out;
}

describe('표시 목록 자르기', () => {
  it('점 포함(홀짝)', () => {
    expect(pointInPolygon(5, 5, square)).toBe(true);
    expect(pointInPolygon(15, 5, square)).toBe(false);
  });

  it('선분은 경계 안 조각만 남는다', () => {
    const b = new DisplayListBuilder(() => false);
    b.pushClip(square);
    b.segment(-5, 5, 15, 5, 1);
    b.segment(20, 20, 30, 30, 1);
    b.popClip();
    b.segment(20, 20, 30, 30, 1);
    expect(segs(b)).toEqual([
      [0, 5, 10, 5],
      [20, 20, 30, 30],
    ]);
  });

  it('반전 자르기는 경계 밖만 남긴다', () => {
    const b = new DisplayListBuilder(() => false);
    b.pushClip(square, true);
    b.segment(-5, 5, 15, 5, 1);
    expect(segs(b)).toEqual([
      [-5, 5, 0, 5],
      [10, 5, 15, 5],
    ]);
  });

  it('오목한 경계도 교점마다 나눈다', () => {
    // ㄷ자 경계: 가운데 홈(4~6, 5~10)은 밖
    const u = [0, 0, 10, 0, 10, 10, 6, 10, 6, 5, 4, 5, 4, 10, 0, 10];
    const b = new DisplayListBuilder(() => false);
    b.pushClip(u);
    b.segment(-1, 8, 11, 8, 1);
    expect(segs(b)).toEqual([
      [0, 8, 4, 8],
      [6, 8, 10, 8],
    ]);
  });

  it('볼록 경계의 삼각형은 잘라 다시 나눈다', () => {
    // 삼각형 (-10,0)-(10,0)-(10,20)
    const b = new DisplayListBuilder(() => false);
    b.pushClip(square);
    b.triangle(-10, 0, 10, 0, 10, 20, 1);
    const { x: triX, n: triN } = (b as unknown as { tempTris: { x: Float64Array; n: number } }).tempTris;
    const t = triX.subarray(0, triN * 9);
    // 빗변 y = x + 10이 경계 위로 지나가므로 경계 안은 정사각형 전체(넓이 100)
    let area = 0;
    for (let i = 0; i + 8 < t.length + 1; i += 9) area += Math.abs((t[i + 3]! - t[i]!) * (t[i + 7]! - t[i + 1]!) - (t[i + 6]! - t[i]!) * (t[i + 4]! - t[i + 1]!)) / 2;
    expect(area).toBeCloseTo(100, 6);
    // 경계 밖으로 나간 꼭짓점이 없다
    for (let i = 0; i < t.length; i += 3) {
      expect(t[i]!).toBeGreaterThanOrEqual(-1e-9);
      expect(t[i + 1]!).toBeLessThanOrEqual(10 + 1e-9);
    }
  });

  const tris = (b: DisplayListBuilder): number[][] => {
    const { x, n } = (b as unknown as { tempTris: { x: ArrayLike<number>; n: number } }).tempTris;
    return Array.from({ length: n }, (_, i) => [0, 1, 3, 4, 6, 7].map((k) => x[i * 9 + k]!));
  };
  const area = (list: number[][]) => list.reduce((a, t) => a + Math.abs((t[2]! - t[0]!) * (t[5]! - t[1]!) - (t[4]! - t[0]!) * (t[3]! - t[1]!)) / 2, 0);

  // 760차: 전에는 조각의 무게중심으로 통째로 남기거나 버렸다
  it.each([
    ['오목한 경계 안', false, 90],
    ['오목한 경계 밖', true, 400 - 90],
  ])('채움은 %s만 남는다', (_n, inverted, want) => {
    // ㄷ자(100에서 홈 2 × 5를 뺀 90)를 덮은 20 × 20 네모
    const b = new DisplayListBuilder(() => false);
    b.pushClip([0, 0, 10, 0, 10, 10, 6, 10, 6, 5, 4, 5, 4, 10, 0, 10], inverted);
    b.triangles([-5, -5, 15, -5, 15, 15, -5, -5, 15, 15, -5, 15], 1);
    expect(area(tris(b))).toBeCloseTo(want, 6);
    // 홈 안의 점은 어느 조각에도 들지 않는다(반전이면 든다)
    const hit = tris(b).some((t) => pointInPolygon(5.1, 8.3, t));
    expect(hit).toBe(inverted);
  });

  it('반전한 네모는 채움에서 그 네모만 뺀다', () => {
    const b = new DisplayListBuilder(() => false);
    b.pushClip(square, true);
    b.triangles([-5, -5, 15, -5, 15, 15, -5, -5, 15, 15, -5, 15], 1);
    b.triangles([20, 20, 21, 20, 21, 21, 4, 4, 5, 4, 5, 5], 1);
    expect(area(tris(b))).toBeCloseTo(300.5, 6);
  });

  it('이미지도 경계 안만 남고 그림의 자리(UV)는 그대로다', () => {
    const b = new DisplayListBuilder(() => false);
    b.pushClip([2, 2, 6, 2, 6, 5, 2, 5]);
    // 10 × 10 이미지: u = x / 10, v = 1 − y / 10
    b.image('a.png', [0, 0, 0, 1, 10, 0, 1, 1, 10, 10, 1, 0, 0, 0, 0, 1, 10, 10, 1, 0, 0, 10, 0, 0], 1, { brightness: 50, contrast: 50, fade: 0, transparent: false });
    const im = (b as unknown as { images: { ox: number; oy: number; verts: Float32Array }[] }).images[0]!;
    const list: number[][] = [];
    for (let i = 0; i < im.verts.length; i += 12) list.push([0, 1, 4, 5, 8, 9].map((k) => im.verts[i + k]! + (k & 1 ? im.oy : im.ox)));
    expect(area(list)).toBeCloseTo(12, 5);
    for (let i = 0; i < im.verts.length; i += 4) {
      const [x, y] = [im.verts[i]! + im.ox, im.verts[i + 1]! + im.oy];
      expect([im.verts[i + 2]!, im.verts[i + 3]!].map((v) => +v.toFixed(5))).toEqual([x / 10, 1 - y / 10].map((v) => +v.toFixed(5)));
    }
  });
});
