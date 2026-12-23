// @vitest-environment jsdom
/**
 * 767차: 구성선(XLINE)과 광선(RAY)은 도면의 범위에 들지 않아 객체 상자가 없다. 전에는 그래서 화면에 보여도 고르기 · 스냅 · 모두 고르기 · 강조 · 크게
 * 확대한 화면 · 출력에서 빠졌다. 무작위 견줌은 endlessrandom767.test.ts
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCommands } from '../../src/app/commands';
import { updateDetails } from '../../src/app/detail';
import { registerDrawCommands } from '../../src/app/draw';
import { exportPageSvg, modelPage, pdfContent } from '../../src/app/export';
import { pageToWmf } from '../../src/app/filecmds-export';
import { registerModifyCommands } from '../../src/app/modify';
import { linkXrefFiles } from '../../src/app/refs';
import { viewportXf } from '../../src/app/scene';
import { findSnaps } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import { viewportPick, viewportSnaps } from '../../src/app/vpsnap';
import type { CadDocument, Entity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { extendEntity } from '../../src/edit/geom/trim';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
afterEach(() => document.body.replaceChildren());

const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, setImage() {}, hideEntities() {}, gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 } } as never;
type Pt = { x: number; y: number };
const P = (x: number, y: number, z = 0) => ({ x, y, z });
const d2r = Math.PI / 180;
let serial = 0xa000;
const H = () => (serial++).toString(16).toUpperCase();
/** (x, y)를 지나 a도로 가는 구성선이나 광선 */
const inf = (type: 'XLINE' | 'RAY', x: number, y: number, a: number, more: object = {}): Entity =>
  ({ ...entityDefaults(), type, handle: H(), base: P(x, y), direction: P(Math.cos(a * d2r), Math.sin(a * d2r)), ...more }) as unknown as Entity;
const line = (x0: number, y0: number, x1: number, y1: number, more: object = {}): Entity => ({ ...entityDefaults(), type: 'LINE', handle: H(), start: P(x0, y0), end: P(x1, y1), ...more }) as unknown as Entity;
const insert = (block: string, more: object = {}): Entity =>
  ({ ...entityDefaults(), type: 'INSERT', handle: H(), block, insert: P(0, 0), scale: P(1, 1, 1), rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more }) as unknown as Entity;
function put(d: CadDocument, space: string, ...ents: Entity[]): void {
  for (const e of ents) {
    d.blocks.get(space)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
}
const define = (d: CadDocument, name: string, entities: Entity[], more: object = {}) => d.blocks.set(tableKey(name), { name, handle: H(), recordHandle: H(), basePoint: P(0, 0), flags: 0, entities, ...more } as never);
const files = new Map<string, CadDocument>();
const msgOf = (doc: CadDocument, space = MODEL_SPACE, ltFactor?: number) => {
  const s = buildSpace(doc, space, { text, ltFactor });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};
function draw(h: RealApp, space = MODEL_SPACE): void {
  h.app.edits.syncLayers(h.st);
  h.st.addScene(renderer, msgOf(h.doc, space) as never, space);
  h.app.resetPicker(h.st, space);
}
function setup(prep: (d: CadDocument) => void): RealApp {
  const h = makeApp(prep);
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  for (const f of [registerCommands, registerDrawCommands, registerModifyCommands]) f(h.app);
  let id = 50;
  const docs = new Map<number, CadDocument>();
  Object.assign(h.app.engine, {
    open: async (name: string) => {
      const doc = files.get(name)!;
      docs.set(++id, doc);
      return { docId: id, doc, model: msgOf(doc) };
    },
    build: async (d: number, sp: string, ltf?: number) => msgOf(docs.get(d) ?? h.doc, sp, ltf),
    images() {},
  });
  h.app.polarOn = h.app.otrackOn = h.app.dynOn = h.app.osnapOn = false;
  draw(h);
  return h;
}

// ---------------------------------------------------------------------------
// 놓인 자리마다
// ---------------------------------------------------------------------------
/** 블록 정의의 점이 공간에 나오는 자리: 2배, 0.4 라디안, (1000, 500) */
const T = (p: Pt): Pt => ({ x: 1000 + 2 * (p.x * Math.cos(0.4) - p.y * Math.sin(0.4)), y: 500 + 2 * (p.x * Math.sin(0.4) + p.y * Math.cos(0.4)) });
const SPOT = { insert: P(1000, 500), scale: P(2, 2, 2), rotation: 0.4 };
const PAPER = '*PAPER_SPACE';
const viewport = (more: object = {}) =>
  ({ ...entityDefaults(), type: 'VIEWPORT', handle: 'V1', center: P(100, 100), width: 400, height: 400, id: 2, status: 1, viewCenter: { x: 0, y: 0 }, viewHeight: 4000, viewTarget: P(0, 0), viewDirection: P(0, 0, 1), twistAngle: 0.3, flags: 0, frozenLayers: [], ...more }) as unknown as ViewportEntity;
interface Placed {
  h: RealApp;
  space: string;
  /** 눌렀을 때 잡힐 객체 */
  top: string;
  at: (p: Pt) => Pt;
  vp?: ViewportEntity;
}
const id = (p: Pt) => p;
const places: [string, (es: Entity[]) => Promise<Placed>][] = [
  ['모형', async (es) => ({ h: setup((d) => put(d, MODEL_SPACE, ...es)), space: MODEL_SPACE, top: es[0]!.handle, at: id })],
  [
    '배치',
    async (es) => {
      const h = setup((d) => put(d, PAPER, ...es));
      draw(h, PAPER);
      return { h, space: PAPER, top: es[0]!.handle, at: id };
    },
  ],
  ['배치의 뷰포트', async (es) => ({ h: setup((d) => put(d, MODEL_SPACE, ...es)), space: MODEL_SPACE, top: es[0]!.handle, at: id, vp: viewport() })],
  [
    '블록',
    async (es) => {
      const i = insert('B', SPOT);
      return { h: setup((d) => (define(d, 'B', es), put(d, MODEL_SPACE, i))), space: MODEL_SPACE, top: i.handle, at: T };
    },
  ],
  [
    '외부 참조',
    async (es) => {
      const x = createNewDocument('metric');
      put(x, MODEL_SPACE, ...es);
      files.set('e767.dwg', x);
      const i = insert('X', SPOT);
      const h = setup((d) => (define(d, 'X', [], { flags: 4, xrefPath: 'e767.dwg' }), put(d, MODEL_SPACE, i)));
      await linkXrefFiles(h.app, [{ name: 'e767.dwg', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
      return { h, space: MODEL_SPACE, top: i.handle, at: T };
    },
  ],
  [
    '다중 삽입의 셋째 열 둘째 행',
    async (es) => {
      const i = insert('M', { ...SPOT, columnCount: 3, rowCount: 2, columnSpacing: 70, rowSpacing: 90 });
      const at = (p: Pt) => {
        const q = T(p);
        return { x: q.x + 140 * Math.cos(0.4) - 90 * Math.sin(0.4), y: q.y + 140 * Math.sin(0.4) + 90 * Math.cos(0.4) };
      };
      return { h: setup((d) => (define(d, 'M', es), put(d, MODEL_SPACE, i))), space: MODEL_SPACE, top: i.handle, at };
    },
  ],
];

describe('767 구성선과 광선은 어디에 놓여도 화면에 보이는 자리에서 잡힌다', () => {
  for (const [name, make] of places)
    it.each(['XLINE', 'RAY'] as const)(`${name}: %s`, async (type) => {
      // 30도로 (10, 20)을 지나고, x = 200에서 다른 선과 만난다
      const { h, space, top, at, vp } = await make([inf(type, 10, 20, 30), line(200, 0, 200, 300)]);
      const u = { x: Math.cos(30 * d2r), y: Math.sin(30 * d2r) };
      /** 기준점에서 s만큼 간 자리에서 왼쪽으로 off */
      const on = (s: number, off = 0) => at({ x: 10 + u.x * s - u.y * off, y: 20 + u.y * s + u.x * off });
      const pk = h.app.pickerFor(h.st, space)!;
      const vx = vp && viewportXf(h.doc, vp);
      // 뷰포트: 모형 점을 종이에
      const paper = (m: Pt): Pt => {
        const [c, s] = [Math.cos(-vx!.twist), Math.sin(-vx!.twist)];
        const [x, y] = [m.x - vx!.refX, m.y - vx!.refY];
        return { x: 100 + vx!.k * (c * x - s * y), y: 100 + vx!.k * (s * x + c * y) };
      };
      const pick = (p: Pt) => (vx ? (viewportPick([vx], pk, h.st.layers, paper(p), vx.k)?.handle ?? null) : pk.pick(p.x, p.y, 1));
      const snap = (kind: SnapKind, p: Pt, base: Pt | null = null) =>
        vx ? viewportSnaps(h.doc, [vx], pk, h.st.layers, paper(p), vx.k, new Set([kind]), base && paper(base), new Map()).map((q) => q.viewport!.model) : findSnaps(h.doc, pk, p, 1, new Set([kind]), base);
      const expectAt = (kind: SnapKind, cursor: Pt, want: Pt | null, base: Pt | null = null) => {
        const got = snap(kind, cursor, base)[0];
        if (!want) expect(got, kind).toBeUndefined();
        else expect(got ? Math.hypot(got.x - want.x, got.y - want.y) : Infinity, kind).toBeLessThan(1e-6);
      };
      expect([pick(on(700, 0.3)), pick(on(3, 0.3)), pick(on(700, 3))]).toEqual([top, top, null]);
      expect(pick(on(-60, 0.3))).toBe(type === 'RAY' ? null : top);
      // 구성선의 중간점은 기준점, 광선의 끝점은 시작점
      expectAt('mid', on(0.2, 0.2), type === 'XLINE' ? on(0) : null);
      expectAt('end', on(0.2, 0.2), type === 'RAY' ? on(0) : null);
      expectAt('int', on(190 / u.x + 0.2, 0.2), at({ x: 200, y: 20 + (190 * u.y) / u.x }));
      expectAt('nea', on(700, 0.3), on(700));
      expectAt('per', on(700, 0.3), on(700), on(700, 60));
      if (vx) return;
      const q = on(700);
      const small: [number, number, number, number] = [q.x - 5, q.y - 5, q.x + 5, q.y + 5];
      expect(pk.select(small, true)).toEqual([top]);
      expect(pk.select([-1e5, -1e5, 1e5, 1e5], false).includes(top)).toBe(false);
      expect(pk.selectFence([{ x: q.x - 5, y: q.y + 5 }, { x: q.x + 5, y: q.y - 5 }])).toEqual([top]);
      expect(pk.selectPolygon([{ x: q.x - 5, y: q.y - 5 }, { x: q.x + 5, y: q.y - 5 }, { x: q.x, y: q.y + 5 }], true)).toEqual([top]);
      // 강조에 끝없는 선이 있다
      expect(pk.geometry(top).endless?.length).toBeGreaterThan(0);
    });

  it('모두 고르기에 들고, 도면의 범위에는 들지 않는다', () => {
    const es = [inf('XLINE', 5000, 5000, 0), inf('RAY', -5000, 0, 90), line(0, 0, 100, 50)];
    const h = setup((d) => put(d, MODEL_SPACE, ...es));
    expect([...h.st.allRange()].sort()).toEqual(es.map((e) => e.handle).sort());
    expect(h.st.scenes.get(MODEL_SPACE)!.bounds).toMatchObject({ minX: 0, minY: 0, maxX: 100, maxY: 50 });
    expect(h.app.picker()!.box(es[0]!.handle)).toBeUndefined();
  });

  it('위에 그린 것이 먼저 잡힌다', () => {
    const [low, wall, high] = [inf('XLINE', 0, 0, 0), line(0, 0, 100, 0), inf('RAY', 50, 0, 0)];
    const h = setup((d) => put(d, MODEL_SPACE, low, wall, high));
    expect([20, 70, 150, -50].map((x) => h.app.picker()!.pick(x, 0, 1))).toEqual([wall.handle, high.handle, high.handle, low.handle]);
  });

  it('숨은 도면층의 선은 잡히지 않고, 뷰포트에서 동결한 도면층의 선도 그 뷰포트에서는 잡히지 않는다', () => {
    const [far, wall] = [inf('XLINE', 0, 0, 0, { layer: 'GRID' }), line(0, 50, 100, 50, { layer: 'GRID' })];
    const h = setup((d) => {
      d.layers.set('GRID', { ...structuredClone(d.layers.get('0')!), name: 'GRID', handle: 'F767' });
      put(d, MODEL_SPACE, far, wall);
    });
    const pk = () => h.app.pickerFor(h.st, MODEL_SPACE)!;
    const see = (vp: ViewportEntity) => {
      const vx = viewportXf(h.doc, vp);
      return [0, 50].map((y) => viewportPick([vx], pk(), h.st.layers, { x: 100 + 50 * vx.k, y: 100 + y * vx.k }, 0.05)?.handle ?? null);
    };
    expect(see(viewport({ twistAngle: 0 }))).toEqual([far.handle, wall.handle]);
    // 전에는 동결한 선도 누르면 잡혔다
    expect(see(viewport({ twistAngle: 0, frozenLayers: ['GRID'] }))).toEqual([null, null]);
    const l = h.doc.layers.get('GRID')!;
    h.st.session.commit({ label: '동결', ops: [{ kind: 'layer', key: 'GRID', before: l, after: { ...l, frozen: true } } as never] });
    draw(h);
    expect(pk().pick(300, 0, 1)).toBeNull();
    expect(pk().select([290, -10, 310, 10], true)).toEqual([]);
  });

  it('측량 좌표의 나란한 이웃 선과 섞이지 않고, 블록의 옆 선은 다중 삽입의 둘째 칸에서도 잡힌다', () => {
    const [X, Y] = [412345.678, 4123456.789];
    const s = { x: Math.sin(20 * d2r), y: -Math.cos(20 * d2r) };
    const es = [inf('XLINE', X, Y, 20), line(X + 0.4 * s.x, Y + 0.4 * s.y, X + 0.4 * s.x + 90 * Math.cos(20 * d2r), Y + 0.4 * s.y + 90 * Math.sin(20 * d2r))];
    const h = setup((d) => put(d, MODEL_SPACE, ...es));
    const c = { x: X + 40 * Math.cos(20 * d2r), y: Y + 40 * Math.sin(20 * d2r) };
    const near = (off: number) => findSnaps(h.doc, h.app.picker()!, { x: c.x + off * s.x, y: c.y + off * s.y }, 1, new Set(['nea']))[0]!;
    // 커서가 0.1 떨어졌으면 구성선(0), 0.3 떨어졌으면 옆 선(0.4)
    for (const [off, want] of [[0.1, 0], [0.3, 0.4]] as const) {
      const q = near(off);
      expect((q.x - X) * s.x + (q.y - Y) * s.y).toBeCloseTo(want, 6);
    }
    // 긴 옆 선이 0.03 떨어진 구성선을 기준점에서 3300 떨어진 자리에서
    const far = setup((d) => (define(d, 'N', [line(-2000, 0.03, 2000, 0.03), inf('XLINE', 1800, 0, 0)]), put(d, MODEL_SPACE, insert('N', { insert: P(X, Y), rotation: 20 * d2r }))));
    for (const [off, want] of [[-0.02, 0], [0.05, 0.03]] as const) {
      const at = { x: X - 1500 * Math.cos(20 * d2r) - off * s.x, y: Y - 1500 * Math.sin(20 * d2r) - off * s.y };
      const q = findSnaps(far.doc, far.app.picker()!, at, 1, new Set(['nea']))[0]!;
      expect((X - q.x) * s.x + (Y - q.y) * s.y).toBeCloseTo(want, 5);
    }
    const i = insert('M', { columnCount: 3, columnSpacing: 200 });
    const g = setup((d) => (define(d, 'M', [inf('XLINE', 0, 0, 90), line(20, 30, 60, 30)]), put(d, MODEL_SPACE, i)));
    for (const n of [0, 1, 2]) {
      expect(findSnaps(g.doc, g.app.picker()!, { x: 200 * n + 60.2, y: 30.2 }, 1, new Set(['end']))[0]).toMatchObject({ x: 200 * n + 60, y: 30 });
      expect(findSnaps(g.doc, g.app.picker()!, { x: 200 * n + 0.2, y: 5000 }, 1, new Set(['nea']))[0]!.x).toBeCloseTo(200 * n, 9);
    }
  });
});

// ---------------------------------------------------------------------------
// 명령
// ---------------------------------------------------------------------------
const EV = { pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 } as PointerEvent;
/** 명령을 하고 남은 객체를 글로: 끝없는 선은 기준점과 각, 선은 두 끝 */
async function run(es: Entity[], name: string, ...steps: (string | [number, number])[]): Promise<string[]> {
  const h = setup((d) => put(d, MODEL_SPACE, ...es));
  void h.app.run(name);
  await settle();
  for (const s of steps) {
    if (typeof s === 'string') h.cmd.host.submit(s);
    else {
      const p = { x: s[0], y: s[1] };
      h.view.events.move!(p, p, EV);
      h.view.events.click!(p, p, EV);
    }
    await settle();
  }
  h.app.cancel();
  await settle();
  const f = (n: number) => String(+n.toFixed(4) || 0);
  return h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => {
    const o = e as unknown as Record<'base' | 'direction' | 'start' | 'end' | 'center', Pt>;
    if (o.base) return `${e.type} ${f(o.base.x)},${f(o.base.y)} ${f((Math.atan2(o.direction.y, o.direction.x) / d2r + 360) % 360)}°`;
    return o.start ? `LINE ${f(o.start.x)},${f(o.start.y)} ${f(o.end.x)},${f(o.end.y)}` : `${e.type} ${f(o.center.x)},${f(o.center.y)}`;
  });
}
const [A, B] = ['LINE 100,-50 100,50', 'LINE 200,-50 200,50'];
const X = () => [inf('XLINE', 0, 0, 0), line(100, -50, 100, 50), line(200, -50, 200, 50)];
const R = () => [inf('RAY', 0, 0, 0), line(100, -50, 100, 50), line(-80, -50, -80, 50)];
const C = 'LINE -80,-50 -80,50';

describe('767 화면에서 구성선과 광선을 눌러 명령을 한다', () => {
  it.each([
    ['지우기: 누르기', X, 'ERASE', [[350, 0.5], ''], [A, B]],
    ['지우기: 걸침', X, 'ERASE', [[360, 10], [340, -10], ''], [A, B]],
    ['지우기: 창에는 들지 않는다', X, 'ERASE', [[-300, -200], [390, 200], ''], ['XLINE 0,0 0°']],
    ['지우기: 모두', X, 'ERASE', ['ALL', ''], []],
    ['자르기: 구성선의 가운데는 광선 둘', X, 'TRIM', [[150, 0.5], ''], ['RAY 100,0 180°', 'RAY 200,0 0°', A, B]],
    ['자르기: 구성선의 한쪽은 광선', X, 'TRIM', [[350, 0.5], ''], ['RAY 200,0 180°', A, B]],
    ['자르기: 광선의 먼 쪽은 선', R, 'TRIM', [[350, 0.5], ''], ['LINE 0,0 100,0', A, C]],
    ['자르기: 광선의 시작 쪽은 광선', R, 'TRIM', [[50, 0.5], ''], ['RAY 100,0 0°', A, C]],
    ['자르기: 구성선이 모서리', X, 'TRIM', [[100.5, 30], ''], ['XLINE 0,0 0°', 'LINE 100,-50 100,0', B]],
    ['연장: 구성선까지', () => [inf('XLINE', 0, 0, 0), line(100, 20, 100, 50)], 'EXTEND', [[100, 22], ''], ['XLINE 0,0 0°', 'LINE 100,0 100,50']],
    ['연장: 광선의 시작점이 뒤로', R, 'EXTEND', [[5, 0.5], ''], ['RAY -80,0 0°', A, C]],
    ['간격띄우기', X, 'OFFSET', ['25', [350, 0.5], [350, 80], ''], ['XLINE 0,0 0°', 'XLINE 0,25 0°', A, B]],
    ['이동', X, 'MOVE', [[350, 0.5], '', '0,0', '10,20'], ['XLINE 10,20 0°', A, B]],
    ['회전', R, 'ROTATE', [[350, 0.5], '', '0,0', '90'], ['RAY 0,0 90°', A, C]],
    ['복사', R, 'COPY', [[350, 0.5], '', '0,0', '0,70', ''], ['RAY 0,0 0°', 'RAY 0,70 0°', A, C]],
    ['모깎기: 만나는 쪽만 남아 광선', X, 'FILLET', ['R', '10', [350, 0.5], [200.4, 30]], ['RAY 210,0 0°', 'ARC 210,10', A, 'LINE 200,10 200,50']],
    ['모따기', X, 'CHAMFER', ['D', '10', '10', [350, 0.5], [200.4, 30]], ['RAY 210,0 0°', 'LINE 210,0 200,10', A, 'LINE 200,10 200,50']],
    ['끊기', X, 'BREAK', [[350, 0.5], '380,0'], ['RAY 350,0 180°', 'RAY 380,0 0°', A, B]],
  ] as [string, () => Entity[], string, (string | [number, number])[], string[]][])('%s', async (_n, es, cmd, steps, want) => {
    expect((await run(es(), cmd, ...steps)).sort()).toEqual([...want].sort());
  });

  it('기운 각과 측량 좌표의 광선도 시작점을 경계까지 늘이고, 경계가 앞에만 있으면 그대로 둔다', () => {
    const [ox, oy] = [412345.5, 4123456.25];
    const ray = inf('RAY', ox + 30, oy + 40, 53.13010235415598);
    const r = extendEntity(ray, [line(ox - 10, oy, ox + 10, oy)], { x: ox + 90, y: oy + 120 }).replace![0] as unknown as { base: Pt; direction: Pt };
    expect([r.base.x - ox, r.base.y - oy, r.direction.x, r.direction.y].map((v) => +v.toFixed(6) || 0)).toEqual([0, 0, 0.6, 0.8]);
    expect(extendEntity(ray, [line(ox + 50, oy + 80, ox + 70, oy + 80)], { x: ox + 30, y: oy + 40 }).message).toBeTruthy();
    expect(extendEntity(inf('XLINE', 0, 0, 0), [line(5, -5, 5, 5)], { x: 0, y: 0 }).message).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// 그림
// ---------------------------------------------------------------------------
describe('767 화면과 출력', () => {
  it('크게 확대해 세부 장면이 대신 그릴 때도 보이는 구성선이 든다', () => {
    const circle = { ...entityDefaults(), type: 'CIRCLE', handle: H(), center: P(0, 0), radius: 5000 } as unknown as Entity;
    const [x, away] = [inf('XLINE', 9000, 3, 0), inf('RAY', 900, 0, 0)];
    const h = setup((d) => put(d, MODEL_SPACE, circle, x, away));
    const v = h.app.view as unknown as { camera: () => object; visibleWorld: () => number[]; detail: { scene: { source: { xlineHandles: string[] } } } | null };
    v.camera = () => ({ cx: 5000, cy: 0, scale: 100 });
    v.visibleWorld = () => [4996, -3.5, 5004, 3.5];
    updateDetails(h.app, h.st);
    expect(v.detail!.scene.source.xlineHandles).toEqual([x.handle, away.handle]);
    v.visibleWorld = () => [4996, 93.5, 5004, 100.5];
    updateDetails(h.app, h.st);
    expect(v.detail?.scene.source.xlineHandles ?? []).toEqual([]);
  });

  it('다른 프로그램이 남긴 그림(프록시)의 구성선과 광선도 두 점의 거리와 상관없이 같은 자리에서 잡힌다', () => {
    // 형 12 구성선과 13 광선: 두 점은 250 떨어져 있다
    const dv = new DataView(new ArrayBuffer(8 + 2 * 56));
    dv.setUint32(0, dv.byteLength, true);
    dv.setUint32(4, 2, true);
    [[12, 0, 0, 0, 150, 200, 0], [13, 500, 0, 0, 500, 250, 0]].forEach(([type, ...v], i) => {
      dv.setUint32(8 + i * 56, 56, true);
      dv.setUint32(12 + i * 56, type!, true);
      v.forEach((x, k) => dv.setFloat64(16 + i * 56 + k * 8, x, true));
    });
    const e = { ...entityDefaults(), type: 'UNKNOWN', handle: H(), originalType: 'ACAD_PROXY_ENTITY', graphics: new Uint8Array(dv.buffer) } as unknown as Entity;
    const pk = setup((d) => put(d, MODEL_SPACE, e)).app.picker()!;
    expect(([[300, 400], [-300, -400], [500, 9000], [500, -50], [400, 400]] as const).map(([x, y]) => pk.pick(x, y, 1))).toEqual([e.handle, e.handle, e.handle, null, null]);
    expect(pk.select([3000 - 5, 4000 - 5, 3000 + 5, 4000 + 5], true)).toEqual([e.handle]);
  });

  it('PDF · SVG · WMF로 내보낼 때도 쪽 안의 토막이 나온다', async () => {
    const h = setup((d) => put(d, MODEL_SPACE, inf('XLINE', 5000, 5030, 45), inf('RAY', 60, -900, 90), inf('RAY', 60, 900, 90)));
    // 모형 (0, 0)–(100, 100)을 100 × 100 쪽에
    const page = modelPage(h.st, [0, 0, 100, 100], 100, 100, 1, 1, { lineweights: false })!;
    const svg = await new Promise<string>((ok) => {
      const f = new FileReader();
      f.onload = () => ok(String(f.result));
      f.readAsText(exportPageSvg(page));
    });
    const lines = [...svg.matchAll(/M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)/g)].map((m) => m.slice(1).map(Number));
    expect(lines).toHaveLength(2);
    // 구성선 y = x + 30과 세로 광선 x = 60(쪽은 y가 아래로)
    for (const [x, y] of [lines[0]!.slice(0, 2), lines[0]!.slice(2)] as [number, number][]) expect(100 - y).toBeCloseTo(x + 30, 1);
    expect([lines[1]![0], lines[1]![2]]).toEqual([60, 60]);
    expect(Math.abs(lines[1]![1]! - lines[1]![3]!)).toBeGreaterThanOrEqual(100);
    expect(pdfContent(page).match(/ m .* l/g)).toHaveLength(2);
    const empty = setup(() => {});
    expect(pageToWmf(page).length).toBeGreaterThan(pageToWmf(modelPage(empty.st, [0, 0, 100, 100], 100, 100, 1, 1, { lineweights: false })!).length);
  });
});
