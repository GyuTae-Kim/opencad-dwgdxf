/**
 * DWG PDF 변환 쪽의 PDF 만들기: 편집기 출력과 같은 길(app/plotpages.ts 쪽 만들기 → app/export.ts pdfDocument)을 화면 없이 돈다.
 *
 * - 문서·장면: 엔진 워커의 열기(open — 읽기 → 모형 장면 → 문서)로 받아 DocState에 담고, 배치 장면·뷰포트 변형 장면(PSLTSCALE·주석 축척)은
 *   워커 그리기(build)로 받는다. 장면은 GPU에 올리지 않는다(아무것도 올리지 않는 장치 — 출력은 원본 표시 목록을 읽는다).
 * - 호스트(PdfHost)는 편집기 App 대신 출력 길이 쓰는 좁은 몫(PlotHost)만 맞춘다: 편집이 없어 다시 그리기 끝내기는 할 일이 없고, 화면 범위는 쓰지 않는다
 *   (「배치 모두」는 배치 용지 전체, 「모형 범위」는 모형 범위).
 * - 파일마다 끝나면(성공·실패 모두) 메인 장면을 놓고 워커 문서를 닫는다(큰 도면 여럿을 차례로 넣어도 한 벌만 쥔다).
 * - 글꼴은 편집기처럼 앱 뿌리의 fonts/에서 워커가 받는다. 편집기에서 불러 이 브라우저에 보관한 SHX 글꼴이 있으면 처음 한 번 워커에 넣는다.
 * - 이 파일과 그것이 가져오는 출력 길은 편집기와 함께 쓰는 큰 조각이라 쪽 첫 화면이 받지 않는다 — 첫 파일을 넣을 때 받는다(pdf-page.ts lazyWork).
 */
import { DocState } from '../app/docstate';
import { type EngineClient, EngineError, type OpenResult } from '../app/engine';
import { type Page, PT_PER_MM, PdfWriter, pdfDocument } from '../app/export';
import { type PlotHost, drawPages, layoutSheet, setupPageOptions, setupPlotSettings, sheetPages } from '../app/plotpages';
import { nameOrder } from '../app/nameorder';
import { byNumber } from '../edit/batch/sheetpaper';
import { NO_RENDERER, layoutHasDrawing } from '../app/scene';
import { type CadDocument, type Layout, MODEL_SPACE, tableKey } from '../core/model';
import type { DrawingEdits } from '../edit/batch/job';
import { NOTE_ASK, NOTE_BARE, NOTE_NO_FRAME, type PdfRange, type PdfTarget, PdfError, modelPaper, pdfNotes, usesOutsideFiles } from './pdf-rules';
import { outputName } from './rules';
import { StoredShx } from './fonts';

/** 「배치 모두」로 그릴 배치: 모형 밖 배치를 탭 순서대로, 그림이 없는 배치는 뺀다 */
export function drawnLayouts(doc: CadDocument, modelDrawn: boolean): Layout[] {
  return doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE && layoutHasDrawing(doc, l, modelDrawn)).sort((a, b) => a.tabOrder - b.tabOrder);
}

/** 엔진 중 PDF 만들기에 쓰는 것(app/engine.ts EngineClient) */
export type PdfEngine = Pick<EngineClient, 'open' | 'build' | 'closeDoc' | 'shx' | 'cancel'> & Partial<Pick<EngineClient, 'modelSheets'>>;

export interface PdfResult {
  blob: Blob;
  /** 저장 이름(원래 이름 + .pdf) */
  name: string;
  /** 쪽 수 */
  pages: number;
  /** 실제로 그린 범위(그림이 있는 배치가 없으면 모형) */
  range: PdfRange;
  /** 알림 글(사전에 있는 원문 — pdf-rules.ts pdfNotes) */
  notes: string[];
}

/** 출력 길(PlotHost)의 가벼운 호스트 — 도면 하나 동안 */
class PdfHost implements PlotHost {
  readonly docs: DocState[] = [];
  readonly edits = { flush: async (): Promise<void> => {} };
  // 화면 범위(모형·배치 「화면표시」)는 이 쪽이 쓰지 않는다 — 부르면 빈 사각형
  readonly view = { renderer: NO_RENDERER, requestRender: () => {}, visibleWorld: (): [number, number, number, number] => [0, 0, 0, 0] };

  constructor(readonly engine: PdfEngine) {}

  /** 공간 장면이 없으면 워커에서 그려 온다(편집기 App.ensureScene과 같다 — 진행 상자·외부 참조 범위 없이) */
  async ensureScene(st: DocState, space: string): Promise<void> {
    const key = tableKey(space);
    if (st.scenes.has(key)) return;
    const msg = await this.engine.build(st.docId, key);
    // 그리는 사이 이 도면을 끝냈으면(실패로 놓음) 장면을 붙이지 않는다
    if (this.docs.includes(st)) st.addScene(NO_RENDERER, msg, key);
  }
}

/** 열기 진행(단계·몫) → 파일 진행 몫: 읽기 0~0.45, 글꼴 모름(−1 — 714차), 모형 장면 0.5~0.7, 문서 0.7~0.8 */
function openShare(stage: string, f: number): number {
  const x = Math.min(1, Math.max(0, f));
  if (stage === 'read') return x * 0.45;
  if (stage === 'fonts') return -1;
  if (stage === 'build') return 0.5 + x * 0.2;
  if (stage === 'document') return 0.7 + x * 0.1;
  return 0.7;
}

export class PdfMaker {
  /** 끊은 횟수 — 만들기는 시작 때 쥔 값이 글꼴 읽기 뒤 달라졌으면 끊긴 것(679차) */
  private cancels = 0;

  /** fonts: 보관한 SHX 글꼴 넣기(처음 만들 때 한 번 — 732차 버전 변환과 같은 fonts.ts) */
  constructor(
    private readonly engine: PdfEngine,
    private readonly fonts = new StoredShx(engine),
  ) {}

  /**
   * 돌던 만들기를 멈춘다(674차 — 비우기·다시 처리): 엔진이 워커를 껐으면 다음 파일에 글꼴을 새 워커에 다시 넣는다.
   * 679차: 보관 글꼴을 읽는 중(엔진 요청 전 — 끊을 요청이 없음)이면 그 만들기는 읽은 뒤 열기를 보내지 않고 끝낸다
   */
  cancel(): void {
    this.cancels++;
    if (this.engine.cancel()) this.fonts.lost();
  }

  /**
   * 파일 하나를 PDF로. data는 워커로 옮긴다. edits는 글을 바꾼 뒤 만든다(790차). into를 주면 그 PDF에 쪽을 잇고 blob은 비운다(여러 도면을 한 PDF로 — 795차).
   * bound = 외부 참조를 묶은 사본(글도 바꾼 것)의 바이트. 묶을 것이 없으면 null이고 읽은 도면을 그대로 그린다(802차). 실패는 PdfError(읽기 실패는 opened 거짓)
   */
  async make(file: Pick<File, 'name' | 'size'>, data: ArrayBuffer, target: PdfTarget, progress: (f: number) => void, edits?: DrawingEdits, into?: PdfWriter, bound?: (doc: CadDocument) => Promise<ArrayBuffer | null>): Promise<PdfResult> {
    const mine = this.cancels;
    await this.fonts.ready();
    if (mine !== this.cancels) throw new PdfError('worker', '', false);
    let opened: OpenResult;
    try {
      const told = (stage: string, f: number): void => progress(openShare(stage, f));
      opened = await this.engine.open(file.name, data, told, undefined, undefined, edits);
      const whole = await bound?.(opened.doc);
      if (whole) {
        this.engine.closeDoc(opened.docId);
        opened = await this.engine.open(file.name, whole, told);
      }
    } catch (e) {
      throw new PdfError(e instanceof EngineError ? e.code : 'internal', e instanceof Error ? e.message : String(e), false);
    }
    const host = new PdfHost(this.engine);
    const st = new DocState(opened.docId, opened.doc, file.name, file.size, opened.readMs);
    host.docs.push(st);
    try {
      st.addScene(NO_RENDERER, opened.model, MODEL_SPACE);
      // 배치마다 0.8~0.94, PDF 쓰기는 모름(끝 1은 차례가 매긴다)
      const { pages, range, names, said } = await this.draw(host, st, target, progress);
      if (!pages.length) throw new PdfError('pdf.empty', '', true);
      progress(-1);
      const own = into ?? (names ? new PdfWriter(this.engine) : null);
      if (own) for (const [i, p] of pages.entries()) await own.add(p, undefined, names?.[i]);
      const blob = into ? new Blob([]) : own ? await own.finish(file.name) : await pdfDocument(pages, file.name, undefined, this.engine);
      const fallback = target.range === 'layouts' && range === 'model';
      return { blob, name: outputName(file.name, 'pdf'), pages: pages.length, range, notes: [...(said ?? []), ...pdfNotes(fallback, st.warnings, usesOutsideFiles(st.doc))] };
    } catch (e) {
      if (e instanceof PdfError) throw e;
      throw new PdfError(e instanceof EngineError ? e.code : 'pdf', e instanceof Error ? e.message : String(e), true);
    } finally {
      // 장면(표시 목록)을 놓고 워커 문서를 닫는다 — 늦게 오는 배치 장면은 붙지 않는다(ensureScene)
      host.docs.length = 0;
      st.dispose(NO_RENDERER);
      this.engine.closeDoc(opened.docId);
    }
  }

  /** 모형에 든 도면의 테두리마다 한 쪽, 번호의 차례로. 테두리로 볼 것이 없으면 쪽이 없다 */
  private async sheets(host: PdfHost, st: DocState, mono: boolean): Promise<{ pages: Page[]; names: string[]; said: string[] }> {
    const { sheets, bare } = (await this.engine.modelSheets?.(st.docId)) ?? { sheets: [], bare: [] };
    const sure = sheets.filter((s) => s.sure);
    const list = byNumber(sure, nameOrder).map((i) => sure[i]!);
    const pages = await sheetPages(host, st, list, PT_PER_MM, setupPageOptions(st.layoutFor(MODEL_SPACE)?.plot, mono));
    return { pages, names: list.map((s) => [s.number, s.name].filter(Boolean).join(' ')), said: pages.length ? [...(sure.length < sheets.length ? [NOTE_ASK] : []), ...(bare.length ? [NOTE_BARE] : [])] : [NOTE_NO_FRAME] };
  }

  /** 쪽 그리기: 「배치 모두」는 그림이 있는 배치마다 그 페이지 설정대로, 없거나 「모형 범위」면 모형 범위를 용지에 맞춰 한 쪽 */
  private async draw(host: PdfHost, st: DocState, target: PdfTarget, progress: (f: number) => void): Promise<{ pages: Page[]; range: PdfRange; names?: string[]; said?: string[] }> {
    const mono = target.color === 'mono';
    let said: string[] = [];
    if (target.range === 'sheets') {
      const got = await this.sheets(host, st, mono);
      if (got.pages.length) return { ...got, range: 'sheets' };
      said = got.said;
    }
    const model = st.scenes.get(MODEL_SPACE);
    const layouts = target.range === 'layouts' ? drawnLayouts(st.doc, !!model?.bounds) : [];
    if (layouts.length) {
      const pages: Page[] = [];
      for (const [i, l] of layouts.entries()) {
        const p = await layoutSheet(host, st, l.blockName, PT_PER_MM, setupPageOptions(l.plot, mono));
        if (p) pages.push(p);
        progress(0.8 + (0.14 * (i + 1)) / layouts.length);
      }
      return { pages, range: 'layouts' };
    }
    // 모형 범위: PUBLISH 모형 시트와 같은 설정(범위·용지에 맞춤·여백 5 mm), 색·선가중치는 모형 탭의 페이지 설정
    const setup = st.layoutFor(MODEL_SPACE)?.plot;
    const { paper, landscape } = modelPaper(!!st.units.measurement, model?.bounds ?? null);
    const pages = await drawPages(host, st, { what: 'extents', scale: 'fit', paper, landscape, margin: 5, format: 'pdf', ...setupPlotSettings(setup, mono) }, PT_PER_MM);
    return { pages, range: 'model', said };
  }
}
