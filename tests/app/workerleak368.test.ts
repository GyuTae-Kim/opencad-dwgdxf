// @vitest-environment jsdom
/**
 * 368차: 367차가 남긴 워커 쪽 문서 남음·응답 없는 보내기 던짐(ROADMAP 「367차에 보고 두 것」 (1)·(3)).
 * 가) 워커 쪽(처리기를 직접 부름 — 가짜 self.postMessage): 열기·받기가 문서를 만든 뒤 실패하면(장면·문서를 옮기지 못함) 그 문서를 워커 문서 목록에서 지운다
 *     (전에는 오류 응답만 보내고 목록에 남아 큰 도면이면 수백 MB가 탭을 닫을 때까지 남았다). 열린 다른 도면의 문서는 그대로.
 * 나) 메인 쪽(가짜 Worker — 보낸 것 목록): 메인이 먼저 끝낸 열기(messageerror·onerror·오류 응답)의 늦은 문서·이미 받은 장면의 docId로 닫기를 보낸다.
 *     늦은 장면은 그리기(build)도 보내 열린 도면의 docId일 수 있어 닫지 않는다(대조).
 * 다) 응답 없는 보내기(hide·images·shx·close·edit)가 던져도(DataCloneError) 부른 자리로 넘기지 않는다 — 편집은 커밋이 끝난 뒤 onEditFailed(다시 맞춤)로.
 *     replace는 그대로 던진다(대조 — 부른 자리 resyncWorkerDoc이 거짓 「다시 맞췄습니다」 알림을 내지 않게).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineClient, EngineError } from '../../src/app/engine';
import { createNewDocument } from '../../src/core/newdoc';
import { writeDxf } from '../../src/io/dxf/writer';
import type { EditOp } from '../../src/edit/session';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';

class FakeWorker {
  static made: FakeWorker[] = [];
  /** 이 갈래 메시지를 보내면 던진다(옮긴 버퍼·복제 못하는 값 흉내) */
  static throwOn: ToWorker['type'] | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onmessageerror: ((ev: MessageEvent) => void) | null = null;
  posted: ToWorker[] = [];
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: ToWorker) {
    if (m.type === FakeWorker.throwOn) throw new DOMException('An ArrayBuffer is detached and could not be cloned.', 'DataCloneError');
    this.posted.push(m);
  }
  terminate() {}
  /** 워커가 보낸 것처럼 */
  send(m: FromWorker) {
    this.onmessage!({ data: m } as MessageEvent<FromWorker>);
  }
  /** 그 갈래로 마지막에 보낸 요청 id */
  idOf(type: 'open' | 'adopt' | 'build'): number {
    return (this.posted.filter((m) => m.type === type).at(-1) as { id: number }).id;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  FakeWorker.made = [];
  FakeWorker.throwOn = null;
});

describe('가) 워커 쪽(처리기를 직접 부름 — 가짜 self.postMessage)', () => {
  const posted: FromWorker[] = [];
  let throwOn: FromWorker['type'] | null = null;
  const fakeSelf = {
    onmessageerror: null,
    postMessage: (m: FromWorker) => {
      if (m.type === throwOn) throw new DOMException('could not be cloned', 'DataCloneError');
      posted.push(m);
    },
  } as unknown as { onmessage: (ev: { data: ToWorker }) => Promise<void> };
  /** 워커 전역(self)을 흉내 내고 워커 모듈을 불러 처리기를 얻는다(모듈은 한 번만 평가 — self는 시험마다 다시 씌움) */
  const worker = async () => {
    vi.stubGlobal('self', fakeSelf);
    await import('../../src/worker/engine.worker');
    return fakeSelf;
  };
  const dxf = () => {
    const r = writeDxf(createNewDocument('metric'), { version: 'AC1032' as never });
    return r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength) as ArrayBuffer;
  };
  const sceneDoc = () => (posted.find((m) => m.type === 'scene') as Extract<FromWorker, { type: 'scene' }>).docId;

  it('열기·받기가 문서를 만든 뒤 장면·문서를 옮기지 못하면 그 문서를 워커 목록에서 지운다 — 열린 다른 도면의 문서는 그대로', async () => {
    const s = await worker();
    /** 워커 목록에 그 문서가 있는가(그리기가 장면을 보내면 있음, 「문서가 없습니다」면 없음) */
    const has = async (docId: number) => {
      posted.length = 0;
      await s.onmessage({ data: { type: 'build', id: 90, docId, space: '*Model_Space' } });
      return posted.some((m) => m.type === 'scene');
    };
    await s.onmessage({ data: { type: 'adopt', id: 1, name: 'a.dxf', doc: createNewDocument('metric') } });
    const kept = sceneDoc();
    posted.length = 0;
    // 장면을 옮기지 못함(장면 앞 — 메인은 그 docId를 받은 적이 없다): 문서 번호는 차례로 늘어 kept+1·kept+2
    throwOn = 'scene';
    await s.onmessage({ data: { type: 'adopt', id: 2, name: 'b.dxf', doc: createNewDocument('metric') } });
    await s.onmessage({ data: { type: 'open', id: 3, name: 'c.dxf', data: dxf() } });
    expect(posted.filter((m) => m.type === 'error').map((m) => (m as { id: number }).id)).toEqual([2, 3]);
    // 장면 뒤 문서를 옮기지 못함(메인은 장면의 docId를 받았지만 오류로 끝낸다)
    throwOn = 'document';
    posted.length = 0;
    await s.onmessage({ data: { type: 'adopt', id: 4, name: 'd.dxf', doc: createNewDocument('metric') } });
    const afterScene = sceneDoc();
    expect(posted.at(-1)).toMatchObject({ type: 'error', id: 4 });
    throwOn = null;
    expect(afterScene).toBe(kept + 3);
    for (const d of [kept + 1, kept + 2, afterScene]) expect(await has(d), `문서 ${d}`).toBe(false);
    expect(posted).toEqual([{ type: 'error', id: 90, code: 'internal', message: '문서가 없습니다' }]);
    expect(await has(kept)).toBe(true);
    await s.onmessage({ data: { type: 'close', docId: kept } });
  });
});

describe('나) 메인 쪽(가짜 Worker — 보낸 것 목록)', () => {
  const closes = (w: FakeWorker) => w.posted.filter((m) => m.type === 'close').map((m) => (m as { docId: number }).docId);
  const scene = (id: number, docId: number, space = '*Model_Space'): FromWorker => ({ type: 'scene', id, docId, space, scene: {} as never });
  const document = (id: number, docId: number): FromWorker => ({ type: 'document', id, docId, doc: createNewDocument('metric'), readMs: 0, streamed: [] });

  it('먼저 끝낸 열기(messageerror)의 늦은 문서는 그 docId로 닫기를 보낸다 — 늦은 장면만으로는 닫지 않음', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const a = c.open('a.dxf', new ArrayBuffer(4)).catch((e: unknown) => e);
    const w = FakeWorker.made[0]!;
    const id = w.idOf('open');
    w.onmessageerror!(new MessageEvent('messageerror'));
    expect(await a).toBeInstanceOf(EngineError);
    w.send(scene(id, 5));
    expect(closes(w)).toEqual([]);
    w.send(document(id, 5));
    expect(closes(w)).toEqual([5]);
  });

  it('장면을 받은 뒤 끝내면(잡히지 않은 워커 예외·장면 뒤 오류 응답) 받은 docId로 닫기를 보낸다', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const a = c.open('a.dxf', new ArrayBuffer(4)).catch((e: unknown) => e);
    const w = FakeWorker.made[0]!;
    w.send(scene(w.idOf('open'), 6));
    w.onerror!(new ErrorEvent('error', { message: 'Uncaught RangeError: x' }));
    expect(((await a) as EngineError).code).toBe('worker');
    expect(closes(w)).toEqual([6]);
    const b = c.adopt('b.dxf', createNewDocument('metric')).catch((e: unknown) => e);
    const bid = w.idOf('adopt');
    w.send(scene(bid, 7));
    w.send({ type: 'error', id: bid, code: 'internal', message: 'could not be cloned' });
    expect(((await b) as EngineError).code).toBe('internal');
    expect(closes(w)).toEqual([6, 7]);
  });

  it('대조: 다 받은 열기·그리기 오류·끝낸 그리기의 늦은 장면은 닫지 않는다(열린 도면의 문서는 그대로)', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const a = c.open('a.dxf', new ArrayBuffer(4));
    const w = FakeWorker.made[0]!;
    const id = w.idOf('open');
    w.send(scene(id, 8));
    w.send(document(id, 8));
    expect((await a).docId).toBe(8);
    const b = c.build(8, '*Model_Space').catch((e: unknown) => e);
    w.send({ type: 'error', id: w.idOf('build'), code: 'internal', message: 'x' });
    expect(await b).toBeInstanceOf(EngineError);
    const d = c.build(8, 'Layout1').catch((e: unknown) => e);
    const did = w.idOf('build');
    w.onmessageerror!(new MessageEvent('messageerror'));
    expect(await d).toBeInstanceOf(EngineError);
    w.send(scene(did, 8, 'Layout1'));
    expect(closes(w)).toEqual([]);
  });
});

describe('다) 응답 없는 보내기가 던질 때(DataCloneError)', () => {
  it('hide·images·shx·closeDoc는 부른 자리로 던지지 않는다(명령·도면 닫기·글꼴 등록이 끊기지 않음)', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const calls: [ToWorker['type'], () => void][] = [
      ['hide', () => c.hide(1, ['A'])],
      ['images', () => c.images(['k'])],
      ['shx', () => c.shx([{ name: 'a.shx', data: new Uint8Array(1) }])],
      ['close', () => c.closeDoc(1)],
    ];
    for (const [t, call] of calls) {
      FakeWorker.throwOn = t;
      expect(call, t).not.toThrow();
    }
    expect(logged).toHaveBeenCalledTimes(4);
  });

  it('편집을 보내지 못하면 던지지 않고, 커밋이 끝난 뒤 편집 실패와 같은 길(onEditFailed — 다시 맞춤)로 알린다', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const failed = vi.fn();
    c.onEditFailed = failed;
    FakeWorker.throwOn = 'edit';
    expect(() => c.edit(3, [{ kind: 'header', name: '$CLAYER', before: '0', after: 'A' } as EditOp])).not.toThrow();
    expect(failed).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledWith(3, expect.stringContaining('could not be cloned'));
  });

  it('대조: replace(편집 실패 뒤 다시 맞춤)는 그대로 던진다 — 부른 자리가 「다시 맞췄습니다」 알림을 건너뛰게', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    FakeWorker.throwOn = 'replace';
    expect(() => c.replace(1, createNewDocument('metric'))).toThrow('could not be cloned');
  });
});
