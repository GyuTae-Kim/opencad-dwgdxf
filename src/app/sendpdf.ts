/** 보낼 묶음의 PDF에 그릴 그림과 PDF 밑그림을 엔진과 출력에 빌려준다(795차). 열린 도면에 이어 둔 그림과 섞이지 않게 이름이 따로다(sendset.ts lentName) */
import type { NeedFile } from '../edit/batch/pack';
import { pdfPageNumber } from '../render/build';
import type { BatchFile } from './batchrun';
import type { EngineClient } from './engine';
import { lendImage } from './refs';

/** 한 변의 가장 큰 화소 수. 넘으면 줄여 그린다(편집기의 그림과 같은 한도) */
const MOST = 8192;
const pages = new Map<string, readonly [number, number]>();

/** 빌려준 그림을 거둔다 */
export function giveBack(lent: ReadonlySet<string>): void {
  for (const k of lent) {
    lendImage(k, null);
    pages.delete(k);
  }
}

/** 그린 것의 수. 풀지 못하는 형식(TIFF 따위)과 깨진 파일은 자리만 그려진다 */
export async function lendAll(engine: Pick<EngineClient, 'images'>, list: readonly { need: NeedFile; file: BatchFile; name: string }[], lent: Set<string>): Promise<number> {
  let n = 0;
  const failed = new Set<string>();
  for (const { need, file, name } of list) {
    const key = need.kind === 'pdf' ? `pdf:${name}#${pdfPageNumber(need.page ?? '')}` : name;
    if (!lent.has(key) && !failed.has(key))
      try {
        if (need.kind === 'pdf') {
          const r = await import('./pdfraster');
          const { pdf, close } = await r.openPdf(new Uint8Array(await file.arrayBuffer()));
          try {
            const page = await r.rasterPage(pdf, pdfPageNumber(need.page ?? ''), 4096, undefined);
            if (!page) throw new Error('page');
            lendImage(key, page.bitmap);
            pages.set(key, [page.width, page.height]);
          } finally {
            void close();
          }
        } else if (need.kind === 'image') {
          const bmp = await createImageBitmap(new Blob([await file.arrayBuffer()]));
          const k = MOST / Math.max(bmp.width, bmp.height);
          lendImage(key, k < 1 ? await createImageBitmap(bmp, { resizeWidth: Math.max(1, Math.round(bmp.width * k)), resizeHeight: Math.max(1, Math.round(bmp.height * k)), resizeQuality: 'high' }) : bmp);
        } else throw new Error(need.kind);
        lent.add(key);
      } catch {
        failed.add(key);
      }
    if (lent.has(key)) n++;
  }
  engine.images([...lent], new Map([...pages].filter(([k]) => lent.has(k))));
  return n;
}
