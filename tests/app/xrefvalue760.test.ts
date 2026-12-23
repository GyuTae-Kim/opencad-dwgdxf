// @vitest-environment jsdom
/**
 * 760차: 이은 외부 참조와 자르기(XCLIP)의 값. 손으로 셈한 답과 견준다.
 * 앱은 화면·엔진만 가짜(tests/polish/fakes)이고 장면은 진짜 빌더로 짓는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { lwPoints } from '../../src/core/lwpoly';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { registerXclipCommands } from '../../src/app/xclip';
import { expandXrefBounds, linkXrefFiles, xrefPlacements } from '../../src/app/refs';
import { exportPageSvg, modelPage, pdfContent } from '../../src/app/export';
import { expandDisplayList } from '../../src/app/pick';
import { findSnap } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import type { SpaceScene } from '../../src/app/scene';
import { mapPoints } from '../../src/app/scene';
import { scriptVars } from '../../src/app/script';
import { buildSpace } from '../../src/render/build';
import { clipShape } from '../../src/render/displaylist';
import { TextEngine } from '../../src/text/layout';
import { applyOps } from '../../src/edit/session';
import { setXclipOps } from '../../src/edit/xclip';
import { bindXrefOps } from '../../src/edit/refedit/bind';
import { type RealApp, makeApp, settle } from '../polish/real-app';
import { NEG_Z, circle, line } from '../edit/make';

const picked = vi.hoisted(() => ({ file: null as File | null }));
vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/blkcmds-io', async (orig) => ({ ...(await orig<object>()), pickOneFile: async () => picked.file }));

const text = new TextEngine(null);
const files = new Map<string, CadDocument>();
const msgOf = (doc: CadDocument, space = MODEL_SPACE) => {
  const s = buildSpace(doc, space, { text });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};
const renderer = { upload: () => ({}), dispose() {}, gl: { getParameter: () => 4096 } } as never;
const fileOf = (n: string) => ({ name: n, arrayBuffer: async () => new ArrayBuffer(8) }) as unknown as File;
const P0 = { x: 0, y: 0, z: 0 };

function setup(prep?: (d: CadDocument) => void): RealApp {
  const h = makeApp(prep);
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  let id = 50;
  const docs = new Map<number, CadDocument>([[1, h.doc]]);
  Object.assign(h.app.engine, {
    open: async (name: string) => {
      const doc = files.get(name.toLowerCase())!;
      docs.set(++id, doc);
      return { docId: id, doc, model: msgOf(doc) };
    },
    build: async (d: number, sp: string) => msgOf(docs.get(d)!, sp),
  });
  registerBlkXrefCommands(h.app);
  registerXclipCommands(h.app);
  h.app.edits.syncLayers(h.st);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

function xdoc(ents: Entity[], hd: Record<string, unknown> = {}): CadDocument {
  const d = createNewDocument('metric');
  for (const [k, v] of Object.entries(hd)) d.header.set(k, v as never);
  put(d, ...ents);
  return d;
}
function put(d: CadDocument, ...ents: Entity[]): void {
  const sp = d.blocks.get(MODEL_SPACE)!;
  for (const e of ents) {
    sp.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
}
let serial = 0xa000;
const H = () => (serial++).toString(16).toUpperCase();
const insertOf = (block: string, x = 0, y = 0, more: Partial<InsertEntity> = {}): InsertEntity => ({
  ...entityDefaults(),
  type: 'INSERT',
  handle: H(),
  block,
  insert: { x, y, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
  rotation: 0,
  columnCount: 1,
  rowCount: 1,
  columnSpacing: 0,
  rowSpacing: 0,
  attribs: [],
  ...more,
});
const addBlock = (d: CadDocument, name: string, entities: Entity[], xrefPath?: string) => {
  d.blocks.set(tableKey(name), { name, handle: H(), recordHandle: H(), basePoint: P0, flags: xrefPath ? 4 : 0, xrefPath, entities });
  for (const e of entities) d.entityIndex.set(e.handle, e);
};

async function say(h: RealApp, ...inputs: string[]): Promise<void> {
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}
/** XATTACH: 삽입점, X 축척, 회전각 */
async function attach(h: RealApp, name: string, ...inputs: string[]): Promise<InsertEntity> {
  picked.file = fileOf(name);
  const p = h.app.run('XATTACH');
  await settle();
  await say(h, ...inputs);
  await p;
  redraw(h);
  return h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is InsertEntity => e.type === 'INSERT').at(-1)!;
}
/** 워커가 하는 다시 그리기 */
function redraw(h: RealApp): SpaceScene {
  const s = h.st.addScene(renderer, msgOf(h.doc) as never, MODEL_SPACE);
  expandXrefBounds(h.app, h.st);
  h.app.resetPicker(h.st, MODEL_SPACE);
  return s;
}
const r5 = (a: readonly number[]) => a.map((v) => +v.toFixed(5) + 0);
const picker = (h: RealApp) => h.app.pickerFor(h.st, MODEL_SPACE)!;
/** 화면에 놓인 참조의 보이는 선분과 첫 선분의 색 */
function shown(h: RealApp) {
  const sc = h.st.scenes.get(MODEL_SPACE)!;
  const st = sc.styleData(h.st.sceneLayers(MODEL_SPACE), 'shown', false, 0xffffff, false);
  return xrefPlacements(h.st, sc.source, (s) => st[s * 8 + 5]! > 0).map((p) => {
    const sd = p.file.scene.styleData(p.layers, p.key, false, 0xffffff, false);
    const g = expandDisplayList(p.file.scene.source, undefined, (s) => sd[s * 8 + 5]! > 0);
    const at = { segs: mapPoints(p.m, g.segs) };
    const c = p.file.scene.source.chunks[0];
    const k = c?.segCount ? new Uint32Array(c.segs)[5]! * 8 : -1;
    return { file: p.file.name, segs: r5((p.clips ? clipShape(at, p.clips) : at).segs), rgb: k < 0 ? null : [...sd.slice(k, k + 3)].map((v) => +v.toFixed(2)), clips: p.clips?.map(r5) };
  });
}
const clip = (h: RealApp, e: InsertEntity, ...pts: [number, number][]) => {
  applyOps(h.doc, setXclipOps(h.doc, e, MODEL_SPACE, pts.map(([x, y]) => ({ x, y })), () => h.st.session.newHandle()));
  return redraw(h);
};
const snapAt = (h: RealApp, x: number, y: number, kind: SnapKind, base?: { x: number; y: number }) => findSnap(h.doc, picker(h), { x, y }, 1, new Set([kind]), base);

beforeEach(() => {
  scriptVars.CMDDIA = 0;
  files.clear();
  files.set('p.dxf', xdoc([line(0, 0, 100, 0), circle(50, 50, 10)]));
});
afterEach(() => {
  scriptVars.CMDDIA = 1;
  picked.file = null;
  document.body.replaceChildren();
});

describe('외부 참조를 놓은 자리', () => {
  it.each([
    [4, 4, 3, 4],
    [1, 4, 76.2, 101.6],
    [6, 4, 3000, 4000],
    [4, 6, 0.003, 0.004],
    [0, 4, 3, 4],
    [4, 0, 3, 4],
    [2, 5, 91.44, 121.92],
  ])('단위 %i → %i: 기준점 (10, 20)이 삽입점에 놓이고 (3, 4)가 단위 비만큼', async (src, dst, dx, dy) => {
    files.set('u.dxf', xdoc([line(10, 20, 13, 24)], { $INSUNITS: src, $INSBASE: { x: 10, y: 20, z: 0 } }));
    const h = setup((d) => void d.header.set('$INSUNITS', dst));
    await attach(h, 'u.dxf', '100,50', '', '');
    expect(shown(h)[0]!.segs).toEqual(r5([100, 50, 100 + dx, 50 + dy]));
  });

  it('측량 좌표의 참조를 0,0에 붙이면 범위는 그림만(원점까지 넓지 않다)', async () => {
    files.set('g.dxf', xdoc([line(500000.123, 4100000.456, 500003.123, 4100004.456)]));
    const h = setup();
    const e = await attach(h, 'g.dxf', '0,0', '', '');
    const b = h.st.scenes.get(MODEL_SPACE)!.bounds!;
    // 묶음의 float32 좌표라 1/10,000 안에서 본다
    expect([b.minX, b.minY, b.maxX, b.maxY].map((v, i) => Math.abs(v - [500000.123, 4100000.456, 500003.123, 4100004.456][i]!) < 1e-4)).toEqual([true, true, true, true]);
    expect(picker(h).box(e.handle)!.minX).toBeCloseTo(500000.123, 4);
  });

  it('돌린 참조의 범위는 그림의 끝점까지', async () => {
    files.set('d.dxf', xdoc([line(0, 0, 100, 100)]));
    const h = setup();
    const e = await attach(h, 'd.dxf', '10,20', '', '45');
    const b = picker(h).box(e.handle)!;
    // 45° 선을 45° 더 돌리면 세로선: 상자의 네 꼭짓점으로 셈하면 폭이 141.42였다
    expect(r5([b.minX, b.minY, b.maxX, b.maxY]).map((v) => +v.toFixed(3))).toEqual([10, 20, 10, 161.421]);
  });
});

describe('외부 참조의 고르기와 스냅', () => {
  // (x, y) → (200 − 2y, 100 + 2x)
  const place = async (h: RealApp) => attach(h, 'p.dxf', '200,100', '2', '90');

  it('참조의 선을 누르거나 걸치면 고르고, 빈 곳은 고르지 않는다', async () => {
    const h = setup();
    const e = await place(h);
    const pk = picker(h);
    const b = pk.box(e.handle)!;
    expect([b.minX, b.minY, b.maxX, b.maxY].map((v) => +v.toFixed(1))).toEqual([80, 100, 200, 300]);
    expect(pk.pick(200.4, 250, 1)).toBe(e.handle);
    expect(pk.pick(180, 250, 1)).toBeNull();
    expect(pk.pickAll(120, 200, 1)).toEqual([e.handle]);
    expect(pk.select([195, 240, 205, 245], true)).toEqual([e.handle]);
    expect(pk.select([140, 140, 150, 150], true)).toEqual([]);
    expect(pk.select([79, 99, 201, 301], false)).toEqual([e.handle]);
    expect(pk.select([79, 99, 199, 301], false)).toEqual([]);
    const box = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    expect(pk.selectPolygon(box(195, 240, 205, 245), true)).toEqual([e.handle]);
    expect(pk.selectPolygon(box(140, 140, 150, 150), true)).toEqual([]);
    expect(pk.selectPolygon(box(79, 99, 201, 301), false)).toEqual([e.handle]);
    expect(pk.selectFence([{ x: 190, y: 150 }, { x: 210, y: 150 }])).toEqual([e.handle]);
    expect(pk.selectFence([{ x: 140, y: 140 }, { x: 150, y: 150 }])).toEqual([]);
  });

  it('참조의 끝점·중간점·중심·사분점·근처점·교차점·수직에 스냅한다', async () => {
    const h = setup((d) => put(d, line(100, 0, 100, 400)));
    await place(h);
    const at = (x: number, y: number, k: SnapKind, base?: { x: number; y: number }) => {
      const s = snapAt(h, x, y, k, base);
      return s && r5([s.x, s.y]);
    };
    expect(at(200.3, 299.8, 'end')).toEqual([200, 300]);
    expect(at(200.3, 200.2, 'mid')).toEqual([200, 200]);
    expect(at(100.2, 200.1, 'cen')).toEqual([100, 200]);
    expect(at(119.9, 200.2, 'qua')).toEqual([120, 200]);
    // 원 위의 정확한 점: 30° 방향
    const c = 20 * Math.cos(Math.PI / 6);
    expect(at(100 + c * 1.01, 200 + 10 * 1.01, 'nea')).toEqual(r5([100 + c, 210]));
    expect(at(100.2, 219.9, 'int')).toEqual([100, 220]);
    expect(at(200.2, 260.3, 'per', { x: 0, y: 260 })).toEqual([200, 260]);
  });

  it('객체가 400개를 넘는 참조 도면과, 그 안의 객체가 많은 블록에서도 잡힌다(773차)', async () => {
    const many = (y: number) => Array.from({ length: 410 }, (_, i) => line(1000 + (i % 40) * 3, y + Math.floor(i / 40) * 3, 1002 + (i % 40) * 3, y + Math.floor(i / 40) * 3));
    const own = line(0, 60, 40, 60);
    const d = xdoc([...many(500), line(0, 0, 100, 0), insertOf('BIG', 0, 100)]);
    addBlock(d, 'BIG', [...many(900), own, circle(20, 90, 10)]);
    files.set('b.dxf', d);
    const h = setup();
    await attach(h, 'b.dxf', '0,0', '', '');
    const at = (x: number, y: number, k: SnapKind) => { const s = snapAt(h, x, y, k); return s && r5([s.x, s.y]); };
    expect([at(100.3, 0.2, 'end'), at(40.2, 160.1, 'end'), at(20.1, 160.3, 'mid'), at(20.2, 190.1, 'cen'), at(27.2, 197.1, 'cen'), at(30.1, 190.2, 'qua')]).toEqual([[100, 0], [40, 160], [20, 160], [20, 190], [20, 190], [30, 190]]);
    // 참조 도면을 고친 뒤(참조 편집이 저장하는 길)에는 새 자리에서만
    applyOps(d, [{ kind: 'modify', block: 'BIG', before: own, after: { ...own, start: { x: 0, y: 75, z: 0 }, end: { x: 40, y: 75, z: 0 } } as Entity }]);
    expect([at(40.2, 160.1, 'end'), at(40.2, 175.1, 'end')]).toEqual([null, [40, 175]]);
  });

  it('끈 도면층의 객체와 자른 자리에는 잡히지 않는다', async () => {
    const d = xdoc([{ ...line(0, 0, 100, 0), layer: 'A' }, line(0, 10, 100, 10)]);
    d.layers.set('A', { ...d.layers.get('0')!, name: 'A', handle: H() });
    files.set('l.dxf', d);
    const h = setup();
    const e = await attach(h, 'l.dxf', '0,0', '', '');
    expect(picker(h).pick(50, 0, 1)).toBe(e.handle);
    h.st.layers.get('L|A')!.on = false;
    h.st.touchLayers();
    expect(picker(h).pick(50, 0, 1)).toBeNull();
    expect(snapAt(h, 0, 0.2, 'end')).toBeNull();
    expect(picker(h).pick(50, 10, 1)).toBe(e.handle);
    clip(h, e, [20, 5], [60, 5], [60, 15], [20, 15]);
    expect(picker(h).pick(50, 10, 1)).toBe(e.handle);
    expect(picker(h).pick(80, 10, 1)).toBeNull();
    expect(snapAt(h, 100, 10, 'end')).toBeNull();
    expect(snapAt(h, 50, 10, 'mid')).toMatchObject({ x: 50, y: 10 });
    const b = h.st.scenes.get(MODEL_SPACE)!.bounds!;
    // 보이는 선과 경계 틀(XCLIPFRAME 2)
    expect(r5([b.minX, b.minY, b.maxX, b.maxY])).toEqual([20, 5, 60, 15]);
  });
});

describe('외부 참조의 도면층과 순환', () => {
  const red = (d: CadDocument) => {
    d.layers.set('RED', { ...d.layers.get('0')!, name: 'RED', handle: H(), color: { aci: 1 } });
    d.header.set('$CLAYER', 'RED');
  };

  it('참조의 도면층 0 객체는 삽입 도면층의 색이고, 삽입 도면층을 끄면 그 객체만, 동결하면 모두 숨는다', async () => {
    const other = { ...line(0, 5, 5, 5), layer: 'B' };
    const d = xdoc([line(0, 0, 5, 0), other]);
    d.layers.set('B', { ...d.layers.get('0')!, name: 'B', handle: H(), color: { aci: 5 } });
    files.set('z.dxf', d);
    const h = setup(red);
    await attach(h, 'z.dxf', '0,0', '', '');
    expect(shown(h)[0]).toMatchObject({ rgb: [1, 0, 0], segs: [0, 0, 5, 0, 0, 5, 5, 5] });
    const l = h.st.layers.get('RED')!;
    l.on = false;
    h.st.touchLayers();
    expect(shown(h)[0]!.segs).toEqual([0, 5, 5, 5]);
    l.on = true;
    l.frozen = true;
    h.st.touchLayers();
    expect(shown(h)).toEqual([]);
  });

  it('참조가 이 도면을 다시 부르면 멈춘다. 이름만 같은 다른 도면은 그린다', async () => {
    const mid = xdoc([line(0, 0, 0, 7), insertOf('host', 40)]);
    addBlock(mid, 'host', [], 't.dwg');
    files.set('mid.dxf', mid);
    const h = setup((d) => {
      d.header.set('$FINGERPRINTGUID', '{A}');
      put(d, line(0, 0, 1, 1));
    });
    await attach(h, 'mid.dxf', '0,0', '', '');
    files.set('t.dwg', h.doc);
    await linkXrefFiles(h.app, [fileOf('t.dwg')]);
    redraw(h);
    expect(shown(h).map((s) => s.file)).toEqual(['mid.dxf']);
    files.set('t.dwg', xdoc([line(0, 0, 3, 0)], { $FINGERPRINTGUID: '{B}' }));
    await linkXrefFiles(h.app, [fileOf('t.dwg')]);
    redraw(h);
    expect(shown(h).map((s) => [s.file, s.segs])).toEqual([['mid.dxf', [0, 0, 0, 7]], ['t.dwg', [40, 0, 43, 0]]]);
  });
});

describe('XCLIP', () => {
  async function xclip(h: RealApp, e: InsertEntity, ...inputs: string[]): Promise<void> {
    h.app.setSelection([e.handle], 'replace');
    const p = h.app.run('XCLIP');
    await settle();
    await say(h, ...inputs);
    await p;
    redraw(h);
  }

  it('돌린 UCS의 직사각형 경계는 UCS 축에 나란하다', async () => {
    const h = setup((d) => d.header.set('$UCSXDIR', { x: Math.cos(Math.PI / 6), y: 0.5, z: 0 }));
    const e = await attach(h, 'p.dxf', '0,0', '', '0');
    await xclip(h, e, 'N', 'R', '1,2', '11,7');
    const w = (x: number, y: number) => [x * Math.cos(Math.PI / 6) - y * 0.5, x * 0.5 + y * Math.cos(Math.PI / 6)];
    expect(shown(h)[0]!.clips).toEqual([r5([...w(1, 2), ...w(11, 2), ...w(11, 7), ...w(1, 7)])]);
  });

  it('−Z로 돌출된(거울에 비친) 참조도 친 자리에서 잘리고, 폴리선 생성이 같은 자리다', async () => {
    const h = setup();
    const e0 = await attach(h, 'p.dxf', '0,0', '', '');
    const e = { ...e0, extrusion: NEG_Z, insert: { x: -10, y: 5, z: 0 }, rotation: 0.3 };
    const sp = h.doc.blocks.get(MODEL_SPACE)!;
    sp.entities[sp.entities.indexOf(e0)] = e;
    h.doc.entityIndex.set(e.handle, e);
    await xclip(h, e, 'N', 'R', '1,2', '11,7');
    const c = shown(h)[0]!.clips![0]!;
    expect([Math.min(c[0]!, c[2]!, c[4]!, c[6]!), Math.max(c[0]!, c[2]!, c[4]!, c[6]!), Math.min(c[1]!, c[3]!, c[5]!, c[7]!), Math.max(c[1]!, c[3]!, c[5]!, c[7]!)]).toEqual([1, 11, 2, 7]);
    await xclip(h, e, 'P');
    const pl = sp.entities.at(-1)!;
    expect(pl.type === 'LWPOLYLINE' && lwPoints(pl).map((p) => r5([p.x, p.y]))).toEqual([[1, 2], [11, 2], [11, 7], [1, 7]]);
  });

  it('참조에 건 경계와 겹친 참조·담은 블록에 건 경계가 모두 걸리고, 출력도 같다', async () => {
    files.set('in.dxf', xdoc([line(0, 0, 100, 0)]));
    const mid = xdoc([line(0, 1, 100, 1)], { $XCLIPFRAME: 0 });
    addBlock(mid, 'in', [], 'in.dxf');
    const nested = insertOf('in');
    put(mid, nested);
    let n = 0xe000;
    applyOps(mid, setXclipOps(mid, nested, MODEL_SPACE, [{ x: 10, y: -5 }, { x: 50, y: 5 }], () => (n++).toString(16).toUpperCase()));
    files.set('mid.dxf', mid);
    const h = setup((d) => d.header.set('$XCLIPFRAME', 0));
    const e = await attach(h, 'mid.dxf', '0,0', '', '');
    await linkXrefFiles(h.app, [fileOf('in.dxf')]);
    clip(h, e, [30, -5], [80, -5], [80, 5], [30, 5]);
    expect(shown(h).map((s) => [s.file, s.segs])).toEqual([['mid.dxf', [30, 1, 80, 1]], ['in.dxf', [30, 0, 50, 0]]]);
    // 참조를 담은 블록에 건 경계(20 옮긴 자리)
    const sp = h.doc.blocks.get(MODEL_SPACE)!;
    sp.entities.length = 0;
    addBlock(h.doc, 'BOX', [h.doc.entityIndex.get(e.handle)!]);
    const outer = insertOf('BOX', 20);
    put(h.doc, outer);
    clip(h, outer, [0, -5], [60, -5], [60, 5], [0, 5]);
    expect(shown(h).map((s) => [s.file, s.segs])).toEqual([['mid.dxf', [50, 1, 60, 1]], ['in.dxf', [50, 0, 60, 0]]]);
    const page = modelPage(h.st, [0, -10, 100, 10], 200, 40, 2, 2, { lineweights: false } as never)!;
    const refs = page.layers.filter((l) => l.clips?.length);
    expect(refs.map((l) => l.clips!.length)).toEqual([2, 3]);
    const svg = await new Promise<string>((ok) => {
      const f = new FileReader();
      f.onload = () => ok(String(f.result));
      f.readAsText(exportPageSvg(page));
    });
    expect(svg.split('<g').length).toBe(svg.split('</g>').length);
    expect(svg.split('<polygon').length - 1).toBe(5);
    expect(pdfContent(page).split('W n').length - 1).toBeGreaterThanOrEqual(5);
  });

  it('XCLIPFRAME을 켜면 참조의 경계에도 틀이 보인다', async () => {
    const h = setup((d) => d.header.set('$XCLIPFRAME', 1));
    const e = await attach(h, 'p.dxf', '0,0', '', '');
    const s = clip(h, e, [1, 2], [11, 2], [11, 7], [1, 7]);
    expect(r5(expandDisplayList(s.source).segs)).toEqual([1, 2, 11, 2, 11, 2, 11, 7, 11, 7, 1, 7, 1, 7, 1, 2]);
  });

  it('자른 블록의 숨은 끝점에는 스냅하지 않는다', () => {
    const h = setup((d) => {
      addBlock(d, 'BB', [line(0, 0, 100, 0)]);
      put(d, insertOf('BB'));
    });
    const e = h.doc.blocks.get(MODEL_SPACE)!.entities[0] as InsertEntity;
    redraw(h);
    expect(snapAt(h, 100, 0, 'end')).toMatchObject({ x: 100, y: 0 });
    clip(h, e, [-5, -5], [60, -5], [60, 5], [-5, 5]);
    expect(snapAt(h, 100, 0, 'end')).toBeNull();
    expect(snapAt(h, 0, 0, 'end')).toMatchObject({ x: 0, y: 0 });
  });
});

describe('결합', () => {
  it('돌리고 단위가 다르고 기준점이 있는 참조를 결합해도 자리와 색이 그대로다', async () => {
    const x = xdoc([line(1, 0, 3, 0), line(1, 0, 1, 1)], { $INSUNITS: 1, $INSBASE: { x: 1, y: 0, z: 0 } });
    files.set('b.dxf', x);
    const h = setup((d) => void d.header.set('$INSUNITS', 4));
    const e = await attach(h, 'b.dxf', '100,50', '50.8', '90');
    // 인치 → mm 25.4의 2배 = 50.8, 90° 돌림: 기준점 (1, 0)이 (100, 50), 2 떨어진 점은 위로 101.6
    const want = [100, 50, 100, 151.6, 100, 50, 49.2, 50];
    expect(shown(h)[0]!.segs).toEqual(want);
    const r = bindXrefOps(h.doc, tableKey(e.block), x, () => h.st.session.newHandle())!;
    applyOps(h.doc, r.ops);
    const s = redraw(h);
    expect(shown(h)).toEqual([]);
    // 표시 목록은 단정밀도라 셋째 자리까지
    expandDisplayList(s.source).segs.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 2));
    expect(expandDisplayList(s.source).segs).toHaveLength(want.length);
  });
});

describe('블록과 참조의 안쪽: 화면에 없는 것에는 잡히지 않는다(761차)', () => {
  const on = (e: Entity, layer: string) => ({ ...e, layer });
  const at = (h: RealApp, x: number, y: number, k: SnapKind, base?: { x: number; y: number }) => {
    const s = snapAt(h, x, y, k, base);
    return s && r5([s.x, s.y]);
  };
  /** 블록 B: y = 0은 도면층 0, 10은 A, 20은 숨긴 객체(동적 블록의 가시성), 30은 도면층 A에 놓인 안쪽 블록의 도면층 0 선. 참조는 도면층 Z에 */
  function blocks(): { h: RealApp; e: InsertEntity } {
    const h = setup((d) => {
      for (const n of ['A', 'Z']) d.layers.set(n, { ...d.layers.get('0')!, name: n, handle: H() });
      addBlock(d, 'IN', [line(0, 0, 100, 0)]);
      addBlock(d, 'B', [line(0, 0, 100, 0), on(line(0, 10, 100, 10), 'A'), { ...line(0, 20, 100, 20), invisible: true }, insertOf('IN', 0, 30, { layer: 'A' })]);
      put(d, insertOf('B', 0, 0, { layer: 'Z' }), line(50, -50, 50, 50));
    });
    redraw(h);
    return { h, e: h.doc.blocks.get(MODEL_SPACE)!.entities.find((x): x is InsertEntity => x.type === 'INSERT')! };
  }
  /** 줄마다 끝점 · 중간점 · 근처점 · 교차점 · 수직과 고르기가 되는지 */
  const seen = (h: RealApp, e: InsertEntity) =>
    [0, 10, 20, 30].map((y) => {
      const all = [at(h, 0.2, y, 'end'), at(h, 70, y + 0.2, 'nea'), at(h, 50.2, y, 'int'), at(h, 30, y + 0.2, 'per', { x: 30, y: 70 })].map((s) => s !== null);
      // 하나라도 다르면 그대로 보인다
      return new Set([...all, picker(h).pick(80, y, 1) === e.handle]).size === 1 ? all[0]! : all.join();
    });
  it.each([
    ['모두 켬', {}, [true, true, false, true]],
    ['A를 끔 — 안쪽 블록의 도면층 0 선도 A를 따른다', { A: { on: false } }, [true, false, false, false]],
    ['A를 동결', { A: { frozen: true } }, [true, false, false, false]],
    ['참조의 도면층 Z를 끔 — 도면층 0의 것만 숨는다', { Z: { on: false } }, [false, true, false, true]],
    ['Z를 동결 — 통째로 숨는다', { Z: { frozen: true } }, [false, false, false, false]],
  ] as [string, Record<string, Partial<{ on: boolean; frozen: boolean }>>, boolean[]][])('%s', (_n, state, want) => {
    const { h, e } = blocks();
    // 앞서 짓고 외운 형상이 도면층을 바꾼 뒤에 남지 않는다
    expect(seen(h, e)).toEqual([true, true, false, true]);
    for (const [k, s] of Object.entries(state)) Object.assign(h.st.layers.get(k)!, s);
    h.st.touchLayers();
    expect(seen(h, e)).toEqual(want);
  });

  const clipped = async (kind: 'block' | 'xref') => {
    files.set('c.dxf', xdoc([line(0, 0, 100, 0), circle(50, 50, 10)]));
    const h = setup((d) => {
      addBlock(d, 'C1', [line(0, 0, 100, 0), circle(50, 50, 10)]);
      // 자르기 틀에 잡히는 것과 섞이지 않게 틀은 끈다
      d.header.set('$XCLIPFRAME', 0);
      put(d, line(19.6, -50, 19.6, 30), line(40, -50, 40, 30));
      if (kind === 'block') put(d, insertOf('C1'));
    });
    const e = kind === 'xref' ? await attach(h, 'c.dxf', '0,0', '', '') : h.doc.blocks.get(MODEL_SPACE)!.entities.find((x): x is InsertEntity => x.type === 'INSERT')!;
    // 보이는 곳: x 20 ~ 60, y −10 ~ 50(원은 아래 반쪽)
    clip(h, e, [20, -10], [60, -10], [60, 50], [20, 50]);
    return h;
  };
  it.each(['block', 'xref'] as const)('자른 선의 근처점 · 수직 · 교차점 · 가상 교차점은 경계를 넘지 않는다(%s)', async (kind) => {
    const h = await clipped(kind);
    // 커서가 경계 밖이면 보이는 끝 (60, 0)이 근처점이다. 전에는 잘려 없는 (60.5, 0)
    expect(at(h, 60.5, 0.3, 'nea')).toEqual([60, 0]);
    expect(at(h, 45, 0.3, 'nea')).toEqual([45, 0]);
    expect(at(h, 60.4, 0.2, 'per', { x: 60.4, y: 50 })).toBeNull();
    expect(at(h, 45, 0.2, 'per', { x: 45, y: 50 })).toEqual([45, 0]);
    // 다른 선(x = 19.6)과는 잘린 자리에서만 만난다
    expect(at(h, 19.8, 0.1, 'int')).toBeNull();
    expect(at(h, 19.8, 0.1, 'app')).toBeNull();
    expect(at(h, 40.2, 0.1, 'int')).toEqual([40, 0]);
    expect(at(h, 40.2, 0.1, 'app')).toEqual([40, 0]);
    // 원의 위쪽 반은 잘렸다: (60, 50)에서 끊긴다
    const c = at(h, 59.9, 50.6, 'nea')!;
    expect(Math.hypot(c[0]! - 60, c[1]! - 50)).toBeLessThan(0.02);
  });
  it('블록 안의 자른 참조는 담은 블록의 자리 · 회전 · 축척대로 가린다', () => {
    const h = setup((d) => {
      addBlock(d, 'C1', [line(0, 0, 100, 0)]);
      const inner = insertOf('C1');
      addBlock(d, 'OUT', [inner]);
      applyOps(d, setXclipOps(d, inner, tableKey('OUT'), [{ x: 20, y: -10 }, { x: 60, y: -10 }, { x: 60, y: 10 }, { x: 20, y: 10 }], H));
      d.header.set('$XCLIPFRAME', 0);
      put(d, insertOf('OUT', 200, 100, { scale: { x: 2, y: 2, z: 2 }, rotation: Math.PI / 2 }));
    });
    redraw(h);
    // (x, 0) → (200, 100 + 2x): 보이는 곳은 y 140 ~ 220
    expect(at(h, 200.1, 100.1, 'end')).toBeNull();
    expect(at(h, 200.1, 300.1, 'end')).toBeNull();
    expect(at(h, 200.1, 200.1, 'mid')).toEqual([200, 200]);
    expect(at(h, 200.2, 220.6, 'nea')).toEqual([200, 220]);
  });
  it('참조 도면 안의 블록에서도: 호스트가 끈 도면층과 숨긴 객체', async () => {
    const d = xdoc([]);
    d.layers.set('A', { ...d.layers.get('0')!, name: 'A', handle: H() });
    addBlock(d, 'B', [line(0, 0, 100, 0), on(line(0, 10, 100, 10), 'A'), { ...line(0, 20, 100, 20), invisible: true }]);
    put(d, insertOf('B'));
    files.set('n.dxf', d);
    const h = setup();
    await attach(h, 'n.dxf', '0,0', '', '');
    const ends = () => [0, 10, 20].map((y) => at(h, 0.2, y, 'end') !== null);
    expect(ends()).toEqual([true, true, false]);
    h.st.layers.get('N|A')!.on = false;
    h.st.touchLayers();
    expect(ends()).toEqual([true, false, false]);
  });
  it('맨 위 객체: 도면층을 끄거나 동결하면 누르기 · 걸침 · 스냅에 잡히지 않는다', () => {
    const h = setup((d) => {
      d.layers.set('A', { ...d.layers.get('0')!, name: 'A', handle: H() });
      put(d, on(line(0, 0, 100, 0), 'A'), line(50, -50, 50, 50));
    });
    redraw(h);
    const got = () => [picker(h).pick(80, 0, 1), picker(h).pickAll(80, 0, 1)[0], picker(h).select([70, -5, 75, 5], true)[0], picker(h).select([-1, -1, 101, 1], false)[0]].map(Boolean).concat([at(h, 0.1, 0, 'end'), at(h, 80, 0.1, 'nea'), at(h, 50.1, 0.1, 'int'), at(h, 50.1, 0.1, 'app')].map((s) => s !== null));
    expect(got()).toEqual(new Array(8).fill(true));
    for (const s of [{ on: false }, { on: true, frozen: true }]) {
      Object.assign(h.st.layers.get('A')!, s);
      h.st.touchLayers();
      expect(got()).toEqual(new Array(8).fill(false));
    }
  });
});
