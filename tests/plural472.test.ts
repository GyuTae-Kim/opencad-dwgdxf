/**
 * 472차 — 455차가 다음 차수로 둔 영어·독일어 「{n} + 복수 명사」 갈래 가운데 블록 참조·속성 갈래(참조·속성·태그).
 * ATTSYNC·BATTMAN·ATTREDEF·REFEDIT 저장·BLOCKREPLACE·BLOCKTOXREF·XBIND 결합·COUNT·ATTOUT·속성 바꾸기 결과 줄은 수가 1인 때가 잦다
 * (참조 하나 동기화·속성 하나 바꾸기). 영어 「Synchronized 1 references in block DOOR.」·독일어 「1 Attribute geändert.」처럼 1에서 틀리던 값을
 * 그 사전이 이미 쓰던 수 무관 꼴(reference(s) — 「Skipped {0} reference(s) on locked layer(s).」, 명사(s)·Objekt(e)·Blockdefinition(en) 꼴 —
 * attribute(s)·tag(s)·kind(s), Referenz(en)·Attribut(e)·Tag(s)·Art(en)·Bild(er)·Schriftart(en), 「명사: {n}」 꼴 — Verbleibende Tags: {0})로 바꿨다.
 * 원문 열쇠는 그대로(값만 — 333차 대조 셈: 사전 넷의 열쇠 수 그대로), 일본어·중국어는 수 꼴이 없어 바뀜 0.
 * 같은 값 안 뜻 잘못 셋도 함께: 영어 COUNT 「Block {0} species」(종 = 가짓수) → 「Blocks: {0} kind(s)」, 영어 ATTOUT 「Block {0} attributes」({0}은 블록 수),
 * 영어 속성 바꾸기 「Changed {0} properties.{1}{2}」(같은 명령의 다른 꼴은 attributes), 독일어 태그 이름 겹침 「{0} Tags sind bereits vorhanden.」({0}은 태그 이름).
 * 동사 수 일치(were·wurden·haben)는 455차 판단대로 괄호 꼴과 함께 둔다. 단·복수 열쇠 나누기(PluralRules)는 사용자 결정 거리라 셈 밖.
 *  가) 블록 참조·속성 갈래 「{n} + references·attributes·tags / Referenzen·Attribute·Tags」 값이 영어·독일어 사전에 0
 *  나) 고친 열쇠는 네 사전에 그대로 있고 값에 한국어가 없으며, 영어·독일어 값은 수 무관 꼴을 쓴다
 *  다) 넣어 봄: 수 0·1·2를 넣은 한국어 결과 줄이 네 언어 모두 한국어 없이, 수를 그대로, 1에서 복수 꼴 없이 보인다
 *  라) 뜻 잘못 셋: 태그 이름 겹침은 이름 그대로 한 태그, COUNT는 「종」을 가짓수로
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translate } from '../site/i18n.mjs';

const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
type Lang = (typeof LANGS)[number];
const load = (l: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${l}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(LANGS.map((l) => [l, load(l)])) as Record<Lang, Record<string, string>>;
const HANGUL = /[가-힣]/;

/** 가) 블록 참조·속성 갈래 — 수 자리 뒤(꾸밈말 둘까지) 복수 명사(plural455 LATER 셈과 같은 꼴) */
const EN_PL = /\{\d+\} (?:[a-z-]+ ){0,2}?(?:references|attributes|tags)(?![A-Za-zäöüß(])/;
const DE_PL = /\{\d+\} (?:[a-zäöü][a-zäöüß-]* ){0,2}?(?:Referenzen|Attribute|Tags)(?![A-Za-zäöüß(])/;

/** 고친 열쇠: [원문 열쇠, 수 자리 번호, 다른 자리에 넣을 값] — src 출처는 주석 */
const FIXED: ReadonlyArray<readonly [string, number, readonly string[]]> = [
  // blkcmds-att.ts ATTSYNC·BATTMAN 동기화·ATTOUT
  ['ATTSYNC 완료: 블록 {0}의 참조 {1}개(바뀐 참조 {2}개).', 1, ['DOOR', '', '0']],
  ['블록 {0}의 참조 {1}개를 동기화했습니다.', 1, ['DOOR']],
  ['블록 {0}의 속성 정의를 고쳤습니다(참조 {1}개 동기화).', 1, ['DOOR']],
  ['블록 {0}개의 속성(태그 {1}개)을 {2}(으)로 내보냈습니다. 값을 고친 뒤 ATTIN으로 다시 읽으십시오.', 1, ['2', '', 'att.txt']],
  ['블록 {0}개의 속성(태그 {1}개)을 {2}(으)로 내보냈습니다. 값을 고친 뒤 ATTIN으로 다시 읽으십시오.', 0, ['', '3', 'att.txt']],
  // 속성 고르기·바꾸기(dashcmds-insert.ts·express-select.ts)·ATTREDEF·잠긴 도면층
  ['{0}개의 속성이 선택됨.', 0, []],
  ['속성 {0}개를 바꿨습니다.', 0, []],
  ['속성 {0}개를 바꿨습니다.{1}{2}', 0, ['', ' (x)', '']],
  ['블록 "{0}"을(를) 다시 정의했습니다(객체 {1}개). 참조 {2}개의 속성을 새 정의에 맞췄습니다.', 2, ['DOOR', '3']],
  ['잠긴 도면층의 참조 {0}개는 건너뛰었습니다.', 0, []],
  ['잠긴 도면층의 참조 {0}개는 속성을 맞추지 않았습니다.', 0, []],
  // 구속 그룹 읽기 경고 — 남은 태그
  ['구속 그룹 끝에 남은 태그 {0}개', 0, []],
  ['남은 태그 {0}개({1})', 0, ['', '12']],
  // REFEDIT 저장·BLOCKREPLACE·BLOCKTOXREF·XBIND 결합·COUNT·경로 바꾸기
  ['블록 "{0}"의 참조 편집을 저장했습니다(그대로 {1}, 바뀜 {2}, 새로 {3}, 지움 {4} — 참조 {5}개에 반영).', 5, ['DOOR', '1', '2', '0', '0']],
  ['블록 {0}의 참조 {1}개를 {2}(으)로 대치했습니다.{3}{4}', 1, ['OLD', '', 'NEW', '', '']],
  ['블록 {0}의 참조 {1}개를 {2}(으)로 대치했습니다. 블록 {3}을(를) 소거했습니다.', 1, ['OLD', '', 'NEW', 'OLD']],
  ['블록 {0}의 참조 {1}개를 {2}(으)로 대치했습니다. {3}개는 자기 참조가 되어 건너뛰었습니다.', 1, ['OLD', '', 'NEW', '2']],
  ['속성이 있던 참조 {0}개는 속성이 없어졌습니다.', 0, []],
  ['블록 참조 {0}개를 외부 참조 {1}({2})(으)로 바꿨습니다. 속성이 있던 참조 {3}개는 속성이 없어졌습니다.', 3, ['3', 'PART', 'part.dwg']],
  ['블록 참조 {0}개를 외부 참조 {1}({2})(으)로 바꿨습니다. 속성이 있던 참조 {3}개는 속성이 없어졌습니다. 블록 정의 {4}을(를) 소거했습니다.', 3, ['3', 'PART', 'part.dwg', '', 'PART']],
  ['외부 참조 "{0}"을(를) 결합했습니다(객체 {1}개, 중첩 참조 {2}개는 빠짐).', 2, ['PART', '4']],
  ['외부 참조 "{0}"을(를) 결합했습니다(객체 {1}개, 옮기지 못한 객체 {2}개, 중첩 참조 {3}개는 빠짐).', 3, ['PART', '4', '2']],
  ['블록 {0}종, 참조 {1}개({2}, 중첩 포함).', 1, ['3', '', 'ALL']],
  ['블록 {0}종, 참조 {1}개({2}, 중첩 포함).', 0, ['', '5', 'ALL']],
  ['외부 참조 {0}개, 이미지 {1}개, 스타일 글꼴 {2}개의 경로를 바꿨습니다. 브라우저는 파일을 이름으로 다시 연결하므로 화면은 그대로입니다.', 0, ['', '2', '3']],
];
/** 바뀐 영어·독일어 값(열쇠 → 값) — 1에서도 맞는 꼴 */
const WANT: Readonly<Record<'en' | 'de', Readonly<Record<string, string>>>> = {
  en: {
    'ATTSYNC 완료: 블록 {0}의 참조 {1}개(바뀐 참조 {2}개).': 'ATTSYNC complete: {1} reference(s) in block {0} ({2} replaced reference(s)).',
    '{0}개의 속성이 선택됨.': '{0} attribute(s) selected.',
    '속성 {0}개를 바꿨습니다.{1}{2}': 'Changed {0} attribute(s).{1}{2}',
    '블록 {0}종, 참조 {1}개({2}, 중첩 포함).': 'Blocks: {0} kind(s), {1} reference(s) ({2}, including nested).',
    '블록 {0}개의 속성(태그 {1}개)을 {2}(으)로 내보냈습니다. 값을 고친 뒤 ATTIN으로 다시 읽으십시오.': 'Exported the attributes of {0} block(s) ({1} tag(s)) to {2}. Correct the values, then read them back with ATTIN.',
    '블록 {0}이(가) 자신을 참조합니다.': 'Block {0} refers to itself.',
  },
  de: {
    '{0}개의 속성이 선택됨.': '{0} Attribut(e) ausgewählt.',
    '남은 태그 {0}개({1})': 'Verbleibende Tags: {0} ({1})',
    '블록 {0}종, 참조 {1}개({2}, 중첩 포함).': 'Blöcke: {0} Art(en), {1} Referenz(en) ({2}, mit verschachtelten).',
    '태그 {0}이(가) 이미 있습니다.': 'Tag {0} ist bereits vorhanden.',
  },
};
const fill = (key: string, at: number, others: readonly string[], n: number): string =>
  key.replace(/\{(\d+)\}/g, (_, i: string) => (Number(i) === at ? String(n) : (others[Number(i)] ?? '')));
const EN_ONE = /(?:^|[^\d.])1 (?:[a-z-]+ ){0,2}?(?:references|attributes|tags|species|kinds|blocks)(?![A-Za-z(])/;
const DE_ONE = /(?:^|[^\d.])1 (?:[a-zäöü][a-zäöüß-]* ){0,2}?(?:Referenzen|Attribute|Tags|Arten|Bilder|Schriftarten)(?![A-Za-zäöüß(])/;

describe('472차 수에 따른 말 꼴 — 블록 참조·속성 갈래(참조·속성·태그)', () => {
  it('가) 영어·독일어 사전에 「{n} + references·attributes·tags / Referenzen·Attribute·Tags」 값이 없다', () => {
    const bad = [
      ...Object.entries(dict.en).filter(([, v]) => EN_PL.test(v)).map(([k, v]) => `en: ${k} → ${v}`),
      ...Object.entries(dict.de).filter(([, v]) => DE_PL.test(v)).map(([k, v]) => `de: ${k} → ${v}`),
    ];
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });

  it('나) 고친 열쇠는 네 사전에 그대로·한국어 없음, 영어·독일어는 그 사전이 이미 쓰던 수 무관 꼴', () => {
    const fails: string[] = [];
    for (const [k] of FIXED) for (const l of LANGS) if (!dict[l][k] || HANGUL.test(dict[l][k]!)) fails.push(`${l}: ${k} 없음·한국어`);
    for (const l of ['en', 'de'] as const) for (const [k, v] of Object.entries(WANT[l])) if (dict[l][k] !== v) fails.push(`${l}: ${k} → ${dict[l][k]} (기대 ${v})`);
    // 새 꼴을 들이지 않음: reference(s)는 472차 전부터 영어 사전에, Objekt(e)·Blockdefinition(en)·Layout(s)·Bild(er)는 독일어 사전에 있던 꼴
    expect(dict.en['잠긴 도면층의 참조 {0}개는 건너뛰었습니다.']).toBe('Skipped {0} reference(s) on locked layer(s).');
    for (const f of ['Objekt(e)', 'Blockdefinition(en)', 'Layout(s)', 'Bild(er)']) expect(Object.values(dict.de).some((v) => v.includes(f)), f).toBe(true);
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

  it('라) 뜻 잘못: 태그 이름 겹침은 이름 그대로 한 태그, COUNT 「종」은 가짓수, ATTOUT {0}은 블록 수', () => {
    expect(translate('태그 WIDTH이(가) 이미 있습니다.', 'de')).toBe('Tag WIDTH ist bereits vorhanden.');
    expect(translate('태그 WIDTH이(가) 이미 있습니다.', 'en')).toBe('Tag WIDTH already exists.');
    expect(translate('블록 1종, 참조 1개(ALL, 중첩 포함).', 'en')).toBe('Blocks: 1 kind(s), 1 reference(s) (ALL, including nested).');
    expect(translate('블록 2개의 속성(태그 1개)을 att.txt(으)로 내보냈습니다. 값을 고친 뒤 ATTIN으로 다시 읽으십시오.', 'en')).toBe(
      'Exported the attributes of 2 block(s) (1 tag(s)) to att.txt. Correct the values, then read them back with ATTIN.',
    );
  });
});
