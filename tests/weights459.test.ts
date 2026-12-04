/**
 * 459차 (B) CI: 시험 무게표 낡음 감사(NC 337·STEP 348·SKP 351차와 같은 주제 — 공통 기준 topic-nc337). 표는 docs/CHANGELOG.md 459차 절.
 * tests/shard-weights.json(시험 조각 무게표 — tests/weighted-sequencer.ts가 무거운 파일부터 가장 가벼운 조각에 넣어 일곱으로 나눈다)이 낡으면
 * 무게 없는 새 시험 파일이 표의 가운데 값으로 놓여 조각이 기울고(458차 셈: 무게 없는 파일 41 — CI 37.8초, 2초 넘는 것 4), 없는 파일 무게는 표만 무겁게 한다.
 * 459차가 453~458차 PR 실행 여섯의 파일별 가장 긴 시간으로 표를 통째로 새로 했다(공용 규칙 14번 꼴 — 그 실행을 뺀 다섯으로 만든 표로 흉내 내
 * 가장 긴 조각 평균 94.4 → 83.5초, 최장-최단 평균 37.3 → 17.3초; 흉내 배정은 여섯 실행 모두 CI 실제 배정과 같았다). 표 글만 읽는다(저부하).
 *  가) 표의 열쇠는 모두 있는 시험 파일(없는 파일 무게 0)
 *  나) 무게 없는 시험 파일이 12개 이하 — 넘으면 리드 CI 차수가 표를 새로 하거나, 로컬 2초 넘는 새 파일은 그 차수가 × 2.5로 더한다(공용 규칙 10·14번)
 *  다) 값은 양의 정수(ms), 열쇠는 jq -S 차례·두 칸 들여쓰기(손으로 고친 표가 차례를 어지르지 않게)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.test.ts') ? [p] : [];
  });
/** 시험 파일(vite include 꼴 tests/**\/*.test.ts) */
const FILES = walk(join(ROOT, 'tests')).map(rel).sort();
const TEXT = readFileSync(join(ROOT, 'tests/shard-weights.json'), 'utf8');
const WEIGHTS = JSON.parse(TEXT) as Record<string, unknown>;
/** 무게 없는 시험 파일 한도(459차 — 표를 새로 한 뒤 이번 차수 새 파일만 남음) */
const NO_WEIGHT_MAX = 12;

describe('459차 (B) 시험 조각 무게표 낡음', () => {
  it('가) 표의 열쇠는 모두 있는 시험 파일이다(없는 파일 무게 0)', () => {
    expect(FILES.length, '시험 파일(시험 전제)').toBeGreaterThan(700);
    const stale = Object.keys(WEIGHTS).filter((k) => !FILES.includes(k));
    expect(stale, `없는 파일 무게 ${stale.length} — 표에서 뺀다`).toEqual([]);
  });

  it(`나) 무게 없는 시험 파일이 ${NO_WEIGHT_MAX}개 이하(가운데 값으로 놓여 조각이 기운다)`, () => {
    const missing = FILES.filter((f) => !(f in WEIGHTS));
    expect(
      missing.length <= NO_WEIGHT_MAX,
      `무게 없는 시험 파일 ${missing.length}(한도 ${NO_WEIGHT_MAX}) — 최근 PR 실행 여럿의 파일별 가장 긴 시간으로 표를 새로 하거나(공용 규칙 14번) 로컬 2초 넘는 새 파일을 × 2.5로 더한다(10번)\n${missing.join('\n')}`,
    ).toBe(true);
  });

  it('다) 값은 양의 정수(ms), 열쇠는 jq -S 차례·두 칸 들여쓰기', () => {
    const bad = Object.entries(WEIGHTS)
      .filter(([, v]) => !(typeof v === 'number' && Number.isInteger(v) && v > 0))
      .map(([k, v]) => `${k}: ${String(v)}`);
    expect(bad, `양의 정수가 아닌 값 ${bad.length}`).toEqual([]);
    const sorted = Object.fromEntries(Object.keys(WEIGHTS).sort().map((k) => [k, WEIGHTS[k]]));
    expect(TEXT === `${JSON.stringify(sorted, null, 2)}\n`, '열쇠 차례(jq -S)·두 칸 들여쓰기·끝 줄 바꿈').toBe(true);
  });
});
