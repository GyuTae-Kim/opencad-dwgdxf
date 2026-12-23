/** 768차: 함께 복사한 객체의 연관 잇기(순수 셈). 앱의 복사 길마다의 표는 tests/app/assoccopy768.test.ts */
import { describe, expect, it } from 'vitest';
import { assocTrial } from './assoctrial';

/** 정해진 차례의 난수(LCG) */
function lcg(seed: number): () => number {
  let s = seed;
  return () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
}

describe('무작위로 놓고 고르고 복사한 도면', () => {
  it('이어진 해치와 치수 점의 수가 함께 고른 것에서 센 수와 같고, 가리키는 객체가 제 자리에 있고, 원본은 그대로다', () => {
    const r = lcg(768);
    const seen = new Map<string, number>();
    const total = { hatches: 0, plain: 0, points: 0 };
    for (let i = 0; i < 80; i++) {
      const t = assocTrial(r);
      expect(t.got, `${i} ${t.tags.join(' · ')}`).toEqual(t.want);
      expect(t.kept, `${i} 원본`).toBe(true);
      for (const g of t.tags) seen.set(g, (seen.get(g) ?? 0) + 1);
      for (const k of ['hatches', 'plain', 'points'] as const) total[k] += t.got[k];
    }
    // 빠진 칸이 없다: 자리 둘 · 돌출 둘 · 길 여섯 · 도면 둘 · 고르기 둘 · 벌 셋
    expect(seen.size).toBe(17);
    expect(Math.min(...seen.values())).toBeGreaterThan(4);
    expect(total.hatches).toBeGreaterThan(300);
    expect(total.plain).toBeGreaterThan(40);
    expect(total.points).toBeGreaterThan(2500);
  });
});
