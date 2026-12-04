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

/** 도면 글 표시: 앱 글에 이어 붙일 때 이것으로 감싼다(화면 번역층이 옮기지 않는다). 번역층을 거치지 않는 글(복사·저장·비교)에는 쓰지 않는다 */
export const ft = (s: string): string => `⁨${s}⁩`;

/** ft()·rawMark() 표시를 뺀 글 */
export const unmark = (s: string): string => s.replace(/[\u2066\u2068\u2069]/g, '');

/**
 * 날 오류 글 표시(447차 — WCAG 3.1.2 부분 언어): 브라우저·엔진이 던진 영어 예외 글(「Failed to fetch」·「Maximum call stack size exceeded」)을
 * 앱 글에 이어 붙일 때 줄마다 U+2066·U+2069로 감싼다(한글이 없고 라틴 글자가 있을 때만 — 앱이 던진 한국어 오류 글은 그대로). 화면은 그 자리를
 * lang="en" 마디로 나누고(ui/dom.ts showText), 번역층은 도면 글처럼 옮기지 않는다(fileguard.ts). 글은 지우지 않는다(진단에 필요 — AutoCAD 명령행 꼴)
 */
export const rawMark = (s: string): string => (/[A-Za-z]/.test(s) && !/[가-힣]/.test(s) ? s.replace(/[^\n]+/g, (l) => `\u2066${l}\u2069`) : s);
/** rawMark 표시 자리(split — 홀수 자리가 날 글) */
export const RAW_MARK = /\u2066([^\u2066\u2069]*)\u2069/;
/** 예외 값의 글(날 글이면 rawMark로 감쌈) — 「…하지 못했습니다: {0}」 틀에 끼운다 */
export const errText = (e: unknown): string => rawMark(e instanceof Error ? e.message : String(e));
/** 예외 값만 찍는 줄: 날 글이면 이미 있는 원문 「오류: {0}」로 감싼다(날 글만 홀로 보이지 않게 — 새 원문 0), 한국어 앱 오류 글은 그대로 */
export const errLine = (e: unknown): string => {
  const t = errText(e);
  return t.includes('\u2066') ? `오류: ${t}` : t;
};

/** 사이트 이름(site/metadata.json siteName — 다섯 언어 사전에 열쇠가 있다) */
const SITE_NAME = 'OpenCAD DWG·DXF 캐드';
/**
 * 창 제목 「파일 이름 - 사이트 이름」(361차 — app.ts activate·save.ts·filecmds.ts SAVEALL). 꼬리가 사이트 이름이라 번역층(i18n.ts metadata()·제목 고리)이
 * 앞 파일 이름은 그대로 두고 꼬리만 화면 언어 사전 값으로 옮긴다. 전에는 꼬리 「OpenCAD DWG·DXF」가 사이트 이름과 달라 제목 통째가 틀에 걸려
 * 「도면층 정리.dwg」가 영어 화면에서 「Layer 정리.dwg」(틀 「도면층 {0}」)로 바뀌었다. 이름은 탭 글과 같은 저장 이름(saveName)을 넘긴다
 */
export const docTitle = (name: string): string => `${name} - ${SITE_NAME}`;
