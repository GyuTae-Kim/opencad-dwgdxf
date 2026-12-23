// @vitest-environment jsdom
/**
 * 775차: 배치에서 커서 강조 · 선택 미리보기 · 십자선 · 고무줄 · 측정 글은 흰 종이 위와 그 둘레에서 저마다 보이는 색으로 그린다. 전에는 늘 어두운
 * 바탕의 색이라, 종이에서 검게 보이는 객체에 커서를 올리면 흰 강조에 덮여 사라졌다. 진짜 CadView의 덧그림을 기록기에 그린다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DocState } from '../../src/app/docstate';
import { CadView, type OverlayGeom } from '../../src/app/view';
import { MODEL_SPACE, PAPER_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것 */
vi.mock('../../src/render/webgl', async (orig) => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return {
    ...(await orig<object>()),
    GLRenderer: class {
      constructor() {
        return noop;
      }
    },
  };
});

beforeAll(() => {
  if (typeof globalThis.ResizeObserver !== 'function')
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
});
afterAll(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

type Area = '종이' | '둘레' | '전체';
interface Stroke { color: string; area: Area; pts: number; first: number[]; within: boolean }

/** 그은 선마다 색과, 그때 잘라 둔 자리를 적는다 */
function recorder() {
  const strokes: Stroke[] = [];
  const words: { text: string; color: string; area: Area }[] = [];
  let now = { strokeStyle: '', fillStyle: '', area: '전체' as Area, within: false };
  const stack: (typeof now)[] = [];
  let path: number[][] = [];
  let rects = 0;
  const on: Record<string, unknown> = {
    save: () => void stack.push({ ...now }),
    restore: () => void (now = stack.pop() ?? now),
    beginPath: () => void ((path = []), (rects = 0)),
    moveTo: (x: number, y: number) => void path.push([x, y]),
    lineTo: (x: number, y: number) => void path.push([x, y]),
    rect: () => void rects++,
    clip: (rule?: string) => void (rule === 'evenodd' ? (now.area = rects === 2 ? '둘레' : '종이') : (now.within = true)),
    stroke: () => void strokes.push({ color: now.strokeStyle, area: now.area, pts: path.length, first: path[0] ?? [], within: now.within }),
    fillText: (text: string) => void words.push({ text, color: now.fillStyle, area: now.area }),
    measureText: (t: string) => ({ width: t.length * 6 }),
  };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in on ? on[k] : k === 'strokeStyle' || k === 'fillStyle' ? now[k] : k in t ? t[k] : () => {}),
    set: (t, k: string, v) => {
      if (k === 'strokeStyle' || k === 'fillStyle') now[k] = String(v);
      else t[k] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, strokes, words };
}

/** 1000 × 600 화면. 종이(297 × 210, 1:1)의 왼쪽 아래가 화면 (x, 600 − y) */
function show(space: string, more: { x?: number; y?: number; scale?: number; bg?: number } = {}) {
  const rec = recorder();
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => rec.ctx) as never;
  let v: CadView;
  try {
    v = new CadView(document.body.appendChild(document.createElement('div')));
  } finally {
    HTMLCanvasElement.prototype.getContext = get;
  }
  const doc = createNewDocument('metric');
  const lay = doc.layouts.find((l) => l.blockName.toUpperCase() === PAPER_SPACE)!;
  Object.assign(lay.plot, { paperWidth: 297, paperHeight: 210, paperUnits: 1, rotation: 0, marginLeft: 0, marginBottom: 0, marginRight: 0, marginTop: 0, originX: 0, originY: 0, scaleNumerator: 1, scaleDenominator: 1 });
  const st = new DocState(1, doc, 't.dwg', 0, 0);
  st.space = space;
  const { x = 100, y = 100, scale = 1, bg } = more;
  st.cameras.set(space, { cx: (500 - x) / scale, cy: (300 - y) / scale, scale });
  Object.assign(v, { w: 1000, h: 600, dpr: 1 });
  if (bg !== undefined) v.modelBg = bg;
  v.setState(st);
  rec.strokes.length = rec.words.length = 0;
  const draw = () => {
    rec.strokes.length = rec.words.length = 0;
    (v as unknown as { renderOverlay(): void }).renderOverlay();
    return rec;
  };
  return { v, st, draw };
}
const WHITE = 'rgba(255,255,255,0.9)';
const BLACK = 'rgba(0,0,0,0.85)';
/** 강조 선(점 넷)만 */
const lit = (l: readonly Stroke[]) => l.filter((s) => s.pts === 4).map((s) => `${s.area} ${s.color}`);
const geom = (x0: number, x1: number): OverlayGeom => ({ segs: [x0, 50, x1, 50, x0, 60, x1, 60] });

describe('배치에서 커서를 올린 객체의 강조는', () => {
  it('종이 위에서는 검고 그 둘레에서는 희다. 한쪽에만 있으면 한 번만 긋는다', () => {
    const { v, draw } = show(PAPER_SPACE);
    const at = (g: OverlayGeom) => ((v.overlay.hover = g), lit(draw().strokes));
    expect([at(geom(20, 80)), at(geom(400, 460)), at(geom(280, 320))]).toEqual([[`종이 ${BLACK}`], [`둘레 ${WHITE}`], [`종이 ${BLACK}`, `둘레 ${WHITE}`]]);
  });

  it('종이가 화면을 다 채우거나 화면 밖이면 한 가지 색이다', () => {
    const full = show(PAPER_SPACE, { x: -1000, y: -1000, scale: 20 });
    full.v.overlay.hover = geom(60, 400);
    expect(lit(full.draw().strokes)).toEqual([`종이 ${BLACK}`]);
    const away = show(PAPER_SPACE, { x: -900, y: 100 });
    away.v.overlay.hover = geom(1000, 1100);
    expect(lit(away.draw().strokes)).toEqual([`둘레 ${WHITE}`]);
  });

  it('뷰포트 너머의 객체면 그 뷰포트 안으로 자른다', () => {
    const { v, draw } = show(PAPER_SPACE);
    const cut = () => draw().strokes.filter((s) => s.pts === 4).map((s) => s.within);
    v.overlay.hover = geom(20, 80);
    expect(cut()).toEqual([false]);
    v.overlay.hover = { ...geom(20, 80), within: [30, 40, 60, 40, 60, 70, 30, 70] };
    expect(cut()).toEqual([true]);
  });

  it('선택 미리보기 · 십자선 · 고무줄 · 측정 표식과 글도 같다', () => {
    const { v, draw } = show(PAPER_SPACE);
    Object.assign(v.overlay, { preview: [geom(20, 80)], cursor: { x: 300, y: 300 }, crosshair: true, rubber: [{ pts: [0, 0, 1, 1, 2, 2] }], marks: [{ p: { x: 50, y: 50 }, text: '12.5' }] });
    const { strokes, words } = draw();
    const by = (area: Area) => new Set(strokes.filter((s) => s.area === area).map((s) => s.color));
    expect(['rgba(0,0,0,0.7)', BLACK, '#c27c00'].filter((c) => !by('종이').has(c))).toEqual([]);
    expect(['rgba(255,255,255,0.85)', '#ffd166'].filter((c) => !by('둘레').has(c))).toEqual([]);
    expect([...by('종이')].filter((c) => /255,255,255|#ffd166/.test(c))).toEqual([]);
    expect(words.filter((w) => w.text === '12.5').map((w) => `${w.area} ${w.color}`)).toEqual(['종이 #7a4c00', '둘레 #ffe6a3']);
  });
});

it('모형에서는 전과 같이 모형 바탕을 따른다', () => {
  const at = (bg: number) => {
    const { v, draw } = show(MODEL_SPACE, { bg });
    v.overlay.hover = geom(20, 80);
    return lit(draw().strokes);
  };
  expect([at(0x000000), at(0xffffff)]).toEqual([[`전체 ${WHITE}`], [`전체 ${BLACK}`]]);
});
