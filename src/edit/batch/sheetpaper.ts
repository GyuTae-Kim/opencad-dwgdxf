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

/** 도면마다 고른 용지와 축척의 분모. 빈 글과 0은 찾은 그대로(798차) */
export interface SheetFit {
  paper: string;
  denom: number;
}
export const AS_FOUND: SheetFit = { paper: '', denom: 0 };

/**
 * 고른 용지와 축척에 놓은 것. 용지만 고르면 거기에 맞추고, 축척만 고르면 그 축척에서 처음 용지만 한 용지다. 둘 다 고르면 그대로 놓는다: 용지보다 크면 잘린다(cutOff)
 */
export function fitted(s: ModelSheet, { paper, denom }: SheetFit): ModelSheet {
  if (!denom) return onPaper(s, paper);
  const k = denom / s.denom;
  const p = paper ? paperOf(paper) : null;
  const [w, h] = p ? (s.w >= s.h ? [p.h, p.w] : [p.w, p.h]) : [s.paper.w / k, s.paper.h / k];
  // A1의 반은 420.5 × 297이다
  const own = p ?? PAPERS.find((x) => SHEET_PAPERS.includes(x.key) && Math.abs(Math.min(w!, h!) / x.w - 1) < 0.006 && Math.abs(Math.max(w!, h!) / x.h - 1) < 0.006);
  // 규격에 없는 크기면 테두리가 다 들게: 찾은 용지가 테두리보다 머리카락만큼 작을 수 있다(A1을 A3로 본 것)
  const at = own ? (w! >= h! ? { w: own.h, h: own.w } : { w: own.w, h: own.h }) : { w: Math.max(w!, s.w / (s.per * k)), h: Math.max(h!, s.h / (s.per * k)) };
  return { ...s, paper: { key: own?.key ?? '', ...at }, per: s.per * k, denom };
}
/** 테두리가 용지보다 커서 잘리는지 */
export const cutOff = (to: ModelSheet): boolean => to.w / to.per > to.paper.w + 1 || to.h / to.per > to.paper.h + 1;
/** 고를 축척의 분모들 */
export const SHEET_SCALES: readonly number[] = [1, 2, 5, 10, 20, 25, 30, 40, 50, 60, 75, 100, 120, 125, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 5000, 6000, 10000, 25000];

const size = (s: ModelSheet): string => s.paper.key || `${Math.round(s.paper.w)} × ${Math.round(s.paper.h)} mm`;
/** 「A1 · 1/100」. 다른 용지에 놓았으면 「A1 1/100 → A3 1/200」 */
export const paperText = (s: ModelSheet, to: ModelSheet = s): string => (to === s || (size(s) === size(to) && s.denom === to.denom) ? `${size(s)} · ${scaleText(s.denom)}` : `${size(s)} ${scaleText(s.denom)} → ${size(to)} ${scaleText(to.denom)}`);
/** 다른 용지에 놓아 작아지는지 */
export const shrunk = (s: ModelSheet, to: ModelSheet): boolean => to.per > s.per * 1.01;

/** 도면의 이름: 번호와 이름, 없으면 몇째 도면인지. word = 화면 언어로 옮기기 */
export const sheetTitle = (s: ModelSheet, i: number, fill: (text: string, v: string) => string): string => [s.number, s.name].filter(Boolean).join(' ') || fill('도면 {0}', String(i + 1));

/** 번호의 차례. 번호가 없는 것은 뒤로, 놓인 차례로. order = 숫자를 수로 견주는 것 */
export const byNumber = (list: readonly ModelSheet[], order: (a: string, b: string) => number): number[] => list.map((_, i) => i).sort((a, b) => +!list[a]!.number - +!list[b]!.number || order(list[a]!.number, list[b]!.number) || a - b);
