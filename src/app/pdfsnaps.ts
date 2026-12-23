/**
 * PDF 밑그림의 객체 스냅 자료를 마련하는 곳(765차): 스냅이 처음 필요할 때 쪽을 워커에서 한 번 읽어 외워 둔다. 읽는 동안에는 그 밑그림에
 * 스냅이 없을 뿐 그리기를 막지 않고, 다 읽으면 커서 자리를 다시 푼다. 읽지 못한 쪽 · 스캔한 그림뿐인 쪽은 조용히 비어 있다.
 *
 * 외운 자료는 파일의 바이트에 매단다: 같은 이름의 파일을 다시 이으면 바이트가 새것이라 저절로 다시 읽고, 옛 자료는 함께 버려진다.
 */
import type { PdfSnapGeo } from '../edit/pdfsnap';
import { pdfKeyHidden } from '../render/build';
import type { PdfSnapAnswer, PdfSnapAsk } from '../worker/pdfsnap.worker';
import type { App } from './app';
import type { DocState } from './docstate';
import type { PdfSnaps } from './pick';
import { pdfFileBytes } from './refs';
import { browserSysvar } from './sysvars';

/** 쪽 하나를 읽는 일. 시험은 워커 없이 바로 읽는 것으로 바꿔 끼운다 */
export const pdfSnapReader: { read: (ask: PdfSnapAsk) => Promise<PdfSnapGeo | null> } = { read: readInWorker };

function readInWorker(ask: PdfSnapAsk): Promise<PdfSnapGeo | null> {
  return new Promise((done) => {
    const w = new Worker(new URL('../worker/pdfsnap.worker.ts', import.meta.url), { type: 'module' });
    const end = (snap: PdfSnapGeo | null): void => {
      w.terminate();
      done(snap);
    };
    // pdf.js가 워커 안에서 보내는 말은 꼴이 다르다
    w.onmessage = (ev: MessageEvent<PdfSnapAnswer>) => {
      if (ev.data && typeof ev.data === 'object' && 'snap' in ev.data) end(ev.data.snap);
    };
    w.onerror = w.onmessageerror = () => end(null);
    // 바이트는 옮기지 않고 복제한다: 여기서도 그 쪽을 다시 그릴 때 쓴다
    w.postMessage(ask);
  });
}

/** 파일 바이트 → 쪽(끈 도면층 포함)의 열쇠 → 자료. null = 읽는 중이거나 잡을 것이 없음 */
const read = new WeakMap<Uint8Array, Map<string, PdfSnapGeo | null>>();
interface Job {
  ask: PdfSnapAsk;
  into: Map<string, PdfSnapGeo | null>;
  key: string;
  app: App;
}
const jobs: Job[] = [];
let busy = false;

/** 맡은 쪽을 하나씩 */
async function work(): Promise<void> {
  if (busy) return;
  busy = true;
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const geo = await pdfSnapReader.read(j.ask).catch(() => null);
    if (!geo?.kind.length) continue;
    j.into.set(j.key, geo);
    j.app.snapsReady();
  }
  busy = false;
}

/** 쪽의 자료. 처음 찾는 쪽이면 읽기를 맡긴다(now면 먼저 맡긴 것보다 앞에) */
function geoOf(app: App, key: string, now: boolean): PdfSnapGeo | null {
  const m = /^pdf:(.*)#(\d+)(?:![^#]*)?$/.exec(key);
  const data = m && pdfFileBytes(m[1]!);
  if (!data) return null;
  let into = read.get(data);
  if (!into) read.set(data, (into = new Map()));
  const got = into.get(key);
  if (got !== undefined) return got;
  into.set(key, null);
  const hidden = pdfKeyHidden(key);
  const job: Job = { ask: { data, page: Number(m[2]), base: document.baseURI, ...(hidden ? { hidden: [...hidden] } : {}) }, into, key, app };
  if (now) jobs.unshift(job);
  else jobs.push(job);
  void work();
  return into.get(key) ?? null;
}

/**
 * PDF 밑그림에 스냅을 거는지. UOSNAP 0은 모든 밑그림에 끔, 1은 모두 켬, 2는 밑그림의 종류마다 제 변수(PDF는 PDFOSNAP)를 따른다 —
 * UOSNAP이 PDFOSNAP보다 앞선다(Autodesk 도움말 PDFOSNAP · UOSNAP)
 */
export function pdfSnapOn(): boolean {
  const all = browserSysvar('UOSNAP');
  return all === 2 ? browserSysvar('PDFOSNAP') !== 0 : all !== 0;
}

/** 고르기(Picker.underlays)가 쓰는 원천: 그려진 쪽에만 */
export function pdfSnaps(app: App): () => ((key: string) => PdfSnaps | null) | null {
  const of = (key: string): PdfSnaps | null => {
    const size = key ? app.pdfPages.get(key) : undefined;
    const geo = size ? geoOf(app, key, true) : null;
    return size && geo ? { geo, size } : null;
  };
  return () => (app.pdfPages.size && pdfSnapOn() ? of : null);
}

/**
 * 점을 묻기 시작할 때 화면(visible, 없으면 공간 전체)에 보이는 PDF 쪽을 미리 읽는다. 휴대폰은 커서가 없어 첫 누름이 곧 찍는 점이라, 누른 뒤에 읽기 시작하면
 * 그 점에는 스냅이 걸리지 않는다
 */
export function warmPdfSnaps(app: App, st: DocState, space: string, visible?: () => readonly [number, number, number, number]): void {
  if (!app.pdfPages.size || !pdfSnapOn()) return;
  const view = visible?.();
  for (const { key, ox, oy, verts } of st.scenes.get(space)?.source.images ?? []) {
    if (!app.pdfPages.has(key)) continue;
    if (view) {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i + 1 < verts.length; i += 4) {
        x0 = Math.min(x0, verts[i]! + ox);
        x1 = Math.max(x1, verts[i]! + ox);
        y0 = Math.min(y0, verts[i + 1]! + oy);
        y1 = Math.max(y1, verts[i + 1]! + oy);
      }
      if (x0 > view[2] || x1 < view[0] || y0 > view[3] || y1 < view[1]) continue;
    }
    geoOf(app, key, false);
  }
}
