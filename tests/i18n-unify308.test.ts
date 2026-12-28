/**
 * 308차: 한 사전 안에서 갈린 CAD 낱말 통일(리드 결정 둘 — WCAG 3.2.4 같은 것을 같은 이름으로).
 * - 독일어 구속: 원문에 「구속」이 든 열쇠의 값에 Abhängigkeit(40곳)·Einschränkung(52곳)·Constraint(3곳)가 섞였다. AutoCAD 독일어판 낱말 Abhängigkeit
 *   (같은 사전 근거 — 「X 구속」 이름들·구속 매개변수 Abhängigkeitsparameter·AutoCAD 구속 안내의 Abhängigkeitsgruppe·Abhängigkeitsleiste)로 맞춘다.
 *   Einschränkung·Constraint → Abhängigkeit(둘 다 여성 명사라 관사·형용사 어미 그대로), 복수 → Abhängigkeiten, 합성어 앞머리 Einschränkungs- → Abhängigkeits-.
 *   구속 막대는 같은 사전의 안내가 이미 부르는 Abhängigkeitsleiste로(낱말만 바꾼 Abhängigkeitsbalken이 아니다 — 한 물건 한 이름).
 * - 중국어 외부 참조: 원문에 「외부 참조」가 든 열쇠의 값에 外部参照(153곳)와 外部参考(22곳)가 섞였다. AutoCAD 중국어판 낱말 外部参照로.
 * - 그대로: 원문에 구속이 없는 Einschränkung(제한 뜻), QLEADER 지시선 각도 구속의 「0 = 구속 없음」(파라메트릭 구속이 아니고, 같은 흐름의 「각도 구속 입력」이
 *   Winkelbeschränkung — 300차 시험), 「참고」 뜻 参考. 독일어 Beschränkung 무리는 리드 결정이 이름을 대지 않아 두었다(308차에 보고 두 것).
 * - 744차: 743차가 남긴 연관 배열(ja)·치수 스타일의 두 간격 칸(de).
 * - 743차: 742차가 남긴 원형·직사각형 배열(ja) · 색상(ja) · 간격띄우기(de) · 도면·양사(zh)를 같은 표에 더했다.
 * - 742차: 308차에 그대로 두었던 「참조」 단독도 参照로 맞추고, 핵심 CAD 낱말 표(맨 아래)로 네 사전 전체를 본다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sourceMessage } from '../site/i18n.mjs';

const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const de = load('de');
const zh = load('zh-CN');
const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
/** QLEADER 지시선 각도 구속(app/annotate.ts — 세그먼트 각을 묶는 제한, 파라메트릭 구속이 아니다) */
const QLEADER_ANGLE = '0에서 360 사이의 각도를 입력하십시오(0 = 구속 없음).';
const NOTE_READ = '참고: AutoCAD 구속 그룹의 구속 {0}개를 읽었습니다. 구속 막대·PARAMETERS에서 고칠 수 있고, 저장하면 AutoCAD 형식 그대로 갱신됩니다.';

describe('한 사전 안에서 갈린 CAD 낱말 통일(308차 리드 결정)', () => {
  it('독일어: 원문에 구속이 든 열쇠의 값은 Einschränkung·Constraint 대신 Abhängigkeit다', () => {
    const keys = Object.keys(de).filter((k) => k.includes('구속'));
    expect(keys.filter((k) => /Einschränkung|Constraint/.test(de[k]!))).toEqual([QLEADER_ANGLE]);
    // 같은 사전의 근거: 「X 구속」 이름·구속 매개변수·AutoCAD 구속 안내가 이미 Abhängigkeit
    expect(de['일치 구속']).toBe('Koinzidente Abhängigkeit');
    expect(de['구속 매개변수']).toBe('Abhängigkeitsparameter');
    expect(de['구속 매개변수 {0}']).toBe(`${de['구속 매개변수']} {0}`);
    // 구속 막대 = 안내 글이 부르는 이름
    expect(de['구속 막대']).toBe('Abhängigkeitsleiste');
    expect(de[NOTE_READ]).toContain(`in der ${de['구속 막대']} `);
    expect(de['구속 막대 표시·숨기기 (CBAR)']).toBe(`${de['구속 막대']} ein-/ausblenden (CBAR)`);
    // 합성어 앞머리·복수·관사와 형용사 어미
    expect(de['구속점 선택:']).toBe('Abhängigkeitspunkt auswählen:');
    expect(de['첫 번째 구속점 지정 또는 [']).toBe('Ersten Abhängigkeitspunkt festlegen oder [');
    expect(de['구속조건 유형 입력 [']).toBe('Eingabe des Abhängigkeitstyps [');
    expect(de['구속 그룹 {0}개는 읽지 못해(지원하지 않는 구속 종류) 원본 그대로 저장됩니다.']).toBe(
      'Die Abhängigkeitsgruppe {0} kann nicht gelesen werden (Abhängigkeitstyp wird nicht unterstützt) und wird als Original gespeichert.',
    );
    expect(de['구속조건 설정 - 자동 구속']).toBe('Abhängigkeitseinstellungen – automatische Abhängigkeit');
    expect(de['자동 구속']).toBe('Automatische Abhängigkeit');
    expect(de['기하학적 구속조건']).toBe('Geometrische Abhängigkeiten');
    expect(de['구속 {0}개']).toBe('{0} Abhängigkeiten');
    expect(de['일치 구속조건에는 두 참조가 필요합니다.']).toBe('Für eine koinzidente Abhängigkeit werden zwei Referenzen benötigt.');
    expect(de[NOTE_READ]!.startsWith(`Hinweis: ${de['구속 {0}개']} aus der AutoCAD-Abhängigkeitsgruppe`)).toBe(true);
    // Constraint 셋(구속 뜻)
    expect(de['현재 설정: 구속조건 폼 = 동적']).toBe('Aktuelle Einstellungen: Abhängigkeitsform = Dynamisch');
    const conv = de['연관 치수를 구속조건으로 바꾸는 변환은 지원하지 않습니다. 옵션으로 치수 구속조건을 만드십시오.']!;
    expect(conv).toContain('in Abhängigkeiten wird nicht unterstützt');
    expect(conv.endsWith('Bemaßungsabhängigkeiten.')).toBe(true);
    // 거꾸로 찾기(sourceMessage): 바꾼 값이 제 원문으로 돌아온다(다른 일을 하는 칸과 같은 값이 아니다)
    for (const k of ['구속 막대', '구속점 선택:', '자동 구속', '기하학적 구속조건', '현재 설정: 구속조건 폼 = 동적', '구속 그룹을 읽지 못했습니다.', '구속 {0}개']) {
      expect(sourceMessage(de[k]!), k).toBe(k);
    }
  });

  it('중국어: 원문에 외부 참조가 든 열쇠의 값은 外部参考 대신 外部参照다', () => {
    const keys = Object.keys(zh).filter((k) => k.includes('외부 참조'));
    expect(keys.filter((k) => zh[k]!.includes('外部参考'))).toEqual([]);
    expect(Object.values(zh).filter((v) => v.includes('外部参考'))).toEqual([]);
    // 같은 사전의 근거: 「외부 참조」 낱말 홀로
    expect(zh['외부 참조']).toBe('外部参照');
    expect(zh['외부 참조(X)']).toBe(`${zh['외부 참조']}(X)`);
    expect(zh['{0} (외부 참조)']).toBe(`{0}（${zh['외부 참조']}）`);
    expect(zh['{0} — 외부 참조']).toBe(`{0} — ${zh['외부 참조']}`);
    expect(zh['"{0}" 외부 참조: {1}']).toBe(`“{0}”${zh['외부 참조']}：{1}`);
    expect(zh['옵션 입력 [도면층(L)/한계(LI)/단위(U)/외부 참조(X)] <종료>:']).toContain(`/${zh['외부 참조(X)']}]`);
    expect(zh['비교할 외부 참조 선택:']).toBe('选择要比较的外部参照：');
    for (const k of ['외부 참조(X)', '{0} (외부 참조)', '비교할 외부 참조 선택:', '"{0}"은(는) 이미 외부 참조입니다.', '다시 로드할 외부 참조 이름 입력:']) {
      expect(sourceMessage(zh[k]!), k).toBe(k);
    }
  });

  it('원문에 구속이 없는 Einschränkung·QLEADER 각도 구속은 그대로다(「참조」 단독 参考는 742차에 参照로)', () => {
    expect(de['지원 범위와 확인할 점']).toBe('Unterstützung und Einschränkungen');
    // QLEADER: 소스 글 확인 + 같은 흐름의 각도 구속 입력은 Winkelbeschränkung(300차)
    expect(src('app/annotate.ts')).toContain(`ctx.print('${QLEADER_ANGLE}', 'err')`);
    expect(de[QLEADER_ANGLE]).toBe('Geben Sie einen Winkel zwischen 0 und 360 ein (0 = keine Einschränkungen).');
    expect(de['첫 번째 각도 구속 입력 <{0}>:']).toContain('Winkelbeschränkung');
    expect(zh['DWG 참조']).toBe('DWG 参照');
    expect(zh['{0}(참조)']).toBe('{0}（参照）');
    expect(zh['참고: 외부 참조를 저장하면 고친 참조 도면을 같은 파일 이름으로 내려받습니다(원래 파일은 사용자가 바꿉니다).']).toContain('修正后的参照图形');
  });
});

/**
 * 742차 핵심 CAD 낱말 표: 원문에 그 낱말이 든 모든 열쇠의 번역에 그 언어판 AutoCAD 낱말이 있고(has), 갈려 있던 다른 말이 없다(ban).
 * 근거는 docs/CHANGELOG.md 742차 절(언어판 도움말 쪽). 새 화면 글을 옮길 때 이 표가 낱말을 정한다 — 뜻이 달라 어긋나면 except에 까닭과 함께 적는다.
 */
type Lang = 'en' | 'de' | 'ja' | 'zh-CN';
interface Word {
  /** 원문 낱말 */
  ko: RegExp;
  /** 뜻이 다른 열쇠(까닭은 옆에) */
  except?: RegExp;
  has?: Partial<Record<Lang, RegExp>>;
  ban?: Partial<Record<Lang, RegExp>>;
}
const WORDS: Record<string, Word> = {
  참조: {
    ko: /참조/,
    has: { en: /refer|xref/i, de: /refer|xref|verweis/i, ja: /参照/, 'zh-CN': /参照/ },
    // de: 「자기 자신을 참조」(동사 verweisen)만 Verweis 꼴이 남는다 · zh: 参考底图은 언더레이, 「PDF 참고(언더레이)」는 원문이 참고
    ban: { de: /[Vv]erweis(?!en\b|t\b)/, ja: /リファレンス|参考/, 'zh-CN': /引用|(?<!PDF )参考(?!底图)/ },
  },
  객체: {
    ko: /객체/,
    except: /^객체 수정$|^절단 모서리와 교차하는 객체가 없습니다\.$/, // 리본 이름 「수정」만 옮김 · de 「Schnittpunkte mit der Schnittkante」
    has: { en: /object|osnap/i, de: /objekt/i, ja: /オブジェクト/, 'zh-CN': /对象/ },
    ban: { 'zh-CN': /物体/ },
  },
  도면층: { ko: /도면층/, has: { en: /layer/i, de: /layer/i, ja: /画層/, 'zh-CN': /图层|ByLayer/ } },
  블록: {
    ko: /(?<!제목 )블록/, // 제목 블록은 아래 줄(zh 标题栏)
    has: { en: /block/i, de: /block|blöck/i, ja: /ブロック|ByBlock/, 'zh-CN': /块|ByBlock/ },
    ban: { 'zh-CN': /图块/ },
  },
  선종류: {
    ko: /선종류/,
    except: /^선종류(생성|축척)(\(L\))?$|선종류생성\(L\)/, // PEDIT·MATCHPROP의 줄인 이름(Ltype gen·Ltscale·LTFaktor)
    has: { en: /linetype/i, de: /linientyp/i, ja: /線種/, 'zh-CN': /线型/ },
    ban: { en: /line types?\b/i, de: /Zeilentyp/, 'zh-CN': /线条类型|线类型/ },
  },
  선가중치: {
    ko: /선가중치/,
    has: { en: /lineweight/i, de: /linienstärke|Stärke der Bemaßungslinie/i, ja: /線の太さ/, 'zh-CN': /线宽/ },
    ban: { en: /line weight/i, de: /Liniengewicht/, ja: /線の重み|線種太さ/, 'zh-CN': /线条粗细/ },
  },
  '치수 스타일': { ko: /치수 스타일/, has: { en: /dimension style|dimstyle/i, de: /bemaßungsstil/i, ja: /寸法スタイル/, 'zh-CN': /标注样式/ } },
  '문자 스타일': { ko: /문자 스타일/, has: { en: /text style/i, de: /textstil/i, ja: /文字スタイル/, 'zh-CN': /文字样式/ } },
  문자: { ko: /문자(?!열)/, except: /문자열/, ban: { 'zh-CN': /文本/ } },
  // de는 AutoCAD 도움말도 Absatztext·MText·mehrzeiliger Text를 섞어 써서 정하지 않는다
  '여러 줄 문자': { ko: /여러 줄 문자/, has: { en: /multiline text|mtext/i, ja: /マルチテキスト/, 'zh-CN': /多行文字/ }, ban: { en: /Multiline \(M\)/ } },
  '다중 지시선': {
    ko: /다중 ?지시선/,
    has: { en: /multileader|mleader/i, de: /Multi-Führungslinie/, ja: /マルチ引出線/, 'zh-CN': /多重引线/ },
    ban: { de: /Multilead|Mehrfach/ },
  },
  해치: { ko: /해치/, has: { en: /hatch/i, de: /schraff/i, ja: /ハッチング/, 'zh-CN': /填充/ }, ban: { ja: /ハッチ(?!ング)/ } },
  뷰포트: { ko: /뷰포트/, has: { en: /viewport/i, de: /ansichtsfenster/i, ja: /ビューポート/, 'zh-CN': /视口/ }, ban: { de: /Viewport/ } },
  // 「배치」는 놓는다(placement)는 뜻으로도 쓰여 배치 탭·이름이 분명한 자리만
  '배치 탭': { ko: /배치 (탭|"|\{0\}|이름)/, has: { en: /layout/i, de: /layout/i, ja: /レイアウト/, 'zh-CN': /布局/ } },
  그립: { ko: /그립(?!니다)/, has: { en: /grip/i, de: /griff/i, ja: /グリップ/, 'zh-CN': /夹点/ } },
  특성: {
    ko: /특성/,
    has: { en: /propert/i, de: /eigenschaft/i, ja: /プロパティ/, 'zh-CN': /特性/ },
    ban: { en: /characteristic/i, de: /Merkmal/, ja: /特性/ },
  },
  '특성(속성이 함께 들지 않은 열쇠)': { ko: /^(?!.*속성).*특성/, ban: { en: /attribute/i, de: /attribut/i, ja: /属性/, 'zh-CN': /属性/ } },
  속성: { ko: /(?<!연)속성/, has: { en: /attribut/i, de: /attribut/i, ja: /属性/, 'zh-CN': /属性/ } },
  '속성(특성이 함께 들지 않은 열쇠)': { ko: /^(?!.*특성).*(?<!연)속성/, ban: { en: /propert/i, de: /eigenschaft/i, ja: /プロパティ/, 'zh-CN': /特性/ } },
  플롯: {
    ko: /플롯/,
    except: /플롯 장치/, // ja プロッタ(장치 이름)
    has: { en: /plot/i, de: /plot/i, ja: /印刷/, 'zh-CN': /打印/ },
    ban: { ja: /プロット/, 'zh-CN': /剧情|着色图/ },
  },
  투명도: { ko: /투명도/, has: { en: /transparen/i, de: /transparen/i, ja: /透過性/, 'zh-CN': /透明度/ }, ban: { ja: /透明度|透過度/ } },
  스플라인: { ko: /스플라인/, has: { en: /spline/i, de: /spline/i, ja: /スプライン/, 'zh-CN': /样条曲线/ }, ban: { 'zh-CN': /样条(?!曲线)/ } },
  모깎기: { ko: /모깎기/, has: { en: /fillet/i, de: /abrund|abgerundet/i, ja: /フィレット/, 'zh-CN': /圆角/ }, ban: { de: /[Vv]errund/ } },
  모따기: { ko: /모따기/, has: { en: /chamfer/i, de: /fase|gefast|abgeschrägt/i, ja: /面取り/, 'zh-CN': /倒角/ } },
  동결: { ko: /동결/, has: { en: /freez|froz|thaw/i, de: /frier|froren|tau/i, ja: /フリーズ/, 'zh-CN': /冻/ }, ban: { de: /VP-Freeze/, ja: /凍結|新規VP/ } },
  '구름형 리비전': {
    ko: /구름/, // 「구름형 리비전」·「구름형 수정 기호」·「구름」
    has: { en: /cloud/i, de: /wolke/i, ja: /雲マーク/, 'zh-CN': /修订云线/ },
    ban: { ja: /リビジョン/ },
  },
  언더레이: {
    ko: /언더레이/,
    has: { en: /underlay/i, de: /unterlage/i, ja: /アンダーレイ/, 'zh-CN': /参考底图/ },
    ban: { 'zh-CN': /底垫|底衬|(?<!参考)底图/ },
  },
  기준점: { ko: /기준점/, has: { en: /base ?point/i, de: /basispunkt/i, ja: /基点/, 'zh-CN': /基点/ }, ban: { ja: /基準点/ } },
  '축척 비율': {
    ko: /축척 비율/,
    has: { en: /scal(e|ing) factor/i, de: /skalier(ungs)?faktor/i, ja: /尺度係数/, 'zh-CN': /比例因子/ },
    ban: { en: /scale ratio/i, de: /verhältnis/, ja: /比率/, 'zh-CN': /比例尺|缩放/ },
  },
  축척: { ko: /축척/, ban: { ja: /スケール|縮尺/ } },
  머리글: { ko: /머리글/, has: { en: /header/i, de: /kopf|überschrift/i, ja: /ヘッダ/, 'zh-CN': /表头/ }, ban: { 'zh-CN': /页眉/ } },
  '구성선·광선': { ko: /구성선|광선/, ban: { ja: /構成線|光線/ } },
  명령행: { ko: /명령행/, has: { en: /command[- ]line/i, de: /befehlszeile/i, ja: /コマンド ?ライン/, 'zh-CN': /命令行/ }, ban: { de: /Kommandozeile/ } },
  재료: {
    ko: /재료/,
    except: /재료 조건|최소 재료|최대 재료|유연 재료|재료비/, // 견적의 재료비(818차)는 렌더 재질이 아니다 · 기하 공차 기호·DWG 클래스 이름(실체 상태·유연 재료)
    has: { en: /material/i, de: /material/i, ja: /マテリアル/, 'zh-CN': /材质/ },
    ban: { 'zh-CN': /材料/ },
  },
  팔레트: { ko: /팔레트/, has: { en: /palette/i, de: /palette/i, ja: /パレット/, 'zh-CN': /选项板/ }, ban: { 'zh-CN': /面板|调色板/ } },
  필터: { ko: /필터/, has: { en: /filter/i, de: /filter/i, ja: /フィルタ/, 'zh-CN': /过滤/ }, ban: { 'zh-CN': /筛选/ } },
  '모형 공간': { ko: /모형 공간/, has: { en: /model space/i, de: /modellbereich/i, ja: /モデル空間/, 'zh-CN': /模型空间/ }, ban: { de: /Modellraum/ } },
  // 742차가 남긴 다섯(743차 — 근거는 docs/CHANGELOG.md 743차 절). 중국어 「도면」·「{n}개」는 아래 it 둘
  '원형 배열': { ko: /원형 배열|원형\(PO?\)|^원형$|유형 = 원형/, has: { en: /polar/i, de: /polar/i, ja: /円形状/, 'zh-CN': /环形|极轴/ } },
  '직사각형 배열': { ko: /직사각형 배열|배열 유형 입력 \[직사각형/, has: { ja: /矩形状/ } },
  색상: {
    ko: /색상/,
    has: { en: /colou?r/i, de: /farb/i, ja: /色|カラーブック|トゥルーカラー/, 'zh-CN': /颜色|色/ },
    // カラー는 이름에만 남는다: 트루 컬러 · 색상표(COLORBOOK) · 색 테마 · 화면 색상표
    ban: { ja: /(?<!トゥルー)カラー(?!ブック|パレット|テーマ)/ },
  },
  간격띄우기: {
    ko: /간격띄우기/,
    except: /^(원점|치수선)에서 간격띄우기$/, // 치수 스타일 칸 이름은 독일어판이 Abstand — 아래 it(744차)
    has: { de: /versatz|versetz|Plotabstand/i },
    ban: { de: /offset/i },
  },
  '플롯 간격띄우기': { ko: /플롯 간격띄우기/, has: { de: /Plotabstand/ } },
  // 배열의 「연관」(744차 — Autodesk 일본어 도움말 ARRAYRECT 「自動調整(AS)」·「自動調整配列複写」). 치수·해치의 연관은 関連付け 그대로
  '연관 배열': { ko: /연관 배열|\[?연관\(AS\)|유형 = .*연관 = /, has: { en: /associat/i, de: /assoz|zugeordnet/i, ja: /自動調整/, 'zh-CN': /关联/ }, ban: { ja: /連想|関連付け配列|関連\(AS\)/ } },
  '도면 공간': { ko: /도면 공간/, has: { en: /paper space/i, de: /papierbereich/i, ja: /ペーパー空間/, 'zh-CN': /图纸空间/ }, ban: { de: /Papierraum/ } },
  '페이지 설정': { ko: /페이지 설정/, has: { en: /page[- ]setup/i, de: /seiteneinrichtung/i, ja: /ページ設定/, 'zh-CN': /页面设置/ } },
  '제목 블록': { ko: /제목 블록/, has: { en: /title block/i, de: /titelbl[oö]ck/i, ja: /タイトル ?ブロック|図面枠/, 'zh-CN': /标题栏|标题块/ }, ban: { de: /Schriftf/ } },
};

describe('핵심 CAD 낱말 표 — 원문 낱말마다 그 언어판 AutoCAD 낱말(742차)', () => {
  const dicts: Record<Lang, Record<string, string>> = { en: load('en'), de, ja: load('ja'), 'zh-CN': zh };
  const langs = Object.keys(dicts) as Lang[];
  const keys = Object.keys(zh);

  it('낱말이 든 열쇠의 번역이 표를 따른다', () => {
    const off: string[] = [];
    for (const [name, w] of Object.entries(WORDS)) {
      const hit = keys.filter((k) => w.ko.test(k) && !w.except?.test(k));
      expect(hit.length, name).toBeGreaterThan(1);
      for (const l of langs)
        for (const k of hit) {
          const v = dicts[l][k]!;
          if (w.has?.[l] && !w.has[l].test(v)) off.push(`${l} ${name} 없음: ${k} → ${v}`);
          if (w.ban?.[l]?.test(v)) off.push(`${l} ${name} 다른 말: ${k} → ${v}`);
        }
    }
    expect(off).toEqual([]);
  });

  it('독일어: 치수 스타일의 두 간격 칸은 AutoCAD 독일어판 칸 이름이다(744차)', () => {
    expect(de['원점에서 간격띄우기']).toBe('Abstand von Ursprung');
    expect(de['치수선에서 간격띄우기']).toBe('Abstand von Bem.-Linie');
  });

  it('중국어: 앱 화면의 「도면」은 图形이고 图纸는 용지·시트다(743차)', () => {
    // 소개·도구·위챗·명령 사전 쪽과 변환 도구(src/convert)는 검색에 쓰는 보통 말 图纸 그대로 둔다
    const flat = (s: string) => s.replace(/&(amp|lt|gt|quot);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"' })[e]!).replace(/\s+/g, ' ');
    const read = (dir: string, ext: RegExp): string =>
      (readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }) as string[]).filter((f) => ext.test(f)).map((f) => readFileSync(new URL(`../${dir}/${f}`, import.meta.url), 'utf8')).join('\n');
    const page = flat(
      ['index.html', 'wechat/index.html', 'autocad-commands/index.html', 'dwg-pdf-converter/index.html', 'dwg-version-converter/index.html', 'site/metadata.json', 'public/manifest.webmanifest', 'tools/commands-page.mjs']
        .map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'))
        .join('\n') + read('site/pages', /\.json$/) + read('site/commands', /\.json$/),
    );
    const app = flat(read('src/app', /\.ts$/) + read('src/edit', /\.ts$/));
    const convert = flat(read('src/convert', /\.ts$/));
    const pieces = (k: string) => k.split(/\{\d+\}/).filter((p) => p.length > 4);
    const elsewhere = (k: string) => (page.includes(k) && !app.includes(k)) || (pieces(k).some((p) => convert.includes(p)) && !pieces(k).every((p) => app.includes(p)));
    // 도면 높이(주석의 종이 높이 图纸高度)와 용지·시트를 함께 말하는 셋은 图纸가 맞다
    const paper = /도면 높이|^용지에서 도면의 방향|^고른 시트를 열린 도면|도면 \{0\}개의 시트/;
    const hit = keys.filter((k) => /도면(?!층| 공간)/.test(k) && !paper.test(k) && !elsewhere(k));
    expect(hit.length).toBeGreaterThan(200);
    expect(hit.filter((k) => /图纸(?!空间|尺寸)|工程图|绘图(?!区域)/.test(zh[k]!) || !/图形|图号|图框|绘图区域/.test(zh[k]!)).map((k) => `${k} → ${zh[k]}`)).toEqual([]);
    expect(['도면', '도면 번호', '도면 비교', '도면 복구 관리자', '도면 높이'].map((k) => zh[k])).toEqual(['图形', '图号', '图形比较', '图形修复管理器', '图纸高度']);
  });

  it('중국어: 「{n}개」의 수 뒤에는 세는 말(양사)이 붙는다(743차)', () => {
    const off: string[] = [];
    for (const k of keys) for (const m of k.matchAll(/(\{\d+\})개/g)) if (!new RegExp(`\\${m[1]!.replace('}', '\\}')} ?(个|条|张|处|件|行|列|段|项(?!目))`).test(zh[k]!)) off.push(`${k} → ${zh[k]}`);
    expect(off).toEqual([]);
  });

  it('SCALE 명령의 「축척」(크기 바꾸기)은 비율을 뜻하는 칸·옵션의 「축척」과 사전 열쇠가 다르다', () => {
    const [cmd, layers] = ['축척\u{2060}', '도면층\u{2060}'];
    expect(langs.map((l) => dicts[l][cmd])).toEqual(['Scale', 'Skalieren', '尺度変更', '缩放']);
    expect(langs.map((l) => dicts[l]['축척'])).toEqual(['Scale', 'Maßstab', '尺度', '比例']);
    for (const l of langs) expect(dicts[l]['축척 (SC)'], l).toBe(`${dicts[l][cmd]} (SC)`);
    const at = "'축척\\u{2060}'";
    expect(src('app/ui/shell.ts')).toContain(`{ cmd: 'SCALE', label: ${at},`);
    expect(src('app/ctxmenu.ts')).toContain(`cmdItem(app, ${at}, 'SCALE'`);
    expect(src('app/modify.ts')).toContain(`title: ${at},`);
    expect(src('app/modify.ts')).toContain(`{ key: 'SC', label: ${at} }`);
    // 영어 「도면층」 칸·열·옵션은 하나를 가리키는 Layer, 리본 패널 이름만 Layers
    expect([dicts.en['도면층'], dicts.en[layers]]).toEqual(['Layer', 'Layers']);
    expect(src('app/ui/shell.ts')).toContain("title: '도면층\\u{2060}',");
  });
});
