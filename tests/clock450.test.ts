/**
 * 450차 (B) CI: 시간 의존 시험 감사(NC 328·STEP 339·SKP 342차와 같은 주제 — 12-04 NC #371: 시험이 앱 함수를 부른 뒤 따로 잡은 시각이 느린 러너에서
 * 앱이 잰 시각과 어긋나 허용 오차 단언이 깨졌다). 표는 docs/CHANGELOG.md 450차 절. 정적 판정(시험을 여러 번·부하로 돌리지 않는다).
 *  가) tests/에서 진짜 시계(performance.now()·Date.now()·new Date() — 주석·문자열 밖, 템플릿의 ${…} 안은 셈)를 읽는 파일은 판정 표와 같다 — 새 파일은 판정을 더한다
 *      (앱에 시각을 넘기거나 앱이 잰 시각과 견주면 앱을 부르는 동안 시계를 멈추거나 가짜 시계로 — 허용 오차를 넓혀 덮지 않는다)
 *  나) 진짜 시계를 읽는 단언 줄(expect 안)과 시계 읽기 뒤 세 줄 안의 허용 오차 단언은 성능 한도·시간대 확인 파일, 시계를 멈추거나 가짜 시계를 쓰는 파일만
 *  다) 50 ms 넘는 고정 기다림(마감 고리 밖 — setTimeout(r, N)·경주 마감)은 판정 표와 같다 — 그 밖은 조건을 마감 안에서 기다린다(공용 규칙 13번)
 *  라) 450차가 고친 셋의 꼴: i18n-relang349(최근 문서 때 글 — 시험 동안 Date.now 멈춤)·table2/phonebar29(연 직후 0.8초 — 단조 시계 멈춤)·
 *      script/run(RSCRIPT 둘째 차례 — 고정 120 ms 대신 조건 기다림)
 * 이 파일의 판정 글·정규식은 시험 글을 훑는 다른 가드(app/plain447 바)의 날짜·지역 API 표, app/location442의 새 Node API 낱말)에 걸리지 않게 낱말을 쪼개 쓴다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/clock450.test.ts';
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

/** 한 줄 템플릿: 글 조각은 빼고 ${…} 안의 식만 남긴다 */
const TEMPLATE = /`(?:[^`\\\n]|\\.)*`/g;
/** 작은·큰따옴표 문자열(소스 글 표의 시계 꼴은 셈 밖) */
const QUOTED = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g;
/** 코드 줄: 주석 줄은 빈 글, 템플릿은 식만, 문자열은 빈 따옴표로, 줄 끝 주석은 뗀다 */
const code = (l: string): string =>
  /^\s*(?:\/\/|\*|\/\*)/.test(l)
    ? ''
    : l
        .replace(TEMPLATE, (m) => (m.match(/\$\{[^}]*\}/g) ?? []).join(' '))
        .replace(QUOTED, "''")
        .replace(/\/\/.*$/, '');
/** 진짜 시계 읽기 */
const CLOCK = /(?:^|[^\w.])(?:performance\.now|Date\.now)\(\)|new Date\(\)/;
/** 시계를 고정하는 꼴(가짜 시계·멈춤) — 「set」+「SystemTime」은 plain447 바)의 날짜 API 표에 걸리지 않게 쪼갠다 */
const FROZEN = new RegExp(['useFakeTimers', "spyOn\\(performance, 'now'\\)", "spyOn\\(Date, 'now'\\)", ['set', 'SystemTime'].join('')].join('|'));
/** 허용 오차 단언 */
const TOL = /toBeLessThan|toBeGreaterThan|toBeCloseTo|Math\.abs\(/;
/** 고정 기다림: setTimeout(r, N) 또는 경주 마감 setTimeout(() => r(…), N) */
const FIXED = /setTimeout\(\s*(?:r|res|resolve|\(\)\s*=>\s*(?:r|res|resolve)\([^)]*\))\s*,\s*(\d+)\s*\)/;

type Kind = 'wait' | 'perf' | 'fake' | 'seed' | 'tz' | 'stop';
const WAIT = '조건 기다림 마감(공용 규칙 13번 — 조건이 먼저면 바로 끝나고 시계는 마감에만)';
const PERF = '성능 한도(앱 일에 걸린 시간 — 앱 시계와 견주지 않음)';
const SEED = '저장 기록 씨앗(때 차례만 — 때 글을 견주는 단언 없음, 여유 1초~하루)';
/**
 * 진짜 시계를 읽는 시험 파일과 판정(450차: 51파일 — wait 22·perf 15·fake 5·seed 6·tz 1·stop 2). 「기댐」(시험 시각을 앱에 넘기거나 앱이 잰 시각과 진짜 시계로 견줌)은 두지 않는다
 */
const CLOCKS: Readonly<Record<string, readonly [Kind, string]>> = {
  'tests/i18n-filetext.test.ts': ['wait', WAIT],
  'tests/startup.test.ts': ['wait', WAIT],
  'tests/i18n-ask333.test.ts': ['wait', WAIT],
  'tests/i18n-relabel341.test.ts': ['wait', WAIT],
  'tests/arraywords474.test.ts': ['wait', WAIT],
  'tests/askprompt475.test.ts': ['wait', WAIT],
  'tests/askcard476.test.ts': ['wait', WAIT],
  'tests/i18n-front337.test.ts': ['wait', WAIT],
  'tests/i18n-symbol335.test.ts': ['wait', WAIT],
  'tests/i18n-tail334.test.ts': ['wait', WAIT],
  'tests/ui/backbutton398.test.ts': ['wait', WAIT],
  'tests/ui/dragdrop401.test.ts': ['wait', WAIT],
  'tests/ui/pagetranslate389.test.ts': ['wait', WAIT],
  'tests/ui/rejections397.test.ts': ['wait', WAIT],
  'tests/app/swupdate412.test.ts': ['wait', WAIT],
  'tests/app/interrupt439.test.ts': ['wait', WAIT],
  'tests/app/plain447.test.ts': ['wait', WAIT],
  'tests/app/rawerror467.test.ts': ['wait', WAIT],
  'tests/app/embed414.test.ts': ['wait', WAIT],
  'tests/app/landmarks446.test.ts': ['wait', WAIT],
  'tests/direct/touchtile243.test.ts': ['wait', WAIT],
  'tests/direct/aimcover26.test.ts': ['wait', WAIT],
  'tests/direct/viewmode-round4.test.ts': ['wait', WAIT],
  'tests/script/selmethod.test.ts': ['wait', WAIT],
  'tests/ui/hiddentab394.test.ts': ['wait', '부정 기다림(놓은 뒤 조준 시계가 울리지 않음 — 앱 시계가 먼저 만료, 느리면 놓칠 뿐 깨지지 않음)'],
  'tests/app/extremes379.test.ts': ['perf', PERF],
  'tests/compare/perf.test.ts': ['perf', PERF],
  'tests/compare/sets.test.ts': ['perf', PERF],
  'tests/dwg/acis-wires.test.ts': ['perf', PERF],
  'tests/dwg/oracle.test.ts': ['perf', PERF],
  'tests/dwg/writer.test.ts': ['perf', PERF],
  'tests/dxf/oracle.test.ts': ['perf', PERF],
  'tests/dxf/writer.newdoc.test.ts': ['perf', PERF],
  'tests/edit/more.test.ts': ['perf', PERF],
  'tests/geom/fitspline-acad.test.ts': ['perf', PERF],
  'tests/hatch/create.test.ts': ['perf', PERF],
  'tests/perf/scene.test.ts': ['perf', PERF],
  'tests/render/dense-hatch.test.ts': ['perf', PERF],
  'tests/robust/timed.ts': ['perf', `${PERF} — 도우미`],
  'tests/ui/inp411.test.ts': ['perf', `${PERF} — 큰 도면 재기(CI 건너뜀)`],
  'tests/app/idle422.test.ts': ['fake', '가짜 시계(Date·performance) 안의 그리기 틀 시각'],
  'tests/app/motion430.test.ts': ['fake', '가짜 시계(Date·performance) 안의 그리기 틀 시각'],
  'tests/app/timejump378.test.ts': ['fake', '가짜 시계 안의 시계 뜀(벽시계 앞뒤·단조 시계)'],
  'tests/idlewait.test.ts': ['fake', '가짜 시계 안에서 vi.waitFor가 볼 때마다 민 시간'],
  'tests/ui/liveregion399.test.ts': ['fake', '가짜 Date·performance 안의 기록 묶음 시각(마감만 진짜 단조 시계)'],
  'tests/app/storagefail400.test.ts': ['fake', '가짜 Date·performance(함께 옮김 — 466차)·조건 기다림 마감(가짜 전에 잡은 진짜 단조 시계)·씨앗(하루 전)'],
  'tests/app/multitab380.test.ts': ['seed', SEED],
  'tests/app/undo425.test.ts': ['seed', SEED],
  'tests/direct/stuckfocus289.test.ts': ['seed', SEED],
  'tests/ui/doubletap405.test.ts': ['seed', SEED],
  'tests/ui/twotabs396.test.ts': ['seed', `${SEED} — 다른 탭 60초 전`],
  'tests/ui/storedvalues410.test.ts': ['seed', `${SEED} — 조건 기다림 마감·읽기 성능 1.5초 한도도`],
  'tests/i18n-julian346.test.ts': ['tz', '시간대 확인(지금 시각의 오프셋만 — 시각 값은 견주지 않음)'],
  'tests/i18n-relang349.test.ts': ['stop', '최근 문서 때 글 — 시험 동안 Date.now 멈춤(450차: 앱이 그린 때와 단언 때 사이에 자정이 지나면 「시:분」↔「월 일 시:분」으로 갈렸다)'],
  'tests/table2/phonebar29.test.ts': ['stop', '연 직후 0.8초 판정 — 단조 시계 멈춤(450차: 열기~흐림이 진짜 시계로 0.8초 안이어야 했다)'],
};
/** 50 ms 넘는 고정 기다림(마감 고리 밖)과 판정 — 450차 셈 9, 458차 8(embed414 창 크기 셋은 미룸 시계가 돈 조건으로 — sleeps458 라)) */
const WAITS: Readonly<Record<string, readonly [number, string]>> = {
  'tests/ui/storedvalues410.test.ts': [1, '준비 50 ms(앱을 세운 뒤 한 번 — 단언은 조건 기다림)'],
  'tests/ui/resize404.test.ts': [1, '정리 200 ms(앱 150 ms 미룸이 먼저 만료)'],
  'tests/app/resize375.test.ts': [1, '정리 200 ms(앱 150 ms 미룸이 먼저 만료)'],
  'tests/app/motion430.test.ts': [1, '부정 단언 60 ms(가리킴 40 ms 시계가 먼저 만료 — 알림 칸 쓰임 0)'],
  'tests/dim/dimvp23.test.ts': [1, '60 ms — 앱 가리킴 시계(30·40 ms)가 먼저 만료(같은 시계 차례로 보장)'],
  'tests/ui/liveregion399.test.ts': [1, '경주 마감 500 ms(상자 취소는 마이크로태스크)'],
  'tests/app/storage369.test.ts': [1, '경주 마감 500 ms(막힌 저장소 — 가짜 사건)'],
  'tests/polish/race.test.ts': [1, '경주 마감 1.5초'],
};

describe('450차 (B) 시간 의존 시험 — 정적 판정', () => {
  it('가) 진짜 시계를 읽는 시험 파일은 판정 표와 같다(새 파일은 판정을 더한다 — 기댐이면 시계를 멈추거나 가짜 시계로)', () => {
    const found = [...FILES]
      .filter(([, ls]) => ls.some((l) => CLOCK.test(code(l))))
      .map(([f]) => f)
      .sort();
    const table = Object.keys(CLOCKS).sort();
    const fails = [
      ...found.filter((f) => !table.includes(f)).map((f) => `표 밖 ${f} — 진짜 시계를 읽는다: 앱에 시각을 넘기거나 앱이 잰 시각과 견주면 앱을 부르는 동안 시계를 멈추거나 가짜 시계로, 아니면 판정을 더한다`),
      ...table.filter((f) => !found.includes(f)).map((f) => `표의 ${f}가 진짜 시계를 읽지 않음 — 표에서 뺀다`),
    ];
    expect(fails, `어긴 것 ${fails.length}(읽는 파일 ${found.length})\n${fails.join('\n')}`).toEqual([]);
  });

  it('나) 진짜 시계를 읽는 단언 줄과 시계 읽기 뒤 세 줄 안 허용 오차 단언은 성능 한도·시간대 확인, 또는 시계를 멈추거나 가짜 시계를 쓰는 파일만', () => {
    const fails: string[] = [];
    for (const [f, ls] of FILES) {
      const kind = CLOCKS[f]?.[0];
      const fixed = (kind === 'fake' || kind === 'stop') && FROZEN.test(ls.join('\n'));
      if (kind === 'perf' || kind === 'tz' || fixed) continue;
      const c = ls.map(code);
      c.forEach((l, i) => {
        if (!CLOCK.test(l)) return;
        if (/expect\(/.test(l)) fails.push(`${f}:${i + 1} 진짜 시계를 읽는 단언 — ${ls[i]!.trim().slice(0, 140)}`);
        for (let j = i; j <= i + 3 && j < c.length; j++) if (TOL.test(c[j]!)) fails.push(`${f}:${j + 1} 시계 읽기(${i + 1}줄) 뒤 허용 오차 단언 — ${ls[j]!.trim().slice(0, 140)}`);
      });
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('다) 50 ms 넘는 고정 기다림(마감 고리 밖)은 판정 표와 같다 — 그 밖은 조건을 마감 안에서 기다린다', () => {
    const got: Record<string, number> = {};
    const lines: string[] = [];
    for (const [f, ls] of FILES)
      ls.forEach((l, i) => {
        const c = code(l);
        const m = FIXED.exec(c);
        if (!m || Number(m[1]) < 50 || /while/.test(c)) return;
        got[f] = (got[f] ?? 0) + 1;
        lines.push(`${f}:${i + 1} ${l.trim().slice(0, 120)}`);
      });
    const want = Object.fromEntries(Object.entries(WAITS).map(([f, [n]]) => [f, n]));
    expect(got, `고정 기다림 ${lines.length}\n${lines.join('\n')}`).toEqual(want);
  });

  it('라) 450차가 고친 셋 — relang349 Date.now 멈춤·phonebar29 연기 전 단조 시계 멈춤·script/run 조건 기다림', () => {
    const src = (f: string): string => (FILES.get(f) ?? []).join('\n');
    const fails: string[] = [];
    if (!src('tests/i18n-relang349.test.ts').includes("vi.spyOn(Date, 'now').mockReturnValue(time)")) fails.push('i18n-relang349: 최근 문서 때를 잡은 뒤 Date.now를 멈추지 않음');
    const pb = src('tests/table2/phonebar29.test.ts');
    const at = pb.indexOf('연 직후(0.8초 안)');
    const spy = pb.indexOf("const clock = vi.spyOn(performance, 'now').mockReturnValue(t);", at);
    const open = pb.indexOf('void editTableAt(', at);
    if (at < 0 || spy < 0 || open < 0 || spy > open) fails.push('table2/phonebar29: 편집기를 열기 전에 단조 시계를 멈추지 않음');
    if (!pb.includes('clock.mockReturnValue(t + 1000);')) fails.push('table2/phonebar29: 「0.8초 뒤」를 멈춘 시계를 옮겨 보지 않음');
    const run = src('tests/script/run.test.ts');
    if (run.includes('setTimeout(r, 120)') || !run.includes("vi.waitFor(() => expect(h.model('CIRCLE').length).toBeGreaterThanOrEqual(2)")) fails.push('script/run: RSCRIPT 둘째 차례를 고정 기다림으로 봄');
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
