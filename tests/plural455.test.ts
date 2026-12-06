/**
 * 455차 (A) 수에 따른 말 꼴 감사(NC 333·STEP 344·SKP 347차와 같은 주제). 표는 docs/CHANGELOG.md 455차 절.
 * 사용자에게 보이는 글에 수가 들 때 그 수(특히 1·0)에서 말이 맞는지 사전(site/locales)과 src 글로 본다(읽기만 — 저부하):
 *  가) 영어·독일어: 1이 자주 나오는 객체·블록·도면층 갈래의 「{n} + 복수 명사」 꼴이 0 — 값만 수와 상관없는 꼴로
 *      (object(s)·block(s)·layer(s), Objekt(e)·Text(e)·Block/Blöcke·Layer(n) — 그 사전이 이미 쓰던 꼴, 원문 열쇠는 그대로)
 *  나) 다음 차수로 둔 갈래(도형·참조·배치·쪽·줄·시간·바이트·스타일)는 표의 수를 넘지 않는다(새 글이 복수 꼴로 늘지 않게)
 *  다) 한국어 원문: 수 자리 바로 뒤 받침 조사 한 꼴은 표의 둘뿐 — 둘 다 코드 길로 늘 맞는 수(비교 설정 최솟값 0·1, 「구속 N개」)
 *      그 밖은 그 사전이 이미 쓰는 두 꼴(과(와)·은(는))로 — 원문 열쇠를 옮기면 src 글과 네 사전 열쇠가 함께 옮겨졌는지
 *  라) 넣어 봄: 수 0·1·2를 넣은 한국어 글을 네 언어로 옮겨 「1 objects」·「1 Objekte」 꼴이 없고 수가 남는다
 * 단·복수 열쇠를 나누는 길(PluralRules)은 사용자 결정 거리라 셈 밖.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translate } from '../site/i18n.mjs';

const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
type Lang = (typeof LANGS)[number];
const load = (l: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${l}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(LANGS.map((l) => [l, load(l)])) as Record<Lang, Record<string, string>>;
const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const HANGUL = /[가-힣]/;

/** 가) 고친 갈래 — 수 자리 뒤(꾸밈말 셋까지) 객체·블록·도면층 복수 명사 */
const EN_FIXED = [
  /\{\d+\} (?:[a-z-]+ ){0,3}?(?:objects|blocks|layers)(?![A-Za-z(])/,
  /\{\d+\} (?:block (?:definitions|references)|layer (?:filters|mappings|states))(?![A-Za-z(])/,
];
const DE_FIXED = [
  /\{\d+\} (?:(?:neue|überlappende|versteckte|verschachtelte|leere|ausgewählte|intakte) )?(?:Objekte|Objekten|Textobjekte|Textobjekten|Beschriftungsobjekte|Texte|Texten|Blöcke|Blöcken|Blockverweise|Blockdefinitionen|Layern)(?![A-Za-zäöüß(])/,
  /\{\d+\} (?:gelöschte|nicht referenzierte) Layer(?![A-Za-zäöüß(])/,
];

/** 나) 다음 차수로 둔 갈래: [영어 명사, 독일어 명사, 영어 자리 수, 독일어 자리 수] — 455차 사전에서 센 값(고치면 줄인다) */
const LATER: Readonly<Record<string, readonly [string, string, number, number]>> = {
  // 473차: 남은 갈래 모두(도형 5/5·쪽 1/1·줄 60/60·시간 4/3·바이트 1/1·스타일 24/20)를 수 무관 꼴로 — 모두 0(tests/plural473.test.ts — 455차 줄기 끝)
  '도형(읽기·쓰기 경고 — units318이 낱말을 고정)': ['entities', 'grafische Objekte', 0, 0],
  // 472차: 블록 참조·속성 갈래 영어 23·독일어 23을 reference(s)·attribute(s)·tag(s)·Referenz(en)·Attribut(e)·Tag(s)로 — 0(tests/plural472.test.ts)
  '블록 참조·속성': ['references|attributes|tags', 'Referenzen|Attribute|Tags', 0, 0],
  // 468차: 배치 갈래 영어 13·독일어 4를 viewport(s)·layout(s)·Layout(s)로 — 0(tests/plural468.test.ts)
  '배치(독일어 Ansichtsfenster는 단·복수 같음)': ['viewports|layouts', 'Layouts', 0, 0],
  '쪽': ['pages', 'Seiten', 0, 0],
  '줄(표 행·열·선)': ['rows|columns|lines', 'Zeilen|Spalten|Linien', 0, 0],
  '시간(ms는 단위라 셈 밖)': ['minutes|seconds|days|times', 'Minuten|Sekunden|Tage', 0, 0],
  '바이트(KB는 단위라 셈 밖)': ['bytes', 'Bytes', 0, 0],
  '스타일·선종류': ['styles|linetypes', 'Textstile|Bemaßungsstile|Tabellenstile|Linientypen|Stile', 0, 0],
};
const count = (l: 'en' | 'de', nouns: string): number => {
  const word = l === 'en' ? '[a-z-]+' : '[a-zäöü][a-zäöüß-]*';
  const re = new RegExp(`\\{\\d+\\} (?:${word} ){0,2}?(?:${nouns})(?![A-Za-zäöüß(])`, 'g');
  return Object.values(dict[l]).reduce((n, v) => n + [...v.matchAll(re)].length, 0);
};

/** 다) 수 자리 바로 뒤 받침 조사 한 꼴(두 꼴 「은(는)」 등은 뺌 — 뒤가 빈칸·문장 부호·끝) */
const KO_ONE = /\{\d+\}(?:은|는|이|가|을|를|와|과)(?=[\s.,:;)」"']|$)/;
/** 남겨 둔 한 꼴과 코드 길(자리에 드는 수가 늘 받침 있는 수이거나 「개」로 끝남) */
const KEEP: Readonly<Record<string, string>> = {
  '{0}과 {1} 사이의 정수를 입력하십시오.': '비교 설정 정수 최솟값 0·1(영과·일과 — edit/compare/settings.ts)',
  'AutoCAD 구속 그룹의 {0}를 읽었습니다. 구속 막대·PARAMETERS에서 고칠 수 있고, 저장하면 AutoCAD 형식 그대로 갱신됩니다.': '「구속 N개」·「사용자 매개변수 N개」를 이은 글(개를 — edit/constraint/store.ts)',
};
/** 455차가 두 꼴로 옮긴 원문 열쇠: 옛 열쇠 → 새 열쇠 */
const MOVED: Readonly<Record<string, string>> = {
  '값은 {0}와 {1} 사이여야 합니다.': '값은 {0}과(와) {1} 사이여야 합니다.',
  '{0}은 쓸 수 없어 AC1015(R2000)로 썼습니다.': '{0}은(는) 쓸 수 없어 AC1015(R2000)로 썼습니다.',
  '{0}은 쓸 수 없어 AC1032(R2018)로 썼습니다.': '{0}은(는) 쓸 수 없어 AC1032(R2018)로 썼습니다.',
};
/** 한국어 수 읽기의 끝 글자에 받침이 있나(영·일·삼·육·칠·팔·십·백·천·만 — 이·사·오·구는 없음) */
const batchim = (n: number): boolean => {
  const a = Math.abs(n);
  return a % 10 === 0 || [1, 3, 6, 7, 8].includes(a % 10);
};

/** 라) 넣어 봄 — 1이 자주 나오는 결과 줄(객체·블록·도면층·문자·주석 객체) */
const TRY = [
  '객체 {0}개를 지웠습니다.',
  '{0}개의 객체가 선택됨',
  '{0}개 객체를 종이 공간으로 옮겼습니다.',
  '선택한 주석 객체 {0}개',
  '문자 {0}개를 정렬했습니다.',
  '블록 {0}개가 삭제되었습니다.',
  '블록 {0}개를 재설정했습니다.',
  '도면층 {0}개를 소거했습니다.',
  '도면층 {0}개를 상태에 추가했습니다.',
];
const EN_ONE = /(?:^|[^\d.])1 (?:[a-z-]+ ){0,3}?(?:objects|blocks|layers)(?![A-Za-z(])/;
const DE_ONE = /(?:^|[^\d.])1 (?:[a-zäöü][a-zäöüß-]* )?(?:Objekte|Objekten|Textobjekte|Beschriftungsobjekte|Texte|Texten|Blöcke|Blöcken|Layern)(?![A-Za-zäöüß(])/;

describe('455차 (A) 수에 따른 말 꼴', () => {
  it('가) 영어·독일어: 객체·블록·도면층 갈래의 「{n} + 복수 명사」 값이 없다(수 1·0에서도 맞는 꼴)', () => {
    const bad = (l: 'en' | 'de', res: readonly RegExp[]) =>
      Object.entries(dict[l])
        .filter(([, v]) => res.some((re) => re.test(v)))
        .map(([k, v]) => `${l}: ${k} → ${v}`);
    const fails = [...bad('en', EN_FIXED), ...bad('de', DE_FIXED)];
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
    // 고친 꼴은 그 사전이 이미 쓰던 꼴이다(새 꼴을 들이지 않음)
    expect(Object.values(dict.de).some((v) => v.includes('Datei(en)'))).toBe(true);
    expect(Object.values(dict.de).some((v) => v.includes('benutzerdefinierte(s) Objekt(e)'))).toBe(true);
  });

  it('나) 다음 차수로 둔 갈래는 표의 수를 넘지 않는다', () => {
    const fails: string[] = [];
    for (const [g, [en, de, nEn, nDe]] of Object.entries(LATER)) {
      const [cEn, cDe] = [count('en', en), count('de', de)];
      if (cEn > nEn) fails.push(`${g}: 영어 ${cEn} > 표 ${nEn} — 새 글은 수와 상관없는 꼴(「(s)」·「명사: {n}」)로`);
      if (cDe > nDe) fails.push(`${g}: 독일어 ${cDe} > 표 ${nDe} — 새 글은 수와 상관없는 꼴로`);
    }
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('다) 한국어 원문: 수 자리 뒤 받침 조사 한 꼴은 표의 둘(코드 길로 늘 맞음)뿐, 옮긴 원문 셋은 src 글·네 사전이 함께', () => {
    const fails: string[] = [];
    const one = Object.keys(dict.en).filter((k) => KO_ONE.test(k)).sort();
    for (const k of one) if (!KEEP[k]) fails.push(`표 밖 한 꼴 조사: ${k} — 수 자리면 두 꼴(과(와)·은(는)·을(를)·이(가))로`);
    for (const k of Object.keys(KEEP)) if (!one.includes(k)) fails.push(`표의 ${k}가 사전에 없음 — 표에서 뺀다`);
    // 코드 길: 비교 설정 최솟값은 받침 있는 수(과), 구속 안내 조각은 「개」로 끝남(를·와)
    const cmp = src('edit/compare/settings.ts');
    expect(cmp).toContain('return { error: `${v.min}과 ${v.max} 사이의 정수를 입력하십시오.` };');
    const mins = [...cmp.matchAll(/min: (-?\d+),/g)].map((m) => Number(m[1]));
    expect(mins.length).toBeGreaterThan(10);
    for (const n of mins) if (!batchim(n)) fails.push(`비교 설정 최솟값 ${n} — 「${n}과」가 틀림(두 꼴로)`);
    const cs = src('edit/constraint/store.ts');
    for (const s of ['parts.push(`구속 ${i.imported}개`);', 'parts.push(`사용자 매개변수 ${i.importedParams}개`);', "AutoCAD 구속 그룹의 ${parts.join('와 ')}를 읽었습니다."])
      if (!cs.includes(s)) fails.push(`constraint/store.ts에 ${s} 없음 — 자리 글이 「개」로 끝나는지 다시 본다`);
    // 옮긴 원문: 옛 열쇠 0·새 열쇠 네 사전, 값은 그대로 한국어 없음
    for (const [from, to] of Object.entries(MOVED))
      for (const l of LANGS) {
        if (from in dict[l]) fails.push(`${l}: 옛 열쇠 ${from} 남음`);
        if (!dict[l][to] || HANGUL.test(dict[l][to]!)) fails.push(`${l}: 새 열쇠 ${to} 없음·한국어`);
      }
    const ov = src('edit/annot/override.ts');
    if (!ov.includes('`값은 ${r[0]}과(와) ${r[1]} 사이여야 합니다.`')) fails.push('override.ts 범위 오류 글이 두 꼴이 아님(최솟값 0·1·−1 — 영와·일와)');
    const minRange = [...ov.matchAll(/^\s+\d+: \[(-?\d+), -?\d+\],/gm)].map((m) => Number(m[1]));
    expect(minRange.some((n) => n === 0) && minRange.some((n) => n === 1)).toBe(true);
    const wr = src('io/dwg/writer/index.ts');
    for (const v of ['AC1015(R2000)', 'AC1032(R2018)'])
      if (!wr.includes(`\${options.version}은(는) 쓸 수 없어 ${v}로 썼습니다.`)) fails.push(`writer/index.ts ${v} 판 기호 자리 조사가 두 꼴이 아님(AC1014은 — 사는)`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('라) 넣어 봄: 수 0·1·2를 넣은 결과 줄이 네 언어 모두 한국어 없이, 수를 그대로, 1에서 복수 꼴 없이 보인다', () => {
    const fails: string[] = [];
    for (const k of TRY) {
      for (const l of LANGS) if (!dict[l][k]) fails.push(`${l}: 사전에 ${k} 없음`);
      for (const n of [0, 1, 2]) {
        const ko = k.replace('{0}', String(n));
        for (const l of LANGS) {
          const out = translate(ko, l);
          if (HANGUL.test(out) || !out.includes(String(n))) fails.push(`${l} ${n}: ${ko} → ${out}`);
          if (n === 1 && l === 'en' && EN_ONE.test(out)) fails.push(`en 1: ${out}`);
          if (n === 1 && l === 'de' && DE_ONE.test(out)) fails.push(`de 1: ${out}`);
        }
      }
    }
    // 두 꼴로 옮긴 범위 오류: 최솟값 0·1·−1에서도 한국어는 맞고(과(와)), 네 언어로 옮겨진다
    for (const lo of [-1, 0, 1]) {
      const ko = `값은 ${lo}과(와) 8 사이여야 합니다.`;
      for (const l of LANGS) if (HANGUL.test(translate(ko, l))) fails.push(`${l}: ${ko} → ${translate(ko, l)}`);
    }
    for (const l of LANGS) {
      const out = translate('AC1014은(는) 쓸 수 없어 AC1015(R2000)로 썼습니다.', l);
      if (HANGUL.test(out) || !out.includes('AC1014')) fails.push(`${l}: 판 기호 경고 → ${out}`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
