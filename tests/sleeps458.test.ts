/**
 * 458차 (B) CI: 시험 속 고정 대기 감사(NC 336·STEP 347·SKP 350차와 같은 주제 — 공통 기준 topic-nc336). 표는 docs/CHANGELOG.md 458차 절.
 * 시험이 진짜 시계로 고정 시간을 기다리는 꼴은 CI 시간을 늘리고(고리·여러 번 부르는 도우미 안이면 곱으로) 부하에서 흔들린다(공용 규칙 13번 —
 * 기다림은 시간과 조건으로). tests/ 글로 센다(읽기만 — 저부하). 글·주석 안의 꼴(소스 글 표·설명)은 셈 밖, 조건을 보는 마감 고리 줄도 셈 밖.
 *  가) 수 고정 대기 `setTimeout(r|res|resolve, N)` 자리 수·정적 합이 예산 안(458차 고친 뒤: 88자리·770 ms — 리드 셈 104자리·1,530 ms에서 글·주석 8·마감 고리 7을 뺌)
 *  나) 100 ms 이상 고정 대기는 표의 파일뿐(앱 미룸이 먼저 만료되게 하는 정리 — 미룸이 걸렸는지 시험이 모름)
 *  다) 수가 아닌 식의 고정 대기·시간만 보는 고리(부정 기다림 — 앱 시계가 울리지 않음을 보려면 그만큼 지나야 함)는 표의 파일뿐
 *      (clock450 다)의 수 정규식이 놓치는 꼴 — 가짜 시계로 바꾸는 것은 시험의 뜻을 바꿀 수 있어 판단·결정 거리)
 *  라) 458차가 고친 것: app/embed414 라) 창 크기 셋 — 고정 200 ms × 3 대신 「창 크기 미룸 시계가 돌 때까지(명령행 keepEnd — 그 시계만 부름)」 조건
 * 이 파일의 정규식은 시험 글을 훑는 다른 가드(clock450의 시계·고정 기다림 꼴, plain447의 날짜·지역 API 표)에 걸리지 않게 쓴다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/sleeps458.test.ts';
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
/** 시험 파일(이 파일 빼고) → 줄 */
const FILES = new Map(
  walk(join(ROOT, 'tests'))
    .map((f) => [rel(f), readFileSync(f, 'utf8').split('\n')] as const)
    .filter(([f]) => f !== SELF),
);

/** 한 줄 템플릿: 글 조각은 빼고 ${…} 안의 식만 남긴다(clock450과 같은 꼴) */
const TEMPLATE = /`(?:[^`\\\n]|\\.)*`/g;
const QUOTED = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g;
/** 코드 줄: 주석 줄은 빈 글, 템플릿은 식만, 문자열은 빈 따옴표로, 줄 끝 주석은 뗀다 */
const code = (l: string): string =>
  /^\s*(?:\/\/|\*|\/\*)/.test(l)
    ? ''
    : l
        .replace(TEMPLATE, (m) => (m.match(/\$\{[^}]*\}/g) ?? []).join(' '))
        .replace(QUOTED, "''")
        .replace(/\/\/.*$/, '');
/** 수 고정 대기 */
const NUM = /setTimeout\(\s*(?:r|res|resolve)\s*,\s*(\d+)\s*\)/g;
/** 수가 아닌 식의 고정 대기(식 첫 글자가 빈칸·수가 아님) */
const EXPR = /setTimeout\(\s*(?:r|res|resolve)\s*,\s*([^)\s\d][^)]*)\)/;
/** 고리 조건(같은 줄의 while) — 다른 조건(! · &&)이 있으면 조건을 보는 마감 고리, 없으면 시간만 보는 고리 */
const LOOP = /while\s*\((.*)\)\s*await/;

interface Site {
  file: string;
  line: number;
  ms: number | null;
  text: string;
}
const sites: Site[] = [];
const polls: Site[] = [];
const timeLoops: Site[] = [];
const exprs: Site[] = [];
for (const [file, ls] of FILES)
  ls.forEach((l, i) => {
    const c = code(l);
    const loop = LOOP.exec(c);
    const nums = [...c.matchAll(NUM)].map((m) => Number(m[1]));
    const site = (ms: number | null): Site => ({ file, line: i + 1, ms, text: l.trim().slice(0, 120) });
    if (loop && (nums.length || EXPR.test(c))) {
      (/[!&]/.test(loop[1]!) ? polls : timeLoops).push(site(nums[0] ?? null));
      return;
    }
    for (const n of nums) sites.push(site(n));
    if (EXPR.test(c)) exprs.push(site(null));
  });

/** 458차 예산(고친 뒤) — 늘리려면 조건 기다림을 먼저 보고, 못 바꾸면 까닭과 함께 예산을 고친다 */
// 89: DWG 버전 변환 쪽 시험(tests/convert/settle.ts — 쪽·차례가 함께 쓰는 0 ms 비우기 한 자리, 합 그대로) — 기다릴 조건이 시험마다 달라 조건 기다림으로 못 바꿈
const BUDGET = { sites: 89, ms: 770 };
/** 100 ms 이상 수 고정 대기(파일 → [자리, 까닭]) */
const LONG: Readonly<Record<string, readonly [number, string]>> = {
  'tests/app/resize375.test.ts': [1, '파일 끝 정리 200 ms — 창 크기 150 ms 미룸이 먼저 만료(미룸이 걸렸는지 시험이 모름 — 파일에 한 번)'],
  'tests/ui/resize404.test.ts': [1, '파일 끝 정리 200 ms — 같은 꼴'],
};
/** 수가 아닌 식의 고정 대기·시간만 보는 고리(파일 → 까닭) */
const NEGATIVE: Readonly<Record<string, string>> = {
  'tests/direct/touchtile243.test.ts': '다른 타일 길게 누르기 — 조준 머무름(350 ms) + 150 ms 동안 조준이 서지 않음(부정 기다림)',
  'tests/ui/hiddentab394.test.ts': '숨은 뒤 조준 시계가 울리지 않음 — 머무름 + 150 ms 시간만 보는 고리(부정 기다림)',
};

describe('458차 (B) 시험 속 고정 대기 — 정적 판정', () => {
  it('가) 수 고정 대기 자리 수·정적 합이 예산 안', () => {
    const ms = sites.reduce((n, s) => n + (s.ms ?? 0), 0);
    const top = [...sites].sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0)).slice(0, 8).map((s) => `${s.file}:${s.line} ${s.ms} ms`);
    expect({ sites: sites.length <= BUDGET.sites, ms: ms <= BUDGET.ms }, `자리 ${sites.length}(예산 ${BUDGET.sites})·합 ${ms} ms(예산 ${BUDGET.ms}) — 큰 것: ${top.join(' / ')}`).toEqual({ sites: true, ms: true });
  });

  it('나) 100 ms 이상 수 고정 대기는 표의 파일뿐', () => {
    const got: Record<string, number> = {};
    for (const s of sites) if ((s.ms ?? 0) >= 100) got[s.file] = (got[s.file] ?? 0) + 1;
    const want = Object.fromEntries(Object.entries(LONG).map(([f, [n]]) => [f, n]));
    const lines = sites.filter((s) => (s.ms ?? 0) >= 100).map((s) => `${s.file}:${s.line} ${s.text}`);
    expect(got, `100 ms 이상 ${lines.length} — 조건(마감 안)으로 바꾸거나 까닭과 함께 표에\n${lines.join('\n')}`).toEqual(want);
  });

  it('다) 수가 아닌 식의 고정 대기·시간만 보는 고리는 표의 파일뿐(조건을 보는 마감 고리는 셈 밖)', () => {
    const found = [...new Set([...exprs, ...timeLoops].map((s) => s.file))].sort();
    const lines = [...exprs, ...timeLoops].map((s) => `${s.file}:${s.line} ${s.text}`);
    expect(found, `${lines.length}자리\n${lines.join('\n')}`).toEqual(Object.keys(NEGATIVE).sort());
    // 시험 전제: 조건을 보는 마감 고리를 찾는다(셈 밖으로 빼는 갈래가 비지 않음)
    expect(polls.length).toBeGreaterThan(0);
  });

  it('라) 458차가 고친 embed414 창 크기 셋 — 고정 대기 대신 미룸 시계가 돈 조건', () => {
    const src = (FILES.get('tests/app/embed414.test.ts') ?? []).join('\n');
    const fails: string[] = [];
    if (!src.includes("vi.spyOn(CommandLine.prototype, 'keepEnd')")) fails.push('embed414: 창 크기 미룸 시계(명령행 keepEnd)를 지켜보지 않음');
    if (sites.some((s) => s.file === 'tests/app/embed414.test.ts' && (s.ms ?? 0) >= 100)) fails.push('embed414: 100 ms 이상 고정 대기가 남음');
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
