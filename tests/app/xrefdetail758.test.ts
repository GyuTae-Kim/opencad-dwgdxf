/**
 * 758차: 외부 참조 속 곡선의 깊이 확대. 757차의 세부 장면은 이 도면의 객체만 다시 나눠, 확대하면 참조 도면의 원만 각져 보였다. 그린 조각이 원에서 떨어진
 * 거리를 화면 픽셀로 잰다(그보다 앞서, 모형을 깊이 확대하면 참조가 통째로 사라지던 것도). 참조는 90도 돌리고 두 배로 (100, 50)에 놓았다.
 */
import { describe, expect, it } from 'vitest';
import type { App } from '../../src/app/app';
import { type DetailScene, type Region, type ShownXref, dropDetails, updateDetails, xrefDetailShows, xrefKey, xrefVisible } from '../../src/app/detail';
import { DocState } from '../../src/app/docstate';
import { type XrefPlacement } from '../../src/app/refs';
import { SpaceScene } from '../../src/app/scene';
import { CadView } from '../../src/app/view';
import type { Entity, LineEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { buildSpace } from '../../src/render/build';
import { type DisplayList, SEG_STRIDE } from '../../src/render/displaylist';
import { TextEngine } from '../../src/text/layout';
import { circle, line } from '../edit/make';

const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose: () => void disposed++ } as never;
let disposed = 0;
const C = [4000.25, 3000.5, 1.1] as const;

function placed(ents: Entity[]): XrefPlacement {
  const doc = createNewDocument('metric');
  doc.header.set('$EXTMIN', { x: 0, y: 0, z: 0 });
  doc.header.set('$EXTMAX', { x: 8000, y: 6000, z: 0 });
  doc.blocks.get(MODEL_SPACE)!.entities.push(...ents);
  const s = buildSpace(doc, MODEL_SPACE, { text });
  const scene = new SpaceScene(renderer, { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 }, MODEL_SPACE);
  return { file: { name: 'a.dwg', docId: 9, doc, scene, layers: s.layers }, m: [0, 2, -2, 0, 100, 50], layers: s.layers, key: 'xref|1|a|A|0|' };
}
/** 네모 안의 조각이 원에서 떨어진 가장 먼 거리(참조 도면 단위) */
function off(dl: DisplayList, [cx, cy, r]: readonly [number, number, number]): number {
  let worst = -1;
  for (const c of dl.chunks) {
    const f = new Float32Array(c.segs);
    for (let i = 0; i < c.segCount; i++)
      for (let t = 0; t <= 8; t++) {
        const x = f[i * SEG_STRIDE]! + ((f[i * SEG_STRIDE + 2]! - f[i * SEG_STRIDE]!) * t) / 8 + c.ox;
        const y = f[i * SEG_STRIDE + 1]! + ((f[i * SEG_STRIDE + 3]! - f[i * SEG_STRIDE + 1]!) * t) / 8 + c.oy;
        worst = Math.max(worst, Math.abs(Math.hypot(x - cx, y - cy) - r));
      }
  }
  return worst;
}
/** 참조의 원 둘레를 화면 가득 본다: scale은 CSS 픽셀 / 참조 도면 단위 */
function stage(p: XrefPlacement, scale: number) {
  const st = new DocState(1, createNewDocument('metric'), 't.dwg', 0, 0);
  const shown = (s: number, dx = 0): ShownXref => ({ p, vis: [C[0] + dx - 400 / s, C[1] - 300 / s, C[0] + dx + 400 / s, C[1] + 300 / s], scale: s });
  const key = xrefKey('model', p);
  const view = { renderer, detail: null, layoutDetails: new Map<string, DetailScene>(), shownXrefs: new Map([[key, shown(scale)]]), pixelRatio: 1, camera: () => ({ scale: 1 }), visibleWorld: (): Region => [0, 0, 1, 1], requestRender() {} };
  const app = { view, text, pickerFor: () => null, imageKeys: new Set(), pdfPages: new Map() } as unknown as App;
  return { view, app, st, key, shown, update: () => updateDetails(app, st), get: () => view.layoutDetails.get(key) };
}

describe('외부 참조의 깊이 확대', () => {
  it('반지름 1.1인 원: 기본 장면은 1/4픽셀 넘게 벌어지고, 세부 장면은 1/8 안 — 같은 화면에서는 다시 만들지 않는다', () => {
    const p = placed([circle(...C), circle(100, 100, 5)]);
    const s = stage(p, 40);
    expect(off(p.file.scene.source, C) * 40).toBeGreaterThan(0.25);
    expect(s.update()).toBe(true);
    const d = s.get()!;
    // 멀리 있는 원은 담지 않는다
    expect(off(d.scene.source, C) * 40).toBeLessThan(0.126);
    expect(xrefDetailShows(d, p, s.shown(40).vis)).toBe(true);
    expect(xrefDetailShows(d, p, s.shown(40, 60).vis)).toBe(false);
    expect(s.update()).toBe(false);
    // 화면에서 사라지면(다른 도면 · 꺼진 도면층) 놓는다
    const was = disposed;
    s.view.shownXrefs.clear();
    expect(s.update()).toBe(true);
    expect([s.view.layoutDetails.size, disposed - was]).toEqual([0, 1]);
  });

  it('참조를 다시 읽으면(장면이 바뀌면) 옛 세부 장면을 쓰지 않는다', () => {
    const p = placed([circle(...C)]);
    const s = stage(p, 40);
    s.update();
    const d = s.get()!;
    const q = { ...p, file: placed([circle(...C)]).file };
    expect(xrefDetailShows(d, q, s.shown(40).vis)).toBe(false);
    dropDetails(s.app);
    expect(s.get()).toBeUndefined();
  });

  it('한도는 그대로: 0.6픽셀이 안 되면 4천 개까지, 매끈하게 보이는 배율이면 만들지 않는다', () => {
    const many = Array.from({ length: 4001 }, (_, i) => line(C[0] - 2, C[1] + i * 1e-4, C[0] + 2, C[1] + i * 1e-4));
    // 정밀도 0.2(대각선 10,000 × 2e-5)라 배율 2는 0.4픽셀, 4는 0.8픽셀
    const light = stage(placed([circle(...C), ...many]), 2);
    expect([light.update(), light.get()]).toEqual([false, undefined]);
    const coarse = stage(placed([circle(...C), ...many]), 4);
    expect(coarse.update()).toBe(true);
    const flat = stage(placed([circle(...C)]), 1);
    expect(flat.update()).toBe(false);
  });

  it('보이는 자리: 돌리고 두 배로 놓은 참조의 좌표로, 자르기 경계 밖은 뺀다', () => {
    const p = placed([line(0, 0, 1, 0) as LineEntity]);
    // 참조 (x, y) → (100 − 2y, 50 + 2x)
    expect(xrefVisible(p, [80, 50, 100, 90], null)!.map((v) => +v.toFixed(9) + 0)).toEqual([0, 0, 20, 10]);
    expect(xrefVisible(p, [80, 50, 100, 90], [90, 40, 200, 40, 200, 70, 90, 70])!.map((v) => +v.toFixed(9) + 0)).toEqual([0, 0, 10, 5]);
    expect(xrefVisible(p, [80, 50, 100, 90], [200, 200, 300, 200, 300, 300])).toBeNull();
  });

  it('이 도면의 세부 장면을 보일 때도 참조가 사라지지 않고(전에는 통째로 빠졌다), 참조의 세부 장면이 있으면 그것을 그린다', () => {
    const p = placed([circle(...C)]);
    const s = stage(p, 40);
    const doc = s.st.doc;
    doc.header.set('$EXTMAX', { x: 8000, y: 6000, z: 0 });
    const drawn: unknown[] = [];
    const gl = new Proxy({}, { get: (_t, k) => (k === 'draw' ? (gpu: unknown) => void drawn.push(gpu) : () => {}) });
    const b = buildSpace(doc, MODEL_SPACE, { text });
    // 참조 INSERT는 제 조각이 없어 기본 장면의 목록에만 있다
    const list = { ...b.list, xrefs: [{ key: 'A', m: p.m, style: 0 }] } as unknown as DisplayList;
    s.st.scenes.set(MODEL_SPACE, { source: list, gpu: 'base', styleData: () => new Float32Array(8) } as never);
    const cam = { cx: 100 - 2 * C[1], cy: 50 + 2 * C[0], scale: 20 };
    const area = { x: 0, y: 0, w: 800, h: 600 };
    const view = Object.assign(Object.create(CadView.prototype) as object, {
      renderer: gl, state: s.st, dpr: 1, modelBg: 0, lwDisplay: false, layoutDetails: new Map<string, DetailScene>(), shownXrefs: new Map<string, ShownXref>(),
      xrefPlacements: (_s: unknown, l: DisplayList) => (l.xrefs?.length ? [p] : []), modelStyleOverride: null, modelExtras: null,
      detail: { docId: 1, space: MODEL_SPACE, gen: s.st.gen, region: [-1e9, -1e9, 1e9, 1e9], scale: 20, scene: { source: b.list, gpu: 'host detail', styleData: () => new Float32Array(8) } },
    }) as unknown as Pick<CadView, 'layoutDetails' | 'shownXrefs'> & { drawModelArea(...a: unknown[]): void };
    (p.file.scene as { gpu: unknown }).gpu = 'xref base';
    view.drawModelArea(s.st, cam, area, true);
    expect(drawn).toEqual(['xref base', 'host detail']);
    // 화면 1280 × 800이 아니라 이 자리(800 × 600)의 보이는 네모: 참조 도면 단위 하나가 40픽셀
    const [key, shown] = [...view.shownXrefs][0]!;
    expect(shown.scale).toBeCloseTo(40, 9);
    expect(shown.vis.map((v) => +v.toFixed(6))).toEqual([C[0] - 7.5, C[1] - 10, C[0] + 7.5, C[1] + 10]);
    view.layoutDetails.set(key, { docId: 1, space: MODEL_SPACE, gen: 0, region: [0, 0, 8000, 6000], scale: 40, xref: p.file.scene, scene: { gpu: 'xref detail', styleData: () => new Float32Array(8) } as never });
    drawn.length = 0;
    view.drawModelArea(s.st, cam, area, true);
    expect(drawn).toEqual(['xref detail', 'host detail']);
  });
});
