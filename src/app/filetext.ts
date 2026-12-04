/**
 * 도면에서 온 글(도면층·블록·선종류·문자 스타일·치수 스타일·배치 이름, 속성 태그·값, 문자 내용, 경로 등)을 화면 번역층이 바꾸지 않게 하는 표시(104차).
 *
 * 화면 번역층(i18n.ts)은 DOM의 글 마디·속성을 사전(열쇠 8천여 개)으로 바꾼다. 도면 글은 파일이 정한 임의 글이라
 * ① 사전 열쇠와 같으면 통째로 바뀌고(도면층 "치수" → "Dimension"), ② 다른 언어 번역 글과 같으면 한국어 열쇠로 되찾아 바뀌고
 * (문자 스타일 "Standard" → 일본어 화면 "標準"), ③ 틀이 맞지 않는 글은 " · "·" — "로 나눈 조각마다 바뀌었다.
 *
 * - 도면 글만 담은 요소는 translate="no"로 뺀다(번역층의 SKIP).
 * - 앱 글과 섞을 때는 도면 글을 ft()로 감싼다(U+2068·U+2069 — 보이지 않는 양방향 격리 글자). 번역층의 지킴(fileguard.ts)이 감싼 자리를
 *   사용 영역 글자로 바꿔 옮긴 뒤 되돌리고 표시를 지운다(사전 틀의 {0}이 그 글자를 그대로 잡는다 — SKP 52차와 같은 방법).
 * 이 모듈은 아무것도 가져오지 않는다(편집 코드·워커 쪽에서 써도 번역층이 딸려 오지 않게).
 */

/**
 * 가둠 글자 짝 맞춤(450차 — WCAG 1.3.2): 파일 글 안의 짝 없는 PDI(U+2069) 수만큼 앞에 FSI(U+2068), 닫지 않은 LRI·RLI·FSI(U+2066~U+2068) 수만큼 뒤에 PDI.
 * 짝이 맞는 글은 그대로 — 파일 글의 방향 글자는 지우거나 바꾸지 않고 짝만 맞춘다(짝 없는 PDI가 둘레 가둠을 먼저 닫거나 닫지 않은 가둠이 뒤 앱 글까지 가두지 않게)
 */
export const bidiEdges = (s: string): string => {
  if (!/[\u2066-\u2069]/.test(s)) return s;
  let open = 0;
  let lone = 0;
  for (const c of s) {
    if (c === '\u2069') {
      if (open) open--;
      else lone++;
    } else if (c >= '\u2066' && c <= '\u2068') open++;
  }
  return '\u2068'.repeat(lone) + s + '\u2069'.repeat(open);
};
/** 둘레 앱 글의 차례를 바꿀 수 있는 글자: 오른쪽에서 왼쪽으로 쓰는 글자(히브리·아랍·시리아·타나·NKo 등과 표시 꼴, 보조 평면 U+10800~U+10FFF·U+1E800~U+1EFFF)와 RLM·ALM·LRE~RLO·RLI */
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u200F\u061C\u202A-\u202E\u2067]|[\uD802\uD803\uD83A\uD83B][\uDC00-\uDFFF]/;
/** 가둘 파일 글인지(오른쪽 글자·방향을 바꾸는 제어 글자) */
export const hasRtl = (s: string): boolean => RTL.test(s);
/**
 * 앱 글과 섞는 파일 글을 가둔다(450차): 오른쪽 글자·방향 제어 글자를 품거나 가둠 글자 짝이 어긋나면 FSI…PDI(짝 맞춤)로, 왼쪽 글자뿐이면 그대로
 * (보이는 글·화면 낭독 글·복사 글이 바뀌지 않게). 속성·제목처럼 CSS로 가둘 수 없는 글에 — 파일 글만 담은 마디는 ui/dom.ts h()가 dir="auto"로
 */
export const isolateText = (s: string): string => (hasRtl(s) || bidiEdges(s) !== s ? `\u2068${bidiEdges(s)}\u2069` : s);

/**
 * 도면 글 표시: 앱 글에 이어 붙일 때 이것으로 감싼다(화면 번역층이 옮기지 않는다). 번역층을 거치지 않는 글(복사·저장·비교)에는 쓰지 않는다.
 * 450차: 안 글의 가둠 글자 짝을 맞춘다(bidiEdges — 번역 지킴이 바깥 짝을 찾고, 파일 글의 짝 없는 PDI가 표시를 먼저 닫지 않게)
 */
export const ft = (s: string): string => `\u2068${bidiEdges(s)}\u2069`;

/** ft()·rawMark() 표시를 뺀 글 */
export const unmark = (s: string): string => s.replace(/[\u2066\u2068\u2069]/g, '');

/**
 * 확장자·형식 판정에 쓰는 이름(451차 — 보이지 않는 글자 감사 ㉡): 소프트 하이픈·ALM·몽골 모음 구분·폭 없는 빈칸·ZWNJ·ZWJ·LRM·RLM·방향 제어(LRE~RLO·LRI~PDI)·
 * 단어 이음·보이지 않는 연산자·BOM을 빼고 끝 빈칸을 뗀다. 이름 끝에 U+200B·빈칸이 붙은 SHX 글꼴·펜 표·AutoLISP를 도면으로 엔진에 넘겨 열지 못했다(NC 329차 꼴).
 * 판정에만 쓴다 — 문서 이름·최근 문서·저장 이름·보이는 글은 원문 그대로
 */
export const kindName = (name: string): string => name.replace(/[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, '').replace(/\s+$/, '');

/**
 * 화면에서 고른 이름을 붙여 넣은 글의 가장자리 가둠 글자를 뗀다(451차 — SKP 343차 꼴): 450차가 오른쪽 글자·방향 글자 이름을 화면에 가둬(기록 줄·알림 — isolateText의
 * FSI…PDI, 파일 글만 담은 마디 — h() 짝 맞춤) 고른 이름을 붙여 넣은 도면층 찾기·명령행 이름이 이름 표와 맞지 않았다. 앞끝 FSI·뒤끝 PDI만 — 안쪽 방향 글자는 파일 글이라 그대로
 */
export const edgeUnmark = (s: string): string => s.replace(/^(\s*)\u2068+/, '$1').replace(/\u2069+(\s*)$/, '$1');

/**
 * 날 오류 글 표시(447차 — WCAG 3.1.2 부분 언어): 브라우저·엔진이 던진 영어 예외 글(「Failed to fetch」·「Maximum call stack size exceeded」)을
 * 앱 글에 이어 붙일 때 줄마다 U+2066·U+2069로 감싼다(한글이 없고 라틴 글자가 있을 때만 — 앱이 던진 한국어 오류 글은 그대로). 화면은 그 자리를
 * lang="en" 마디로 나누고(ui/dom.ts showText), 번역층은 도면 글처럼 옮기지 않는다(fileguard.ts). 글은 지우지 않는다(진단에 필요 — AutoCAD 명령행 꼴)
 */
export const rawMark = (s: string): string => (/[A-Za-z]/.test(s) && !/[가-힣]/.test(s) ? s.replace(/[^\n]+/g, (l) => `\u2066${l}\u2069`) : s);
/** rawMark 표시 자리(split — 홀수 자리가 날 글) */
export const RAW_MARK = /\u2066([^\u2066\u2069]*)\u2069/;
/**
 * 내부 꼴(467차 — 오류 글 감사 ②): 빈 글·「undefined」·「null」·「[object Object]」·이름만 남은 「TypeError」(「Error: undefined」 꼴 포함).
 * 값이 없는 예외(undefined·null·{}·글 없는 Error·DOMException)를 글로 바꾼 꼴이라 화면에 내지 않는다
 */
export const isInnerText = (s: string): boolean => /^(?:[A-Za-z]*(?:Error|Exception):?)?\s*(?:undefined|null|\[object [^\]]*\])?$/.test(s.trim());
/** 예외 값의 글: 글은 그대로, message 글을 가진 값(Error·워커 오류 사건 ErrorEvent·워커가 보낸 { message })은 그 글, 그 밖(undefined·null·{}·수)은 빈 글 */
const valueText = (v: unknown): string => (typeof v === 'string' ? v : typeof (v as { message?: unknown } | null)?.message === 'string' ? (v as { message: string }).message : '');
/**
 * 내부 꼴 자리 글(467차): 틀 「…: {0}」 자리를 비우지 않는 글자 없는 표시 — 화면 언어마다 같다(번역층은 틀이 잡은 값을 옮기지 않아 한국어 글을 넣으면
 * 다른 언어 화면에서 섞인다 — 새 원문 0)
 */
const NONE = '—';
/** 내부 꼴이면 「—」, 아니면 날 글 표시(rawMark) */
const shownText = (t: string): string => (isInnerText(t) ? NONE : rawMark(t));
/** 예외 값의 글(날 글이면 rawMark로 감쌈, 내부 꼴이면 「—」 — 467차) — 「…하지 못했습니다: {0}」 틀에 끼운다 */
export const errText = (e: unknown): string => shownText(valueText(e instanceof Error ? e.message : e));
/** 예외 값만 찍는 줄: 날 글이면 이미 있는 원문 「오류: {0}」로 감싼다(날 글만 홀로 보이지 않게 — 새 원문 0), 한국어 앱 오류 글은 그대로 */
export const errLine = (e: unknown): string => {
  const t = errText(e);
  // 내부 꼴 자리 글(467차)도 「—」만 홀로 보이지 않게 같은 원문으로
  if (t === NONE) return `오류: ${t}`;
  return t.includes('\u2066') ? `오류: ${t}` : t;
};

/** 사이트 이름(site/metadata.json siteName — 다섯 언어 사전에 열쇠가 있다) */
const SITE_NAME = 'OpenCAD DWG·DXF 캐드';
/**
 * 창 제목 「파일 이름 - 사이트 이름」(361차 — app.ts activate·save.ts·filecmds.ts SAVEALL). 꼬리가 사이트 이름이라 번역층(i18n.ts metadata()·제목 고리)이
 * 앞 파일 이름은 그대로 두고 꼬리만 화면 언어 사전 값으로 옮긴다. 전에는 꼬리 「OpenCAD DWG·DXF」가 사이트 이름과 달라 제목 통째가 틀에 걸려
 * 「도면층 정리.dwg」가 영어 화면에서 「Layer 정리.dwg」(틀 「도면층 {0}」)로 바뀌었다. 이름은 탭 글과 같은 저장 이름(saveName)을 넘긴다.
 * 450차: 이름은 isolateText로 가둔다(오른쪽 글자·덮어쓰기가 든 이름이 꼬리 「 - 사이트 이름」을 뒤집지 않게 — 왼쪽 글자뿐이면 그대로)
 */
export const docTitle = (name: string): string => `${isolateText(name)} - ${SITE_NAME}`;
