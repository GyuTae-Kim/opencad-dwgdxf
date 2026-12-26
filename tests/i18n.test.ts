import { metadataForLanguage } from '../site/i18n.mjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
const { JSDOM } = createRequire(import.meta.url)('jsdom');
import { installLocalization } from '../src/app/i18n';
import { catalogs, currentLanguage, languageUrl, languages, translate } from '../site/i18n.mjs';

// 사전의 글마다 expect를 부르면 그것이 시험 시간의 대부분이다: 어긋난 것만 말하고, 멈추지 않아 걸린 글이 한꺼번에 보인다
const must = (value: string, re: RegExp, why: string): void => void (re.test(value) || expect.soft(value, why).toMatch(re));
const never = (value: string, re: RegExp, why: string): void => void (!re.test(value) || expect.soft(value, why).not.toMatch(re));
const contains = (value: string, part: string, why: string): void => void (value.includes(part) || expect.soft(value, why).toContain(part));
const same = (a: unknown, b: unknown, why: string): void => void (Object.is(a, b) || expect.soft(a, why).toBe(b));
const differs = (a: unknown, b: unknown, why: string): void => void (!Object.is(a, b) || expect.soft(a, why).not.toBe(b));

let dispose: (() => void) | undefined;
afterEach(() => { dispose?.(); vi.unstubAllGlobals(); });
describe('language URLs and UI presentation', () => {
  it('keeps launch parameters and fragments, with explicit language URLs', () => {
    expect(currentLanguage('https://example.test/opencad-skp/ja/?sample#view')).toBe('ja');
    expect(currentLanguage('https://example.test/opencad-skp/?lang=de')).toBe('de');
    const url = new URL(languageUrl('https://gyutae-kim.github.io/opencad-skp/?sample&open=a.skp#view','en'));
    expect(url.pathname).toBe('/opencad-skp/en/'); expect(url.searchParams.has('sample')).toBe(true);
    expect(url.searchParams.get('open')).toBe('a.skp'); expect(url.hash).toBe('#view');
  });
  it('ships matching catalogs and preserves numbered parameters', () => {
    const keys = Object.keys(catalogs['en']).sort();
    for (const {code} of languages.filter(item => item.code !== 'ko')) {
      expect(Object.keys(catalogs[code]).sort()).toEqual(keys);
      for (const key of keys) expect((catalogs[code][key].match(/\{\d+\}/g) ?? []).sort()).toEqual((key.match(/\{\d+\}/g) ?? []).sort());
    }
    expect(translate('열기 ▾','en')).toBe('Open ▾');
    const template = Object.keys(catalogs.en).find(key => key.includes('{0}') && /[가-힣]/.test(key))!;
    const example = template.replace(/\{\d+\}/g, 'FILE_A.skp');
    expect(translate(example,'en')).toContain('FILE_A.skp');
    expect(translate(example,'en')).not.toBe(example);
    expect(translate(template.replace(/\{\d+\}/g,'열기'),'en')).toContain('열기');
  });
  it('사전에는 화면 글만 든다 — 셰이더·코드·스타일 원문이 열쇠로 들어오지 않는다(743차 — 3D 셰이더 셋이 언어마다 6.5 KB)', () => {
    const code = /#version|gl_Position|\bvoid main\b|\bprecision (low|medium|high)p\b|\buniform \w+ \w+;|=>\s*\{|\bfunction ?\(|\{[a-z-]+:[^}]*;[^}]*\}/;
    for (const { code: l } of languages.filter((item) => item.code !== 'ko')) {
      expect(Object.keys(catalogs[l]).filter((k) => code.test(k)), l).toEqual([]);
      expect(Object.values<string>(catalogs[l]).filter((v) => code.test(v)), l).toEqual([]);
    }
  });
  it('keeps CAD homonyms, command words and option letters in every catalog (101st review)', () => {
    const codes = ['en', 'ja', 'zh-CN', 'de'];
    const depth = (text: string) => [...text].reduce((n, ch) => n + Number('(（'.includes(ch)) - Number(')）'.includes(ch)), 0);
    // [한국어 열쇠에 든 말, 언어(*는 넷 다), 없어야 할 말, 이 열쇠는 빼기] — 101차에 찾은 한국어 동음이의 오역(AutoCAD 해당 언어 도움말의 낱말로 고침)
    // 배치(layout)→일괄(batch)·배포, 고름·고른(selected)→고름(膿)·짝수, 원점→Herkunft·起源, 배열(array)→数组, 축척→刻度(눈금), 치수→Dimension·维度(차원),
    // 플롯→Diagramm·地块(필지), 지시선→Führer(지도자)·引导线, 외 {0}개→바깥, 문자(text)→글자(character), 도면층 상태→Bundesstaat(연방 주),
    // 스냅→快照(스냅샷), 블록→区块·Blockieren(막다)·Schreibblock(메모장), 엔티티→Unternehmen, 여는 중→Eröffnung, 델타→航空(항공사)
    const rules: [string, string, RegExp, RegExp?][] = [
      ['배치', '*', /\bbatch|Stapel|Charge\b|Chargen|批次|批量|批处理|バッチ|[Dd]eployment|Bereitstellung/i, /일괄/],
      ['고름', '*', /Pus|Eiter|膿|脓|更正/],
      ['고른', '*', /偶数|\beven\b|gerade/],
      ['원점', '*', /Herkunft|起源/],
      ['배열', 'zh-CN', /数组/],
      ['축척', 'zh-CN', /刻度/],
      ['치수', 'de', /\bDimension(en)?\b|Dimensions/, /DIM[A-Z]/],
      ['치수', 'zh-CN', /维度/],
      ['플롯', 'de', /Diagramm/],
      ['플롯', 'zh-CN', /地块/],
      ['지시선', 'de', /Führers?\b/],
      ['지시선', 'zh-CN', /引导线/],
      ['외 {', '*', /Außerhalb|外部|Outside/],
      ['문자 스타일', '*', /character|Zeichenstil|字符/i],
      ['문자 높이', '*', /character|Zeichenhöhe|字符/i],
      ['여러 줄 문자', '*', /multiline character|mehrzeilige[nrs]? Zeichen|多行字符/i],
      ['문자 객체', '*', /character|Zeichenobjekt|字符/i],
      ['상태', 'de', /Bundesstaat/],
      ['스냅', 'zh-CN', /快照/, /스냅샷/],
      ['블록', 'zh-CN', /区块/],
      ['블록', 'de', /Blockier|Schreibblock/],
      ['엔티티', 'de', /Unternehmen/],
      ['여는 중', 'de', /Eröffnung/],
      ['델타', '*', /航空/],
    ];
    for (const [term, lang, ban, except] of rules)
      for (const code of lang === '*' ? codes : [lang])
        for (const [key, value] of Object.entries(catalogs[code])) {
          if (!key.includes(term) || except?.test(key)) continue;
          never(value, ban, `${code}: ${key}`);
        }
    // 배치 탭·배치 이름·배치(L)처럼 레이아웃을 말하는 열쇠는 Layout·レイアウト·布局으로(반복·수직·문자 배치처럼 놓기를 말하는 곳은 빼고)
    const layoutKey = /^<?배치|배치 (탭|블록|이름|옵션)|모형·배치|[의에] 배치가|배치 "/;
    const placeKey = /반복 배치|수직 배치|수평 배치|배치할|번호 배치|문자 배치|지시선 배치|항목 배치|옆에 배치|배치 지정|배치 가능/;
    for (const code of codes)
      for (const [key, value] of Object.entries(catalogs[code])) {
        if (layoutKey.test(key) && !placeKey.test(key)) must(value, /[Ll]ayout|レイアウト|布局/, `${code}: ${key}`);
        // 보이지 않는 글자·한국어가 남은 글·괄호 짝이 깨진 글(de "Versatz (O))", zh "间距（用户）定义）")
        never(value, /[​-‍﻿]|[가-힣]/, `${code}: ${key}`);
        if (depth(key) === 0) same(depth(value), 0, `${code}: ${key}`);
        // 입력하는 고를 글자: 번역의 (X)·(LA)는 원문에 있는 글자(de Ja (J)·Breite (B), zh 半径(L)·(瓦)처럼 바뀌면 입력이 맞지 않는다). 독일어 BKS는 UCS
        for (const m of value.matchAll(/[(（]([A-Z][A-Z0-9]{0,3}|\.)[)）]/g))
          if (!(code === 'de' && m[1] === 'BKS')) contains(key, m[1], `${code}: ${value}`);
        // 괄호 속 명령·변수 이름(PUBLISH·OVERKILL·DIMCEN 등)과 입력하는 ByLayer·BYLAYER는 옮기지 않는다(README: 명령 식별자는 번역하지 않습니다)
        for (const m of key.matchAll(/\(([A-Z][A-Z0-9]{2,})\)/g)) contains(value, m[1], `${code}: ${key}`);
        if (/bylayer|byblock/i.test(key) && !(code === 'de' && /VonLayer|VonBlock/.test(value) && !/입력/.test(key)))
          must(value, /bylayer|byblock/i, `${code}: ${key}`);
        // 1인칭으로 옮긴 알림(I didn't use…, Ich habe…, 我…)과 밀린 줄(다음 줄 머리 "The value"·"Der Wert"가 끝에 붙은 것)
        if (!key.startsWith('<p>')) never(value, /\bI (read|did|didn't|can't|work|selected)\b|\bIch (habe|brauche|arbeite|kann|konnte)\b|District|Bezirk|VONAYER|ETERANSMIT/, `${code}: ${key}`);
        if (code === 'zh-CN' && !key.startsWith('<p>') && !key.includes('나요?')) never(value, /我(?!们)/, `${code}: ${key}`);
        never(value, /\b(The value|The|Der Wert|Der|Die|Das)$/, `${code}: ${key}`);
        // 셈 단위 "개"를 동물 "개"로 옮긴 것(105차: "객체 16개" → "object 16 dog"·"Hund"·"狗")
        never(value, /\bdogs?\b|\bHund(e)?\b|狗|犬/, `${code}: ${key}`);
        // 머리가 앞 줄로 밀려 문장 부호나 {0}만 남은 번역(".", "?", "{0}", "ein.")
        if (/[가-힣]{2}/.test(key.replace(/\{\d+\}/g, ''))) {
          differs(value.replace(/\{\d+\}|[\s.,:;!?·…()（）。，：？]/g, ''), '', `${code}: ${key}`);
          never(value, /^[a-zäöü]+[.?]$/, `${code}: ${key}`);
        }
        if (code === 'en' && /^[가-힣]/.test(key) && !/^(또는|를|을|의|에|와|과|로)/.test(key) && /[.:?]$/.test(key)) never(value, /^[a-z]/, `${code}: ${key}`);
      }
    expect(codes.map((code) => translate('구', code))).toEqual(['Sphere', '球', '球体', 'Kugel']);
    expect(codes.map((code) => translate('(원점)', code))).toEqual(['(origin)', '(原点)', '（原点）', '(Ursprung)']);
    expect(codes.map((code) => translate('배치', code))).toEqual(['Layout', 'レイアウト', '布局', 'Layout']);
    expect(codes.map((code) => translate('반복 배치', code))).toEqual(['Repeat placement', '繰り返し配置', '重复放置', 'Platzierung wiederholen']);
    expect(codes.map((code) => translate('비교 닫기(COMPARECLOSE)', code))).toEqual(['Close comparison (COMPARECLOSE)', '比較を終了 (COMPARECLOSE)', '关闭比较 (COMPARECLOSE)', 'Vergleich schließen (COMPARECLOSE)']);
    // 이웃 줄로 밀렸던 문장: 앞 줄 꼬리와 뒤 줄 머리가 제자리로
    expect(translate('값은 0보다 커야 합니다.', 'en')).toBe('The value must be greater than 0.');
    expect(translate('객체를 선택하십시오.', 'de')).toBe('Wählen Sie Objekte aus.');
    expect(translate('{0} 지정 또는 [양쪽(B)]:', 'zh-CN')).toBe('指定 {0} 或 [两者(B)]：');
  });
  it('keeps negation, conditions and option letters in every catalog (102nd review)', () => {
    const codes = ['en', 'ja', 'zh-CN', 'de'] as const;
    // 원문의 분명한 부정(않·없·못·아니·안 함·말고·금지·불가·모르 — "잘못"은 빼고)이 있으면 번역에도 부정 낱말이 있어야 한다
    const koNeg = /않|없|(?<!잘)못(?!하게)|아니|안 (함|됨|돼|씀|보이|그리|쓰|하|맞|켜)|말고|금지|불가|모르|모름/;
    const tNeg: Record<(typeof codes)[number], RegExp> = {
      en: /\b(not|no|non|none|nothing|never|neither|nor|cannot|without|fail(s|ed|ure)?|missing|lacks?|absent|empty|zero|only|except|excluded?|instead|rather than|off|disabled?|disabling|disallow\w*|too|prevents?|avoid|lost|removed|hidden|invisible|incorrect|invalid|inaccessible|impossible|mismatch\w*|misplaced|malformed|regardless|outside|beyond|exceeds?|free|skip\w*|ignored?|omitted|fixed)\b|n't|\bnon-|\bun(?!der|til|ion|ique|iform|iversal|its?\b|do)[a-z]{3,}/i,
      de: /\b(nicht|kein\w*|ohne|nie|niemals|nichts|weder|noch|nur|fehl\w*|leer\w*|aus|statt|anstatt|außer\w*|nein|zu|verloren|kostenlos|verhindert|vermeiden|falsch\w*|maximal|feste?|deaktiv\w*|entsperrt|ausgeblendet|ausgelassen|übersprungen|ignoriert|Null)\b|\bun(?!ter|d\b|s\b|ser)[a-zäöüß]{3,}/i,
      ja: /ない|なく|なかっ|なし|無し|ず|ません|未|不|無|非|欠|空|除外|以外|対象外|代わり|のみ|だけ|いいえ|失敗|禁止|オフ|失われ|隠|しか|にくい|固定/,
      'zh-CN': /不|没|无|未|非|勿|别|缺|空|跳过|忽略|排除|仅|只|除|否|而是|失败|禁止|关闭|丢失|隐藏|免费|避免|过|错误|固定/,
    };
    // 원문에 부정·제외·부족·조건 말이 전혀 없는데 번역에 분명한 부정이 끼어든 것(de "als nicht entladen markiert" ← "언로드됨으로 표시")
    const koAny = /않|없|못|아니|아닌|아님|아닐|아닙|안 |말고|금지|불가|모르|모름|빠|빼|뺐|건너|무시|실패|비어|빈|제외|대신|만|뿐|잘못|숨|끄|끈|꺼|해제|풀|잠기지|부족|모자라|여부|이하|미만|넘|무관|다르|다른|다름|불일치|비[가-힣]|해석하지|멈|끊|덜|오류|틀|그대로|이내|최대|까지|해야|여야|어야|필요/;
    const tStrong: Record<(typeof codes)[number], RegExp> = {
      en: /\b(not|cannot|can't|don't|doesn't|didn't|isn't|aren't|wasn't|won't|never|without|no longer)\b/i,
      de: /\b(nicht|nie|niemals|ohne)\b/i,
      ja: /しない|されない|できない|ではない|ていない|しません|されません|できません|ありません/,
      'zh-CN': /不能|不会|不要|无法|没有|并非|不是/,
    };
    for (const code of codes)
      for (const [key, value] of Object.entries(catalogs[code])) {
        if (key.startsWith('<p>')) continue;
        if (koNeg.test(key)) must(value, tNeg[code], `${code}: ${key}`);
        if (!koAny.test(key)) never(value, tStrong[code], `${code}: ${key}`);
        // "~이 아닙니다"(is not)를 "~일 수 없다"(cannot)로 바꾸지 않는다(zh "坐标或值不能是数字" ← "좌표나 값이 수가 아닙니다")
        if (code === 'zh-CN' && /[이가] 아닙니다/.test(key) && !/수 없|못/.test(key)) never(value, /不能/, `${code}: ${key}`);
        // 원문의 고를 글자 (X)·(LA)는 번역에도 보인다(en "[Exit/Undo]"처럼 빠지면 무엇을 입력할지 모른다)
        for (const m of key.matchAll(/\(([A-Z][A-Z0-9]{0,3})\)/g)) must(value, new RegExp(`[(（]${m[1]}[)）]|\\b${m[1]}\\b`), `${code}: ${key}`);
        // 낱말이 빠지고 고를 글자만 남은 번역(de·zh "가리기 유형(M)" → "(M)")
        if (/[가-힣]{2}/.test(key.replace(/\([^)]*\)/g, ''))) never(value, /^\s*[(（][A-Z0-9]{1,4}[)）]\s*:?\s*$/, `${code}: ${key}`);
        // 저장 경고의 "쓰지 않았습니다·쓰지 못해"는 파일에 쓰다(write)이지 쓰다(use)가 아니다
        if (/를 쓰지 않았습니다|쓰지 못해 뺐|를 쓰지 못했습니다|쓰지 않는 객체를 가리키는|소유 객체를 쓰지 않는/.test(key))
          never(value, /\b(use|used|using)\b|verwend|使用|使わ|使え/, `${code}: ${key}`);
        // "표시하지만 플롯 안 함"(display but do not plot)은 플롯하지 않는다는 뜻 그대로(ja "プロットには含める"·de "nicht zeichnen"처럼 뒤집거나 바꾸지 않는다)
        if (/플롯 안 함/.test(key)) must(value, /not plot|nicht plotten|nicht geplottet|印刷しない|不打印/i, `${code}: ${key}`);
        // "현재 제외"(현재 것을 뺀 나머지)는 "지금 제외됨"·"전류"가 아니다
        if (/현재 제외/.test(key)) never(value, /currently|Strom|Aktuell ausgeschlossen|現在、|当前已/i, `${code}: ${key}`);
        // 도면층은 AutoCAD 각 언어판 낱말로: Layer(독일어판도 Layer — Ebene·Schicht 아님) · 画層(レイヤー 아님) · 图层
        if (key.includes('도면층'))
          must(value, { en: /layer/i, de: /layer/i, ja: /画層/, 'zh-CN': /图层|ByLayer/ }[code], `${code}: ${key}`);
        if (key.includes('도면층')) never(value, /Ebene|Schicht|レイヤ/, `${code}: ${key}`);
        // 1인칭 알림(101차 규칙보다 넓게): "I inserted…", "so I used…", "habe ich…"
        if (!key.startsWith('<p>') && !key.includes('나요?')) {
          if (code === 'en') never(value, /\bI (ran|used|inserted|placed|added|need|needed|downloaded|encountered|created|wrote|removed|turned|have|will|am|couldn['’]t)\b/, `${code}: ${key}`);
          if (code === 'de') never(value, /\b(ich|mich|mir|mein\w*)\b/i, `${code}: ${key}`);
        }
        // 문자(TEXT 객체)를 글자(character·Zeichen·字符)로 옮기지 않는다 — 특수 문자·문자 수·이름에 쓸 수 없는 문자처럼 글자 뜻인 곳은 빼고
        if (/^(문자 (각도|값|위치|옵션|찾기|축척|회전|선택:|설정|편집|분해|비교|재지정|자리맞추기|방향)|단일 행 문자|새 문자(?!열)|셀 문자|문자의 (시작점|중간|맨|첫 번째|회전)|문자 \{0\}개)/.test(key))
          never(value, /character|Zeichen|字符/i, `${code}: ${key}`);
        // 중국어 치수는 AutoCAD 중국어판처럼 标注(치수 객체·스타일·변수)·尺寸线(치수선)·尺寸界线(치수보조선)로 — 尺寸 단독·尺寸样式 섞임 금지
        if (code === 'zh-CN' && key.includes('치수') && !/치수\(D\)|한계 치수/.test(key)) never(value, /尺寸(?!线|界线)/, `${code}: ${key}`);
        if (code === 'zh-CN' && key.includes('치수보조선')) must(value, /尺寸界线/, `${code}: ${key}`);
        // 끌 도면층 = 끌(끄다) 도면층, 끌다(drag)가 아니다
        if (/^끌 도면층/.test(key)) never(value, /drag|zieh|ドラッグ|拖/i, `${code}: ${key}`);
      }
    expect(codes.map((code) => translate('표시하지만 플롯 안 함(D)', code))).toEqual(['Display but do not plot (D)', '表示するが印刷しない(D)', '显示但不打印(D)', 'Anzeigen, aber nicht plotten (D)']);
    expect(codes.map((code) => translate('현재 제외', code))).toEqual(['Except current', '現在以外', '排除当前', 'Außer aktuellem']);
    expect(translate('좌표나 값이 수가 아닙니다.', 'zh-CN')).toBe('坐标或值不是数字。');
    expect(translate('직사각형이 너무 작아 모깎기하지 않았습니다.', 'de')).toBe('Das Rechteck ist zu klein zum Abrunden.');
    // 이웃 줄의 머리를 삼키거나(Character alignment Find the character) 꼬리를 잃은(Grid) 번역
    expect(['문자 정렬', '격자 X 간격', '바꾸기…'].map((key) => translate(key, 'en'))).toEqual(['Text alignment', 'Grid X spacing', 'Replace…']);
    expect(['현재 도면층', '도면층 끄기', '새 도면층'].map((key) => translate(key, 'de'))).toEqual(['Aktueller Layer', 'Layer ausschalten', 'Neuer Layer']);
    // 여러 앱이 같이 쓰는 방문 통계 동의 상자: 허용(쿠키 허락)은 공차(容差)가 아니고, 수집 안 함(하지 않겠다)은 未收集(아직 안 모음)이 아니다
    expect(codes.map((code) => translate('허용', code))).toEqual(['Allow', '許可', '允许', 'Zulassen']);
    expect(codes.map((code) => translate('수집 안 함', code))).toEqual(['Do not collect', '収集しない', '不收集', 'Nicht erfassen']);
  });
  it('updates dynamic UI and switches languages without changing document data or listeners', async () => {
    const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"><button>열기</button><span class="docname">열기</span></header><canvas></canvas><div class="anno-layer">열기</div><input value="열기" placeholder="열기"><div contenteditable="true">열기</div><div translate="no">열기</div><p id="status">열기</p></div></body></html>', {url:'https://gyutae-kim.github.io/opencad-skp/en/?sample#view'});
    for (const name of ['window','document','Node','Element','HTMLAnchorElement','MutationObserver','location','history','localStorage','CustomEvent']) vi.stubGlobal(name,(dom.window as unknown as Record<string,unknown>)[name]);
    const root = document.getElementById('app')!;
    const existing=document.createElement('p');existing.id='pretranslated';existing.textContent=translate('열기','en');root.append(existing);
    const canvas = root.querySelector('canvas');
    const button = root.querySelector('button')!; const clicked = vi.fn(); button.addEventListener('click',clicked);
    dispose=await installLocalization(root);
    expect(button.textContent).toBe(translate('열기','en'));
    expect(root.querySelector('.docname')!.textContent).toBe('열기'); expect(root.querySelector('input')!.value).toBe('열기');
    expect(root.querySelector('input')!.placeholder).toBe(translate('열기','en'));
    expect(root.querySelector('[contenteditable]')!.textContent).toBe('열기');
    expect(root.querySelector('.anno-layer')!.textContent).toBe('열기');
    const status = document.getElementById('status')!; status.textContent='닫기';
    await new Promise(resolve=>setTimeout(resolve,0)); expect(status.textContent).toBe(translate('닫기','en'));
    const dialog=document.createElement('div');dialog.textContent='닫기';document.body.append(dialog);
    await new Promise(resolve=>setTimeout(resolve,0));expect(dialog.textContent).toBe(translate('닫기','en'));
    const prompt=document.createElement('span');prompt.textContent='객체 선택 또는 [';document.body.append(prompt);
    await new Promise(resolve=>setTimeout(resolve,0));expect(prompt.textContent).toBe(translate('객체 선택 또는 [','en'));
    expect(prompt.textContent).not.toMatch(/[가-힣]/);
    const label=document.createElement('p');label.setAttribute('data-i18n-ui-copy','');label.textContent='도면 비교: 현재 도면에서만 있는 객체의 색상';document.body.append(label);
    await new Promise(resolve=>setTimeout(resolve,0));expect(label.textContent).not.toMatch(/[가-힣]/);
    const trigger=root.querySelector<HTMLButtonElement>('.language-trigger')!;
    trigger.click();expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const menu=document.querySelector<HTMLElement>('.language-list')!;
    expect(menu.hidden).toBe(false);expect(menu.querySelectorAll('[role=menuitemradio]')).toHaveLength(5);
    (menu.querySelector('[data-language=de]') as HTMLButtonElement).click();
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(document.getElementById('pretranslated')!.textContent).toBe(translate('열기','de'));
    expect(document.documentElement.lang).toBe('de');expect(button.textContent).toBe(translate('열기','de'));
    expect(dialog.textContent).toBe(translate('닫기','de'));
    expect(location.search).toBe('?sample');expect(location.hash).toBe('#view');
    expect(menu.hidden).toBe(true);
    expect(menu.querySelector('[data-language=de]')!.getAttribute('aria-checked')).toBe('true');
    trigger.click();
    document.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    expect(menu.hidden).toBe(true);expect(document.activeElement).toBe(trigger);
    trigger.click();(menu.querySelector('[data-language=ko]') as HTMLButtonElement).click();
    await new Promise(resolve=>setTimeout(resolve,0));expect(button.textContent).toBe('열기');
    expect(root.querySelector('canvas')).toBe(canvas);button.click();expect(clicked).toHaveBeenCalledOnce();
    expect(root.querySelector('[translate="no"]:not(.language-control):not(.language-list)')!.textContent).toBe('열기');
    dispose();dispose=undefined;dom.window.close();
  });
  it('switches actual sharing image URLs and native control names while preserving source data', async () => {
    const korean = metadataForLanguage('ko');
    const dom = new JSDOM(`<!doctype html><html><head><title>OpenCAD</title><meta property="og:image"><meta property="og:image:secure_url"><meta name="twitter:image"><script type="application/ld+json">{"@graph":[{"@type":"WebApplication"}]}</script></head><body><div id="app"><header class="titlebar"><button>열기</button></header><span class="docname">열기.skp</span></div></body></html>`, {url:languageUrl(korean.url,'en')+'?sample#view'});
    for (const name of ['window','document','Node','Element','HTMLAnchorElement','MutationObserver','location','history','localStorage','CustomEvent']) vi.stubGlobal(name,(dom.window as unknown as Record<string,unknown>)[name]);
    const root = document.getElementById('app')!;
    dispose=await installLocalization(root);
    const labels = {en:'Choose language', de:'Sprache wählen', ko:'언어 선택'};
    for (const code of ['en','de','ko'] as const) {
      if (code!=='en') {
        (document.querySelector(`.language-list [data-language="${code}"]`) as HTMLButtonElement).click();
        for (let i=0;i<4;i++) await new Promise(resolve=>setTimeout(resolve,0));
      }
      const image = code==='ko' ? korean.image.url : `https://gyutae-kim.github.io/assets/i18n/${code}/og/opencad.jpg`;
      for (const selector of ['meta[property="og:image"]','meta[property="og:image:secure_url"]','meta[name="twitter:image"]']) expect(document.querySelector(selector)!.getAttribute('content')).toBe(image);
      expect(JSON.parse(document.querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'][0].image).toBe(image);
      expect(root.querySelector('.language-trigger')!.getAttribute('aria-label')).toBe(labels[code]);
      expect(root.querySelector('.docname')!.textContent).toBe('열기.skp');

    }
    dispose();dispose=undefined;dom.window.close();
  });

});
