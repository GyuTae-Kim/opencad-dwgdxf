/**
 * DWG PDF 변환 쪽 화면: dwg-pdf-converter/index.html의 정적 틀에 공통 몸(tool.ts — 파일 넣기·차례·결과 목록·ZIP·알림)을 붙인다.
 * 이 쪽 것: 출력 범위(name=range — 배치 모두·모형 범위)와 색(name=color — 도면 설정 그대로·흑백) 고르기, 결과 줄의 「n쪽 · 크기」,
 * 그린 것과 다를 수 있는 것의 알림(모형 범위로 대신함·외부 참조·이미지·글꼴 — pdf-rules.ts pdfNotes).
 */
import { formatBytes, h } from '../app/ui/dom';
import { FileQueue } from './queue';
import type { PdfMaker, PdfResult } from './pdf-make';
import { COLOR_LABEL, DEFAULT_PDF, PdfError, type PdfTarget, RANGE_LABEL, pdfFailure, pdfTarget, pdfZipName } from './pdf-rules';
import { type FileTool, mountFileTool } from './tool';

export type PdfPage = FileTool<PdfTarget, PdfResult>;

/** PDF 만들기 중 이 화면이 쓰는 것(pdf-make.ts PdfMaker.make) */
export type PdfWork = Pick<PdfMaker, 'make'> & { cancel?(): void };

/**
 * PDF 만들기를 처음 부를 때 받는다: 편집기 출력 길(app/plotpages.ts·export.ts — 편집기와 함께 쓰는 큰 조각)을 쪽 첫 화면에서 받지 않게.
 * 받지 못하면(인터넷 끊김·새 배포 뒤 옛 조각) 그 파일은 「도면 처리 모듈을 불러오지 못했습니다」(worker_load — 읽기 실패와 같은 안내)로 끝나고, 다음 파일에서 다시 받는다
 * 679차: 받는 중에 끊으면(비우기·다시 처리) 그 만들기는 받은 뒤 넘기지 않고 끝낸다 — 끊을 엔진 요청이 아직 없어, 전에는 받기가 끝나면
 * 버려진 차례의 열기를 보냈고 차례가 그 변환 끝을 기다렸다. 받은 조각은 다음 파일이 그대로 쓴다
 */
export function lazyWork(load: () => Promise<PdfWork>): PdfWork {
  let ready: Promise<PdfWork> | undefined;
  // 받은 PDF 만들기(끊기를 넘길 곳 — 받기 전이면 돌던 엔진 일이 없다)
  let loaded: PdfWork | undefined;
  // 끊은 횟수 — 만들기는 시작 때 쥔 값이 받은 뒤 달라졌으면 끊긴 것
  let cancels = 0;
  return {
    make: async (file, data, target, progress) => {
      const mine = cancels;
      const work = (loaded = await (ready ??= load().catch((e: unknown) => {
        ready = undefined;
        throw new PdfError('worker_load', e instanceof Error ? e.message : String(e), false);
      })));
      if (mine !== cancels) throw new PdfError('worker', '', false);
      return work.make(file, data, target, progress);
    },
    cancel: () => {
      cancels++;
      loaded?.cancel?.();
    },
  };
}

export function mountPdfConverter(root: HTMLElement, maker: PdfWork): PdfPage {
  const ranges = [...root.querySelectorAll<HTMLInputElement>('input[name="range"]')];
  const colors = [...root.querySelectorAll<HTMLInputElement>('input[name="color"]')];
  const selected = (): PdfTarget => pdfTarget(ranges.find((r) => r.checked)?.value ?? DEFAULT_PDF.range, colors.find((r) => r.checked)?.value ?? DEFAULT_PDF.color);

  return mountFileTool<PdfTarget, PdfResult>(root, {
    page: 'dwg-pdf-converter',
    queue: (hooks) => new FileQueue<PdfTarget, PdfResult>((file, data, t, progress) => maker.make(file, data, t, progress), pdfFailure, selected(), hooks),
    selected,
    same: (a, b) => a.range === b.range && a.color === b.color,
    inputs: [...ranges, ...colors],
    // 옮길 낱말(범위·색 이름)은 마디를 나눈다 — 한 글로 이으면 번역층이 이름까지 틀 자리 값으로 남긴다
    title: (t) => [h('span', {}, 'PDF로 변환'), ' — ', h('span', {}, RANGE_LABEL[t.range]), ' · ', h('span', {}, COLOR_LABEL[t.color])],
    summary: (r) => `${r.pages}쪽`,
    meta: (r) => formatBytes(r.blob.size),
    extra: (r) => r.notes.map((n) => h('p', { class: 'cv-file-note' }, n)),
    zipName: pdfZipName,
    format: () => 'pdf',
    abort: () => maker.cancel?.(),
  });
}
