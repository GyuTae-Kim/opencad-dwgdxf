/**
 * 화면 번역층(i18n.ts)이 닿지 않는 앱 글을 화면 언어로: 캔버스 글, 앱이 지어 입력 칸에 넣는 기본 이름, 내려받기 이름, 클립보드 글(739차),
 * 내려받는 기록·보고 글과 번역층이 건너뛰는 pre·svg 칸(741차). 도면·출력에 그리는 글은 drawntext.ts(글꼴에 있는 글자만).
 * 도면 글·사용자가 친 값에는 쓰지 않는다.
 */
import { currentLanguage, translate } from '../../site/i18n-core.mjs';
import { type Fill, plainFill } from '../edit/util/fill';
export const uiText = (text: string): string => translate(text,currentLanguage(typeof location === 'undefined' ? '/' : location.href));
/** 틀(「스타일{0}」·「{0}-배치.pdf」)을 화면 언어로 옮긴 뒤 {0}·{1}… 자리에 값을 그대로 끼운다 — 값(도면·파일 이름·번호)은 옮기지 않는다(739차) */
export const uiFill: Fill = (template, ...values) => plainFill(uiText(template), ...values);
