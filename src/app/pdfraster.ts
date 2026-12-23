/**
 * PDF 페이지를 그림으로(PDF 언더레이용). pdf.js(Apache-2.0)는 PDF를 연결할 때만 불러온다.
 * 배경은 투명하게 그린다: AutoCAD처럼 PDF의 흰 바탕 대신 도면 배경이 보인다.
 */
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

/** 그림 해상도(인치당 화소) 상한 */
const MAX_DPI = 200;

export interface PdfPageRaster {
  bitmap: ImageBitmap;
  /** 페이지 폭·높이(인치) */
  width: number;
  height: number;
}

/** PDF를 연다. 다 쓰면 close()로 워커 자원을 놓는다. 문서가 없는 워커에서는 앱의 주소(at)를 준다 */
export async function openPdf(data: Uint8Array, opt: { fontExtraProperties?: boolean; disableFontFace?: boolean; useSystemFonts?: boolean; useWorkerFetch?: boolean; maxImageSize?: number; verbosity?: number } = {}, at?: string): Promise<{ pdf: PDFDocumentProxy; close: () => Promise<void> }> {
  // pdf.js가 버퍼를 넘겨받으므로 복사본을 준다
  const base = new URL('pdfjs/', at ?? document.baseURI).href;
  const task = getDocument({
    data: data.slice(),
    standardFontDataUrl: base + 'standard_fonts/',
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    wasmUrl: base + 'wasm/',
    iccUrl: base + 'iccs/',
    ...opt,
  });
  return { pdf: await task.promise, close: () => task.destroy() };
}

/** PDF 도면층(선택 내용 그룹): 식별자·이름·처음 보임 */
export interface PdfLayer {
  id: string;
  name: string;
  visible: boolean;
}

/** PDF의 도면층 목록(선택 내용이 없으면 빈 배열) */
export async function pdfLayers(pdf: PDFDocumentProxy): Promise<PdfLayer[]> {
  const cfg = await pdf.getOptionalContentConfig();
  const out: PdfLayer[] = [];
  for (const [id, g] of cfg as Iterable<[string, { name?: string | null; visible?: boolean }]>) out.push({ id: String(id), name: String(g?.name ?? id), visible: g?.visible !== false });
  return out;
}

/**
 * 페이지(1부터)를 긴 변 maxPx 화소 이하로 그린다. hidden은 끌 PDF 도면층 식별자 — 있으면(빈 모음도) 나머지는 모두 켠다, 없으면 PDF 기본 표시.
 * 없는 페이지면 null. 705차: 전에는 빈 모음(PDFLAYERS로 모두 켠 재지정)을 PDF 기본으로 그려 기본에서 숨은 도면층이 그대로 숨었다
 * (Autodesk 「Underlay Layers Dialog Box」 — 「When a layer is on it is visible and available for plotting.」)
 */
export async function rasterPage(pdf: PDFDocumentProxy, pageNo: number, maxPx: number, hidden?: ReadonlySet<string>): Promise<PdfPageRaster | null> {
  if (pageNo < 1 || pageNo > pdf.numPages) return null;
  let optionalContentConfigPromise: ReturnType<PDFDocumentProxy['getOptionalContentConfig']> | undefined;
  if (hidden) {
    const cfg = await pdf.getOptionalContentConfig();
    for (const [id] of cfg as Iterable<[string, unknown]>) cfg.setVisibility(id, !hidden.has(String(id)));
    optionalContentConfigPromise = Promise.resolve(cfg);
  }
  const page = await pdf.getPage(pageNo);
  try {
    const base = page.getViewport({ scale: 1 });
    // pdf.js 축척 1 = PDF 단위(1/72인치)
    const width = base.width / 72;
    const height = base.height / 72;
    const scale = Math.min(MAX_DPI / 72, maxPx / Math.max(base.width, base.height, 1));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    // pdf.js가 만드는 문맥은 알파가 없어 투명 배경이 검게 된다: 알파 있는 문맥을 직접 준다
    const ctx = canvas.getContext('2d', { alpha: true })!;
    await page.render({ canvas: null, canvasContext: ctx, viewport: vp, background: 'rgba(0,0,0,0)', optionalContentConfigPromise }).promise;
    const bitmap = await createImageBitmap(canvas);
    canvas.width = canvas.height = 0;
    return { bitmap, width, height };
  } finally {
    page.cleanup();
  }
}
