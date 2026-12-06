/**
 * 481차 CI(SKP 372차 꼴 — 시험 조각 안 차례 + 임계 경로 다시 재기). #533~#536 PR 실행 넷(477~480차)의 작업·단계 시간으로 임계 경로를 가르니 가장 큰 단일 단계는
 * 늘 가장 늦은 시험 조각의 `npx vitest run`(82~88초)이었고, 조각 일곱 가운데 넷·다섯이 맨 끝에 i18n-screens327-<언어> 한 파일만 혼자 돌았다(혼자 꼬리 4.3~9.8초) —
 * 결과 캐시가 없는 CI에서 vitest 기본 차례(BaseSequencer.sort)는 파일 바이트 큰 것부터라, 본문(화면 모으기)을 i18n-screens327-shared.ts에 둔 얇은 다섯 파일(3~5 KB·CI 4.2~11.4초)이
 * 늘 그 조각의 바이트 차례 91~106번째(112개 가운데)에 놓였다. tests/weighted-sequencer.ts가 조각을 쓰는 실행에서 조각 안 차례도 나눔과 같은 무게 큰 것부터로 돌린다.
 * 지키는 것: ① 조각 일곱의 합이 시험 파일 전체이고 겹침 0(나눔 그대로) ② 조각마다 차례가 무게 큰 것부터(같으면 경로 사전 차례) — 표의 가장 무거운 일곱은 저마다 조각 맨 앞,
 * i18n-screens327 다섯은 그 조각의 앞 넷 안 ③ 조각을 쓰지 않는 실행(npm test·로컬 vitest)은 vitest 기본 차례(부모 sort) 그대로.
 * vitest/node는 부모 순서기만 가짜로 바꾼다(node 쪽 꾸러미를 시험 일꾼에 읽지 않게 — 가짜 부모 sort는 받은 차례를 뒤집어 돌려줘 불렸는지 가린다).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { WeightedSequencer } from './weighted-sequencer';

vi.mock('vitest/node', () => ({
  BaseSequencer: class {
    ctx: unknown;
    constructor(ctx: unknown) {
      this.ctx = ctx;
    }
    async sort(files: unknown[]): Promise<unknown[]> {
      return [...files].reverse();
    }
  },
}));

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARDS = 7;
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.test.ts') ? [p] : [];
  });
/** vite.config test.include(tests/**\/*.test.ts)와 같은 시험 파일 */
const FILES = walk(join(ROOT, 'tests')).map(rel).sort();
const weights = JSON.parse(readFileSync(join(ROOT, 'tests/shard-weights.json'), 'utf8')) as Record<string, number>;
const known = Object.values(weights).sort((a, b) => a - b);
const fallback = known[Math.floor(known.length / 2)]!;
const w = (k: string): number => weights[k] ?? fallback;
const heavyFirst = (a: string, b: string): number => w(b) - w(a) || (a < b ? -1 : a > b ? 1 : 0);
type Spec = Parameters<WeightedSequencer['sort']>[0][number];
const spec = (k: string): Spec => ({ moduleId: join(ROOT, k) }) as unknown as Spec;
const key = (s: Spec): string => s.moduleId.slice(ROOT.length + 1).split(sep).join('/');
const make = (shard?: { index: number; count: number }): WeightedSequencer => new WeightedSequencer({ config: { root: ROOT, shard } } as never);
/** 본문을 i18n-screens327-shared.ts에 둔 얇은 무거운 시험 — 바이트 차례면 조각 맨 끝에 혼자 돌던 꼬리 */
const THIN = ['de', 'en', 'ja', 'ko', 'zh-CN'].map((l) => `tests/i18n-screens327-${l}.test.ts`);

describe('481차 시험 조각 안 차례', () => {
  it('① 조각 일곱의 합이 시험 파일 전체이고 겹침 0 · ② 조각마다 무게 큰 것부터', async () => {
    const all: string[] = [];
    const firsts: string[] = [];
    for (let index = 1; index <= SHARDS; index++) {
      const seq = make({ index, count: SHARDS });
      const order = (await seq.sort(await seq.shard(FILES.map(spec)))).map(key);
      all.push(...order);
      firsts.push(order[0]!);
      expect(order, `조각 ${index} 차례`).toEqual([...order].sort(heavyFirst));
      for (const f of THIN) if (order.includes(f)) expect(order.indexOf(f), `조각 ${index}의 ${f} 자리(${order.length}개 가운데)`).toBeLessThan(4);
    }
    expect([...all].sort(), '조각 합').toEqual(FILES);
    expect([...firsts].sort(), '조각마다 맨 앞 = 표의 가장 무거운 일곱').toEqual([...FILES].sort(heavyFirst).slice(0, SHARDS).sort());
    expect(THIN.every((f) => FILES.includes(f)), '얇은 다섯이 시험 파일에 있다(이름이 바뀌면 이 표도)').toBe(true);
  });

  it('③ 조각을 쓰지 않는 실행은 vitest 기본 차례(부모 sort) 그대로', async () => {
    const input = FILES.slice(0, 7).map(spec);
    expect((await make().sort(input)).map(key)).toEqual(FILES.slice(0, 7).reverse());
    expect(await make().shard(input)).toBe(input);
  });
});
