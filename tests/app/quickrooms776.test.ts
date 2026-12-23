/**
 * 776차: 벽을 바둑판으로 놓은 평면도에서 빠른 측정의 넓이 · 둘레 · 사이 거리 · 길이 · 각이 손으로 적은 셈(quickrooms.ts)과 같은지,
 * 커서 하나에서 보는 것이 도면 크기에 따라 늘지 않는지
 */
import { describe, expect, it } from 'vitest';
import type { NearWork } from '../../src/app/neargeom';
import { Placed, QuickLook } from '../../src/app/quickmeasure';
import type { Entity } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { applyOps } from '../../src/edit/session';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { compare, makePlan } from './quickrooms';
import { H, define, insertOf, pickerOf, put, reseed } from './nestmodel';

describe('벽 바둑판', () => {
  it.each([['가까운 좌표', false], ['측량 좌표', true]])('%s: 든 곳과 모양과 보이는지가 섞여도 식의 값이다', (_n, big) => {
    const count: Record<string, number> = {};
    const bad: string[] = [];
    for (let s = 0; s < 14; s++) {
      reseed(776_000 + s * 37);
      const plan = makePlan(big);
      const kept = new Placed();
      bad.push(...compare(plan, (tol, ax) => new QuickLook({ doc: plan.doc, gen: 0, picker: plan.pk, view: plan.view, px: 0.05, tol, ax }, kept), big, 6, count));
    }
    expect(bad).toEqual([]);
    // 갈래마다 견준 것이 있다
    const few = Object.entries({ '닫힌 자리': 20, '열린 자리': 20, '사이 거리': 60, '사이 거리 없음': 15, '보이는 벽': 40, '안 보이는 벽': 10, 직각: 3 }).filter(([k, n]) => (count[k] ?? 0) < n);
    expect(few).toEqual([]);
  });
});

describe('커서 하나의 걸음', () => {
  const V = (x: number, y: number) => ({ x, y, z: 0 });
  const seg = (a: number, b: number, c: number, d: number) => ({ ...entityDefaults(), type: 'LINE', handle: H(), start: V(a, b), end: V(c, d) }) as unknown as Entity;
  /** 한 변 10인 칸 n × n: 칸마다 왼쪽과 아래쪽 벽 */
  const grid = (n: number): Entity[] => Array.from({ length: n * n }, (_, i) => [i % n, Math.floor(i / n)]).flatMap(([x, y]) => [seg(x! * 10, y! * 10, x! * 10 + 10, y! * 10), seg(x! * 10, y! * 10, x! * 10, y! * 10 + 10)]);
  const PUT = { at: [0, 0, 0], s: [1, 1, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 } as const;

  it.each(['맨 위', '블록'])('%s의 객체 200개와 3,200개에서 보는 상자와 조각이 두 배로도 늘지 않고, 옮긴 벽을 바로 안다', (where) => {
    const run = (n: number) => {
      const doc = createNewDocument('metric');
      const list = grid(n);
      if (where === '맨 위') put(doc, ...list);
      else {
        define(doc, 'G', list);
        for (const e of list) doc.entityIndex.set(e.handle, e);
        put(doc, insertOf('G', PUT));
      }
      const kept = new Placed();
      const steps: number[] = [];
      let gen = 0;
      const at = (n * 10) / 2;
      const answer = () => {
        const picker = pickerOf(doc);
        const look = (work: NearWork) => new QuickLook({ doc, gen, picker, view: [-50, -50, n * 10 + 50, n * 10 + 50], px: 0.1, tol: 0.5, ax: { x: 1, y: 0 }, work }, kept);
        const p = { x: at + 4, y: at + 3 };
        // 앞의 부름이 상자 나무를 만든다
        look({ boxes: 0, pieces: 0 }).gaps(p);
        const w = { boxes: 0, pieces: 0 };
        const q = look(w);
        const got = [q.gaps(p).map((g) => g.d), q.held({ x: at, y: at + 3 })?.length, q.region(p)?.a];
        steps.push(w.boxes + w.pieces);
        return got;
      };
      const before = answer();
      // 오른쪽 벽을 2만큼 민다
      const wall = list.find((e) => e.type === 'LINE' && e.start.x === at + 10 && e.end.x === at + 10 && e.start.y === at)! as Extract<Entity, { type: 'LINE' }>;
      const after = { ...wall, start: V(at + 12, at), end: V(at + 12, at + 10) } as Entity;
      const op = { kind: 'modify', block: where === '맨 위' ? MODEL_SPACE : 'G', before: wall, after } as const;
      applyOps(doc, [op]);
      gen++;
      const moved = answer();
      applyOps(doc, [{ ...op, before: after, after: wall }]);
      gen++;
      return { steps, answers: [before, moved, answer()] };
    };
    const [few, many] = [run(10), run(40)];
    // 가로 · 세로, 벽의 길이, 칸의 넓이. 민 벽은 옆 칸의 위아래 벽에 닿아 칸이 12 × 10이 된다
    const want = [[[10, 10], 10, 100], [[12, 10], 10, 120], [[10, 10], 10, 100]];
    expect([few.answers, many.answers]).toEqual([want, want]);
    // 객체는 16배인데 걸음은 두 배가 되지 않는다
    expect(Math.max(...many.steps)).toBeLessThan(2 * Math.max(...few.steps));
  });
});
