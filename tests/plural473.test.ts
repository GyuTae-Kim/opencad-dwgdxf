/**
 * 473차 — 455차가 다음 차수로 둔 영어·독일어 「{n} + 복수 명사」의 남은 갈래 모두(줄·스타일·도형·시간·쪽·바이트 — 455차 줄기 끝).
 * 표 고치기 결과 줄(「표 1행 1열」)·모깎기·모따기·표 만들기·추출·SKETCH 기록, 디자인센터·PURGE·선종류 불러오기·CAD 표준의 스타일 수,
 * 버린 도형·쓰기에서 뺀 도형 경고, 자동 저장 간격·총 편집 시간 일 수, 모든 배치 플롯 쪽 수, DWGPROPS 크기는 수가 1인 때가 잦다.
 * 영어 「Insert row above: table of 1 rows × 1 columns」·「Deleted 1 text styles.」·「1 days 12:00:00」, 독일어 「1 Linien wurden abgerundet.」처럼
 * 1에서 틀리던 값을 그 사전이 이미 쓰던 수 무관 꼴(명사(s) — row(s)·line(s)·style(s)·day(s), Objekt(e)·Referenz(en) 꼴 — Zeile(n)·Linie(n)·
 * Textstil(e)·Linientyp(en)·Tag(e)·Minute(n)) 또는 「명사: {n}」 꼴(도형 경고 셋 — 316·318차가 고정한 낱말 entities·grafische Objekte 그대로)로 바꿨다.
 * 독일어 바이트는 수 뒤 단위 꼴 「{0} Byte」(단·복수 같음 — 455차 「{0} gelöschte Layer」 꼴). 원문 열쇠는 그대로(값만 — 333차 대조 셈: 사전 넷의 열쇠 수·차례 그대로),
 * 일본어·중국어는 수 꼴이 없어 바뀜 0. 같은 값 안 뜻 잘못도 함께: 독일어 「{0}개 선이 {1}되었습니다」 Zeilen waren(행) → Linie(n) wurden,
 * 「이어진 객체를 묶어 {0}개 줄로 간격띄웁니다」 영어 「by {0} lines」·독일어 「um {0} Linien versetzen」(간격 거리로 읽힘 — {0}은 이어진 줄의 수) → chain(s)·Kette(n),
 * 영어 그리기 횟수 「Draw {1} times」(명령꼴) → 이름표 꼴 「Draw calls {1}」. 동사 수 일치(were·wurden)는 455차 판단대로 괄호 꼴과 함께 둔다.
 * 단·복수 열쇠 나누기(PluralRules)는 사용자 결정 거리라 셈 밖.
 *  가) 남은 갈래 「{n} + 복수 명사」 값이 영어·독일어 사전에 0(독일어 합성어 끝 -stile 포함)
 *  나) 고친 열쇠는 네 사전에 그대로·한국어 없음, 영어·독일어는 수 무관 꼴(표 틀 = 이름 + 틀 그대로)
 *  다) 넣어 봄: 수 0·1·2를 넣은 한국어 결과 줄이 네 언어 모두 한국어 없이, 수를 그대로, 1에서 복수 꼴 없이 보인다
 *  라) 뜻 잘못 셋과 같은 사전 낱말(일 수 = 「{0}일」 값, 도형 = entities·grafische Objekte)
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translate } from '../site/i18n.mjs';

const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
type Lang = (typeof LANGS)[number];
const load = (l: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${l}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(LANGS.map((l) => [l, load(l)])) as Record<Lang, Record<string, string>>;
const HANGUL = /[가-힣]/;

/** 가) 남은 갈래 — 수 자리 뒤(꾸밈말 둘까지) 복수 명사(plural455 LATER 셈과 같은 꼴, 독일어는 합성어 끝 -stile도) */
const EN_PL = /\{\d+\} (?:[a-z-]+ ){0,2}?(?:rows|columns|lines|entities|pages|minutes|seconds|days|times|bytes|styles|linetypes)(?![A-Za-zäöüß(])/;
const DE_PL = /\{\d+\} (?:[a-zäöü][a-zäöüß-]* ){0,2}?(?:Zeilen|Spalten|Linien|grafische Objekte|Seiten|Minuten|Sekunden|Tage|Bytes|Linientypen|[A-Za-zäöüß-]*[Ss]tile)(?![A-Za-zäöüß(])/;

/** 표 고치기 명령 이름(tablecmds.ts·tablecell.ts·tablecell-palette.ts — `${label}: 표 ${rows}행 ${cols}열`) */
const TABLE_OPS = ['위에 행 삽입', '아래에 행 삽입', '행 삭제', '왼쪽에 열 삽입', '오른쪽에 열 삽입', '열 삭제', '셀 병합', '셀 병합 해제', '셀 정렬', '셀 스타일', '행 높이', '열 폭', '열 폭 같게', '행 높이 같게', '모든 특성 재지정 제거', '셀 배경 채우기', '셀 잠금', '특성 재지정 제거', '셀 문자 스타일', '셀 문자 높이', '셀 문자 색상'];
/** 디자인센터·PURGE·불러오기 종류 */
const STYLES = ['선종류', '문자 스타일', '치수 스타일', '다중 지시선 스타일', '테이블 스타일'];
const PERF = '선분 {0} · 그리기 {1}회 · 삼각형 {2} · CPU {3} ms · {4}×{5}@{6}{7}{8} {9} {10} {11} {12}';

/** 고친 열쇠: [원문 열쇠, 수가 아닌 자리 값(번호 → 값)] — 나머지 자리는 넣어 볼 수. src 출처는 주석 */
const FIXED: ReadonlyArray<readonly [string, Readonly<Record<number, string>>]> = [
  // 표(tablecmds·tablecell — 결과 줄 틀과 이름마다 통째 열쇠)·TABLE 만들기·TABLEEXPORT·추출(DATAEXTRACTION)·MINSERT 꼴 넣기
  ['{0}: 표 {1}행 {2}열', { 0: 'X' }],
  ...TABLE_OPS.map((o) => [`${o}: 표 {0}행 {1}열`, {}] as const),
  ['{0}행 {1}열 표를 만들었습니다(폭 {2}, 높이 {3}).', { 2: '60', 3: '20' }],
  ['표({0}행 × {1}열)를 {2}(으)로 내보냈습니다.', { 2: 't.csv' }],
  ['{0}개 행, {1}개 열을 추출했습니다.', {}],
  ['블록 {0}을(를) {1}행 × {2}열로 넣었습니다.', { 0: 'DOOR' }],
  // 모깎기·모따기 여러 선(edit/geom/fillet.ts)·SKETCH 기록·이어진 객체 간격띄우기(express-draw.ts)
  ['{0}개 선이 모깎기되었습니다.', {}],
  ['{0}개 선이 모깎기되었습니다. {1}개는 너무 짧습니다.', {}],
  ['{0}개 선이 모따기되었습니다.', {}],
  ['{0}개 선이 모따기되었습니다. {1}개는 너무 짧습니다.', {}],
  ['{0}개 선이 {1}되었습니다.', { 1: 'X' }],
  ['{0}개 선이 {1}되었습니다.{2}', { 1: 'X', 2: '' }],
  ['선 {0}개가 기록되었습니다.', {}],
  ['이어진 객체를 묶어 {0}개 줄로 간격띄웁니다.', {}],
  // 스타일·선종류(디자인센터·PURGE·LINETYPE 불러오기·DIMSTYLE 가져오기·CAD 표준·도면 통계)
  ...STYLES.flatMap((k) => [
    [`${k} {0}개가 삭제되었습니다.`, {}] as const,
    [`{0} — ${k} {1}개`, { 0: 'Drawing1.dwg' }] as const,
    [`${k} {0}개가 추가되었습니다({1}).`, { 1: 'A' }] as const,
  ]),
  ['다중선 스타일 {0}개가 삭제되었습니다.', {}],
  ['선종류 {0}개를 불러왔습니다.', {}],
  ['{0}: 치수 스타일 {1}개({2}). 이 도면에 이미 있는 것: {3}', { 0: 'a.dim', 2: 'A', 3: 'B' }],
  ['도면층 {0}개, 선종류 {1}개, 문자 스타일 {2}개, 치수 스타일 {3}개', {}],
  ['블록 {0}개, 도면층 {1}개, 선종류 {2}개, 문자 스타일 {3}개, 치수 스타일 {4}개, 그룹 {5}개', {}],
  // 도형 경고(io/dwg/build.ts 버린 도형·dwg/writer/context.ts 쓰기에서 뺀 도형)
  ['블록에 속하지 않은 도형 {0}개를 버렸습니다.', {}],
  ['이 버전으로 쓸 수 없는 도형 {0}개를 뺐습니다(원본 자료가 없거나 다른 버전).', {}],
  // 시간(autosave.ts 간격·propcmds.ts 총 편집 시간)·쪽(plot.ts 모든 배치 플롯)·바이트(dwgprops.ts 크기)
  ['{0}분마다 바뀐 도면을 이 브라우저에 자동 저장합니다.', {}],
  ['{0}일', {}],
  ['{0}일 {1}:{2}:{3}', { 1: '12', 2: '00', 3: '00' }],
  ['모든 배치 플롯({0}쪽)', {}],
  ['{0}바이트', {}],
];
/** 바뀐 영어·독일어 값(열쇠 → 값) — 1에서도 맞는 꼴 */
const WANT: Readonly<Record<'en' | 'de', Readonly<Record<string, string>>>> = {
  en: {
    '{0}: 표 {1}행 {2}열': '{0}: table of {1} row(s) × {2} column(s)',
    '{0}개 선이 모깎기되었습니다.': '{0} line(s) were filleted.',
    '선종류 {0}개가 추가되었습니다({1}).': 'Added {0} linetype(s) ({1}).',
    '{0} — 문자 스타일 {1}개': '{0} — {1} text style(s)',
    '{0}분마다 바뀐 도면을 이 브라우저에 자동 저장합니다.': 'Changed drawings are automatically saved to this browser every {0} minute(s).',
    '{0}일': '{0} day(s)',
    '모든 배치 플롯({0}쪽)': 'Plot all layouts ({0} page(s))',
    '{0}바이트': '{0} byte(s)',
    '블록에 속하지 않은 도형 {0}개를 버렸습니다.': 'Discarded entities that do not belong to any block: {0}.',
  },
  de: {
    '{0}: 표 {1}행 {2}열': '{0}: Tabelle mit {1} Zeile(n) × {2} Spalte(n)',
    '{0}개 선이 모깎기되었습니다.': '{0} Linie(n) wurden abgerundet.',
    '선종류 {0}개가 추가되었습니다({1}).': '{0} Linientyp(en) wurden hinzugefügt ({1}).',
    '{0} — 다중 지시선 스타일 {1}개': '{0} — {1} Multi-Führungslinienstil(e)',
    '{0}분마다 바뀐 도면을 이 브라우저에 자동 저장합니다.': 'Geänderte Zeichnungen werden alle {0} Minute(n) automatisch in diesem Browser gespeichert.',
    '{0}일': '{0} Tag(e)',
    '모든 배치 플롯({0}쪽)': 'Alle Layouts plotten ({0} Seite(n))',
    '{0}바이트': '{0} Byte',
    '블록에 속하지 않은 도형 {0}개를 버렸습니다.': 'Verworfene grafische Objekte, die zu keinem Block gehören: {0}.',
  },
};
const fill = (key: string, others: Readonly<Record<number, string>>, n: number): string => key.replace(/\{(\d+)\}/g, (_, i: string) => others[Number(i)] ?? String(n));
const EN_ONE = /(?:^|[^\d.])1 (?:[a-z-]+ ){0,2}?(?:rows|columns|lines|entities|pages|minutes|days|times|bytes|styles|linetypes|groups|chains)(?![A-Za-z(])/;
const DE_ONE = /(?:^|[^\d.])1 (?:[a-zäöü][a-zäöüß-]* ){0,2}?(?:Zeilen|Spalten|Linien|grafische Objekte|Seiten|Minuten|Tage|Bytes|Linientypen|Gruppen|Ketten|[A-Za-zäöüß-]*[Ss]tile)(?![A-Za-zäöüß(])/;

describe('473차 수에 따른 말 꼴 — 455차 남은 갈래(줄·스타일·도형·시간·쪽·바이트)', () => {
  it('가) 영어·독일어 사전에 남은 갈래 「{n} + 복수 명사」 값이 없다', () => {
    const bad = [
      ...Object.entries(dict.en).filter(([, v]) => EN_PL.test(v)).map(([k, v]) => `en: ${k} → ${v}`),
      ...Object.entries(dict.de).filter(([, v]) => DE_PL.test(v)).map(([k, v]) => `de: ${k} → ${v}`),
    ];
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });

  it('나) 고친 열쇠는 네 사전에 그대로·한국어 없음, 영어·독일어는 수 무관 꼴(표 이름 줄 = 이름 + 틀)', () => {
    const fails: string[] = [];
    for (const [k] of FIXED) for (const l of LANGS) if (!dict[l][k] || HANGUL.test(dict[l][k]!)) fails.push(`${l}: ${k} 없음·한국어`);
    for (const l of ['en', 'de'] as const) for (const [k, v] of Object.entries(WANT[l])) if (dict[l][k] !== v) fails.push(`${l}: ${k} → ${dict[l][k]} (기대 ${v})`);
    // 표 이름 줄은 틀 「{0}: 표 {1}행 {2}열」에 이름을 끼운 것과 같다(i18n-leader300 꼴)
    for (const l of LANGS) {
      const d = dict[l];
      for (const o of TABLE_OPS) {
        const want = d['{0}: 표 {1}행 {2}열']!.replace('{0}', d[o]!).replace('{1}', '{0}').replace('{2}', '{1}');
        if (d[`${o}: 표 {0}행 {1}열`] !== want) fails.push(`${l}: ${o} 표 줄 ${d[`${o}: 표 {0}행 {1}열`]} (기대 ${want})`);
      }
    }
    // 새 꼴을 들이지 않음: 명사(s)는 영어 사전에(sheet page(s)·dimension style(s) — 473차 전부터), 독일어는 Objekt(e)·Referenz(en)·Layer(n) 꼴
    expect(dict.en['치수 스타일 {0}개({1})를 {2}(으)로 내보냈습니다.']).toBe('Exported {0} dimension style(s) ({1}) to {2}.');
    for (const f of ['Objekt(e)', 'Referenz(en)', 'Layer(n)']) expect(Object.values(dict.de).some((v) => v.includes(f)), f).toBe(true);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('다) 넣어 봄: 수 0·1·2를 넣은 결과 줄이 네 언어 모두 한국어 없이, 수를 그대로, 1에서 복수 꼴 없이 보인다', () => {
    const fails: string[] = [];
    for (const [k, others] of FIXED)
      for (const n of [0, 1, 2]) {
        const ko = fill(k, others, n);
        for (const l of LANGS) {
          const out = translate(ko, l);
          if (HANGUL.test(out) || !out.includes(String(n))) fails.push(`${l} ${n}: ${ko} → ${out}`);
          if (n === 1 && l === 'en' && EN_ONE.test(out)) fails.push(`en 1: ${out}`);
          if (n === 1 && l === 'de' && DE_ONE.test(out)) fails.push(`de 1: ${out}`);
        }
      }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('라) 뜻 잘못 셋(선 = Linie, 이어진 줄 수 = chain, 그리기 횟수 이름표)과 같은 사전 낱말(일 수·도형)', () => {
    expect(dict.de['{0}개 선이 {1}되었습니다.']).toBe('{0} Linie(n) wurden {1}.');
    expect(translate('이어진 객체를 묶어 1개 줄로 간격띄웁니다.', 'en')).toBe('Offsetting the joined objects as 1 chain(s).');
    expect(translate('이어진 객체를 묶어 1개 줄로 간격띄웁니다.', 'de')).toBe('Zusammenhängende Objekte werden als 1 Kette(n) versetzt.');
    expect(dict.en[PERF]).toContain('· Draw calls {1} ·');
    // 총 편집 시간 = 같은 사전 「{0}일」 값 + 시각(i18n-datefmt345 — AutoCAD TIME 꼴)
    for (const l of ['en', 'de'] as const) expect(dict[l]['{0}일 {1}:{2}:{3}']).toBe(`${dict[l]['{0}일']} {1}:{2}:{3}`);
    expect(translate('1일 12:00:00', 'en')).toBe('1 day(s) 12:00:00');
    // 도형 = 엔티티(316·318차 낱말 그대로 — 「명사: {n}」 꼴로 수와 떨어짐)
    for (const k of ['도형이 {0}개를 넘어 나머지는 읽지 않았습니다.', '블록에 속하지 않은 도형 {0}개를 버렸습니다.']) {
      expect(dict.en[k], k).toContain('entities');
      expect(dict.de[k], k).toContain('grafische Objekte');
    }
    for (const l of ['en', 'de'] as const)
      expect(dict[l]['참고: 도형이 {0}개를 넘어 나머지는 읽지 않았습니다. ({1})']).toBe(`${dict[l]['참고: {0}']!.replace('{0}', dict[l]['도형이 {0}개를 넘어 나머지는 읽지 않았습니다.']!)} ({1})`);
  });
});
