// @vitest-environment jsdom
/**
 * 784차: 연 뒤에 새로 쓴 글자의 글꼴 조각을 받아 그린다. 전에는 열 때 있던 글자의 조각만 받아, 한글이 없던 도면에 쓴 한글이 「?」로 그려졌다.
 * 화면 쪽(덧그림)과 워커 쪽(편집이 멈춘 뒤의 장면)이 저마다 제 조각을 받는다. 글꼴은 받은 글자만 그릴 수 있는 가짜다
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';
import { edit, open, word } from './roomplan';

const seen = vi.hoisted(() => ({ asked: [] as string[], drawn: [] as string[], block: null as Promise<void> | null }));
vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => {
  const real = await orig<typeof import('../../src/text/fonts')>();
  /** require로 받은 글자만 그릴 수 있다 */
  class Fonts {
    private readonly got = new Set<number>();
    readonly capFace = { kind: 'outline', descent: 0.3, has: () => false, glyph: () => null };
    readonly cjkFace = {
      kind: 'outline',
      descent: 0.3,
      has: (c: number) => this.got.has(c),
      glyph: (c: number) => {
        if (!this.got.has(c)) return null;
        seen.drawn.push(String.fromCodePoint(c));
        return { advance: 1, tris: new Float32Array([0, 0, 1, 0, 1, 1]), contours: [], minX: 0, minY: 0, maxX: 1, maxY: 1 };
      },
    };
    cjkFaceOf() {
      return this.cjkFace;
    }
    box(): null {
      return null;
    }
    ready(codes: Iterable<number>): boolean {
      return [...codes].every((c) => c < 128 || this.got.has(c));
    }
    async require(codes: Iterable<number>): Promise<void> {
      const l = [...codes];
      seen.asked.push(String.fromCodePoint(...l.filter((c) => c > 127)));
      await seen.block;
      for (const c of l) this.got.add(c);
    }
    async requireLatin(): Promise<void> {}
    latinFace(): null {
      return null;
    }
  }
  return { ...real, OutlineLibrary: Fonts };
});
afterEach(() => {
  vi.restoreAllMocks();
  Object.assign(seen, { asked: [], drawn: [], block: null });
  document.body.replaceChildren();
});

describe('화면 쪽', () => {
  it('새 글자의 조각을 받은 뒤 덧그림을 다시 짓고, 이미 있는 글자나 글자가 아닌 편집에는 받지 않는다', async () => {
    const h = await open(() => {});
    let ok = (): void => {};
    seen.block = new Promise((r) => (ok = r));
    await edit(h, [{ kind: 'add', block: MODEL_SPACE, entity: word('가구', 0, 0) }]);
    const first = h.st.spaceEdits(MODEL_SPACE).overlay;
    expect([seen.asked, !!first]).toEqual([['가구'], true]);
    ok();
    await vi.waitFor(() => expect(h.st.spaceEdits(MODEL_SPACE).overlay).not.toBe(first));
    await edit(h, [{ kind: 'add', block: MODEL_SPACE, entity: word('구가 A1', 0, 900) }]);
    expect(seen.asked).toEqual(['가구']);
  });
  it('블록 정의에 든 글자(표의 칸)도 받고, 받는 사이 도면을 닫으면 그만둔다', async () => {
    const h = await open(() => {});
    let ok = (): void => {};
    seen.block = new Promise((r) => (ok = r));
    const def = { ...h.doc.blocks.get(MODEL_SPACE)!, name: '*T9', handle: 'T9', recordHandle: 'T8', entities: [word('합계', 0, 0)] };
    h.st.session.commit({ label: 'T', ops: [{ kind: 'blockDef', key: '*T9', before: null, after: def as never }] });
    expect(seen.asked).toEqual(['합계']);
    const spy = vi.spyOn(h.app.view, 'requestRender');
    h.app.docs.length = 0;
    ok();
    await seen.block;
    await Promise.resolve();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('워커 쪽', () => {
  let send: (m: ToWorker) => Promise<void>;
  const posted: FromWorker[] = [];
  beforeAll(async () => {
    const self = { postMessage: (m: FromWorker) => void posted.push(m) } as unknown as { onmessage: (ev: { data: ToWorker }) => Promise<void> };
    vi.stubGlobal('self', self);
    await import('../../src/worker/engine.worker');
    send = (m) => self.onmessage({ data: m });
  });
  afterAll(() => void vi.unstubAllGlobals());
  it('편집한 뒤의 장면을 짓기 전에 새 글자의 조각을 받는다. 다시 지을 때는 받지 않는다', async () => {
    await send({ type: 'init', fontBase: '' } as ToWorker);
    await send({ type: 'adopt', id: 1, name: 't.dxf', doc: createNewDocument('metric') } as ToWorker);
    const { docId } = posted.find((m) => m.type === 'scene') as Extract<FromWorker, { type: 'scene' }>;
    expect(seen.drawn).toEqual([]);
    await send({ type: 'edit', docId, ops: [{ kind: 'add', block: MODEL_SPACE, entity: word('가구', 0, 0) as Entity }] } as ToWorker);
    for (const id of [2, 3]) await send({ type: 'build', id, docId, space: MODEL_SPACE } as ToWorker);
    expect([seen.asked.filter(Boolean), [...new Set(seen.drawn)], posted.filter((m) => m.type === 'scene').length]).toEqual([['가구'], ['가', '구'], 3]);
  });
});
