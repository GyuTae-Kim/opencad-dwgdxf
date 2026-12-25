/** 786차: 바뀐 자리 곁에 놓는 번호의 자리 — 겹치지 않고, 곁에 있거나 줄로 제 것을 가리킨다 */
import { describe, expect, it } from 'vitest';
import { type Spot, TRIANGLE, digitScale, placeTags } from '../../src/edit/compare/tags';
import type { Box } from '../../src/edit/compare/sets';

const H = 10;
const rect = (x: number, y: number): Box => ({ minX: x - 1.55 * H, minY: y - 0.8 * H, maxX: x + 1.55 * H, maxY: y + 1.885 * H });
const meet = (a: Box, b: Box): boolean => a.minX < b.maxX - 1e-6 && b.minX < a.maxX - 1e-6 && a.minY < b.maxY - 1e-6 && b.minY < a.maxY - 1e-6;
const gap = (a: Box, b: Box): number => Math.hypot(Math.max(0, a.minX - b.maxX, b.minX - a.maxX), Math.max(0, a.minY - b.maxY, b.minY - a.maxY));
const at = (no: number, x: number, y: number, w = 40, h = 20): Spot => ({ no, box: { minX: x, minY: y, maxX: x + w, maxY: y + h } });

describe('786차: 번호 놓기', () => {
  it('세모 안에 숫자가 들고, 빈 자리면 오른쪽 위 귀에 놓는다. 그 자리에 도면의 것이 있으면 비킨다', async () => {
    expect([7, 12, 345, 1234].map(digitScale)).toEqual([1, 0.9, 0.6, 0.45]);
    expect(TRIANGLE[1]![0] - TRIANGLE[0]![0]).toBeGreaterThan(2.5);
    const [t] = await placeTags([at(7, 0, 0)], H, 0, () => 0);
    expect([t!.no, t!.link, rect(t!.x, t!.y).minX, rect(t!.x, t!.y).minY]).toEqual([7, undefined, 43.5, 23.5]);
    const [left] = await placeTags([at(7, 0, 0)], H, 0, (b) => (b.minX > 40 ? 2 : 0));
    expect(rect(left!.x, left!.y).maxX).toBeCloseTo(-3.5, 9);
  });

  it('한자리에 몰려도 겹치지 않고, 곁에 놓지 못한 번호는 제 상자까지 줄을 긋는다', async () => {
    const spots = Array.from({ length: 40 }, (_, i) => at(i + 1, i * 3, 0, 1, 30));
    const tags = await placeTags(spots, H, 0, () => 0);
    const boxes = tags.map((t) => rect(t.x, t.y));
    expect(boxes.flatMap((a, i) => boxes.slice(0, i).filter((b) => meet(a, b)))).toEqual([]);
    // 줄이 없는 번호는 제 상자에서 틈(글자 높이의 0.35배)의 대각선 안에 있다
    const near = tags.filter((t) => !t.link);
    expect([near.length > 3, near.filter((t) => gap(rect(t.x, t.y), t.box) > 3.5 * Math.SQRT2 + 1e-6).length]).toEqual([true, 0]);
    const linked = tags.filter((t) => t.link);
    expect([linked.length > 3, linked.filter(({ link, box }) => !(link![1].x >= box.minX && link![1].x <= box.maxX && link![1].y >= box.minY && link![1].y <= box.maxY)).length]).toEqual([true, 0]);
  });

  it('돌린 도면에서는 번호도 돌려 놓고 상자 밖에 있다', async () => {
    const [t] = await placeTags([at(12, 0, 0)], H, Math.PI / 2, () => 0);
    // 90° 돌면 세모의 상자는 −18.85 ~ 8, −15.5 ~ 15.5
    expect([t!.x - 18.85, t!.y - 15.5].map((v) => +v.toFixed(6))).toEqual([43.5, 23.5]);
  });
});
