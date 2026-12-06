/**
 * 468차 — 455차가 다음 차수로 둔 영어·독일어 「{n} + 복수 명사」 갈래 가운데 배치 갈래(뷰포트·배치).
 * MVIEW·VPORTS·뷰포트 켜기/끄기·뷰포트 맞춤·디자인센터 배치 가져오기·플롯 스타일 변환·배치 내보내기 결과 줄은 수가 1인 때가 잦다
 * (뷰포트 하나 만들기·배치 하나 가져오기). 영어 「Created 1 viewports.」·독일어 「1 Layouts wurden hinzugefügt」처럼 1에서 틀리던 값을
 * 그 사전이 이미 쓰던 수 무관 꼴(viewport(s) — 「Skipped {0} viewport(s) with locked screen display.」, layout(s)·Layout(s) — object(s)·Objekt(e) 꼴)로 바꿨다.
 * 원문 열쇠는 그대로(값만 — 333차 대조 셈: 사전 넷의 열쇠 수 그대로), 일본어·중국어는 수 꼴이 없어 바뀜 0.
 * 동사 수 일치(were·wurden·refer)는 455차 판단대로 괄호 꼴과 함께 둔다. 단·복수 열쇠 나누기(PluralRules)는 사용자 결정 거리라 셈 밖.
 *  가) 배치 갈래 「{n} + viewports/layouts·Layouts」 값이 영어·독일어 사전에 0
 *  나) 고친 열세 열쇠는 네 사전에 그대로 있고 값에 한국어가 없으며, 영어·독일어 값은 수 무관 꼴을 쓴다
 *  다) 넣어 봄: 수 0·1·2를 넣은 한국어 결과 줄이 네 언어 모두 한국어 없이, 수를 그대로, 1에서 복수 꼴 없이 보인다
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translate } from '../site/i18n.mjs';

const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
type Lang = (typeof LANGS)[number];
const load = (l: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${l}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(LANGS.map((l) => [l, load(l)])) as Record<Lang, Record<string, string>>;
const HANGUL = /[가-힣]/;

/** 가) 배치 갈래 — 수 자리 뒤(꾸밈말 둘까지) 복수 명사(plural455 LATER 셈과 같은 꼴) */
const EN_PL = /\{\d+\} (?:[a-z-]+ ){0,2}?(?:viewports|layouts)(?![A-Za-zäöüß(])/;
const DE_PL = /\{\d+\} (?:[a-zäöü][a-zäöüß-]* ){0,2}?Layouts(?![A-Za-zäöüß(])/;

/** 고친 열쇠: [원문 열쇠, 수 자리 번호, 다른 자리에 넣을 값] — src 출처는 주석 */
const FIXED: ReadonlyArray<readonly [string, number, readonly string[]]> = [
  // filecmds-plot.ts CONVERTPSTYLES 두 방향
  ['도면이 색상 종속 모드에서 이름 있는 플롯 스타일 모드로 변환되었습니다(도면층 {0}개, 객체 {1}개, 배치 {2}개).', 2, ['3', '5']],
  ['도면이 이름 있는 플롯 스타일 모드에서 색상 종속 모드로 변환되었습니다(도면층 {0}개, 객체 {1}개, 배치 {2}개).', 2, ['3', '5']],
  // vpcmds.ts 다른 뷰포트에서 동결
  ['도면층 {0}을(를) 다른 뷰포트 {1}개에서 동결했습니다.', 1, ['WALL']],
  // exportlayout.ts EXPORTLAYOUT
  ['배치 {0}을(를) 새 도면 {1}의 모형 공간으로 내보냈습니다(뷰포트 {2}개는 잘린 블록 참조). 저장하려면 QSAVE를 실행하십시오.', 2, ['Layout1', 'Drawing2.dwg']],
  // 뷰포트 맞춤·만들기·켜기·끄기
  ['뷰포트 {0}개를 마스터 뷰포트 {1}에 맞췄습니다(축척 {2}).', 0, ['', 'A', '1:2']],
  ['뷰포트 {0}개를 만들었습니다.', 0, []],
  ['뷰포트 {0}개를 만들었습니다{1}.', 0, ['', '(2D 도면이라 네 뷰포트 모두 평면 뷰)']],
  ['비틀기 각도가 마스터와 다른 뷰포트 {0}개는 맞출 수 없습니다.', 0, []],
  ['뷰포트 {0}개를 만들었습니다(2D 도면이라 네 뷰포트 모두 평면 뷰).', 0, []],
  ['뷰포트 {0}개를 켰습니다.', 0, []],
  ['뷰포트 {0}개를 껐습니다.', 0, []],
  // designcenter.ts 배치 가져오기 목록·결과
  ['{0} — 배치 {1}개', 1, ['Drawing2.dwg']],
  ['배치 {0}개가 추가되었습니다({1}).', 0, ['', 'Layout1']],
];
/** 바뀐 영어·독일어 값(열쇠 → 값) — 1에서도 맞는 꼴 */
const WANT: Readonly<Record<'en' | 'de', Readonly<Record<string, string>>>> = {
  en: {
    '뷰포트 {0}개를 만들었습니다.': 'Created {0} viewport(s).',
    '뷰포트 {0}개를 켰습니다.': 'Turned on {0} viewport(s).',
    '{0} — 배치 {1}개': '{0} — {1} layout(s)',
    '배치 {0}개가 추가되었습니다({1}).': 'Added {0} layout(s) ({1}).',
  },
  de: {
    '{0} — 배치 {1}개': '{0} — {1} Layout(s)',
    '배치 {0}개가 추가되었습니다({1}).': '{0} Layout(s) wurden hinzugefügt ({1}).',
  },
};
const fill = (key: string, at: number, others: readonly string[], n: number): string =>
  key.replace(/\{(\d+)\}/g, (_, i: string) => (Number(i) === at ? String(n) : (others[Number(i)] ?? '')));
const EN_ONE = /(?:^|[^\d.])1 (?:[a-z-]+ ){0,2}?(?:viewports|layouts)(?![A-Za-z(])/;
const DE_ONE = /(?:^|[^\d.])1 (?:[a-zäöü][a-zäöüß-]* ){0,2}?Layouts(?![A-Za-zäöüß(])/;

describe('468차 수에 따른 말 꼴 — 배치 갈래(뷰포트·배치)', () => {
  it('가) 영어·독일어 사전에 「{n} + viewports·layouts / Layouts」 값이 없다', () => {
    const bad = [
      ...Object.entries(dict.en).filter(([, v]) => EN_PL.test(v)).map(([k, v]) => `en: ${k} → ${v}`),
      ...Object.entries(dict.de).filter(([, v]) => DE_PL.test(v)).map(([k, v]) => `de: ${k} → ${v}`),
    ];
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });

  it('나) 고친 열세 열쇠는 네 사전에 그대로·한국어 없음, 영어·독일어는 그 사전이 이미 쓰던 수 무관 꼴', () => {
    const fails: string[] = [];
    for (const [k] of FIXED) for (const l of LANGS) if (!dict[l][k] || HANGUL.test(dict[l][k]!)) fails.push(`${l}: ${k} 없음·한국어`);
    for (const l of ['en', 'de'] as const) for (const [k, v] of Object.entries(WANT[l])) if (dict[l][k] !== v) fails.push(`${l}: ${k} → ${dict[l][k]} (기대 ${v})`);
    // 새 꼴을 들이지 않음: viewport(s)는 468차 전부터 영어 사전에, Objekt(e)는 독일어 사전에 있던 꼴
    expect(dict.en['화면표시가 잠긴 뷰포트 {0}개는 건너뛰었습니다.']).toBe('Skipped {0} viewport(s) with locked screen display.');
    expect(Object.values(dict.de).some((v) => v.includes('Objekt(e)'))).toBe(true);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('다) 넣어 봄: 수 0·1·2를 넣은 결과 줄이 네 언어 모두 한국어 없이, 수를 그대로, 1에서 복수 꼴 없이 보인다', () => {
    const fails: string[] = [];
    for (const [k, at, others] of FIXED)
      for (const n of [0, 1, 2]) {
        const ko = fill(k, at, others, n);
        for (const l of LANGS) {
          const out = translate(ko, l);
          if (HANGUL.test(out) || !out.includes(String(n))) fails.push(`${l} ${n}: ${ko} → ${out}`);
          if (n === 1 && l === 'en' && EN_ONE.test(out)) fails.push(`en 1: ${out}`);
          if (n === 1 && l === 'de' && DE_ONE.test(out)) fails.push(`de 1: ${out}`);
        }
      }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
