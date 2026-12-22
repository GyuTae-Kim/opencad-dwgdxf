/**
 * 앱이 짓는 글의 틀 채우기(741차): edit 층은 화면 번역층을 모르므로, 화면 언어로 낼 글을 짓는 함수는 이 꼴의 채움 함수를 받는다
 * (앱은 i18n-text.ts의 uiFill을 넘긴다 — 틀을 화면 언어로 옮긴 뒤 {0}·{1}… 자리에 값을 그대로 끼움). 넘기지 않으면 한국어 그대로.
 * 값(도면·파일·도면층 이름, 수)은 옮기지 않는다. 옮길 낱말(종류·예/아니오)은 부르는 쪽이 따로 fill로 옮겨 값으로 넣는다.
 */
export type Fill = (template: string, ...values: string[]) => string;
export const plainFill: Fill = (template, ...values) => template.replace(/\{(\d+)\}/g, (slot, i: string) => values[Number(i)] ?? slot);
