/** 모형에서 찾은 도면(modelsheets.ts)을 다른 용지에 놓는 셈과 그 글(797차). 창과 워커와 PDF 변환이 함께 쓴다 */
import { PAPERS, paperOf } from '../../app/papers';
import type { ModelSheet } from './modelsheets';
import { scaleText } from './titletags';

/** 고를 수 있는 용지 */
export const SHEET_PAPERS: readonly string[] = PAPERS.flatMap((p) => (/^(?:A\d|ANSI|ARCH|TABLOID|LETTER)/.test(p.key) ? [p.key] : []));

/** 그 용지에 맞춰 줄이거나 키운 것. 용지끼리 맞추므로 여백도 함께 준다. 빈 글이면 찾은 그대로 */
export function onPaper(s: ModelSheet, key: string): ModelSheet {
  const p = key ? paperOf(key) : null;
  if (!p) return s;
  const [w, h] = s.w >= s.h ? [p.h, p.w] : [p.w, p.h];
  const k = Math.min(w / s.paper.w, h / s.paper.h);
  // A1과 A3의 비는 2.0024다: 축척은 반올림한 비로 적는다
  const nice = Math.abs(k * Math.round(1 / k) - 1) < 0.006 ? 1 / Math.round(1 / k) : Math.abs(k / Math.round(k) - 1) < 0.006 ? Math.round(k) : 0;
  return { ...s, paper: { key: p.key, w, h }, per: s.per / k, denom: nice ? s.denom / nice : Number((s.denom / k).toPrecision(3)) };
}

const size = (s: ModelSheet): string => s.paper.key || `${Math.round(s.paper.w)} × ${Math.round(s.paper.h)} mm`;
/** 「A1 · 1/100」. 다른 용지에 놓았으면 「A1 1/100 → A3 1/200」 */
export const paperText = (s: ModelSheet, to: ModelSheet = s): string => (to === s || size(s) === size(to) ? `${size(s)} · ${scaleText(s.denom)}` : `${size(s)} ${scaleText(s.denom)} → ${size(to)} ${scaleText(to.denom)}`);
/** 다른 용지에 놓아 작아지는지 */
export const shrunk = (s: ModelSheet, to: ModelSheet): boolean => to.per > s.per * 1.01;

/** 도면의 이름: 번호와 이름, 없으면 몇째 도면인지. word = 화면 언어로 옮기기 */
export const sheetTitle = (s: ModelSheet, i: number, fill: (text: string, v: string) => string): string => [s.number, s.name].filter(Boolean).join(' ') || fill('도면 {0}', String(i + 1));

/** 번호의 차례. 번호가 없는 것은 뒤로, 놓인 차례로. order = 숫자를 수로 견주는 것 */
export const byNumber = (list: readonly ModelSheet[], order: (a: string, b: string) => number): number[] => list.map((_, i) => i).sort((a, b) => +!list[a]!.number - +!list[b]!.number || order(list[a]!.number, list[b]!.number) || a - b);
