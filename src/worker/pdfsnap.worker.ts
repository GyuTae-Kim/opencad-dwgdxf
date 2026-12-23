/// <reference lib="webworker" />
/**
 * PDF 밑그림의 객체 스냅 자료를 만드는 워커(765차): 한 쪽에서 그은 선을 읽어(app/pdfvector.ts) 조각과 상자 나무로 묶는다(edit/pdfsnap.ts).
 * 쪽마다 한 번 띄우고 다 쓰면 끈다. pdf.js도 이 워커 안에서 돈다(창이 없으면 제 워커를 따로 띄우지 않는다).
 */
import { extractPdfPage } from '../app/pdfvector';
import { type PdfSnapGeo, pdfSnapGeo } from '../edit/pdfsnap';

declare const self: DedicatedWorkerGlobalScope;

export interface PdfSnapAsk {
  data: Uint8Array;
  page: number;
  /** 끈 PDF 도면층(없으면 PDF 기본 표시) */
  hidden?: string[];
  /** 앱의 주소(pdf.js가 받는 글꼴 자료의 자리) */
  base: string;
}
export interface PdfSnapAnswer {
  /** 읽지 못했으면 null */
  snap: PdfSnapGeo | null;
}

const answer = (snap: PdfSnapGeo | null): void => self.postMessage({ snap } satisfies PdfSnapAnswer, snap ? Object.values(snap).map((a) => a.buffer) : []);

self.onmessage = (ev: MessageEvent<PdfSnapAsk>) => {
  // pdf.js가 저에게 보내는 말은 꼴이 다르다
  if (!ev.data?.base) return;
  const { data, page, hidden, base } = ev.data;
  extractPdfPage(data, page, { strokes: true, base, ...(hidden ? { hidden: new Set(hidden) } : {}) }).then(
    (r) => answer(pdfSnapGeo(r.page)),
    () => answer(null),
  );
};
