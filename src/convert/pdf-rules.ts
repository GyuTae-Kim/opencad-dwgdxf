/**
 * DWG PDF 변환 쪽(dwg-pdf-converter/)의 출력 설정·이름·쪽 고르기·실패 안내 — 화면 없이 시험하는 순수 함수.
 *
 * - 출력 범위: 「배치 모두」(배치 탭 순서, 배치마다 그 페이지 설정의 용지 그대로 한 쪽 — 편집기 PUBLISH와 같은 쪽) 또는 「모형 범위」(모형 공간 범위를 용지에 맞춤
 *   — PUBLISH의 모형 시트와 같은 꼴, 용지 방향은 그림 모양대로). 그림이 없는 빈 배치는 넣지 않고, 그림이 있는 배치가 하나도 없으면 모형 범위로 대신한다
 *   (그릴 배치 고르기는 뷰포트를 읽어 pdf-make.ts에 있다 — 이 파일은 쪽 첫 화면이 받는 가벼운 몫).
 * - 색: 「도면 설정 그대로」(배치마다 페이지 설정의 플롯 스타일 표 — app/plotpages.ts setupPlotSettings) 또는 「흑백」(monochrome.ctb와 같다).
 * - 저장 이름은 원래 이름에 .pdf(rules.ts outputName). 읽기 실패는 편집기 열기와 같은 안내(rules.ts convertFailure), 읽은 뒤 PDF를 만들지 못한 것은 따로.
 */
import type { CadDocument } from '../core/model';
import { isInnerText } from '../app/filetext';
import { type OpenErrorInfo, isMemoryFailure, openErrorInfo } from '../app/openerror';
import { type Failure, convertFailure } from './rules';

/** sheets = 모형에 늘어놓은 도면의 테두리마다 한 쪽(797차) */
export type PdfRange = 'layouts' | 'model' | 'sheets';
export type PdfColor = 'drawing' | 'mono';

export interface PdfTarget {
  range: PdfRange;
  color: PdfColor;
}

/** 처음 고른 설정: 배치 모두·도면 설정 그대로 */
export const DEFAULT_PDF: PdfTarget = { range: 'layouts', color: 'drawing' };

/** 고르기 단추 값 → 설정(모르는 값은 처음 값) */
export function pdfTarget(range: string | undefined, color: string | undefined): PdfTarget {
  return { range: range === 'model' || range === 'sheets' ? range : 'layouts', color: color === 'mono' ? 'mono' : 'drawing' };
}

/** 보이는 이름(결과 칸 제목 — 사전에 있는 원문) */
export const RANGE_LABEL: Readonly<Record<PdfRange, string>> = { layouts: '배치 모두', model: '모형 범위', sheets: '모형의 테두리마다' };
export const COLOR_LABEL: Readonly<Record<PdfColor, string>> = { drawing: '도면 설정 그대로', mono: '흑백' };

/** 「모두 ZIP으로 받기」 파일 이름(DWG-PDF.zip·DWG-PDF-model-mono.zip) */
export function pdfZipName(t: PdfTarget): string {
  return `DWG-PDF${t.range === 'layouts' ? '' : `-${t.range}`}${t.color === 'mono' ? '-mono' : ''}.zip`;
}

/**
 * 「모형 범위」의 용지: PUBLISH 모형 시트와 같은 A3(미터 도면 — MEASUREMENT 1)·Tabloid(인치 도면), 방향은 그림 범위가 넓으면 가로·높으면 세로
 * (PUBLISH는 늘 가로 — 세로로 긴 도면이 용지 가운데에 작게 남지 않게)
 */
export function modelPaper(metric: boolean, bounds: { minX: number; minY: number; maxX: number; maxY: number } | null): { paper: string; landscape: boolean } {
  const w = bounds ? bounds.maxX - bounds.minX : 1;
  const h = bounds ? bounds.maxY - bounds.minY : 0;
  return { paper: metric ? 'A3' : 'TABLOID', landscape: !(h > w) };
}

/** 그린 것과 다를 수 있는 것을 알리는 글(결과 줄 아래 — 사전에 있는 원문) */
export const NOTE_FALLBACK = '그림이 있는 배치가 없어 모형 범위로 만들었습니다.';
export const NOTE_NO_FRAME = '모형에서 도면의 테두리를 찾지 못해 모형 범위로 만들었습니다.';
export const NOTE_ASK = '표나 상세의 네모일 수도 있는 것은 넣지 않았습니다. 넣으려면 도면을 열어 「모형에 든 도면」에서 고르십시오.';
export const NOTE_BARE = '표제란은 있으나 테두리를 찾지 못한 도면이 있어 넣지 않았습니다.';
export const NOTE_XREF = '외부 참조(XREF) 도면은 PDF에 넣지 않았습니다. 함께 넣으려면 도면 편집기에서 연결한 뒤 출력하세요.';
export const NOTE_IMAGE = '래스터 이미지·PDF 참고는 파일이 도면 밖에 있어 자리(테두리)만 그렸습니다.';
export const NOTE_FONT = '글꼴을 받지 못해 일부 문자를 대체 글꼴로 그렸습니다.';

/** 도면 밖 파일을 쓰는 객체(래스터 이미지·언더레이)가 있는가 — 블록 정의 안까지 */
export function usesOutsideFiles(doc: CadDocument): boolean {
  for (const b of doc.blocks.values()) for (const e of b.entities) if (e.type === 'IMAGE' || e.type === 'PDFUNDERLAY' || e.type === 'DWFUNDERLAY' || e.type === 'DGNUNDERLAY') return true;
  return false;
}

/** 알림 글: 모형 범위로 대신함·외부 참조 빠짐·이미지 자리만·글꼴 받지 못함(경고 코드는 장면·읽기 경고 — app/docstate.ts warnings) */
export function pdfNotes(fallback: boolean, warnings: readonly { code: string; message?: string }[], outsideFiles: boolean): string[] {
  const codes = new Set(warnings.map((w) => w.code));
  const out: string[] = [];
  if (fallback) out.push(NOTE_FALLBACK);
  if (codes.has('xref.not_loaded')) out.push(NOTE_XREF);
  if (outsideFiles) out.push(NOTE_IMAGE);
  if (codes.has('font.unavailable')) out.push(NOTE_FONT);
  for (const w of warnings) if (w.code === 'font.missing' && w.message) out.push(w.message);
  return out;
}

/**
 * 파일 하나를 PDF로 만들지 못함. opened: 읽기(엔진 열기)는 됐다 — 장면을 그리거나 PDF를 쓰다가 멈췄다(방문 통계에는 열기 성공).
 * code: 읽기는 엔진 오류 코드, 읽은 뒤는 'pdf'·'pdf.empty'·'memory'
 */
export class PdfError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly opened: boolean,
  ) {
    super(message);
  }
}

/** 그린 쪽이 하나도 없을 때 */
const PDF_EMPTY: OpenErrorInfo = {
  code: 'pdf.empty',
  message: 'PDF로 만들 그림이 없습니다.',
  hint: '모형이나 배치에 그려진 객체가 있는지 도면 편집기에서 열어 확인하십시오.',
};

/** 읽은 뒤 PDF를 만들지 못했을 때(읽기 오류와 다른 할 일) */
const PDF_FAILED: OpenErrorInfo = {
  code: 'pdf',
  message: 'PDF를 만들지 못했습니다.',
  hint: '도면 편집기에서 열어 PLOT으로 출력해 보십시오. 그래도 안 되면 GitHub 이슈로 알려 주십시오.',
};

/** 실패 → 안내. 읽기 실패는 편집기 열기 실패와 같은 글, 읽은 뒤는 빈 그림·메모리·PDF 실패(엔진의 날 글은 안내 문장 밖에) */
export function pdfFailure(e: unknown): Failure {
  const message = e instanceof Error ? e.message : String(e);
  if (!(e instanceof PdfError) || !e.opened) return convertFailure(e instanceof PdfError ? e.code : 'internal', message);
  if (e.code === 'pdf.empty') return { info: PDF_EMPTY, detail: '', opened: true, kind: 'parse_error' };
  if (e.code === 'memory' || isMemoryFailure(message)) return { info: openErrorInfo('memory'), detail: '', opened: true, kind: 'parse_error' };
  // 내부 꼴 글(빈 글·undefined·[object Object] — 467차)은 날 글로 보이지 않는다
  return { info: PDF_FAILED, detail: isInnerText(message) ? '' : message.trim(), opened: true, kind: 'parse_error' };
}
