// @vitest-environment jsdom
/**
 * 367차: 워커 오류 길 감사 — 워커에 보낸 요청은 반드시 끝난다(STEP 254·SKP 256·NC 240차와 같은 주제).
 * 가) 워커 쪽(처리기를 직접 부름 — 가짜 self.postMessage): 메인이 보낸 메시지를 풀지 못하면(messageerror) 어느 요청인지 모르니 id 0 오류(code 'worker')를 보낸다
 *     (전에는 받는 자리가 없어 그 요청이 응답 없이 남았다). 갈래마다 던지는 줄은 그 id의 오류 응답(대조), catch 몸은 수·글만 보낸다(복제가 실패할 값 없음 — 소스 고정).
 * 나) 메인 쪽(가짜 Worker): 메인이 워커 메시지를 풀지 못하면(messageerror) 기다리던 요청을 모두 'worker'로 끝내고 워커는 그대로(열린 도면의 문서를 쥠),
 *     워커의 id 0 'worker' 오류도 같은 길, 다른 id 0 오류(응답 없는 갈래의 실패)는 그대로 버림(대조), 보내기가 던지면(DataCloneError·워커를 띄우지 못함)
 *     그 요청을 기다림에 남기지 않음(전에는 거절돼도 남음), 끝난 요청의 늦은 응답은 버림(대조 — id).
 * 다) 진짜 App(openFile + 진짜 EngineClient + 가짜 Worker): messageerror·워커 id 0 오류·onerror·보내기 던짐 모두 여는 중 상자를 닫고(setBusy(null))
 *     이미 있는 알림 글로 알리며, 늦은 장면·문서는 탭을 열지 않음. 응답 없음은 끝날 때까지 상자를 둔다(시간 한도 없음 — 대조).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EngineClient, EngineError } from '../../src/app/engine';
import { createNewDocument } from '../../src/core/newdoc';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/loadpreview', () => ({ LoadPreview: class { empty = true; add() {} dispose() {} } }));

/** 이미 있는 원문(openerror.ts — 사전에 있음) */
const STOPPED = '도면을 읽던 작업이 멈췄습니다.';

class FakeWorker {
  static made: FakeWorker[] = [];
  /** 이 갈래 메시지를 보내면 던진다(옮긴 버퍼·복제 못하는 값 흉내) */
  static throwOn: ToWorker['type'] | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onmessageerror: ((ev: MessageEvent) => void) | null = null;
  posted: ToWorker[] = [];
  terminated = false;
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: ToWorker) {
    if (m.type === FakeWorker.throwOn) throw new DOMException('An ArrayBuffer is detached and could not be cloned.', 'DataCloneError');
    this.posted.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  /** 워커가 보낸 것처럼 */
  send(m: FromWorker) {
    this.onmessage!({ data: m } as MessageEvent<FromWorker>);
  }
  idOf(type: 'open' | 'save' | 'build' | 'adopt'): number {
    return (this.posted.find((m) => m.type === type) as { id: number }).id;
  }
}

const pendingOf = (c: EngineClient) => (c as unknown as { pending: Map<number, unknown> }).pending;

afterEach(() => {
  vi.unstubAllGlobals();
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
  } as unknown as { onmessage: (ev: { data: ToWorker }) => Promise<void>; onmessageerror: ((ev: MessageEvent) => void) | null };
  /** 워커 전역(self)을 흉내 내고 워커 모듈을 불러 처리기를 얻는다(모듈은 한 번만 평가 — self는 시험마다 다시 씌움) */
  const worker = async () => {
    vi.stubGlobal('self', fakeSelf);
    await import('../../src/worker/engine.worker');
    return fakeSelf;
  };
  afterEach(() => {
    posted.length = 0;
    throwOn = null;
  });

  it('메인이 보낸 메시지를 풀지 못하면(messageerror) 어느 요청인지 모르니 id 0 worker 오류로 알린다', async () => {
    const s = await worker();
    expect(typeof s.onmessageerror).toBe('function');
    s.onmessageerror!(new MessageEvent('messageerror'));
    expect(posted).toEqual([{ type: 'error', id: 0, code: 'worker', message: 'messageerror' }]);
  });

  it('대조: 갈래마다 던지는 줄은 그 요청 id의 오류 응답 — 없는 문서 저장·그리기, 읽지 못하는 파일, 장면·저장 결과를 옮기지 못함(복제 실패)', async () => {
    const s = await worker();
    await s.onmessage({ data: { type: 'save', id: 11, docId: 999, format: 'dxf', version: 'AC1032' } });
    await s.onmessage({ data: { type: 'build', id: 12, docId: 999, space: '*Model_Space' } });
    await s.onmessage({ data: { type: 'open', id: 13, name: 'x.dxf', data: new Uint8Array([1, 2, 3]).buffer } });
    expect(posted.filter((m) => m.type === 'error')).toEqual([
      { type: 'error', id: 11, code: 'internal', message: '문서가 없습니다' },
      { type: 'error', id: 12, code: 'internal', message: '문서가 없습니다' },
      expect.objectContaining({ type: 'error', id: 13 }),
    ]);
    posted.length = 0;
    await s.onmessage({ data: { type: 'adopt', id: 14, name: 'n.dxf', doc: createNewDocument('metric') } });
    const docId = (posted.find((m) => m.type === 'scene') as Extract<FromWorker, { type: 'scene' }>).docId;
    expect(posted.some((m) => m.type === 'document')).toBe(true);
    posted.length = 0;
    throwOn = 'scene';
    await s.onmessage({ data: { type: 'build', id: 15, docId, space: '*Model_Space' } });
    throwOn = 'saved';
    await s.onmessage({ data: { type: 'save', id: 16, docId, format: 'dxf', version: 'AC1032' } });
    // jsdom의 DOMException은 Error가 아니라 String(e) 꼴(「DataCloneError: …」), 브라우저에서는 e.message
    expect(posted).toEqual([
      { type: 'error', id: 15, code: 'internal', message: expect.stringContaining('could not be cloned') },
      { type: 'error', id: 16, code: 'internal', message: expect.stringContaining('could not be cloned') },
    ]);
    throwOn = null;
    await s.onmessage({ data: { type: 'close', docId } });
  });

  it('catch 몸은 수·글만 보낸다 — 복제가 실패할 값이 없어 처리되지 않은 약속 거부로 새지 않음(값을 더하면 이 시험이 잡는다)', () => {
    // jsdom 환경에서는 import.meta.url이 file 꼴이 아니다 — 저장소 뿌리(vitest 실행 자리)에서 읽는다
    const src = readFileSync(join(process.cwd(), 'src/worker/engine.worker.ts'), 'utf8');
    const head = '  } catch (e) {\n    if (made !== undefined) docs.delete(made);\n    const id = ';
    const at = src.indexOf(head);
    expect(at).toBeGreaterThan(0);
    expect(src.indexOf(head, at + 1)).toBe(-1);
    const body = src.slice(at, src.indexOf('\n  }\n};', at));
    expect(body.split('\n').map((l) => l.trim())).toEqual([
      '} catch (e) {',
      // 368차: 열기·받기가 만든 문서를 지움(Map.delete — 던질 줄이 아님, tests/app/workerleak368.test.ts)
      'if (made !== undefined) docs.delete(made);',
      "const id = 'id' in msg ? msg.id : 0;",
      "if (e instanceof CadReadError) post({ type: 'error', id, code: e.code, message: e.message });",
      "else post({ type: 'error', id, code: 'internal', message: e instanceof Error ? e.message : String(e) });",
    ]);
  });
});

describe('나) 메인 쪽(가짜 Worker)', () => {
  it('메인이 워커 메시지를 풀지 못하면(messageerror) 기다리던 요청을 모두 worker로 끝내고, 열린 도면을 쥔 워커는 그대로·다음 요청도 그 워커로', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const a = c.open('a.dxf', new ArrayBuffer(4)).catch((e: unknown) => e);
    const b = c.save(1, 'dxf', 'AC1032').catch((e: unknown) => e);
    const w = FakeWorker.made[0]!;
    expect(typeof w.onmessageerror).toBe('function');
    w.onmessageerror!(new MessageEvent('messageerror'));
    expect(pendingOf(c).size).toBe(0);
    for (const e of [await a, await b]) {
      expect(e).toBeInstanceOf(EngineError);
      expect((e as EngineError).code).toBe('worker');
      expect((e as EngineError).message).toBe(STOPPED);
    }
    expect(w.terminated).toBe(false);
    // 끝낸 요청의 늦은 장면은 버린다(던지지 않고 아무것도 끝내지 않음)
    expect(() => w.send({ type: 'scene', id: w.idOf('open'), docId: 9, space: '*Model_Space', scene: {} as never })).not.toThrow();
    void c.build(1, '*Model_Space').catch(() => {});
    expect(FakeWorker.made).toHaveLength(1);
    expect(w.posted.at(-1)!.type).toBe('build');
  });

  it('워커가 받은 메시지를 풀지 못했다는 id 0 worker 오류도 같은 길로 끝내고, 다른 id 0 오류(응답 없는 갈래의 실패)는 그대로 버린다', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const a = c.open('a.dxf', new ArrayBuffer(4)).catch((e: unknown) => e);
    const w = FakeWorker.made[0]!;
    w.send({ type: 'error', id: 0, code: 'internal', message: 'shx' });
    expect(pendingOf(c).size).toBe(1);
    w.send({ type: 'error', id: 0, code: 'worker', message: 'messageerror' });
    expect(pendingOf(c).size).toBe(0);
    const e = (await a) as EngineError;
    expect(e).toBeInstanceOf(EngineError);
    expect(e.code).toBe('worker');
    expect(e.message).toBe(STOPPED);
    expect(w.terminated).toBe(false);
  });

  it('보내기가 던지면(옮긴 버퍼 DataCloneError) 그 요청을 기다림에 남기지 않고 그 오류로 끝낸다 — open·adopt·save·build 모두', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    for (const t of ['open', 'adopt', 'save', 'build'] as const) {
      FakeWorker.throwOn = t;
      const r = t === 'open' ? c.open('a.dxf', new ArrayBuffer(4)) : t === 'adopt' ? c.adopt('n.dxf', createNewDocument('metric')) : t === 'save' ? c.save(1, 'dxf', 'AC1032') : c.build(1, '*Model_Space');
      expect(((await (r as Promise<unknown>).catch((x: unknown) => x)) as DOMException).name, t).toBe('DataCloneError');
      expect(pendingOf(c).size, t).toBe(0);
    }
    // 늦은 워커 오류가 와도 다시 건드릴 요청이 없다
    FakeWorker.made[0]!.onerror!(new ErrorEvent('error', { message: 'Uncaught Error: late' }));
    expect(pendingOf(c).size).toBe(0);
  });

  it('워커를 띄우지 못해도(new Worker가 던짐) 기다림에 남기지 않고, 다음 요청에서 다시 띄운다', async () => {
    let fail = true;
    vi.stubGlobal(
      'Worker',
      class extends FakeWorker {
        constructor() {
          if (fail) throw new DOMException('denied', 'SecurityError');
          super();
        }
      },
    );
    const c = new EngineClient('fonts/');
    const e = (await c.open('a.dxf', new ArrayBuffer(4)).catch((x: unknown) => x)) as EngineError;
    // 414차: 브라우저 원문(SecurityError) 대신 스크립트를 받지 못한 때와 같은 있는 글(openerror.ts worker_load)
    expect([e instanceof EngineError, e.code, e.message]).toEqual([true, 'worker_load', '도면 처리 모듈을 불러오지 못했습니다.']);
    expect(pendingOf(c).size).toBe(0);
    fail = false;
    void c.open('b.dxf', new ArrayBuffer(4)).catch(() => {});
    expect(FakeWorker.made).toHaveLength(1);
    expect(pendingOf(c).size).toBe(1);
  });

  it('대조: 끝난 요청의 늦은 응답(옛 id)은 버린다 — 오류로 끝낸 열기의 진행·장면·오류가 와도 콜백을 부르거나 다시 끝내지 않음', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const c = new EngineClient('fonts/');
    const progress: string[] = [];
    const a = c.open('a.dxf', new ArrayBuffer(4), (s) => void progress.push(s)).catch((e: unknown) => e);
    const w = FakeWorker.made[0]!;
    const id = w.idOf('open');
    w.send({ type: 'error', id, code: 'dxf.invalid', message: '깨진 DXF' });
    expect(((await a) as EngineError).code).toBe('dxf.invalid');
    w.send({ type: 'progress', id, stage: 'build', fraction: 0.5 });
    w.send({ type: 'scene', id, docId: 3, space: '*Model_Space', scene: {} as never });
    w.send({ type: 'error', id, code: 'internal', message: 'late' });
    expect(progress).toEqual([]);
    expect(pendingOf(c).size).toBe(0);
  });
});

describe('다) 진짜 App(openFile + 진짜 EngineClient + 가짜 Worker)', () => {
  const opening = () => {
    vi.stubGlobal('Worker', FakeWorker);
    const h = makeApp();
    (h.view as unknown as { setLoadPreview: () => void }).setLoadPreview = () => {};
    const busy: (string | null)[] = [];
    h.app.ui.setBusy = (t: string | null) => void busy.push(t);
    const docs = h.app.docs.length;
    const p = h.app.openFile('큰 도면.dxf', new ArrayBuffer(8));
    const w = FakeWorker.made.at(-1);
    const engine = h.app.engine as unknown as EngineClient;
    return { h, p, w, busy, docs, engine };
  };
  const lastAlert = () => [...document.querySelectorAll('.toast[role="alert"]')].at(-1)?.textContent ?? '';

  it('메인이 워커 메시지를 풀지 못하면(messageerror) 여는 중 상자를 닫고 이미 있는 글로 알리며, 늦은 장면·문서는 탭을 열지 않는다', async () => {
    const o = opening();
    expect(o.busy[0]).toContain('여는 중');
    const w = o.w!;
    w.onmessageerror!(new MessageEvent('messageerror'));
    expect(await o.p).toBeNull();
    expect(o.busy.at(-1)).toBeNull();
    await settle();
    expect(o.h.out().join('\n')).toContain(STOPPED);
    expect(lastAlert()).toContain(STOPPED);
    w.send({ type: 'scene', id: w.idOf('open'), docId: 5, space: '*Model_Space', scene: {} as never });
    w.send({ type: 'document', id: w.idOf('open'), docId: 5, doc: createNewDocument('metric'), readMs: 0, streamed: [] });
    await settle();
    expect(o.h.app.docs).toHaveLength(o.docs);
  });

  it('워커가 메시지를 풀지 못했다는 id 0 worker 오류도 여는 중 상자를 닫고 같은 글로', async () => {
    const o = opening();
    o.w!.send({ type: 'error', id: 0, code: 'worker', message: 'messageerror' });
    expect(pendingOf(o.engine).size).toBe(0);
    expect(await o.p).toBeNull();
    expect(o.busy.at(-1)).toBeNull();
    expect(o.h.out().join('\n')).toContain(STOPPED);
  });

  it('보내기가 던지면(DataCloneError) 기다림에 남기지 않고 여는 중 상자를 닫으며 이미 있는 「파일을 열지 못했습니다」 길로', async () => {
    FakeWorker.throwOn = 'open';
    const o = opening();
    expect(await o.p).toBeNull();
    expect(pendingOf(o.engine).size).toBe(0);
    expect(o.busy.at(-1)).toBeNull();
    expect(o.h.out().join('\n')).toContain('파일을 열지 못했습니다');
  });

  it('대조: 잡히지 않은 워커 예외(onerror)는 여는 중 상자를 닫고 같은 글로, 응답 없음은 끝날 때까지 상자를 둔다(시간 한도 없음)', async () => {
    const o = opening();
    let done = false;
    void o.p.then(() => (done = true));
    await settle();
    expect(done).toBe(false);
    expect(o.busy.at(-1)).not.toBeNull();
    o.w!.onerror!(new ErrorEvent('error', { message: 'Uncaught RangeError: x' }));
    expect(await o.p).toBeNull();
    expect(o.busy.at(-1)).toBeNull();
    expect(o.h.out().join('\n')).toContain(STOPPED);
  });
});
