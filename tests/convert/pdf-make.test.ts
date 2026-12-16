/**
 * DWG PDF 변환의 PDF 만들기(src/convert/pdf-make.ts)를 진짜 처리기로: 가짜 Worker 다리로 진짜 엔진 워커(열기·배치 그리기·닫기)에 잇고,
 * 예제 도면(public/samples/opencad-sample.dxf)에서 「배치 모두」·「모형 범위」·「흑백」 PDF를 만들어 쪽 수·용지 크기·색 연산자를 PDF 바이트에서 읽는다.
 * 그림이 있는 배치가 없으면 모형 범위로 대신하고 알리는 것, 빈 도면·읽지 못하는 파일의 실패, 파일마다 워커 문서를 닫는 것도 본다.
 * 글꼴 받기는 가짜 fetch가 거절한다(망을 부르지 않는다 — 대체 글꼴로 그리고 알림이 붙는다).
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineClient } from '../../src/app/engine';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { writeDxf } from '../../src/io/dxf/writer';
import { PdfMaker, type PdfResult } from '../../src/convert/pdf-make';
import { NOTE_FALLBACK, NOTE_FONT, PdfError } from '../../src/convert/pdf-rules';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';

const SAMPLE = readFileSync(new URL('../../public/samples/opencad-sample.dxf', import.meta.url));
let workerSelf: { onmessage: (ev: { data: ToWorker }) => Promise<void>; postMessage: (m: FromWorker) => void };
const sent: ToWorker[] = [];

/** 가짜 Worker: 보내기는 진짜 처리기로, 처리기의 보내기는 이 워커의 onmessage로(tests/convert/worker.test.ts와 같은 다리) */
class FakeWorker {
  onmessage?: (ev: { data: FromWorker }) => void;
  onerror = null;
  onmessageerror = null;
  constructor() {
    workerSelf.postMessage = (m) => queueMicrotask(() => this.onmessage?.({ data: m }));
  }
  postMessage(m: ToWorker) {
    sent.push(m);
    queueMicrotask(() => void workerSelf.onmessage({ data: m }));
  }
  terminate() {}
}

const stub = () => {
  vi.stubGlobal('self', workerSelf);
  vi.stubGlobal('Worker', FakeWorker);
  // 글꼴 조각 받기는 거절(망 없음) — 워커가 대체 글꼴로 그리고 font.unavailable을 남긴다
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline (test)')));
};

beforeAll(async () => {
  workerSelf = { postMessage: () => {} } as unknown as typeof workerSelf;
  stub();
  await import('../../src/worker/engine.worker');
});
// 처리기는 보낼 때마다 전역 self를 읽는다: 시험마다 같은 가짜를 다시 걸고 끝에 되돌린다(462차 격리)
beforeEach(stub);
afterEach(() => {
  sent.length = 0;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => vi.unstubAllGlobals());

const file = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name);
const sample = () => file('opencad-sample.dxf', new Uint8Array(SAMPLE));
const make = async (maker: PdfMaker, f: File, range: 'layouts' | 'model', color: 'drawing' | 'mono' = 'drawing', progress: number[] = []) => maker.make(f, await f.arrayBuffer(), { range, color }, (x) => progress.push(x));

/** PDF 바이트 → 쪽 크기(pt)·쪽 수·쪽 내용(풀어 읽은 글) */
async function readPdf(r: PdfResult): Promise<{ count: number; boxes: [number, number][]; contents: string[]; text: string }> {
  const bytes = new Uint8Array(await r.blob.arrayBuffer());
  const text = Buffer.from(bytes).toString('latin1');
  const count = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(text)![1]);
  const boxes = [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);
  const contents: string[] = [];
  for (const m of text.matchAll(/<< \/Length (\d+)( \/Filter \/FlateDecode)? >>\nstream\n/g)) {
    const at = m.index! + m[0].length;
    const raw = bytes.subarray(at, at + Number(m[1]));
    const body = (m[2] ? inflateSync(raw) : Buffer.from(raw)).toString('latin1');
    // 쪽 내용은 흰 바탕 칠하기로 시작한다(pdfContent)
    if (body.startsWith('1 1 1 rg')) contents.push(body);
  }
  return { count, boxes, contents, text };
}

/** 내용의 색 연산자(RG·rg) 값 */
const colors = (content: string) => [...content.matchAll(/(?:^|\s)([\d.]+) ([\d.]+) ([\d.]+) (RG|rg)\b/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
const A3 = [1190.55, 841.89];

describe('PDF 만들기(진짜 처리기)', () => {
  it('배치 모두: 예제 도면의 그림 있는 배치 「A3 도면」 하나를 그 페이지 설정 용지(A3 가로)로 — 빈 Layout1은 넣지 않고, 끝나면 워커 문서를 닫는다', async () => {
    const engine = new EngineClient('fonts/');
    const closed = vi.spyOn(engine, 'closeDoc');
    const progress: number[] = [];
    const r = await make(new PdfMaker(engine), sample(), 'layouts', 'drawing', progress);
    expect([r.name, r.pages, r.range]).toEqual(['opencad-sample.pdf', 1, 'layouts']);
    expect(r.blob.type).toBe('application/pdf');
    const pdf = await readPdf(r);
    expect(pdf.count).toBe(1);
    expect(pdf.boxes).toEqual([A3]);
    expect(pdf.text).toContain('/Title (opencad-sample.dxf)');
    // 도면층은 PDF 도면층(OCG)으로
    expect(pdf.text).toContain('/OCProperties');
    // 열기 → 배치 장면 그리기(배치 블록) → 닫기
    expect(sent.filter((m) => m.type === 'build').map((m) => (m as { space: string }).space)).toContain('*PAPER_SPACE0');
    const open = sent.find((m) => m.type === 'open')!;
    expect(open).toBeTruthy();
    expect(closed).toHaveBeenCalledTimes(1);
    // 진행 몫은 늘기만 하고 1 밑(끝 1은 차례가 매긴다), 글꼴 받기·PDF 쓰기는 모름(−1 — 714차)
    const known = progress.filter((p) => p >= 0);
    expect(known.length).toBeGreaterThan(3);
    expect(known.every((p, i) => p >= (known[i - 1] ?? 0) && p < 1), progress.join(' ')).toBe(true);
    expect([progress.filter((p) => p < 0).length, progress.at(-1)]).toEqual([2, -1]);
    // 글꼴을 받지 못하면 대체 글꼴로 그리고 알린다
    expect(r.notes).toEqual([NOTE_FONT]);
  });

  it('도면 설정 그대로는 도면 색, 흑백은 모든 색 연산자가 검정(흰 바탕 칠하기 밖) — monochrome.ctb와 같다', async () => {
    const maker = new PdfMaker(new EngineClient('fonts/'));
    const color = (await readPdf(await make(maker, sample(), 'layouts', 'drawing'))).contents.flatMap(colors);
    expect(color.some(([r, g, b]) => r !== g || g !== b), '도면 색(시험 전제)').toBe(true);
    for (const range of ['layouts', 'model'] as const) {
      const mono = await readPdf(await make(maker, sample(), range, 'mono'));
      expect(mono.contents).toHaveLength(1);
      const ops = colors(mono.contents[0]!);
      // 첫 연산자는 흰 바탕, 나머지는 모두 검정
      expect(ops[0]).toEqual([1, 1, 1]);
      expect(ops.length).toBeGreaterThan(5);
      expect(ops.slice(1).filter(([r, g, b]) => r || g || b), range).toEqual([]);
    }
  });

  it('모형 범위: 모형 공간 범위를 A3(미터 도면) 한 쪽에 맞춘다 — 방향은 그림 모양대로', async () => {
    const r = await make(new PdfMaker(new EngineClient('fonts/')), sample(), 'model');
    expect([r.pages, r.range]).toEqual([1, 'model']);
    const [box] = (await readPdf(r)).boxes;
    expect([...box!].sort((a, b) => a - b)).toEqual([...A3].sort((a, b) => a - b));
    // 배치 장면은 그리지 않는다
    expect(sent.filter((m) => m.type === 'build')).toEqual([]);
  });

  it('그림이 있는 배치가 없으면 배치 모두도 모형 범위로 대신하고 알린다', async () => {
    const doc = createNewDocument('metric');
    doc.blocks.get(MODEL_SPACE)!.entities.push({ ...entityDefaults(), handle: 'F010', type: 'LINE', start: { x: 0, y: 0, z: 0 }, end: { x: 300, y: 100, z: 0 } } as never);
    const r = await make(new PdfMaker(new EngineClient('fonts/')), file('선.dxf', writeDxf(doc).data), 'layouts');
    expect([r.name, r.pages, r.range]).toEqual(['선.pdf', 1, 'model']);
    // 글꼴 알림(이 시험은 글꼴을 받지 않는다)은 뒤에 붙는다
    expect(r.notes.filter((n) => n !== NOTE_FONT)).toEqual([NOTE_FALLBACK]);
    expect((await readPdf(r)).boxes).toEqual([A3]);
  });

  it('그림이 없는 도면은 pdf.empty(읽기는 됨), 읽지 못하는 파일은 엔진 오류 코드(읽기 실패) — 어느 쪽이든 연 문서는 닫는다', async () => {
    const engine = new EngineClient('fonts/');
    const closed = vi.spyOn(engine, 'closeDoc');
    const maker = new PdfMaker(engine);
    const empty = await make(maker, file('빈.dxf', writeDxf(createNewDocument('metric')).data), 'layouts').catch((e: unknown) => e);
    expect(empty).toBeInstanceOf(PdfError);
    expect([(empty as PdfError).code, (empty as PdfError).opened]).toEqual(['pdf.empty', true]);
    expect(closed).toHaveBeenCalledTimes(1);
    const bad = await make(maker, file('note.dwg', new TextEncoder().encode('hello')), 'layouts').catch((e: unknown) => e);
    expect([(bad as PdfError).code, (bad as PdfError).opened]).toEqual(['file.unrecognized', false]);
    // 열지 못한 문서는 워커가 지웠다 — 닫을 것이 없다
    expect(closed).toHaveBeenCalledTimes(1);
  });
});
