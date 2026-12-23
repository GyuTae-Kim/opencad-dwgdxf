// @vitest-environment jsdom
/**
 * 776차: 큰 블록에 커서를 올린 채 움직이는 동안 강조의 선분을 움직일 때마다 다시 긋지 않는다. 같은 화면에서 같은 것이면 그려 둔 그림을 얹고, 화면 ·
 * 강조할 것 · 색이 바뀌면 다시 긋는다. 진짜 CadView의 덧그림을 기록기에 그려, 화면과 그려 둔 그림에 그은 선분을 센다
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocState } from '../../src/app/docstate';
import { CadView, type OverlayGeom } from '../../src/app/view';
import { MODEL_SPACE, PAPER_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';

vi.mock('../../src/render/webgl', async (orig) => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { ...(await orig<object>()), GLRenderer: class { constructor() { return noop; } } };
});

/** 캔버스마다 그은 점과 얹은 그림 */
interface Log { pts: [number, number][]; images: unknown[] }
const logs = new Map<HTMLCanvasElement, Log>();
const get = HTMLCanvasElement.prototype.getContext;
let refuse = false;
beforeAll(() => {
  if (typeof globalThis.ResizeObserver !== 'function') vi.stubGlobal('ResizeObserver', class { observe(): void {} unobserve(): void {} disconnect(): void {} });
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    if (refuse) return null;
    const log: Log = logs.get(this) ?? { pts: [], images: [] };
    logs.set(this, log);
    const on: Record<string, unknown> = {
      moveTo: (x: number, y: number) => void log.pts.push([x, y]),
      drawImage: (c: unknown) => void log.images.push(c),
      measureText: (t: string) => ({ width: t.length * 6 }),
    };
    return new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (k in on ? on[k] : k in t ? t[k] : () => {}), set: (t, k: string, v) => ((t[k] = v), true) });
  } as never;
});
afterAll(() => {
  HTMLCanvasElement.prototype.getContext = get;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});
beforeEach(() => {
  logs.clear();
  refuse = false;
});

function show(space = MODEL_SPACE) {
  const v = new CadView(document.body.appendChild(document.createElement('div')));
  const main = (v as unknown as { ovCanvas: HTMLCanvasElement }).ovCanvas;
  const doc = createNewDocument('metric');
  const st = new DocState(1, doc, 't.dwg', 0, 0);
  st.space = space;
  st.cameras.set(space, { cx: 100, cy: 100, scale: 1 });
  main.width = 1000;
  main.height = 600;
  Object.assign(v, { w: 1000, h: 600, dpr: 1 });
  v.setState(st);
  /** 한 번 그려 [화면에 그은 강조 선분, 그려 둔 그림에 그은 선분, 얹은 그림] */
  const draw = (): [number, number, number] => {
    for (const l of logs.values()) l.pts.length = l.images.length = 0;
    (v as unknown as { renderOverlay(): void }).renderOverlay();
    // 십자선은 반 픽셀 자리에 긋는다
    const far = (l?: Log) => (l?.pts ?? []).filter(([x]) => x % 0.5 !== 0).length;
    let kept = 0;
    for (const [c, l] of logs) if (c !== main) kept += far(l);
    return [far(logs.get(main)), kept, logs.get(main)?.images.length ?? 0];
  };
  return { v, st, draw, main };
}
/** 선분 n개(x가 0.25로 끝나 다른 그림과 가른다) */
const many = (n: number, y = 50): OverlayGeom => ({ segs: Array.from({ length: n }, (_, i) => [(i % 200) + 0.25, y + (i % 97) / 100, (i % 200) + 0.75, y + 1]).flat() });
const N = 5000;

describe('큰 강조 그림', () => {
  it('같은 화면에서 거듭 그리면 선분을 다시 긋지 않는다: 처음은 바로, 둘째에 그려 두고, 그 뒤로는 얹기만', () => {
    const { v, draw } = show();
    v.overlay.hover = many(N);
    const got = [draw(), draw(), draw()];
    // 커서를 움직여도
    v.overlay.cursor = { x: 300, y: 300 };
    got.push(draw());
    v.overlay.cursor = { x: 310, y: 290 };
    got.push(draw());
    expect(got).toEqual([[N, 0, 0], [0, N, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]]);
  });

  it.each<[string, (q: ReturnType<typeof show>) => void]>([
    ['옮기면', ({ st }) => void st.cameras.set(MODEL_SPACE, { cx: 101, cy: 100, scale: 1 })],
    ['확대하면', ({ st }) => void st.cameras.set(MODEL_SPACE, { cx: 100, cy: 100, scale: 1.001 })],
    ['다른 객체로 옮겨 가면', ({ v }) => void (v.overlay.hover = many(N, 80))],
    ['다른 것을 함께 고르면', ({ v }) => void v.overlay.selection.push(many(1, 90))],
    ['바탕색을 바꾸면', ({ v }) => void (v.modelBg = v.modelBg === 0xffffff ? 0 : 0xffffff)],
    ['화면 크기를 바꾸면', ({ v, main }) => ((main.width = 900), void Object.assign(v, { w: 900 }))],
  ])('%s 묵은 그림을 쓰지 않는다', (_n, change) => {
    const q = show();
    q.v.overlay.hover = many(N);
    for (let i = 0; i < 3; i++) q.draw();
    change(q);
    const [now, kept, images] = q.draw();
    expect([now >= N, kept, images]).toEqual([true, 0, 0]);
    expect(q.draw()[2]).toBe(1);
  });

  it('작은 그림과, 그려 둘 캔버스를 얻지 못하는 브라우저는 늘 바로 긋는다', () => {
    const { v, draw } = show();
    v.overlay.hover = many(100);
    expect([draw(), draw(), draw()]).toEqual([[100, 0, 0], [100, 0, 0], [100, 0, 0]]);
    v.overlay.hover = many(N);
    refuse = true;
    expect([draw(), draw(), draw()]).toEqual([[N, 0, 0], [N, 0, 0], [N, 0, 0]]);
  });

  it('배치에서는 종이 위와 그 둘레를 저마다의 색으로 그려 둔다. 강조가 사라지면 얹지 않는다', () => {
    const { v, draw } = show(PAPER_SPACE);
    // 종이(왼쪽 아래 0, 0)의 가장자리에 걸친다
    v.overlay.hover = { segs: many(N).segs.map((q, i) => (i % 2 ? q : q - 100)) };
    const [a, b, c] = [draw(), draw(), draw()];
    expect([a, b, c]).toEqual([[2 * N, 0, 0], [0, 2 * N, 2], [0, 0, 2]]);
    v.overlay.hover = null;
    expect(draw()).toEqual([0, 0, 0]);
  });
});
