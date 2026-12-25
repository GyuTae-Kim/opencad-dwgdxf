/**
 * 도면·출력물에 그리는 앱 글(데이터 추출·개수 표, 플롯 스탬프)의 화면 언어(741차).
 * 도면 글꼴(단선 글꼴·Noto Sans KR 조각 — public/fonts/noto-sans-kr)에 없는 글자는 「?」로 그려진다(text/layout.ts pickGlyph).
 * 중국어 간체(图·层·圆 …)와 일본어 신자체(数 …)에 그런 글자가 있어, 옮긴 글을 다 그릴 수 없는 낱말만 영어 사전의 글로 바꾼다
 * (글꼴에 글자가 들어오면 저절로 화면 언어가 된다). 화면·파일에만 쓰는 글은 uiText 그대로다.
 */
import { translate } from '../../site/i18n-core.mjs';
import { strokeFace } from '../text/fonts';
import type { App } from './app';
import { loadLanguage } from './i18n';
import { uiText } from './i18n-text';

/** 표 하나에 적을 말. lay가 표를 한 번 지어 쓰는 낱말을 알린다. 몇 낱말만 영어로 바뀌면 한 표에 두 말이 섞인다: 하나라도 그릴 수 없으면 모두 영어로 적는다(786차) */
export async function sheetWord(app: App, lay: (word: (ko: string) => string) => unknown): Promise<(ko: string) => string> {
  const used = new Set<string>();
  lay((ko) => {
    used.add(ko);
    return ko;
  });
  const own = await drawnText(app, [...used]);
  return [...used].some((ko) => own(ko) !== uiText(ko)) ? (ko) => translate(ko, 'en') : own;
}

/** 이 낱말들(한국어 원문)을 그릴 글로 옮기는 함수. 모두 그릴 수 있으면(한국어·영어·독일어 화면) uiText 그대로 */
export async function drawnText(app: App, words: readonly string[]): Promise<(ko: string) => string> {
  const need = new Set<number>();
  for (const w of words) {
    const t = uiText(w);
    if (t !== w) for (const ch of t) if (!strokeFace.has(ch.codePointAt(0)!)) need.add(ch.codePointAt(0)!);
  }
  if (!need.size) return uiText;
  try {
    await app.fontLib.require(need);
    if ([...need].every((c) => app.fontLib.cjkFace.glyph(c))) return uiText;
    await loadLanguage('en');
  } catch {
    // 글꼴·영어 사전을 받지 못함(오프라인) — 화면 언어 그대로
    return uiText;
  }
  return (ko) => {
    const t = uiText(ko);
    return [...t].every((ch) => strokeFace.has(ch.codePointAt(0)!) || app.fontLib.cjkFace.glyph(ch.codePointAt(0)!)) ? t : translate(ko, 'en');
  };
}
