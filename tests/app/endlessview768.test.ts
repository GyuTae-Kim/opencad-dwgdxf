// @vitest-environment jsdom
/**
 * 768차: 끝없는 선(구성선 · 광선)이 남긴 것 둘(767차).
 * 가) 고른 것이 구성선뿐이면 객체로 확대(ZOOM O)가 말없이 그대로였다. 끝없는 선은 도면의 범위에 들지 않으므로(Autodesk "About Construction Lines
 *     and Rays") 화면은 그대로 두고 까닭을 말한다. 범위가 있는 객체가 하나라도 있으면 그 객체들로 확대한다.
 * 나) 블록 미리보기(INSERT · 디자인 센터 · 블록 팔레트)와 참조 편집 대화상자의 그림에 구성선이 없고, 구성선뿐인 블록은 「미리보기 없음」이었다.
 *     그림의 네모는 다른 형상에 맞추고, 선은 그 네모에서 자른다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blockGeometry, drawGeometry, geometryBounds } from '../../src/app/blockpreview';
import { refEditDialog } from '../../src/app/refedit-ui';
import type { OverlayGeom } from '../../src/app/view';
import { type CadDocument, type Entity, MODEL_SPACE } from '../../src/core/model';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { line, xline } from '../edit/make';
import type { RealApp } from '../polish/real-app';
import { define, feed, insertOf, put, start } from './carry764';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const ray = (x: number, y: number, dx: number, dy: number) => xline(x, y, dx, dy, true);

/** 장면을 지어 고르기에 객체 상자를 준다 */
function draw(h: RealApp): void {
  const s = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  h.st.addScene({ upload: () => ({}), dispose() {}, setImage() {}, hideEntities() {}, gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 } } as never, { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 } as never, MODEL_SPACE);
  h.app.resetPicker(h.st, MODEL_SPACE);
}

describe('객체로 확대(ZOOM O)', () => {
  const SAID = '고른 객체에 범위가 없어 화면을 그대로 둡니다. 끝없는 구성선과 광선은 범위에 들지 않습니다.';
  const cases: [string, (h: RealApp) => string[], number[] | null][] = [
    ['구성선', (h) => put(h, xline(10, 20, 1, 1)), null],
    ['광선 둘', (h) => put(h, ray(10, 20, 1, 0), ray(4.1e6, 3.2e6, 0, 1)), null],
    ['구성선뿐인 블록', (h) => (define(h, 'X', [xline(0, 0, 1, 2)]), put(h, insertOf('X', { scale: { x: 2, y: 2, z: 2 } }))), null],
    ['선', (h) => put(h, line(0, 0, 100, 40)), [-15, -15, 115, 55]],
    ['구성선과 선', (h) => put(h, xline(5000, 5000, 1, 1), line(0, 0, 100, 40)), [-15, -15, 115, 55]],
  ];
  it.each(cases)('%s', async (_name, make, want) => {
    const h = await start();
    const hs = make(h);
    draw(h);
    const went: number[][] = [];
    h.app.view.zoomRect = (x0, y0, x1, y1) => void went.push([x0, y0, x1, y1]);
    h.app.setSelection(hs);
    const n = h.cmd.lines.length;
    await feed(h, 'ZOOM', 'O');
    expect(went).toEqual(want ? [want] : []);
    expect(h.cmd.lines.slice(n).filter((l) => l.text === SAID)).toHaveLength(want ? 0 : 1);
  });
});

/** 그린 선분(캔버스 화소)과 글을 적는 캔버스 */
function paper(w: number, h: number) {
  const segs: number[][] = [];
  const texts: string[] = [];
  let at: [number, number] = [0, 0];
  let path: number[][] = [];
  const ctx = {
    setTransform() {},
    clearRect() {},
    beginPath: () => void (path = []),
    moveTo: (x: number, y: number) => void (at = [x, y]),
    lineTo: (x: number, y: number) => {
      path.push([...at, x, y]);
      at = [x, y];
    },
    closePath() {},
    fill() {},
    stroke: () => void segs.push(...path),
    fillText: (t: string) => void texts.push(t),
  };
  return { canvas: { clientWidth: w, clientHeight: h, width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement, segs, texts, ctx };
}
const round = (l: number[][]) => l.map((s) => s.map((v) => Math.round(v * 100) / 100 + 0));
/** 네모 [0,0]~[100,50] */
const BOX = [line(0, 0, 100, 0), line(100, 0, 100, 50), line(100, 50, 0, 50), line(0, 50, 0, 0)] as Entity[];

describe('블록 미리보기', () => {
  async function shape(ents: Entity[], more: (h: RealApp) => Entity[] = () => []): Promise<{ g: OverlayGeom | null; h: RealApp; doc: CadDocument }> {
    const h = await start();
    define(h, 'B', [...ents, ...more(h)]);
    return { g: blockGeometry(h.app, h.doc, 'B'), h, doc: h.doc };
  }
  /** 108×78 캔버스에 네모가 있는 블록: 한 화소가 한 단위이고 (x, y)는 (4 + x, 64 − y)에 놓인다. 그림 끝은 x −4~104, y −14~64 */
  const drawn = (g: OverlayGeom | null) => {
    const p = paper(108, 78);
    drawGeometry(p.canvas, g, '#fff');
    return p;
  };
  const cases: [string, Entity, number[][]][] = [
    ['수평 구성선', xline(500, 25, 1, 0), [[0, 39, 108, 39]]],
    ['비스듬한 구성선(위 끝에서 잘림)', xline(0, 0, 1, 1), [[0, 68, 68, 0]]],
    ['안에서 시작하는 광선', ray(20, 10, 0, 1), [[24, 54, 24, 0]]],
    ['밖을 보는 광선', ray(200, 10, 1, 0), []],
    ['네모를 지나지 않는 구성선', xline(0, 1000, 1, 0), []],
  ];
  it.each(cases)('네모에 맞춘 그림에서 자른다: %s', async (_name, e, want) => {
    const { g } = await shape([...BOX, e]);
    expect(geometryBounds(g!)).toEqual([0, 0, 100, 50]);
    const { segs } = drawn(g);
    expect(segs).toHaveLength(4 + want.length);
    expect(round(segs.slice(0, want.length))).toEqual(want);
  });

  it('중첩 블록 속의 구성선도 그 참조의 자리와 방향으로 그린다', async () => {
    const { g } = await shape(BOX, (h) => (define(h, 'IN', [xline(3, 0, 1, 0)]), [insertOf('IN', { insert: { x: 50, y: 0, z: 0 }, scale: { x: 2, y: 2, z: 2 }, rotation: Math.PI / 2 })]));
    // 기준점 (3, 0)은 (50, 6)으로, 방향은 위로
    expect(round(drawn(g).segs.slice(0, 1)).map((s) => [s[0], s[2], Math.abs(s[1]! - s[3]!)])).toEqual([[54, 54, 78]]);
  });

  it.each([
    ['구성선 하나', [xline(7, 9, 1, 1)], 1],
    ['측량 좌표의 구성선과 광선', [xline(4.1e6, 3.2e6, 1, 0), ray(4.1e6 + 40, 3.2e6 + 30, 0, -1)], 2],
  ] as [string, Entity[], number][])('구성선뿐이어도 놓인 점에 맞춰 그린다: %s', async (_name, ents, n) => {
    const { g } = await shape(ents);
    const { segs, texts } = drawn(g);
    expect([segs.length, texts]).toEqual([n, []]);
    for (const [x0, y0, x1, y1] of segs) {
      expect(Math.hypot(x1! - x0!, y1! - y0!)).toBeGreaterThan(40);
      for (const [v, top] of [[x0, 108], [x1, 108], [y0, 78], [y1, 78]] as [number, number][]) expect(v > -1e-6 && v < top + 1e-6).toBe(true);
    }
  });

  it('빈 블록은 그대로 「미리보기 없음」', async () => {
    const { g } = await shape([]);
    expect(g).toBeNull();
    expect(drawn(g).texts).toEqual(['미리보기 없음']);
  });

  it('참조 편집 대화상자의 그림에도 그린다', async () => {
    const { g } = await shape([...BOX, xline(0, 25, 1, 0)]);
    const p = paper(240, 180);
    const get = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!;
    HTMLCanvasElement.prototype.getContext = (() => p.ctx) as never;
    try {
      void refEditDialog([{ label: 'B', depth: 0, kind: 'block', preview: () => g }], { unique: true, attdefs: false, lock: true }, 'auto');
      await vi.waitFor(() => expect(p.segs).toHaveLength(5));
    } finally {
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', get);
    }
    expect(round(p.segs.slice(0, 1))).toEqual([[0, 90, 240, 90]]);
  });
});
