/**
 * 엔진 워커의 변환 갈래(convert — DWG 버전 변환 쪽): 열기와 같은 읽기, 저장과 같은 쓰기를 장면·문서 보내기 없이 하고 문서를 남기지 않는다.
 * 읽기 실패는 엔진 오류 코드, 쓰기 실패는 'write'(메모리 실패는 메인이 'memory'로). EngineClient.convert는 가짜 Worker 다리로 진짜 처리기에 잇는다.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineClient, EngineError } from '../../src/app/engine';
import { readCadFile } from '../../src/io/index';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';

/** 쓰기에서 던질 글(없으면 진짜 쓰기) */
const writeFault: { message?: string } = {};
vi.mock('../../src/io/dwg/index', async (orig) => {
  const real = await orig<typeof import('../../src/io/dwg/index')>();
  return {
    ...real,
    writeDwg: (...args: Parameters<typeof real.writeDwg>) => {
      if (writeFault.message) throw new Error(writeFault.message);
      return real.writeDwg(...args);
    },
  };
});

const SAMPLE = readFileSync(new URL('../../public/samples/opencad-sample.dxf', import.meta.url));
const posted: FromWorker[] = [];
let workerSelf: { onmessage: (ev: { data: ToWorker }) => Promise<void>; postMessage: (m: FromWorker) => void };
const send = (m: ToWorker) => workerSelf.onmessage({ data: m });
const bytes = () => new Uint8Array(SAMPLE).slice().buffer as ArrayBuffer;
const of = <T extends FromWorker['type']>(type: T) => posted.filter((m): m is Extract<FromWorker, { type: T }> => m.type === type);

beforeAll(async () => {
  workerSelf = { postMessage: (m: FromWorker) => void posted.push(m) } as typeof workerSelf;
  vi.stubGlobal('self', workerSelf);
  await import('../../src/worker/engine.worker');
});

// 처리기는 보낼 때마다 전역 self를 읽는다: 시험마다 같은 가짜 self를 다시 걸고, 끝에 가짜 Worker(bridge)와 함께 되돌린다(462차 격리)
beforeEach(() => void vi.stubGlobal('self', workerSelf));

afterEach(() => {
  posted.length = 0;
  writeFault.message = undefined;
  vi.unstubAllGlobals();
});

describe('워커 convert', () => {
  it('DXF → DWG 2010: 읽기 진행·쓰기 시작을 알리고, 읽은 형식·버전과 쓴 바이트를 보낸다 — 장면·문서는 보내지 않고 남기지 않는다', async () => {
    const source = readCadFile(new Uint8Array(SAMPLE), 'opencad-sample.dxf');
    await send({ type: 'convert', id: 1, name: 'opencad-sample.dxf', data: bytes(), format: 'dwg', version: 'AC1024' });
    const stages = of('progress').map((p) => p.stage);
    expect(stages[0]).toBe('read');
    expect(stages.at(-1)).toBe('write');
    expect(posted.some((m) => m.type === 'scene' || m.type === 'document' || m.type === 'partial' || m.type === 'docpart')).toBe(false);
    const [done] = of('converted');
    expect(done).toMatchObject({ id: 1, source: { format: 'dxf', version: source.version, binary: false } });
    expect(Array.isArray(done!.warnings)).toBe(true);
    const back = readCadFile(new Uint8Array(done!.data), 'x.dwg');
    expect([back.format, back.version]).toEqual(['dwg', 'AC1024']);
    expect(back.entityIndex.size).toBeGreaterThan(0);
    // 워커 문서 목록에 남지 않았다(이 파일에서 처음 만든 문서 번호 1로 저장하면 없다)
    posted.length = 0;
    await send({ type: 'save', id: 2, docId: 1, format: 'dxf', version: 'AC1032' });
    expect(of('error')).toEqual([{ type: 'error', id: 2, code: 'internal', message: '문서가 없습니다' }]);
  });

  it('DWG → DXF R12: 원본 DWG 판을 알리고 R12 DXF를 쓴다', async () => {
    await send({ type: 'convert', id: 3, name: 'a.dxf', data: bytes(), format: 'dwg', version: 'AC1018' });
    const dwg = of('converted')[0]!.data;
    posted.length = 0;
    await send({ type: 'convert', id: 4, name: 'a.dwg', data: dwg, format: 'dxf', version: 'AC1009' });
    const [done] = of('converted');
    expect(done!.source).toEqual({ format: 'dwg', version: 'AC1018', binary: false });
    expect(readCadFile(new Uint8Array(done!.data), 'a.dxf').version).toBe('AC1009');
  });

  it('읽지 못하는 파일은 엔진 오류 코드로 끝나고 결과는 없다', async () => {
    await send({ type: 'convert', id: 5, name: 'note.dwg', data: new TextEncoder().encode('hello').buffer as ArrayBuffer, format: 'dwg', version: 'AC1024' });
    expect(of('converted')).toEqual([]);
    expect(of('error')).toEqual([{ type: 'error', id: 5, code: 'file.unrecognized', message: expect.any(String) }]);
    posted.length = 0;
    await send({ type: 'convert', id: 6, name: 'empty.dxf', data: new ArrayBuffer(0), format: 'dxf', version: 'AC1032' });
    expect(of('error')[0]?.code).toBe('file.empty');
  });

  it('쓰기에서 멈추면 code write(읽기는 됐다 — 쓰기 시작 알림 뒤)', async () => {
    writeFault.message = 'writer exploded';
    await send({ type: 'convert', id: 7, name: 'a.dxf', data: bytes(), format: 'dwg', version: 'AC1024' });
    expect(of('progress').at(-1)?.stage).toBe('write');
    expect(of('error')).toEqual([{ type: 'error', id: 7, code: 'write', message: 'writer exploded' }]);
  });
});

describe('EngineClient.convert', () => {
  /** 가짜 Worker: 보내기는 진짜 처리기로, 처리기의 보내기는 이 워커의 onmessage로 */
  function bridge(): { sent: ToWorker[]; transfers: Transferable[][] } {
    const sent: ToWorker[] = [];
    const transfers: Transferable[][] = [];
    class FakeWorker {
      onmessage?: (ev: { data: FromWorker }) => void;
      onerror = null;
      onmessageerror = null;
      constructor() {
        workerSelf.postMessage = (m) => queueMicrotask(() => this.onmessage?.({ data: m }));
      }
      postMessage(m: ToWorker, transfer: Transferable[] = []) {
        sent.push(m);
        transfers.push(transfer);
        queueMicrotask(() => void workerSelf.onmessage({ data: m }));
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', FakeWorker);
    return { sent, transfers };
  }

  it('결과(바이트·경고·읽은 형식)를 돌려주고 파일 버퍼를 옮김 목록에 넣는다, 진행은 read → write', async () => {
    const { sent, transfers } = bridge();
    const engine = new EngineClient('fonts/');
    const data = bytes();
    const stages: string[] = [];
    const res = await engine.convert('s.dxf', data, { format: 'dxf', version: 'AC1015' }, (s) => stages.push(s));
    expect(res.source.format).toBe('dxf');
    expect(readCadFile(res.data, 's.dxf').version).toBe('AC1015');
    expect(stages[0]).toBe('read');
    expect(stages.at(-1)).toBe('write');
    const i = sent.findIndex((m) => m.type === 'convert');
    expect(transfers[i]).toEqual([data]);
  });

  it('읽기 오류는 그 코드, 쓰기의 메모리 실패는 memory(이미 있는 안내 글)', async () => {
    bridge();
    const engine = new EngineClient('fonts/');
    const bad = await engine.convert('x.dwg', new ArrayBuffer(0), { format: 'dwg', version: 'AC1024' }).catch((e: unknown) => e);
    expect(bad).toBeInstanceOf(EngineError);
    expect((bad as EngineError).code).toBe('file.empty');
    writeFault.message = 'Array buffer allocation failed';
    const oom = await engine.convert('s.dxf', bytes(), { format: 'dwg', version: 'AC1024' }).catch((e: unknown) => e);
    expect((oom as EngineError).code).toBe('memory');
    writeFault.message = 'bad table';
    const write = await engine.convert('s.dxf', bytes(), { format: 'dwg', version: 'AC1024' }).catch((e: unknown) => e);
    expect([(write as EngineError).code, (write as EngineError).message]).toEqual(['write', 'bad table']);
  });
});
