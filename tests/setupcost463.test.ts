/**
 * 463차 (B) CI: 시험 안 무거운 준비 되풀이 감사(NC 341·STEP 352·SKP 355차와 같은 주제 — 공통 기준 topic-nc341). 표는 docs/CHANGELOG.md 463차 절. 소스 글만(시험을 돌리지 않는다).
 * 무게표(tests/shard-weights.json) 상위 20 파일을 갈랐다 — 큰 자료를 만드는 것이 시험 대상인 robust·perf 파일(블록 펼침·할당 실패·큰 배열·해치·압축 풀기 한도·
 * 씨앗으로 이어지는 무작위 자료·CLI 자식 프로세스)과 beforeAll로 앱을 한 번 세우는 앱 파일이 대부분이고, 읽기 전용 준비를 되풀이하는 파일 셋은 모두
 * 파일 시간의 −10% 밑이라 고친 파일 0(NC 341과 같은 결과):
 *  - perf/doctransfer129: dwgDoc() 10번(합성 DXF 읽기 → DWG 쓰기 → 읽기) — 하나 + 객체 4,500 + 보내기가 37 ms(로컬)라 10번 ≤ 0.37초 / 시험 6.27초(6% 밑)
 *  - perf/progressive: 윤곽 글꼴 모음(textEngine)을 시험마다 — 한 번으로 줄여 재 보니 시험 2 1,484 → 1,500 ms(바뀜 0 — 몫은 글자 배치·그리기)라 되돌림
 *  - ui/labelinname353: src .ts(약 10 MB) 읽기 두 번 — 디스크 캐시 읽기 수십 ms / 파일 수 초(1% 밑)
 *  가) 위 셋의 되풀이 준비 자리 수가 표와 같다 — 늘면(새 시험이 같은 준비를 또 하면) 몫을 다시 재고 표를 고친다
 *  나) 무게표 상위 20 파일의 beforeEach 안에 큰 준비(앱 세우기·도면 읽기·소스·글꼴 파일 읽기·합성 도면) 0 — 되풀이할 읽기 전용 준비는 beforeAll·모듈 상수로
 *      (앱·DOM·가짜 전역·시계처럼 바뀌는 상태는 시험마다 그대로 — 462차 격리)
 *  다) 표의 파일은 무게표에 있다(이름이 바뀌면 표를 고친다)
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** 주석 줄은 뺀 글(셈이 설명 글에 걸리지 않게) */
const code = (t: string): string =>
  t
    .split('\n')
    .filter((l) => !/^\s*(?:\/\/|\*|\/\*)/.test(l))
    .join('\n');
const WEIGHTS = JSON.parse(read('tests/shard-weights.json')) as Record<string, number>;
const report = (fails: readonly string[]): string => `어긴 것 ${fails.length}:\n${fails.join('\n')}`;

/** 되풀이하는 읽기 전용 준비 — [파일, 자리 꼴, 수, 몫과 판정](463차 로컬 셈) */
const REPEAT: readonly [string, RegExp, number, string][] = [
  ['tests/perf/doctransfer129.test.ts', /(?<!function )dwgDoc\(\)/g, 10, '하나 + 객체 4,500 + 보내기 37 ms — 10번 ≤ 0.37초 / 시험 6.27초(6% 밑) — 둠'],
  ['tests/perf/progressive.test.ts', /textEngine\(doc\)/g, 2, '한 번으로 줄여 셈: 시험 2 1,484 → 1,500 ms(바뀜 0) — 되돌림'],
  ['tests/perf/progressive.test.ts', /syntheticDxf\(\d+\)/g, 4, '합성 도면 읽기 — 글꼴 없는 시험 3 전체 51 ms — 둠'],
  ['tests/ui/labelinname353.test.ts', /sources\(\)/g, 2, 'src .ts 약 10 MB 읽기 두 번 — 1% 밑 — 둠'],
];

/** beforeEach 안에서 시험마다 되풀이하면 무거운 준비 */
const HEAVY = /startEditor\(|makeApp\(|readCadFile\(|readDxf\(|readDwg\(|readFileSync\(|syntheticDxf\(|new JSDOM\(|new OutlineLibrary\(/;

describe('463차 (B) 시험 안 무거운 준비 되풀이', () => {
  it('가) 읽기 전용 준비를 되풀이하는 상위 파일 셋의 자리 수가 표와 같다(몫이 −10% 밑이라 둔 것 — 늘면 다시 잰다)', () => {
    const fails: string[] = [];
    for (const [f, re, n, why] of REPEAT) {
      const got = (code(read(f)).match(re) ?? []).length;
      if (got !== n) fails.push(`${f} ${re.source}: ${got}(표 ${n} — ${why})`);
    }
    expect(fails, report(fails)).toEqual([]);
  });

  it('나) 무게표 상위 20 파일의 beforeEach 안에 큰 준비 0', () => {
    const top = Object.entries(WEIGHTS)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([f]) => f);
    expect(top.length, '무게표 상위 20(시험 전제)').toBe(20);
    const fails: string[] = [];
    for (const f of top) {
      const t = code(read(f));
      for (let i = t.indexOf('beforeEach('); i >= 0; i = t.indexOf('beforeEach(', i + 1)) {
        // 고리 몸 = 그 줄과 같은 들여쓰기의 「});」까지
        const ind = /^\s*/.exec(t.slice(t.lastIndexOf('\n', i) + 1, i))![0];
        const end = t.indexOf(`\n${ind}});`, i);
        const body = t.slice(i, end < 0 ? undefined : end);
        const hit = HEAVY.exec(body);
        if (hit) fails.push(`${f}: beforeEach 안 ${hit[0]}`);
      }
    }
    expect(fails, report(fails)).toEqual([]);
  });

  it('다) 표의 파일은 무게표에 있다', () => {
    const missing = [...new Set(REPEAT.map(([f]) => f))].filter((f) => !(f in WEIGHTS));
    expect(missing).toEqual([]);
  });
});
