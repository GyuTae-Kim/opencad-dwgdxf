/**
 * 462차 (B) CI: 시험 격리·차례 의존 감사(NC 340·STEP 351·SKP 354차와 같은 주제 — 공통 기준 topic-nc340). 표는 docs/CHANGELOG.md 462차 절. 소스 글만(시험을 돌리지 않는다).
 * 시험이 전역·공유 상태를 바꾸고 되돌리지 않으면 같은 파일의 뒤 시험이 앞 시험에 기대어 통과하거나(거짓 통과) `-t`로 하나만 돌리면 실패한다.
 *  가) 바꾸는 꼴이 있는 시험 파일에는 같은 파일에 되돌리는 꼴도 있다(갈래 일곱: stubGlobal·stubEnv·가짜 시계·spy·localStorage·전역 defineProperty·process.env 대입)
 *      — 없으면 허용 목록(까닭과 함께)에만. 허용 목록에 있는데 이제 되돌리면 목록에서 뺀다
 *  나) 시험·도우미 안에서 건 vi.stubGlobal을 시험마다(afterEach) 되돌리지 않고 같은 시험 안에서도 되돌리지 않는 파일은 표와 같다
 *      (파일 끝 afterAll까지 남아 뒤 시험이 앞 시험의 가짜에 기댈 수 있는 꼴)
 *  다) 공용 준비(tests/setup.ts)는 전역을 되돌리지 않고(파일마다 되돌린다 — 가)), 시험 차례 정하기(WeightedSequencer)는 shard()를 덮고 sort()는 조각을 쓰는 실행에서만 바꾼다
 *      — 파일 안 시험 차례 섞기(--sequence.shuffle.tests)는 러너 몫이라 무게표 나눔과 맞물리지 않는다(462차 seed 462로 셋 섞어 돌림 — 결과 바뀜 0).
 *      481차: 조각 안 파일 차례를 무게 큰 것부터로(SKP 372차 꼴 — tests/order481). 이 순서기를 쓰면 vitest 설정 풀이(sequencer ??=)가 --sequence.shuffle.files의
 *      RandomSequencer를 고르지 않아 파일 차례 섞기와의 맞물림은 덮기 전과 같고, 조각 없는 실행(로컬·npm test)은 부모 sort 그대로여야 한다
 * 판정은 주석 줄·따옴표 글·템플릿 글 조각을 뺀 코드 줄로(clock450 꼴) — 다른 가드의 표 글과 이 파일의 글은 셈 밖.
 * 공용 설정(unstubGlobals·restoreMocks·sequence.shuffle) 켜기는 득실 표만(사용자 결정 거리 — 462차 절).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/isolation462.test.ts';
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });

/** 한 줄 템플릿: 글 조각은 빼고 ${…} 안의 식만 남긴다 */
const TEMPLATE = /`(?:[^`\\\n]|\\.)*`/g;
/** 작은·큰따옴표 문자열 */
const QUOTED = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g;
/** 코드 줄: 주석 줄은 빈 글, 템플릿은 식만, 문자열은 빈 따옴표로, 줄 끝 주석은 뗀다 */
const code = (l: string): string =>
  /^\s*(?:\/\/|\*|\/\*)/.test(l)
    ? ''
    : l
        .replace(TEMPLATE, (m) => (m.match(/\$\{[^}]*\}/g) ?? []).join(' '))
        .replace(QUOTED, "''")
        .replace(/\/\/.*$/, '');

/** 시험 파일(이 파일 빼고) → 코드 줄 */
const FILES = new Map(
  walk(join(ROOT, 'tests'))
    .map((f) => [rel(f), readFileSync(f, 'utf8').split('\n').map(code)] as const)
    .filter(([f]) => f !== SELF),
);

/** 갈래: 바꾸는 꼴 → 되돌리는 꼴 */
const KINDS: Readonly<Record<string, readonly [RegExp, RegExp]>> = {
  stubGlobal: [/vi\.stubGlobal\(/, /vi\.unstubAllGlobals\(/],
  stubEnv: [/vi\.stubEnv\(/, /vi\.unstubAllEnvs\(/],
  fakeTimers: [/vi\.useFakeTimers\(/, /vi\.useRealTimers\(/],
  spyOn: [/vi\.spyOn\(/, /\.mockRestore\(|vi\.restoreAllMocks\(/],
  localStorage: [/localStorage\.setItem\(/, /localStorage\.(?:clear|removeItem)\(/],
  defineProperty: [/Object\.defineProperty\((?:globalThis|window|navigator|document|screen|self|global)[,.)]/, /getOwnPropertyDescriptor\(|Reflect\.deleteProperty\(|delete (?:globalThis|window|navigator|document)[.[]/],
  processEnv: [/process\.env(?:\.[A-Z_]+|\[[^\]]+\])\s*=[^=]/, /delete process\.env/],
};

/** 되돌리는 꼴 없이 바꾸는 파일(갈래 → 파일 → 까닭) — 462차 표 */
const ALLOW: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  stubGlobal: {
    'tests/robust/dim-erase-save.test.ts': '맨 뒤 묶음 「워커 저장」 beforeAll에서 워커 모듈이 쓸 self를 한 번 — 파일 끝까지 같은 값',
  },
  spyOn: {
    'tests/direct/viewlink242.test.ts': '시험마다 새로 만든 앱 화면 객체에 건 spy(시험 끝에 버려짐)',
    'tests/robust/large-arrays111.test.ts': '시험마다 새로 만든 하네스의 편집 세션에 건 spy',
    'tests/ui/latecallbacks365.test.ts': '시험마다 새로 만든 앱의 편집 세션에 건 spy',
    'tests/ui/listeners364.test.ts': '묶음 나) beforeAll에서 DocState.addScene 막음 — 뒤 묶음 다)는 소스 셈만',
  },
  localStorage: {
    'tests/app/multitab380.test.ts': '다른 탭 흉내 — 시험마다 다른 열쇠, 앱 한 벌을 파일 끝까지(462차 seed 462 차례 섞기 통과)',
  },
  defineProperty: {
    'tests/table2/phonebar29.test.ts': 'afterEach에서 처음 폭(W0)으로 다시 담음',
    'tests/table2/phonecell28.test.ts': 'afterEach에서 처음 폭(W0)으로 다시 담음',
  },
};

/** 시험·도우미 안에서 건 stubGlobal을 시험마다·같은 시험 안에서 되돌리지 않는 파일 — 462차 표 */
const LEAK: Readonly<Record<string, string>> = {
  'tests/direct/fetcherr281.test.ts': '네 시험이 모두 맨 앞에서 fetch를 새로 건다 — 뒤 시험이 앞 가짜에 기대지 않음(462차 seed 462 차례 섞기·-t 하나 통과)',
};

/** 고리·시험 머리(한 줄에 여럿이면 뒤 것) */
const HEADS: readonly [RegExp, string][] = [
  [/afterEach\(/, 'E'],
  [/afterAll\(/, 'A'],
  [/beforeAll\(/, 'bA'],
  [/beforeEach\(/, 'bE'],
  [/^(?:async )?function |^const [a-zA-Z]+ = (?:async )?\(/, 'fn'],
  [/(?:^|[^.\w])(?:it|test)(?:\.each\(.*\))?\(/, 'T'],
];
const TEST_HEAD = HEADS[HEADS.length - 1]![0];

const report = (fails: readonly string[]): string => `어긴 것 ${fails.length}:\n${fails.join('\n')}`;

describe('462차 (B) 시험 격리·차례 의존', () => {
  it('가) 전역·공유 상태를 바꾸는 시험 파일에는 되돌리는 꼴이 있다 — 없으면 허용 목록(까닭)에만', () => {
    const fails: string[] = [];
    for (const [kind, [change, undo]] of Object.entries(KINDS)) {
      const got = [...FILES].filter(([, ls]) => ls.some((l) => change.test(l)) && !ls.some((l) => undo.test(l))).map(([f]) => f).sort();
      const allow = Object.keys(ALLOW[kind] ?? {}).sort();
      for (const f of got) if (!allow.includes(f)) fails.push(`${kind}: ${f} — 바꾸고 되돌리지 않음(afterEach에서 되돌리거나 까닭과 함께 허용 목록에)`);
      for (const f of allow) if (!got.includes(f)) fails.push(`${kind}: 허용 목록의 ${f}는 이제 되돌리거나 바꾸지 않음 — 목록에서 뺀다`);
    }
    expect(fails, report(fails)).toEqual([]);
  });

  it('나) 시험·도우미 안에서 건 stubGlobal을 시험마다·같은 시험 안에서 되돌리지 않는 파일은 표와 같다', () => {
    const [stub, unstub] = KINDS.stubGlobal!;
    const got: string[] = [];
    for (const [f, ls] of FILES) {
      if (!ls.some((l) => stub.test(l))) continue;
      let at = '';
      const heads = ls.map((l) => {
        for (const [re, h] of HEADS) if (re.test(l)) at = h;
        return at;
      });
      if (ls.some((l, i) => unstub.test(l) && heads[i] === 'E')) continue;
      const leaks = ls.some((l, i) => {
        if (!stub.test(l) || !['T', 'fn', 'bE'].includes(heads[i]!)) return false;
        let j = i + 1;
        while (j < ls.length && !TEST_HEAD.test(ls[j]!)) j++;
        return !ls.slice(i + 1, j).some((x) => unstub.test(x));
      });
      if (leaks) got.push(f);
    }
    const want = Object.keys(LEAK).sort();
    expect(got.sort(), `시험 안 stubGlobal이 파일 끝까지 남는 파일 ${got.join(', ')}(표 ${want.join(', ')}) — afterEach에서 되돌리거나 판정을 표에`).toEqual(want);
  });

  it('다) 공용 준비는 전역을 되돌리지 않고, 시험 차례 정하기는 shard()를 덮고 sort()는 조각 실행에서만 바꾼다(파일 안 차례 섞기는 러너 몫)', () => {
    const fails: string[] = [];
    const setup = readFileSync(join(ROOT, 'tests/setup.ts'), 'utf8').split('\n').map(code).join('\n');
    const undos = Object.values(KINDS).map(([, undo]) => undo);
    if (undos.some((re) => re.test(setup))) fails.push('tests/setup.ts가 전역을 되돌림 — 가)의 허용 목록·나)의 표가 낡는다(공용 되돌림이면 파일마다의 판정을 다시 본다)');
    const seq = readFileSync(join(ROOT, 'tests/weighted-sequencer.ts'), 'utf8');
    if (!/override async shard\(/.test(seq)) fails.push('WeightedSequencer가 shard()를 덮지 않음');
    if (/override (?:async )?sort\(/.test(seq) && !/if \(!this\.ctx\.config\.shard\) return super\.sort\(files\);/.test(seq))
      fails.push('WeightedSequencer가 조각 없는 실행에서도 sort()를 바꿈 — 로컬·npm test 차례(결과 캐시로 실패한 것·느린 것부터)는 부모 sort 그대로(481차)');
    expect(fails, report(fails)).toEqual([]);
  });
});
