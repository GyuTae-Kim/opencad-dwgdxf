/**
 * 757차: 확대해도 곡선이 다시 나뉘지 않아 큰 도면의 작은 원이 16각형으로 보이던 것.
 * 확대가 멎으면 보이는 네모만 다시 나누는 세부 장면(src/app/detail.ts)이 전에는 0.6픽셀부터, 모형 공간에서만, 조각 수 상한(한 바퀴 1024) 안에서 만들어졌고
 * 좌표는 객체 크기의 128배까지 떨어진 묶음 원점에서 float32로 반올림됐다. 여기서는 그린 조각이 정확한 곡선에서 떨어진 거리를 손으로 아는 식으로 잰다.
 */
import { describe, expect, it } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { expandDisplayList } from '../../src/app/pick';
import type { CadDocument, Entity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { arcPoints, ellipsePoints, nurbsPoints } from '../../src/geom/curves';
import * as matrix from '../../src/geom/matrix';
import { type BuildOptions, SceneBuilder, buildSpace } from '../../src/render/build';
import { type DisplayList, SEG_STRIDE, TRI_STRIDE } from '../../src/render/displaylist';
import { TextEngine } from '../../src/text/layout';
import { arc, circle, ellipse, line, lw, spline } from '../edit/make';

type Box = [number, number, number, number];
const text = () => new TextEngine(null);

function docOf(ents: Entity[], size: [number, number] = [987.654, 654.321]): CadDocument {
  const doc = createNewDocument('metric');
  doc.header.set('$EXTMIN', { x: 0, y: 0, z: 0 });
  doc.header.set('$EXTMAX', { x: size[0], y: size[1], z: 0 });
  doc.blocks.get(MODEL_SPACE)!.entities.push(...ents);
  for (const e of ents) doc.entityIndex.set(e.handle, e);
  return doc;
}

/** 그린 선분 [x0, y0, x1, y1](월드) */
const segsOf = (dl: DisplayList): number[][] =>
  dl.chunks.flatMap((c) => {
    const f = new Float32Array(c.segs);
    return Array.from({ length: c.segCount }, (_, i) => [f[i * SEG_STRIDE]! + c.ox, f[i * SEG_STRIDE + 1]! + c.oy, f[i * SEG_STRIDE + 2]! + c.ox, f[i * SEG_STRIDE + 3]! + c.oy]);
  });

/** 네모 안에서 조각이 곡선에서 떨어진 가장 먼 거리(조각마다 17점)와 본 점의 수 */
function off(dl: DisplayList, box: Box, dist: (x: number, y: number) => number): { worst: number; n: number } {
  let worst = 0;
  let n = 0;
  for (const [x0, y0, x1, y1] of segsOf(dl) as Box[])
    for (let i = 0; i <= 16; i++) {
      const x = x0 + ((x1 - x0) * i) / 16;
      const y = y0 + ((y1 - y0) * i) / 16;
      if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
      worst = Math.max(worst, dist(x, y));
      n++;
    }
  return { worst, n };
}

const around = (x: number, y: number, h: number): Box => [x - h, y - h, x + h, y + h];
const toCircle = (cx: number, cy: number, r: number) => (x: number, y: number) => Math.abs(Math.hypot(x - cx, y - cy) - r);
/** 타원(중심·반축·돌린 각)까지의 거리: 곡선에 아주 가까운 점이라 F/|∇F|가 거리와 같다 */
const toEllipse = (cx: number, cy: number, a: number, b: number, t: number) => (x: number, y: number) => {
  const u = (x - cx) * Math.cos(t) + (y - cy) * Math.sin(t);
  const v = -(x - cx) * Math.sin(t) + (y - cy) * Math.cos(t);
  return Math.abs((u / a) ** 2 + (v / b) ** 2 - 1) / (2 * Math.hypot(u / a ** 2, v / b ** 2));
};

function region(doc: CadDocument, focus: Box, tolerance: number, o: Partial<BuildOptions> = {}): DisplayList {
  return new SceneBuilder(doc, { text: text(), tolerance, focus, ...o } as BuildOptions).buildRegion(MODEL_SPACE, () => true);
}

/** 블록 K(반지름 1인 원)를 가로 200배·세로 40배로 늘리고 30도 돌려 (500, 300)에 */
function stretched(): CadDocument {
  const doc = docOf([]);
  doc.blocks.set('K', { name: 'K', handle: 'F1', recordHandle: 'F2', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [circle(0, 0, 1)] });
  const ins = { ...entityDefaults(), type: 'INSERT', handle: 'F3', block: 'K', insert: { x: 500, y: 300, z: 0 }, scale: { x: 200, y: 40, z: 1 }, rotation: Math.PI / 6, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as unknown as Entity;
  doc.blocks.get(MODEL_SPACE)!.entities.push(ins);
  doc.entityIndex.set('F3', ins);
  return doc;
}

describe('확대해 보는 네모 안은 조각 수 상한과 상관없이 공차 안', () => {
  const C = [500.321, 350.654, 200.2] as const;
  const end = (t: number): [number, number] => [500 + 200 * Math.cos(t) * Math.cos(Math.PI / 6), 300 + 200 * Math.cos(t) * Math.sin(Math.PI / 6)];
  const cases: [string, CadDocument, [number, number], (x: number, y: number) => number][] = [
    ['원', docOf([circle(...C)]), [C[0] + C[2], C[1]], toCircle(...C)],
    ['호', docOf([arc(...C, -40, 50)]), [C[0] + C[2], C[1]], toCircle(...C)],
    ['타원', docOf([ellipse(500, 350, 300, 0, 0.5)]), [800, 350], toEllipse(500, 350, 300, 150, 0)],
    ['폴리선의 호', docOf([lw([[300, 350, 1], [700, 350]])]), [500, 150], toCircle(500, 350, 200)],
    ['가로 200 · 세로 40배로 늘린 블록 속 원', stretched(), end(0), toEllipse(500, 300, 200, 40, Math.PI / 6)],
  ];
  it.each(cases)('%s: 가로 0.02인 네모에서 0.00001 안', (_n, doc, at, dist) => {
    const box = around(...at, 0.01);
    const r = off(region(doc, box, 1e-5), box, dist);
    expect(r.n).toBeGreaterThan(8);
    expect(r.worst).toBeLessThan(1.05e-5);
  });

  it('스플라인: 매듭 구간마다 64조각에서 멈추지 않는다', () => {
    const e = spline([
      [0, 0],
      [300, 600],
      [600, -600],
      [900, 300],
    ]) as Extract<Entity, { type: 'SPLINE' }>;
    // 가운데(매개변수 0.5): 베지에 식 (P0 + 3P1 + 3P2 + P3)/8
    const mid = [(0 + 900 + 1800 + 900) / 8, (0 + 1800 - 1800 + 300) / 8] as const;
    const box = around(mid[0], mid[1], 0.5);
    const B = (t: number): [number, number] => {
      const k = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
      return [k[1]! * 300 + k[2]! * 600 + k[3]! * 900, k[1]! * 600 - k[2]! * 600 + k[3]! * 300];
    };
    const near = (x: number, y: number): number => {
      let [a, b] = [0.49, 0.51];
      const d = (t: number) => Math.hypot(B(t)[0] - x, B(t)[1] - y);
      for (let i = 0; i < 80; i++) {
        const [p, q] = [a + (b - a) / 3, b - (b - a) / 3];
        if (d(p) < d(q)) b = q;
        else a = p;
      }
      return d((a + b) / 2);
    };
    const r = off(region(docOf([e]), box, 1e-6), box, near);
    expect(r.n).toBeGreaterThan(16);
    expect(r.worst).toBeLessThan(1.3e-6);
  });

  it('긴 선의 끝과 중간이 float32로 반올림되지 않는다(전에는 0.002쯤 — 확대하면 몇 픽셀)', () => {
    const doc = docOf([line(0.123, 0.457, 987.654, 654.321)]);
    const L = Math.hypot(987.531, 653.864);
    const dist = (x: number, y: number) => Math.abs((x - 0.123) * 653.864 - (y - 0.457) * 987.531) / L;
    for (const at of [
      [987.654, 654.321],
      [0.123 + 987.531 / 3, 0.457 + 653.864 / 3],
    ] as const) {
      const box = around(at[0], at[1], 0.01);
      const r = off(region(doc, box, 1e-6), box, dist);
      expect(r.n).toBeGreaterThan(0);
      expect(r.worst).toBeLessThan(1e-8);
    }
  });

  it('네모 밖은 다시 나누지 않는다: 곁의 원 100개는 조각이 담기지 않는다', () => {
    const many = Array.from({ length: 100 }, (_, i) => circle(100 + (i % 10) * 50, 100 + Math.floor(i / 10) * 50, 5));
    const box = around(105, 100, 0.5);
    const n = segsOf(region(docOf(many), box, 1e-6)).length;
    expect(n).toBeGreaterThan(10);
    expect(n).toBeLessThan(2000);
  });
});

describe('전에 맞던 것', () => {
  it('네모를 주지 않으면 곡선 점이 그대로', () => {
    // r 10, 공차 0.1: 한 조각의 각 2·acos(0.99) = 0.2831 → 90도에 6조각
    const p = arcPoints(0, 0, 10, 0, Math.PI / 2, 0.1);
    expect(p.length / 2).toBe(7);
    expect(p[2]).toBeCloseTo(10 * Math.cos(Math.PI / 12), 12);
    expect(ellipsePoints(0, 0, 10, 0, 1, 0, Math.PI / 2, 0.1)).toHaveLength(14);
    expect(nurbsPoints(3, [0, 0, 0, 0, 1, 1, 1, 1], [0, 1, 2, 3].map((x) => ({ x, y: 0, z: 0 })), undefined, 0.1)).toHaveLength(21);
  });

  it('배율이 같은(돌리고 뒤집은) 자리는 전과 같은 정밀도, 다르면 큰 쪽', () => {
    const { maxStretch, planarScale, multiply, rotationZ, scaling } = matrix;
    const same = multiply(rotationZ(0.7), scaling(-3, 3, 3));
    expect(maxStretch(same)).toBe(planarScale(same));
    expect(maxStretch(multiply(rotationZ(0.7), scaling(200, -40, 1)))).toBeCloseTo(200, 9);
    expect(maxStretch(multiply(scaling(3, 1, 1), rotationZ(0.4)))).toBeCloseTo(3, 9);
  });

  it('겹침 순서: 그리기 순서 표로 앞에 온 객체가 세부 장면에서도 앞', () => {
    const ents = [0, 1, 2].map((i) => ({ ...line(0, i, 10, i), handle: `E${i}` }) as Entity);
    const doc = docOf(ents);
    const ms = doc.blocks.get(MODEL_SPACE)!;
    const rec = doc.blockRecords.get(MODEL_SPACE);
    // E0을 맨 앞으로: E0 → 정렬 키 E3
    doc.objects.set('D1', { type: 'DICTIONARY', handle: 'D1', entries: new Map([['ACAD_SORTENTS', 'D2']]), hardOwner: false, cloning: 1 });
    doc.objects.set('D2', { type: 'SORTENTSTABLE', handle: 'D2', owner: 'D1', blockRecord: ms.recordHandle, entries: [{ entity: 'E0', sort: 'E3' }] });
    doc.blockRecords.set(MODEL_SPACE, { ...rec, name: '*Model_Space', handle: ms.recordHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true, xdict: 'D1' });
    const front = (dl: DisplayList) => {
      const c = dl.chunks[0]!;
      const f = new Float32Array(c.segs);
      return Array.from({ length: c.segCount }, (_, i) => ({ y: Math.round(f[i * SEG_STRIDE + 1]! + c.oy), z: f[i * SEG_STRIDE + 4]! }))
        .sort((a, b) => a.z - b.z)
        .map((q) => q.y);
    };
    const base = front(buildSpace(doc, MODEL_SPACE, { text: text() }).list);
    expect([base, [...base].reverse()]).toContainEqual([1, 2, 0]);
    expect(front(region(doc, [-1, -1, 11, 11], 0.01))).toEqual(base);
  });
});

describe('폭 있는 호의 대시 끝은 호의 접선에 수직', () => {
  it.each([
    [1, '시계 반대'],
    [-1, '시계'],
  ])('반지름 100 · 폭 10 · 볼록도 %i(%s 방향): 대시마다 안팎 끝이 같은 각', (bulge) => {
    const doc = docOf([{ ...lw([[-100, 0, bulge], [100, 0]], false, undefined, 10), linetype: 'D' } as Entity], [200, 200]);
    const el = (length: number) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } });
    doc.linetypes.set('D', { name: 'D', handle: 'A0', flags: 0, description: '', patternLength: 15, elements: [el(10), el(-5)] });
    // 성긴 공차(한 조각 11.5도)여도 끝은 정확하다
    const { list } = buildSpace(doc, MODEL_SPACE, { text: text(), tolerance: 0.5 });
    const pts: [number, number][] = [];
    for (const c of list.chunks) {
      const f = new Float32Array(c.tris);
      for (let i = 0; i < c.triCount * 3; i++) {
        const x = f[i * TRI_STRIDE]! + c.ox;
        const y = f[i * TRI_STRIDE + 1]! + c.oy;
        pts.push([Math.hypot(x, y), Math.atan2(y, x)]);
      }
    }
    // 폭은 어디서나 10: 바깥 점마다 안쪽으로 10 떨어진 점이 같은 각에 있다(좌표의 float32 반올림 0.002를 봐 준다. 전에는 끝이 화면 현에 수직이라 조각 각의 절반까지 기울었다)
    const outer = pts.filter(([r]) => r > 100);
    expect(outer.length).toBeGreaterThan(40);
    const bad = outer.filter(([r, a]) => !pts.some(([q, b]) => Math.abs(r - q - 10) < 0.01 && Math.abs(a - b) < 1e-4));
    expect(bad).toEqual([]);
  });
});

/** 세부 장면을 만드는 데 쓰는 것만 갖춘 앱: 화면 1280×800, 넘겨받은 배율과 가운데 */
async function stage(doc: CadDocument, cam: { x: number; y: number; scale: number }, o: { layout?: boolean; ratio?: number; found?: number } = {}) {
  const mod = await import('../../src/app/detail');
  const st = new DocState(1, doc, 't.dwg', 0, 0);
  const renderer = { upload: () => ({}), dispose: () => void state.disposed++ };
  const state = { disposed: 0 };
  const vis = (): Box => [cam.x - 640 / cam.scale, cam.y - 400 / cam.scale, cam.x + 640 / cam.scale, cam.y + 400 / cam.scale];
  for (const space of [MODEL_SPACE, PAPER_SPACE]) {
    const b = buildSpace(doc, space, { text: text() });
    st.scenes.set(space, { source: b.list, bounds: { minX: 0, minY: 0, maxX: 987.654, maxY: 654.321 }, entities: [], annotative: 0 } as never);
  }
  if (o.layout) st.space = PAPER_SPACE;
  const view = { renderer, detail: null, layoutDetails: new Map(), shownXrefs: new Map(), pixelRatio: o.ratio ?? 1, camera: () => cam, visibleWorld: vis, paperView: () => ({ scale: cam.scale, visible: vis() }), requestRender() {} };
  const pickerFor = (_s: DocState, space: string) => ({ overlapping: () => (o.found ? Array.from({ length: o.found }, (_, i) => `N${i}`) : doc.blocks.get(space)!.entities.map((e) => e.handle)) });
  const app = { view, text: text(), pickerFor, imageKeys: new Set(), pdfPages: new Map() } as unknown as App;
  return { app, st, state, cam, view: app.view, update: () => mod.updateDetails(app, st), drop: () => mod.dropDetails(app), vis };
}

const VP = (over: Partial<ViewportEntity> = {}): ViewportEntity =>
  ({
    ...entityDefaults(), handle: '3A', type: 'VIEWPORT', center: { x: 150, y: 100, z: 0 }, width: 200, height: 160, status: 2, id: 2, viewCenter: { x: 500, y: 350 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 1, y: 1 },
    gridSpacing: { x: 1, y: 1 }, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: { x: 0, y: 0, z: 0 }, lensLength: 50, frontClip: 0, backClip: 0, viewHeight: 320, snapAngle: 0, twistAngle: 0, circleSides: 100, flags: 32864, frozenLayers: [], renderMode: 0, ucsPerViewport: false, ...over,
  }) as unknown as ViewportEntity;

describe('확대가 멎으면 세부 장면을 만든다', () => {
  const small = () => docOf([circle(500.321, 350.654, 1.1)]);
  const dist = toCircle(500.321, 350.654, 1.1);

  it('모형 공간: 반지름 1.1인 원이 장치 픽셀 1/8 안(전에는 배율 20에서 1/4픽셀 넘게 벌어진 채였다)', async () => {
    const s = await stage(small(), { x: 500, y: 350, scale: 20 });
    expect(off(s.st.scenes.get(MODEL_SPACE)!.source, s.vis(), dist).worst * 20).toBeGreaterThan(0.25);
    expect(s.update()).toBe(true);
    expect(off(s.view.detail!.scene.source, s.vis(), dist).worst * 20).toBeLessThan(0.126);
    // 같은 화면에서는 다시 만들지 않고, 화소가 두 배인 휴대폰에서는 그만큼 더 곱다
    expect(s.update()).toBe(false);
    const phone = await stage(small(), { x: 500, y: 350, scale: 20 }, { ratio: 2 });
    phone.update();
    expect(off(phone.view.detail!.scene.source, phone.vis(), dist).worst * 40).toBeLessThan(0.126);
  });

  it('곡선이 매끈하게 보이는 배율에서는 만들지 않고, 멀어지면 놓는다', async () => {
    const s = await stage(small(), { x: 500, y: 350, scale: 20 });
    s.update();
    s.cam.scale = 1;
    expect(s.update()).toBe(true);
    expect(s.view.detail).toBeNull();
    expect(s.state.disposed).toBe(1);
    expect(s.update()).toBe(false);
  });

  it('배치: 뷰포트 안 모형과 종이 공간의 원을 따로 다시 나눈다', async () => {
    const doc = small();
    const ring = { ...circle(150.4, 100.2, 0.7), handle: 'P1' } as Entity;
    doc.blocks.get(PAPER_SPACE)!.entities.push(VP({ handle: '39', id: 1 }), VP(), ring);
    const s = await stage(doc, { x: 150, y: 100, scale: 60 }, { layout: true });
    expect(s.update()).toBe(true);
    expect(s.view.detail).toBeNull();
    expect([...s.view.layoutDetails.keys()].sort()).toEqual(['', '3A']);
    const model = s.view.layoutDetails.get('3A')!;
    // 뷰포트 축척 1:2 → 모형 1이 화면 30픽셀
    expect(model.scale).toBe(30);
    expect(off(model.scene.source, [490, 340, 510, 360], dist).worst * 30).toBeLessThan(0.126);
    expect(off(s.view.layoutDetails.get('')!.scene.source, [149, 99, 152, 102], toCircle(150.4, 100.2, 0.7)).worst * 60).toBeLessThan(0.126);
    s.drop();
    expect([s.view.layoutDetails.size, s.state.disposed]).toEqual([0, 2]);
  });

  it('돌린(비틀린) 뷰포트에서 보이는 모형 범위', async () => {
    const { viewportVisible } = await import('../../src/app/detail');
    const { viewportXf } = await import('../../src/app/scene');
    const doc = small();
    const all = viewportVisible(viewportXf(doc, VP({ twistAngle: Math.PI / 2 })), [-1e9, -1e9, 1e9, 1e9])!;
    // 폭 200 · 높이 160, 1:2 → 모형 400 × 320이 90도 돌아 320 × 400
    expect([all[2] - all[0], all[3] - all[1]].map((v) => Math.round(v))).toEqual([320, 400]);
    expect(viewportVisible(viewportXf(doc, VP()), [0, 0, 40, 300])).toBeNull();
  });

  it('화면이 멈추지 않게 둔 한도는 그대로: 객체가 3만 개를 넘으면 만들지 않는다', async () => {
    const s = await stage(small(), { x: 500, y: 350, scale: 200 }, { found: 30001 });
    expect(s.update()).toBe(false);
    expect(s.view.detail).toBeNull();
  });

  it('0.6픽셀이 안 될 때는 블록 속까지 4천 개까지만 다시 그린다(그보다 거칠면 전처럼)', async () => {
    const doc = small();
    doc.blocks.set('BIG', { name: 'BIG', handle: 'F1', recordHandle: 'F2', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [line(0, 0, 1, 0), line(0, 0, 0, 1)] });
    const ins = { ...entityDefaults(), type: 'INSERT', handle: 'F3', block: 'BIG', insert: { x: 1, y: 1, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 50, rowCount: 50, columnSpacing: 1, rowSpacing: 1, attribs: [] } as unknown as Entity;
    doc.blocks.get(MODEL_SPACE)!.entities.push(ins);
    doc.entityIndex.set('F3', ins);
    expect(tableKey('Big')).toBe('BIG');
    const s = await stage(doc, { x: 500, y: 350, scale: 20 });
    s.update();
    expect(s.view.detail).toBeNull();
    s.cam.scale = 40;
    s.update();
    expect(s.view.detail).not.toBeNull();
  });
});

describe('고른 객체의 강조도 다시 나눈 곡선으로', () => {
  it('표시 목록에서 그 객체의 것만 꺼낸다', () => {
    const [a, b] = [circle(10, 10, 3), line(0, 0, 20, 5)];
    const dl = region(docOf([a, b]), [0, 0, 30, 30], 0.001);
    const only = expandDisplayList(dl, dl.entities.find((e) => e.handle === b.handle));
    expect(only.segs.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 0, 20, 5]);
    expect(expandDisplayList(dl).segs.length).toBeGreaterThan(400);
  });
});
