/**
 * 휴대폰 보기 모드(app.viewOnly): 휴대폰에서는 그리기·고치기보다 도면을 보고 치수를 확인하는 일이 많으므로,
 * 편집 리본·명령행·제도 상태 막대를 숨기고 다음을 둔다.
 * - 보기 단추 줄: 전체 보기, 거리·반지름·각도·면적 재기, 도면층, 치수 목록(편집 화면과 오가는 단추는 제목 막대)
 * - 측정 띠(도면 아래): 명령의 프롬프트와 키워드·<기본값> 단추(Enter·Esc 대신), 끝나면 결과와 "다시 재기".
 *   측정 결과는 명령이 넘긴 값(measure-result.ts)으로 큰 값 한 줄과 작은 보조 줄로 보이고, 누르면 명령행 원문을 펼친다
 * - 정보 카드: 누른 객체 하나의 길이·반지름·지름·면적·치수 값 같은 치수 정보
 * 손가락 기기에서 좁거나 낮은 화면(겹침 리본 배치)이면 처음부터 켜고, 사용자가 고른 모드는 이 브라우저에 기억한다.
 */
import type { App } from '../app';
import type { DocState } from '../docstate';
import type { Entity } from '../../core/model';
import type { SnapKind } from '../view';
import { entityProperties, typeName } from '../inquiry';
import type { MeasureResult } from '../measure-result';
import { balanceMarks } from '../commandline';
import { ft, kindName, unmark } from '../filetext';
import { mergeChanged, prefGet, prefSet } from '../prefstore';
import { h, showMenu, showText, toast } from './dom';
import { icon } from './icons';
import { ribbonOverlay } from './layout';
import { copyViewLink } from '../viewlink-app';
import { openLinkItems } from '../openurl';

export type MobileMode = 'view' | 'edit';

const MODE_KEY = 'opencad-dwgdxf.mobile-mode';

export function readMobileMode(): MobileMode | null {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'view' || v === 'edit' ? v : null;
  } catch {
    return null;
  }
}

export function storeMobileMode(m: MobileMode): void {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* 저장소를 못 쓰는 브라우저 */
  }
}

/** 보기 모드 측정 띠의 객체 스냅 칩(재는 동안 켜고 끈다) */
export const VIEW_SNAPS: { kind: SnapKind; label: string }[] = [
  { kind: 'end', label: '끝점' },
  { kind: 'mid', label: '중간점' },
  { kind: 'cen', label: '중심' },
  { kind: 'int', label: '교차점' },
  // 데스크톱 이름 '수직'은 다른 곳에서 '세로'로도 번역되므로 칩은 따로 쓴다(수선의 발)
  { kind: 'per', label: '수직 발' },
  { kind: 'nea', label: '근처점' },
];
const SNAP_KEY = 'opencad-dwgdxf.mobile-snaps';

/**
 * 보기 모드에서 고른 객체 스냅(이 브라우저에 기억). 고른 적이 없으면 null.
 * 보기 모드에 들 때마다 읽으므로 저장소를 못 쓰거나 가득 차면 이 창만 기억한다(공용 보관 값 — 369차, 전에는 칩으로 고른 스냅을 잊었다)
 */
export function readViewSnaps(): SnapKind[] | null {
  const v = prefGet(SNAP_KEY);
  if (v === null) return (seenSnaps = null);
  const all = new Set<string>(['end', 'mid', 'cen', 'qua', 'int', 'ins', 'nod', 'per', 'nea', 'tan', 'ext', 'gcen', 'app', 'par']);
  seenSnaps = v.split(',').filter((k) => all.has(k)) as SnapKind[];
  return [...seenSnaps];
}

/** 이 창이 마지막으로 읽거나 남긴 보기 스냅(칩 하나를 누를 때 이 창이 켜고 끈 것만 가리려고 — 380차) */
let seenSnaps: SnapKind[] | null = null;

/**
 * 보기 스냅을 남긴다. 쓰기 직전 다시 읽어 이 창이 켜고 끈 스냅만 얹는다(380차 — 전에는 이 창의 모음 전체로 다시 써, 보기 모드에 있는 동안
 * 다른 탭이 켠 스냅을 칩 한 번이 지웠다)
 */
export function storeViewSnaps(kinds: Iterable<SnapKind>): void {
  const before = seenSnaps;
  const after = [...kinds];
  const now = before ? readViewSnaps() : null;
  seenSnaps = before && now ? mergeChanged(now, before, after) : after;
  prefSet(SNAP_KEY, seenSnaps.join(','));
}

/** 찾지 못한 참조 파일(외부 참조·이미지·PDF·SHX 글꼴) 개수 */
export interface MissingRefs {
  xref: number;
  image: number;
  pdf: number;
  shx: number;
}

/** 빠진 참조 안내 줄들(줄마다 번역 사전의 한 문장) */
export function missingLines(m: MissingRefs): string[] {
  const out: string[] = [];
  if (m.xref) out.push(`외부 참조 ${m.xref}개`);
  if (m.image) out.push(`이미지 ${m.image}개`);
  if (m.pdf) out.push(`PDF 참고 ${m.pdf}개`);
  if (m.shx) out.push(`SHX 글꼴 ${m.shx}개`);
  return out;
}

/** 손가락이 주인 기기(휴대폰·태블릿)인지 */
export function isCoarse(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/**
 * 손가락 기기인지가 바뀌면 fn(391차): 노트북 겸 태블릿은 쓰는 동안 바뀐다(키보드를 떼면 태블릿 모드, 마우스를 꽂거나 빼면 `(pointer: coarse)`가 바뀐다).
 * CSS 덩이(@media (pointer: coarse))는 스스로 따라가므로 코드가 처음 한 번 정한 값만 이 알림으로 다시 맞춘다
 */
export function onCoarseChange(fn: () => void): void {
  if (typeof matchMedia === 'function') matchMedia('(pointer: coarse)')?.addEventListener?.('change', fn);
}

/** 처음 보기 모드로 열지: 손가락 기기만. 고른 적이 있으면 그대로, 아니면 겹침 리본 배치(휴대폰 크기)일 때 */
export function startInViewMode(stored: MobileMode | null, coarse: boolean, width: number, height: number): boolean {
  if (!coarse) return false;
  if (stored) return stored === 'view';
  return ribbonOverlay(width, height);
}

export interface PromptParts {
  /** 프롬프트 전체(번역 목록의 키와 같게 그대로 보인다) */
  text: string;
  /** 대괄호 안 키워드: 누르면 key를 넣는다 */
  keywords: { key: string; label: string }[];
  /** <기본값>: Enter로 고르는 것(없으면 null) */
  fallback: string | null;
}

/**
 * "점 지정 또는 [윈도우(W)/이전(P)] <범위>:" → 본문, 키워드, <기본값>.
 * 도면 글 표시(ft — filetext.ts)는 보일 글(text·label·fallback)에 남기고(조각 경계에서 나뉘면 조각마다 닫고 다시 연다 — 번역층은 단추마다 지킨다),
 * 넣을 값(key)에서는 뺀다(106차)
 */
export function promptParts(prompt: string): PromptParts {
  const kw = /\[(.*?)\]/.exec(prompt);
  const keywords = kw
    ? balanceMarks([prompt.slice(0, kw.index) + '[', ...kw[1]!.split('/'), ']' + prompt.slice(kw.index + kw[0].length)])
        .slice(1, -1)
        .map((p) => p.trim())
        .filter((p) => unmark(p).trim())
        .map((label) => {
          const plain = unmark(label).trim();
          return { key: /\(([^)]+)\)/.exec(plain)?.[1] ?? plain, label };
        })
    : [];
  const def = /<([^<>]+)>[\s⁨⁩]*:?[\s⁨⁩]*$/.exec(prompt);
  if (!def) return { text: prompt, keywords, fallback: null };
  const at = def.index + 1;
  const fallback = balanceMarks([prompt.slice(0, at), def[1]!, prompt.slice(at + def[1]!.length)])[1]!.trim();
  // 보이는 글이 없으면(표시·빈칸뿐) 105차처럼 빈 글
  return { text: prompt, keywords, fallback: unmark(fallback).trim() ? fallback : '' };
}

/** 단추 글이 <기본값>과 같은지(도면 글 표시는 빼고 견준다) */
const sameLabel = (a: string, b: string | null): boolean => b !== null && unmark(a).trim() === unmark(b).trim();

/** 정보 카드에 보일 치수 항목(이 차례로, 있는 것만) */
const INFO_KEYS = ['측정값', '표시 문자', '치수 종류', '길이', '반지름', '지름', '호 길이', '사이 각도', '각도', '둘레', '면적', '장축 반지름', '단축 반지름', '델타 X', '델타 Y', '델타 Z', '문자 높이', '높이', '내용', '이름'];
const INFO_MAX = 6;

/** 정보 카드 행: file은 도면에서 온 글(표시 문자·블록 이름·문자 내용 — 특성 목록 PropRow.file)이라 화면 번역층이 옮기지 않는다 */
export interface InfoRow {
  k: string;
  v: string;
  file?: boolean;
}

/** 객체의 치수 정보 행(정보 카드): 특성 목록에서 치수에 쓰는 것만 골라 앞에서 INFO_MAX개. 도면 글 표지(file)는 있을 때만 옮긴다 */
export function infoRows(groups: readonly { rows: readonly InfoRow[] }[]): InfoRow[] {
  const all = new Map<string, InfoRow>();
  for (const g of groups) for (const r of g.rows) if (!all.has(r.k)) all.set(r.k, r);
  const out: InfoRow[] = [];
  for (const k of INFO_KEYS) {
    const r = all.get(k);
    if (r && r.v !== '') out.push(r.file ? { k, v: r.v, file: true } : { k, v: r.v });
    if (out.length >= INFO_MAX) break;
  }
  return out;
}

/** 명령이 남긴 결과·오류 한 줄(측정 명령은 값을 단다) */
export interface ResultLine {
  text: string;
  cls?: 'err' | 'res';
  measure?: MeasureResult;
}
/** 결과 카드의 한 덩어리: 측정 값 하나(그 값을 단 명령행 줄들) 또는 그냥 한 줄 */
export type ResultBlock = { measure: MeasureResult; text: string[] } | { line: ResultLine };

/** 결과 줄 묶기: 같은 측정 값을 단 이어진 줄(거리·증분 두 줄 등)은 한 덩어리, 나머지는 한 줄씩 */
export function resultBlocks(lines: readonly ResultLine[]): ResultBlock[] {
  const out: ResultBlock[] = [];
  for (const l of lines) {
    const last = out[out.length - 1];
    if (l.measure && last && 'measure' in last && last.measure === l.measure) last.text.push(l.text);
    else if (l.measure) out.push({ measure: l.measure, text: [l.text] });
    else out.push({ line: l });
  }
  return out;
}

/** 카드에 보일 덩어리: 측정 값이 있으면 마지막 측정과 그 뒤(이어 잰 앞 결과는 빼고), 없으면 모두 */
export function latestResults(blocks: readonly ResultBlock[]): ResultBlock[] {
  for (let i = blocks.length - 1; i >= 0; i--) if ('measure' in blocks[i]!) return blocks.slice(i);
  return [...blocks];
}

/**
 * 측정 결과: 이름·큰 값·보조 줄(누르면 명령행 원문을 펼친다). 값은 번역하지 않는다.
 * 원문은 줄마다 따로 두어야 번역 사전의 줄 문장과 맞는다(여러 줄을 한 title에 넣으면 반쯤만 번역된다)
 */
export function measureView(m: MeasureResult, text: readonly string[]): HTMLDetailsElement {
  const sub = h('span', { class: 'mv-sub' });
  m.details.forEach((d, i) => {
    if (i) sub.append(' · ');
    sub.append(h('span', {}, d.k), ' ', h('b', { 'data-i18n-skip': '' }, d.v));
  });
  const summary = h(
    'summary',
    {},
    h('span', { class: 'mv-kind' }, m.label),
    h('span', { class: 'mv-big', 'data-i18n-skip': '' }, m.value),
    m.details.length ? sub : null,
  );
  return h('details', { class: `mv-measure ${m.kind}` }, summary, h('div', { class: 'mv-raw' }, ...text.map((t) => h('div', {}, t))));
}

/** 보기 단추 줄의 측정 명령 */
const MEASURES: { name: string; ico: string; label: string; title: string }[] = [
  { name: 'DIST', ico: 'dist', label: '거리', title: '두 점 사이 거리 재기' },
  { name: 'MEASURERADIUS', ico: 'radius', label: '반지름', title: '원·호의 반지름과 지름 재기' },
  { name: 'MEASUREANGLE', ico: 'angle', label: '각도', title: '두 선 사이·호의 각도 재기' },
  { name: 'AREA', ico: 'area', label: '면적', title: '점이나 객체로 면적과 둘레 재기' },
];
/** MEASURERADIUS와 빠른 측정은 MEASUREGEOM으로 돈다 */
const RUNS_AS: Record<string, string> = { MEASURERADIUS: 'MEASUREGEOM', MEASUREQUICK: 'MEASUREGEOM' };
/** 값을 도면 위의 판에 남기는 명령: 끝난 뒤 카드에는 오류만 보인다 */
const LISTS: readonly string[] = ['ROOMAREAS', 'LAYERQTY', 'RUNQTY', 'SYMBOLCOUNT', 'CIRCUITS', 'ROOMLIGHT', 'COVERAGE', 'PARKING', 'STAIR', 'ROOMELEV', 'TILELAYOUT', 'CEILLAYOUT', 'TERRAIN', 'SEWER', 'REBAR', 'FRAMEQTY', 'STEELQTY', 'WALLQTY', 'SLABQTY', 'ROOFQTY', 'COATQTY', 'PAVEQTY', 'BILLQTY', 'IFCEXPORT'];
/**
 * 보기 모드가 여는 명령(248차): 보기 단추 줄의 전체 보기·재기 넷, 반지름이 도는 MEASUREGEOM, 더 보기의 빠른 측정(776차)과 방 면적표(777차)와 점 좌표(ID).
 * 783차: 도면층 물량표도. 806차: 배관 · 배선 수량과 지반도, 808차: 기호 세기도, 810차: 주차 구획도, 811차: 계단도(그려진 단을 센다. 넣는 단추는 판이 감춘다), 812차: 관로 종단도도(넣은 관로를 보고 적힌 글과 견준다), 813차: 철근 일람표도(센 것을 본다), 815차: 보 · 기둥 물량도(셈은 도면을 바꾸지 않는다), 816차: 벽 물량도, 817차: 기초 · 슬래브 물량도, 819차: 방의 전개도도(벽마다의 그림과 길이를 본다. 넣는 단추는 판이 감춘다), 820차: 타일 나누기도(면마다의 장수를 센다). 보기 모드의 직전 명령 반복(Enter·Space — app.ts)은 이것만 다시 돌린다(편집 화면에서 쓴 편집 명령이 측정 띠로 돌지 않게)
 */
export const VIEW_COMMANDS: ReadonlySet<string> = new Set(['ZOOMEXTENTS', ...MEASURES.map((m) => m.name), ...Object.keys(RUNS_AS), ...Object.values(RUNS_AS), ...LISTS, 'ID']);

/**
 * 보기 단추 이름 글자 단계(styles.css): 기본 12px, .tight 11.5px, .tighter 10.5px, .tightest 10px에 단추 최소 폭 40px·옆 여백을 줄이고
 * 더 보기는 44px(높이 44px 그대로)
 */
const FIT_STEPS = ['tight', 'tighter', 'tightest'] as const;

/** 보기 단추 줄: 기본 글자로 넘치면 한 단계씩 작게. 가장 작게도 넘치면 줄이 가로로 밀린다. 고른 단계를 돌려준다 */
export function fitLabels(bar: HTMLElement): string {
  bar.classList.remove(...FIT_STEPS);
  const over = () => bar.clientWidth > 0 && bar.scrollWidth > bar.clientWidth + 1;
  let step = '';
  for (const s of FIT_STEPS) {
    if (!over()) break;
    if (step) bar.classList.remove(step);
    bar.classList.add(s);
    step = s;
  }
  return step;
}

export interface MobileViewHost {
  openPalette(tab: string): void;
  closePalette(): void;
  /** 모드가 바뀐 뒤(셸이 배치를 다시 맞춘다) */
  modeChanged(): void;
}

export class MobileView {
  /** 보기 단추 줄(#app 2행, 보기 모드에서만 보인다) */
  readonly bar: HTMLDivElement;
  /** 측정 띠·정보 카드(도면 영역 아래) */
  readonly card: HTMLDivElement;
  /** 카드를 감싼 알림 칸(399차 — 셸이 도면 칸에 붙인다) */
  readonly region: HTMLDivElement;
  private readonly measureBtns = new Map<string, HTMLButtonElement>();
  /** 지금 명령이 남긴 결과·오류 줄 */
  private lines: ResultLine[] = [];
  /** 측정 결과의 명령행 원문을 펼쳐 두었는지(다시 그려도 그대로) */
  private rawOpen = false;
  /** 결과를 남긴 명령(다시 재기) */
  private lastMeasure: string | null = null;
  /** 결과 띠를 닫았는지 */
  private dismissed = false;
  private renderQueued = false;
  private fitQueued = false;
  /** 보기 모드에서 이미 전체 보기로 맞춘 문서(파일에 저장된 화면은 데스크톱 비율이라 휴대폰에서 잘린다) */
  private readonly fitted = new WeakSet<object>();
  /** 편집 화면의 객체 스냅(보기 모드를 나가면 되돌린다) */
  private editSnaps: Set<SnapKind> | null = null;
  /** 들어갈 때 편집 화면의 객체 스냅 켜고 끔(OSNAP) */
  private editOsnap: boolean | null = null;
  /** 문서마다 찾지 못한 참조(알아보는 중이면 null)와 안내를 닫았는지 */
  private readonly missing = new WeakMap<DocState, MissingRefs | null>();
  private readonly noticeClosed = new WeakSet<DocState>();

  constructor(
    private readonly app: App,
    private readonly host: MobileViewHost,
    private readonly root: HTMLElement,
  ) {
    // 접근 이름은 보이는 이름(252차 — WCAG 2.5.3, 데스크톱 리본 단추 꼴): 자세한 뜻은 제목 풍선(title — 접근 설명)에만 둔다.
    // 전에는 aria-label에 제목 풍선 글을 넣어, 번역된 화면에서 보이는 이름이 접근 이름에 없었다(영어 「Fit to view」 ↔ 「Fit the whole drawing」 등).
    // aria-label은 보이는 이름이 없는 단추(더 보기)에만
    const btn = (ico: string, label: string, title: string, run: () => void): HTMLButtonElement =>
      h('button', { class: 'vb-btn', type: 'button', title, 'aria-label': label ? undefined : title, html: icon(ico), onclick: run }, h('span', { class: 'vb-lbl' }, label));
    const fit = btn('extents', '전체 보기', '도면 전체 보기', () => void app.run('ZOOMEXTENTS'));
    // 재기 단추는 재는 동안 눌린 상태를 알린다(254차 — WCAG 4.1.2): 스냅 칩과 같은 aria-pressed, 처음 false — render가 class on과 함께 맞춘다.
    // 켜짐 상태가 없는 다른 보기 단추(전체 보기·도면층·치수·더 보기)에는 두지 않는다
    const measures = MEASURES.map((m) => {
      const b = btn(m.ico, m.label, m.title, () => this.startMeasure(m.name));
      b.setAttribute('aria-pressed', 'false');
      this.measureBtns.set(m.name, b);
      return b;
    });
    const layers = btn('layers', '도면층', '도면층 켜고 끄기', () => host.openPalette('layers'));
    // 이름은 짧게(영어 등에서도 한 줄에 들어가게), 자세한 뜻은 제목 풍선
    const dims = btn('dimlist', '치수', '치수 목록(표시 값과 실제 길이 비교)', () => host.openPalette('dims'));
    // 더 보기: 빠른 측정, 방 면적표, 도면층 물량표, 배관 · 배선 수량, 지반, 점 좌표(ID), 문자 찾기, 빠진 참조 파일 고르기(외부 참조·이미지·PDF·SHX 글꼴), 보기 링크, 확대·축소·초점이동
    // 이름 없이 아이콘만(좁은 화면에서 다른 단추 이름이 줄지 않게 — 접근 이름은 제목. 안의 항목을 일러 화면 낭독기 사용자가 확대·이동 길을 찾게 — 426차)
    const more = btn('more', '', '더 보기: 빠른 측정·방 면적표·도면층 물량표·배관·기호·회로·조도·덮는 범위·주차·계단·전개도·타일·천장·지반·관로·철근·보·철골·벽·기초·지붕·방수·포장·내역서·IFC·좌표·찾기·참조 파일·보기 링크·확대·축소·초점이동', () => {
      const r = more.getBoundingClientRect();
      // 톡으로 연 메뉴도 첫 항목에 초점, 닫으면 이 단추로(262차 — iOS Safari는 톡한 단추가 초점을 받지 않아 opener로 넘긴다)
      showMenu(r.left, r.bottom + 2, [
        { label: '빠른 측정', icon: 'quick', run: () => this.startMeasure('MEASUREQUICK') },
        { label: '방 면적표', icon: 'table', run: () => this.startMeasure('ROOMAREAS') },
        { label: '도면층 물량표', icon: 'table', run: () => this.startMeasure('LAYERQTY') },
        { label: '배관 · 배선', icon: 'pline', run: () => this.startMeasure('RUNQTY') },
        { label: '기호 세기', icon: 'find', run: () => this.startMeasure('SYMBOLCOUNT') },
        { label: '전기 회로 · 부하표', icon: 'table', run: () => this.startMeasure('CIRCUITS') },
        { label: '조도 계산', icon: 'table', run: () => this.startMeasure('ROOMLIGHT') },
        { label: '덮는 범위', icon: 'table', run: () => this.startMeasure('COVERAGE') },
        { label: '주차 구획', icon: 'table', run: () => this.startMeasure('PARKING') },
        { label: '계단', icon: 'offset', run: () => this.startMeasure('STAIR') },
        { label: '방의 전개도', icon: 'rect', run: () => this.startMeasure('ROOMELEV') },
        { label: '타일 나누기', icon: 'table', run: () => this.startMeasure('TILELAYOUT') },
        { label: '천장 나누기', icon: 'table', run: () => this.startMeasure('CEILLAYOUT') },
        { label: '지반 · 토공량', icon: 'area', run: () => this.startMeasure('TERRAIN') },
        { label: '관로 종단도', icon: 'polyline', run: () => this.startMeasure('SEWER') },
        { label: '철근 일람표', icon: 'table', run: () => this.startMeasure('REBAR') },
        { label: '보 · 기둥 물량', icon: 'table', run: () => this.startMeasure('FRAMEQTY') },
        { label: '철골 물량', icon: 'table', run: () => this.startMeasure('STEELQTY') },
        { label: '벽 물량', icon: 'table', run: () => this.startMeasure('WALLQTY') },
        { label: '기초 · 슬래브 물량', icon: 'table', run: () => this.startMeasure('SLABQTY') },
        { label: '지붕 물량', icon: 'table', run: () => this.startMeasure('ROOFQTY') },
        { label: '방수 · 단열 · 미장 물량', icon: 'table', run: () => this.startMeasure('COATQTY') },
        { label: '포장 · 경계석 물량', icon: 'table', run: () => this.startMeasure('PAVEQTY') },
        { label: '물량 내역서', icon: 'table', run: () => this.startMeasure('BILLQTY') },
        { label: '평면에서 IFC 만들기', icon: 'save', run: () => this.startMeasure('IFCEXPORT') },
        { label: '점 좌표 (ID)', icon: 'id', run: () => this.startMeasure('ID') },
        { label: '문자 찾기', icon: 'find', run: () => host.openPalette('find') },
        { label: '참조 파일 고르기(외부 참조·SHX 글꼴)', icon: 'folder', run: () => void this.pickRefFiles() },
        // 주소로 연 도면만: 이 파일을 여는 공유 링크(이 앱 + ?open=<받은 주소>) — 보기 링크(화면 범위만, 파일은 담지 않음) 바로 앞
        ...openLinkItems(app.active),
        { label: '보기 링크 복사', icon: 'link', run: () => void copyViewLink(app) },
        // 두 손가락 벌리기·오므리기·한 손가락 끌기의 한 번 누름 길(426차 — WCAG 2.5.1): 리본·명령행이 숨은 보기 모드에는 「전체 보기」뿐이었다.
        // 리본 뷰 탭과 같은 명령(투명 — 재는 중에도 재기를 끝내지 않는다), 초점이동은 기준점·둘째 점을 한 번씩 누른다(측정 띠가 묻는다).
        // 차례는 리본 「탐색」 패널과 같게 초점이동·확대·축소(440차 — WCAG 3.2.3: 넓은 화면에서 익힌 차례가 휴대폰에서 뒤섞이지 않게)
        { label: '초점이동', icon: 'pan', run: () => void app.run('PAN') },
        { label: '확대', icon: 'zoomIn', run: () => void app.run('ZOOMIN') },
        { label: '축소', icon: 'zoomOut', run: () => void app.run('ZOOMOUT') },
      ], { opener: more, onClose: () => more.setAttribute('aria-expanded', 'false') });
      // 연 뒤에 true(showMenu가 앞 메뉴를 닫으며 그 onClose를 먼저 부른다)
      more.setAttribute('aria-expanded', 'true');
    });
    more.classList.add('vb-more');
    more.querySelector('.vb-lbl')?.remove();
    // 메뉴를 연다고 알리고 열림 상태를 알린다(253차 — WCAG 4.1.2): 데스크톱 상태 막대 「⋯」과 같은 aria-haspopup,
    // 열림 상태는 표 셀 「도구 더 보기」 꼴(처음 false, 메뉴가 닫히면 — Esc·항목 고르기·바깥 누르기 — 다시 false)
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    this.bar = h('div', { class: 'viewbar', role: 'toolbar', 'aria-label': '보기 도구' }, fit, ...measures, layers, dims, more);
    // 알림 칸은 카드를 감싼 늘 있는 칸(399차): 카드는 숨었다가(hidden) 글과 함께 보여, 카드 자신이 알림 칸이면 화면 낭독기가 숨김 뒤 첫 글(재기 첫 물음·
    // 결과·정보 카드)을 읽지 않았다. 감싼 칸은 자리를 차지하지 않는다(카드는 도면 칸에 떠 있다)
    this.card = h('div', { class: 'mview-card', hidden: true });
    this.region = h('div', { role: 'status', 'aria-live': 'polite' }, this.card);
    app.cmd.watchers.add({
      prompt: () => this.queue(),
      print: (text, cls, measure) => this.onPrint(text, cls, measure),
    });
    // 이름 길이가 언어·화면 폭마다 달라 보기 단추 줄이 넘칠 때만 글자를 줄인다
    const refit = () => this.queueFit();
    if (typeof window !== 'undefined') window.addEventListener('resize', refit);
    root.addEventListener('languagechange', refit);
  }

  /** 보기 모드 켜고 끄기(기억한다) */
  setMode(m: MobileMode): void {
    storeMobileMode(m);
    this.apply(m === 'view');
  }

  /** 기억 없이 모드만 맞춘다(처음 열 때) */
  apply(view: boolean): void {
    // 보기 모드의 객체 스냅은 따로 기억한다(측정 띠의 칩): 들어갈 때 편집 화면 것(스냅 종류와 켜고 끔)을 두고, 나갈 때 되돌린다
    const modes = this.app.snapModes;
    if (view && !this.editSnaps) {
      this.editSnaps = new Set(modes);
      this.editOsnap = this.app.osnapOn;
      const saved = readViewSnaps();
      if (saved) {
        modes.clear();
        for (const k of saved) modes.add(k);
      }
    } else if (!view && this.editSnaps) {
      modes.clear();
      for (const k of this.editSnaps) modes.add(k);
      this.editSnaps = null;
      // 보기 모드의 칩이 객체 스냅을 켰어도(편집 화면에서 껐던 경우) 편집 화면 상태로
      if (this.editOsnap !== null && this.app.osnapOn !== this.editOsnap) {
        this.app.osnapOn = this.editOsnap;
        this.app.ui?.refreshStatus?.();
      }
      this.editOsnap = null;
    }
    this.app.setViewOnly(view);
    this.root.classList.toggle('view-mode', view);
    if (!view) this.card.hidden = true;
    this.host.modeChanged();
    this.render();
    this.queueFit();
  }

  /** 다음 그리기 전에(번역이 끝난 뒤) 보기 단추 이름을 한 줄에 맞춘다 */
  private queueFit(): void {
    if (this.fitQueued || typeof requestAnimationFrame !== 'function') return;
    this.fitQueued = true;
    requestAnimationFrame(() => {
      this.fitQueued = false;
      fitLabels(this.bar);
    });
  }

  /**
   * 이 도면은 처음 볼 때 전체 보기로 맞추지 않는다(보기 링크로 연 화면을 지킨다).
   * keep false: 링크를 적용하지 못했다(배치가 없음 등) — 링크 없이 연 도면처럼 처음 볼 때 맞춘다(보기 모드면 곧, 편집 화면이면 들어갈 때)
   */
  keepView(st: DocState, keep = true): void {
    if (keep) this.fitted.add(st);
    else {
      this.fitted.delete(st);
      this.queue();
    }
  }

  get viewMode(): boolean {
    return this.app.viewOnly;
  }

  /** 고른 것·도면이 바뀌었을 때(셸의 refreshPalette) */
  refresh(): void {
    this.queue();
  }

  private startMeasure(name: string): void {
    this.host.closePalette();
    this.dismissed = false;
    void this.app.run(name);
  }

  /** text는 화면에 보일 줄(도면 글 표시 그대로 — CommandLineWatcher). 명령 이름은 표시를 뺀 글에서 읽는다 */
  private onPrint(text: string, cls?: 'err' | 'res', measure?: MeasureResult): void {
    // 새 명령이 시작하면 결과를 비운다(run()이 "명령: 이름"을 먼저 찍는다)
    const m = /^명령: (\S+)/.exec(unmark(text));
    // 화면 명령(전체 보기 등)은 재던 결과를 지우지 않는다
    if (m && !/^(ZOOM|PAN$|REGEN)/.test(m[1]!)) {
      this.lines = [];
      this.dismissed = false;
      this.rawOpen = false;
      const name = m[1]!;
      if (name === 'MEASUREGEOM') this.lastMeasure = this.lastMeasure && RUNS_AS[this.lastMeasure] ? this.lastMeasure : 'MEASURERADIUS';
      else if (name in RUNS_AS || name === 'ID' || LISTS.includes(name) || MEASURES.some((x) => x.name === name)) this.lastMeasure = name;
    } else if (cls === 'err' && !m && this.app.viewOnly && !this.app.busyCommand) {
      // 명령 밖의 오류(270차 — 비틀린 뷰포트에 들어가지 못함, 도면 없이 직전 명령 반복, Ctrl+누르기 하이퍼링크, 참조 파일 고르기 실패 등):
      // 보기 모드는 명령행이 숨어 있어 바로 읽히는 오류 알림(role="alert")으로 보이고, 카드(명령의 안내·결과 띠)에는 넣지 않는다.
      // 전에는 카드 결과 띠에 남아 정보 카드를 가리거나, 결과 띠를 닫은 뒤·도면이 없을 때는 보이지 않았다. 부른 쪽이 따로 알리는 줄(열기 실패)은 띄우지 않는다
      if (!this.app.errorNoticed) toast(text, 'error', 9000);
    } else if (cls && !m) {
      // 줄마다 따로 그리므로 줄 경계에서 나뉜 표시는 줄마다 닫고 다시 연다
      for (const line of balanceMarks(text.split('\n'))) this.lines.push({ text: line, cls, measure });
      if (this.lines.length > 8) this.lines.splice(0, this.lines.length - 8);
    }
    this.queue();
  }

  /** 같은 틱의 여러 알림(프롬프트·출력)을 한 번에 그린다 */
  private queue(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    queueMicrotask(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  private render(): void {
    const app = this.app;
    const card = this.card;
    // 도면이 없으면 보기 단추는 누를 수 없다(누르면 "열린 도면이 없습니다"만 나온다)
    for (const b of this.bar.querySelectorAll('button')) b.disabled = !app.active;
    if (!app.viewOnly || !app.active) {
      card.hidden = true;
      return;
    }
    if (!this.fitted.has(app.active)) {
      this.fitted.add(app.active);
      app.view.zoomExtents();
    }
    const running = app.busyCommand;
    // 재는 동안 보이는 표시(class on)와 화면 읽기 상태(aria-pressed)를 함께 — 끝나면(결과·Esc·다른 재기) 둘 다 꺼진다
    for (const [name, b] of this.measureBtns) {
      const on = running === name || (running === RUNS_AS[name] && this.lastMeasure === name);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    card.replaceChildren();
    card.className = 'mview-card';
    // 보일 프롬프트(도면 글 표시 그대로 — 번역층이 지킨다)
    const prompt = app.cmd.shownPrompt;
    if (running && prompt) {
      this.renderPrompt(prompt);
      return;
    }
    // 방 면적표와 도면층 물량표의 값은 판에 남아 있다: 끝난 뒤에는 오류만 카드로 보인다
    if (!running && this.lines.length && !this.dismissed && (!LISTS.includes(this.lastMeasure ?? '') || this.lines.at(-1)!.cls === 'err')) {
      this.renderResult();
      return;
    }
    if (!running && this.renderInfo()) return;
    if (!running && this.renderEmpty(app.active)) return;
    if (!running && this.renderNotice(app.active)) return;
    card.hidden = true;
  }

  /**
   * 모형·배치 공간 모두에 객체가 없는 도면(머리만 있는 DXF·블록 정의만 — 419차): 보기 모드는 명령행이 숨어 여는 줄(「객체 0개」)이 보이지 않아
   * 빈 화면만 남았다(카드에는 빈 도면과 상관없는 참조 글꼴 안내). DBLIST와 같은 글로 알린다(알림 칸 안). 그릴 때마다 지금 도면으로 세어 다른 도면을
   * 열거나 객체가 생기면 바로 사라진다. 보였으면 true
   */
  private renderEmpty(st: DocState): boolean {
    const blocks = st.doc.blocks;
    if (blocks.get('*MODEL_SPACE')?.entities.length) return false;
    for (const [k, b] of blocks) if (b.entities.length && /^\*PAPER_SPACE/i.test(k)) return false;
    const card = this.card;
    card.classList.add('is-notice');
    card.append(h('div', { class: 'mv-body' }, h('div', { class: 'mv-res' }, '객체 0개 — 도면이 비어 있습니다.')));
    card.hidden = false;
    return true;
  }

  /** 찾지 못한 참조 파일 안내(문서마다 한 번, 닫을 수 있다). 보였으면 true */
  private renderNotice(st: DocState): boolean {
    if (this.noticeClosed.has(st)) return false;
    if (!this.missing.has(st)) {
      this.missing.set(st, null);
      void this.checkMissing(st);
      return false;
    }
    const m = this.missing.get(st);
    const lines = m ? missingLines(m) : [];
    if (!lines.length) return false;
    const card = this.card;
    card.classList.add('is-notice');
    const body = h('div', { class: 'mv-body' }, h('div', { class: 'mv-title' }, h('b', {}, '찾지 못한 참조 파일')), ...lines.map((l) => h('div', { class: 'mv-res' }, l)), h('div', { class: 'mv-res' }, '이 기기에서 파일을 고르면 원래대로 그립니다.'));
    const acts = h('div', { class: 'mv-acts' }, h('button', { class: 'mv-chip primary', type: 'button', onclick: () => void this.pickRefFiles() }, '파일 고르기'));
    const close = h('button', {
      class: 'mv-close',
      type: 'button',
      title: '닫기',
      'aria-label': '닫기',
      html: icon('close2'),
      onclick: () => {
        this.noticeClosed.add(st);
        this.render();
      },
    });
    card.append(body, close, acts);
    card.hidden = false;
    return true;
  }

  /** 문서가 쓰는 외부 참조·이미지·PDF·SHX 글꼴 중 이 기기에 없는 것을 센다(참조 모듈은 처음 쓸 때 불러온다) */
  private async checkMissing(st: DocState): Promise<void> {
    const [refs, shx] = await Promise.all([import('../refs'), import('../shxfonts')]);
    const miss = refs.allRefs(this.app, st).filter((r) => !r.found);
    const n = (k: string) => miss.filter((r) => r.kind === k).length;
    this.missing.set(st, { xref: n('xref'), image: n('image'), pdf: n('pdf'), shx: shx.missingShxFonts(this.app, st.doc).length });
    this.queue();
  }

  /** 참조 파일 고르기(손가락 기기에는 폴더 고르기가 없어 파일 여러 개): 확장자대로 외부 참조·이미지·PDF·SHX 글꼴에 잇는다 */
  private async pickRefFiles(): Promise<void> {
    const files = await new Promise<File[]>((resolve) => {
      const input = h('input', { type: 'file', multiple: true, style: 'display:none' }) as HTMLInputElement;
      const done = (f: File[]) => {
        resolve(f);
        input.remove();
      };
      input.addEventListener('change', () => done([...(input.files ?? [])]));
      input.addEventListener('cancel', () => done([]));
      document.body.append(input);
      input.click();
    });
    if (!files.length) return;
    const [refs, shx] = await Promise.all([import('../refs'), import('../shxfonts')]);
    const app = this.app;
    // 고를 수 있는 형식(네 연결 함수가 받는 확장자). SHX는 확장자로 센다 — 16 MB 넘는 것은 readShx가 읽지 않고 빼 형식 없음으로 셌다(273차 — 이제 SHX 실패)
    const of = (re: RegExp) => files.filter((f) => re.test(f.name));
    const dwg = of(/\.(dwg|dxf)$/i);
    const raster = of(refs.IMAGE_EXT);
    const pdfs = of(/\.pdf$/i);
    // SHX는 readShx와 같은 판정 이름으로 센다(451차 — 이름 끝 U+200B·빈칸: 글꼴을 받고도 「연결할 수 있는 파일이 없습니다」가 뜨지 않게)
    const shxPicked = files.filter((f) => /\.shx$/i.test(kindName(f.name)));
    const shxFiles = await shx.readShx(files);
    const img = await refs.linkImageFiles(app, files);
    const xr = await refs.linkXrefFiles(app, files);
    const pdf = await refs.linkPdfFiles(app, files);
    const fonts = await shx.addShxFonts(app, shxFiles, true);
    // 열지 못한 외부 참조는 linkXrefFiles가 오류 줄을 적는다. 이미지·PDF·SHX 실패도 참조 관리자·IMAGEATTACH·SHXFONTS의 오류 글로 적는다(보기 모드는 오류 알림 — 270차)
    const rasterBad = img.failed;
    for (const n of rasterBad) app.cmd.print(`${ft(n)}: 이미지를 연결하지 못했습니다.`, 'err');
    const pdfBad = pdfs.filter((f) => pdf.failed.includes(f.name.toLowerCase())).map((f) => f.name);
    if (pdfBad.length) app.cmd.print(`참고: ${pdfBad.slice(0, 4).map(ft).join(', ')}은(는) 읽을 수 없는 PDF입니다(암호가 걸렸거나 손상됨).`, 'err');
    if (shxPicked.length && !fonts) app.cmd.print('SHX 글꼴로 읽을 수 있는 파일이 없습니다.', 'err');
    // 273차: 이 브라우저가 풀지 못하는 그림 형식(TIFF·JP2·ECW·MrSID — linkImageFiles가 풀어 보지 않고 unsupported에 넣은 것, 풀어 보다 실패한 failed(rasterBad)와 겹치지 않는다 — 274차부터 따로 돌려받음).
    // 데스크톱 참조 관리자와 같은 참고 글을 같은 보통 줄로 적고, 보기 모드는 명령행이 숨으므로 경고 알림으로도 보인다(보통 줄은 알림이 되지 않아 겹치지 않는다).
    // 잇기를 시도하지 않은 파일이라 열지 못한 수·찾는 이름에는 넣지 않는다
    const fmtBad = img.unsupported;
    const note = fmtBad.length ? `참고: ${fmtBad.slice(0, 4).map(ft).join(', ')}은(는) 이 브라우저가 읽을 수 없는 이미지 형식입니다(PNG·JPEG·GIF·BMP·WebP만).` : '';
    const n = xr.length + img.linked.length + pdf.linked.length + fonts;
    const bad = dwg.length - xr.length + rasterBad.length + pdfBad.length + shxPicked.length - fonts;
    // 열린 도면들이 찾는 이름(외부 참조·이미지·PDF·SHX 글꼴 — 파일 이름 소문자)
    const want = refs.wantedRefKeys(app);
    for (const d of app.docs) for (const k of shx.usedShxFonts(d.doc)) want.add(k);
    const named = [...dwg, ...raster, ...pdfs, ...shxPicked].some((f) => want.has(f.name.toLowerCase()));
    // 272차: 형식이 맞지 않음 / 찾는 이름이 없음(참조 관리자의 글 — 파일은 이어 둔다) / 이음(실패 수) — 모두 열지 못했으면 오류 알림만(형식 안내를 겹치지 않는다).
    // 273차: 풀지 못하는 그림 형식만 골랐으면 형식 없음 글 대신 그 참고 글, 섞였으면 요약 알림과 따로
    if (!dwg.length && !raster.length && !pdfs.length && !shxPicked.length) {
      if (!note) toast('연결할 수 있는 파일이 없습니다(DWG·DXF·이미지·PDF·SHX).', 'warn');
    } else if (!named) toast('이 도면이 찾는 이름의 파일이 없습니다.', 'warn');
    else if (n) toast(bad ? `파일 ${n}개를 연결했습니다(${bad}개는 열지 못했습니다).` : `파일 ${n}개를 연결했습니다.`, 'info');
    if (note) {
      app.cmd.print(note);
      toast(note, 'warn');
    }
    for (const d of app.docs) this.missing.delete(d);
    this.queue();
  }

  /** 명령 중: 프롬프트, 키워드·<기본값> 단추, 취소 */
  private renderPrompt(prompt: string): void {
    const card = this.card;
    const parts = promptParts(prompt);
    card.classList.add('is-prompt');
    const body = h('div', { class: 'mv-body' });
    // 직전 결과(MEASUREGEOM처럼 이어서 재는 명령): 마지막 측정 값, 없으면 마지막 두 줄
    const blocks = latestResults(resultBlocks(this.lines));
    if (blocks.some((b) => 'measure' in b)) for (const b of blocks) body.append(this.resultEl(b));
    // 방 면적표의 값은 목록 판에 있다: 되풀이하지 않고, 못 잰 까닭만 적는다
    else for (const l of this.app.busyCommand === 'ROOMAREAS' ? this.lines.slice(-1).filter((q) => q.cls === 'err') : this.lines.slice(-2)) body.append(showText(h('div', { class: `mv-res ${l.cls}` }), l.text));
    body.append(h('div', { class: 'mv-prompt' }, parts.text));
    const acts = h('div', { class: 'mv-acts' });
    // <기본값>이 키워드와 같으면(<객체(O)>) 그 키워드 단추를 앞세우고 따로 두지 않는다
    for (const k of parts.keywords) acts.append(h('button', { class: `mv-chip${sameLabel(k.label, parts.fallback) ? ' primary' : ''}`, type: 'button', onclick: () => this.app.cmd.chooseKeyword(k.key) }, k.label));
    if (parts.fallback && !parts.keywords.some((k) => sameLabel(k.label, parts.fallback))) acts.append(h('button', { class: 'mv-chip primary', type: 'button', title: 'Enter', onclick: () => this.app.cmd.pressEnter() }, parts.fallback));
    else if (this.app.pendingInput?.kind === 'select') acts.append(h('button', { class: 'mv-chip primary', type: 'button', title: 'Enter', onclick: () => this.app.cmd.pressEnter() }, '완료'));
    const close = h('button', { class: 'mv-close', type: 'button', title: '취소', 'aria-label': '취소', html: icon('close2'), onclick: () => this.app.cmd.escape() });
    card.append(body, close, acts);
    // 점을 고를 때: 객체 스냅 칩(끝점·중간점·중심·교차점·수직 발·근처점) — 데스크톱의 제도 상태 막대 대신
    if (this.app.pendingInput?.kind === 'point' && !this.app.pendingInput.free) card.append(this.snapChips());
    card.hidden = false;
  }

  private snapChips(): HTMLElement {
    const app = this.app;
    const row = h('div', { class: 'mv-snaps', role: 'group', 'aria-label': '객체 스냅' });
    for (const s of VIEW_SNAPS) {
      const on = app.osnapOn && app.snapModes.has(s.kind);
      const b = h('button', { class: `mv-snap${on ? ' on' : ''}`, type: 'button', 'aria-pressed': on ? 'true' : 'false', title: `객체 스냅: ${s.label}` }, s.label);
      b.addEventListener('click', () => {
        if (!app.osnapOn) {
          // 편집 화면에서 객체 스냅을 껐으면 켜고 이 스냅만
          app.osnapOn = true;
          app.snapModes.clear();
          app.snapModes.add(s.kind);
        } else if (app.snapModes.has(s.kind)) app.snapModes.delete(s.kind);
        else app.snapModes.add(s.kind);
        storeViewSnaps(app.snapModes);
        this.render();
      });
      row.append(b);
    }
    return row;
  }

  /** 명령이 끝난 뒤: 결과 줄과 다시 재기·닫기 */
  private renderResult(): void {
    const card = this.card;
    card.classList.add('is-result');
    const body = h('div', { class: 'mv-body' });
    for (const b of latestResults(resultBlocks(this.lines))) body.append(this.resultEl(b));
    const acts = h('div', { class: 'mv-acts' });
    const again = this.lastMeasure;
    if (again) acts.append(h('button', { class: 'mv-chip', type: 'button', html: `${icon('undo')}<span>다시 재기</span>`, onclick: () => this.startMeasure(again) }));
    const close = h('button', {
        class: 'mv-close',
        type: 'button',
        title: '닫기',
        'aria-label': '닫기',
        html: icon('close2'),
        onclick: () => {
          this.dismissed = true;
          this.app.view.overlay.marks = [];
          this.app.view.requestOverlay();
          this.render();
        },
      });
    card.append(body, close, acts);
    card.hidden = false;
  }

  /** 결과 덩어리 하나: 측정 값은 큰 값 카드(펼침 상태를 기억), 나머지는 명령행 글 그대로 */
  private resultEl(b: ResultBlock): HTMLElement {
    if ('line' in b) return showText(h('div', { class: `mv-res ${b.line.cls ?? ''}` }), b.line.text);
    const el = measureView(b.measure, b.text);
    el.open = this.rawOpen;
    el.addEventListener('toggle', () => (this.rawOpen = el.open));
    return el;
  }

  /** 고른 객체 하나의 치수 정보. 보였으면 true */
  private renderInfo(): boolean {
    const st = this.app.active;
    if (!st || st.selection.size !== 1) return false;
    const handle = [...st.selection][0]!;
    const e = st.doc.entityIndex.get(handle) as Entity | undefined;
    if (!e) return false;
    const rows = infoRows(entityProperties(st.doc, e, st.units));
    const card = this.card;
    card.classList.add('is-info');
    const body = h('div', { class: 'mv-body' });
    const head = h('div', { class: 'mv-title' }, h('b', {}, typeName(e)), h('span', { class: 'mv-layer', 'data-i18n-skip': '' }, e.layer));
    body.append(head);
    const grid = h('dl', { class: 'mv-rows' });
    // 값은 특성 팔레트와 같이 도면 글만 지키고(translate="no"), 앱 낱말 값(치수 종류 "선형(수평)" 등)은 화면 언어로 옮긴다(241차 — 전에는 값을 모두 건너뛰었다).
    // 수 값은 번역층이 바꾸지 않는다(한글이 없는 글은 사전에 통째로 있을 때만)
    for (const r of rows) grid.append(h('dt', {}, r.k), h('dd', { translate: r.file ? 'no' : undefined }, r.v));
    if (rows.length) body.append(grid);
    const acts = h('div', { class: 'mv-acts' });
    acts.append(h('button', { class: 'mv-chip', type: 'button', html: `${icon('props')}<span>특성 전체</span>`, onclick: () => this.host.openPalette('props') }));
    const close = h('button', { class: 'mv-close', type: 'button', title: '선택 해제', 'aria-label': '선택 해제', html: icon('close2'), onclick: () => this.app.clearSelection() });
    card.append(body, close, acts);
    card.hidden = false;
    return true;
  }
}
