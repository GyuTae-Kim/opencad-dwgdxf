// @vitest-environment jsdom
/**
 * 774차 검토: 배치 뷰포트에서만 동결한 도면층(VPLAYER)의 객체는 블록과 외부 참조 안에서도 그 뷰포트 너머로 재지지도, 스냅되지도, 골라지지도,
 * 강조되지도 않는다. 앱은 화면 · 엔진만 가짜(tests/polish/fakes)이고 장면과 고르기는 진짜다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { createNewDocument } from '../../src/core/newdoc';
import { registerCommands } from '../../src/app/commands';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { expandXrefBounds, linkXrefFiles } from '../../src/app/refs';
import { findSnaps } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import { layoutXfs, throughViewport, viewportPick, viewportSnaps } from '../../src/app/vpsnap';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import type { EditOp } from '../../src/edit/session';
import { SceneBuilder, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

type Pt = { x: number; y: number };
const text = new TextEngine(null);
const files = new Map<string, CadDocument>();
const renderer = { upload: () => ({}), dispose() {}, hideEntities() {}, gl: { getParameter: () => 4096 } } as never;
const msgOf = (doc: CadDocument, space = MODEL_SPACE) => {
  const s = buildSpace(doc, space, { text });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};
let serial = 0xa000;
const base = (type: string, layer: string) => ({ ...entityDefaults(), type, layer, handle: (serial++).toString(16).toUpperCase() });
const V = (x: number, y: number) => ({ x, y, z: 0 });
const circle = (r: number, layer: string) => ({ ...base('CIRCLE', layer), center: V(0, 0), radius: r }) as unknown as Entity;
/** 한 변 20인 네모 해치(20, 0) */
const hatch = (layer: string) =>
  ({ ...base('HATCH', layer), elevation: 0, solid: true, patternName: 'SOLID', patternScale: 1, patternAngle: 0, patternLines: [], hatchStyle: 0, associative: false, seeds: [],
    paths: [{ flags: 3, polyline: { ...packLw([[20, 0], [40, 0], [40, 20], [20, 20]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true } }] }) as unknown as Entity;
const insert = (block: string, x = 0, more: Partial<InsertEntity> = {}) =>
  ({ ...base('INSERT', '0'), block, insert: V(x, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more }) as unknown as InsertEntity;
const put = (d: CadDocument, space: string, ...ents: Entity[]) => {
  for (const e of ents) {
    d.blocks.get(space)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
};
const define = (d: CadDocument, name: string, entities: Entity[], xrefPath?: string) => {
  d.blocks.set(tableKey(name), { name, handle: 'B' + name, recordHandle: 'R' + name, basePoint: V(0, 0), flags: xrefPath ? 4 : 0, xrefPath, entities });
  for (const e of entities) d.entityIndex.set(e.handle, e);
};
const layers = (d: CadDocument, ...names: string[]) => names.forEach((name, i) => d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: `AB${i}` }));

/** 보이는 원(반지름 10.5, 도면층 SEE)과 숨길 원(반지름 10) · 해치(도면층 HID) */
const shapes = () => [circle(10.5, 'SEE'), circle(10, 'HID'), hatch('HID')];
/** 든 곳: 모형 x = at에 형상의 원점이 놓인다 */
const PLACES: Record<string, { make: (d: CadDocument, x: CadDocument) => void; at?: number; top?: boolean }> = {
  '맨 위': { make: (d) => put(d, MODEL_SPACE, ...shapes()), top: true },
  블록: { make: (d) => (define(d, 'B', shapes()), put(d, MODEL_SPACE, insert('B'))) },
  '겹친 블록': { make: (d) => (define(d, 'B', shapes()), define(d, 'O', [insert('B')]), put(d, MODEL_SPACE, insert('O'))) },
  '담은 참조의 도면층을 따르는 도면층 0': { make: (d) => (define(d, 'Z', [circle(10, '0'), hatch('0')]), define(d, 'B', [circle(10.5, 'SEE'), insert('Z', 0, { layer: 'HID' })]), put(d, MODEL_SPACE, insert('B'))) },
  '다중 삽입의 둘째 칸': { make: (d) => (define(d, 'B', shapes()), put(d, MODEL_SPACE, insert('B', 0, { columnCount: 2, columnSpacing: 1000 }))), at: 1000 },
  '외부 참조': { make: (d, x) => (define(d, 'P', [], 'p.dxf'), put(d, MODEL_SPACE, insert('P')), put(x, MODEL_SPACE, ...shapes())) },
  '외부 참조의 블록': { make: (d, x) => (define(d, 'P', [], 'p.dxf'), put(d, MODEL_SPACE, insert('P')), define(x, 'B', shapes()), put(x, MODEL_SPACE, insert('B'))) },
  '블록 안의 외부 참조': { make: (d, x) => (define(d, 'P', [], 'p.dxf'), define(d, 'B', [insert('P')]), put(d, MODEL_SPACE, insert('B')), put(x, MODEL_SPACE, ...shapes())) },
};
/** 뷰포트 셋(1:1): 하나는 HID, 하나는 SEE를 동결하고 하나는 그대로다. 저마다 형상의 원점을 종이 (cx, 100)에 보인다 */
const VIEWS = { HID: 100, SEE: 300, 그대로: 500 } as const;
type Side = keyof typeof VIEWS;
const SIDES = Object.keys(VIEWS) as Side[];
const both = (n: string) => [n, `P|${n}`];

async function setup(name: string): Promise<RealApp & { at: number }> {
  const { make, at = 0 } = PLACES[name]!;
  const x = createNewDocument('metric');
  layers(x, 'SEE', 'HID');
  const h = makeApp((d) => {
    layers(d, 'SEE', 'HID', 'P|SEE', 'P|HID');
    make(d, x);
    const view = (id: number, cx: number, frozenLayers: string[]) => ({ ...newViewport([cx - 50, 50, cx + 50, 150], { handle: `F${id}`, id, scale: 1, bounds: { minX: at, minY: 0, maxX: at, maxY: 0 } }), frozenLayers }) as ViewportEntity;
    put(d, PAPER_SPACE, view(1, 1e4, []), view(2, VIEWS.HID, both('HID')), view(3, VIEWS.SEE, both('SEE')), view(4, VIEWS.그대로, []));
  });
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  h.view.pixelSize = () => 0.1;
  registerCommands(h.app);
  registerBlkXrefCommands(h.app);
  Object.assign(h.app, { osnapOn: false, polarOn: false, otrackOn: false, dynOn: false });
  h.app.edits.attach(h.st);
  h.app.edits.syncLayers(h.st);
  const docs = new Map<number, CadDocument>([[1, h.doc]]);
  Object.assign(h.app.engine, {
    open: async () => {
      docs.set(50, x);
      return { docId: 50, doc: x, model: msgOf(x) };
    },
    build: async (d: number, sp: string) => msgOf(docs.get(d)!, sp),
  });
  for (const sp of [MODEL_SPACE, PAPER_SPACE]) h.st.addScene(renderer, msgOf(h.doc, sp) as never, sp);
  if (h.doc.blocks.has('P')) {
    await linkXrefFiles(h.app, [{ name: 'p.dxf', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
    h.st.addScene(renderer, msgOf(h.doc) as never, MODEL_SPACE);
    expandXrefBounds(h.app, h.st);
    h.app.resetPicker(h.st, MODEL_SPACE);
  }
  h.st.space = PAPER_SPACE;
  return { ...h, at };
}

const click = async (h: RealApp, p: Pt) => {
  const ev = { pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 } as PointerEvent;
  h.view.events.move!(p, p, ev);
  h.view.events.click!(p, p, ev);
  await settle();
};
const num = (t: string | undefined) => (/=\s*(-?[\d.]+)/.exec(t ?? '') ?? [])[1];
/** 재는 명령의 첫 값. 고른 것이 없거나 잴 것이 없으면 '없음' */
async function measure(h: RealApp, cmd: string, key: string, p: Pt): Promise<string> {
  const from = h.out().length;
  void h.app.run(cmd);
  await settle();
  h.app.submitInput(key);
  await settle();
  await click(h, p);
  if (h.app.busyCommand) h.app.cancel();
  await settle();
  const v = num(h.out().slice(from).find((t) => /^(반지름|면적) = /.test(t)));
  return v === undefined ? '없음' : `${+v}`;
}
const modelPicker = (h: RealApp) => h.app.pickerFor(h.st, MODEL_SPACE)!;
/** 뷰포트 하나로 본 것: 재기(반지름 · 넓이) · 스냅(근처점 · 사분점) · 고르기 · 강조. 숨길 원 바로 바깥(10.02)을 겨눈다 */
async function seen(h: RealApp & { at: number }, side: Side) {
  const rim = { x: VIEWS[side] + 10.02, y: 100 };
  const fill = { x: VIEWS[side] + 22, y: 102 };
  const vxs = layoutXfs(h.doc, h.st.layoutFor(PAPER_SPACE));
  const snap = (k: SnapKind) => {
    const s = viewportSnaps(h.doc, vxs, modelPicker(h), h.st.layers, rim, 0.8, new Set([k]), null, new Map())[0];
    return s ? `${+(s.viewport!.model.x - h.at).toFixed(3)}` : '없음';
  };
  const picked = viewportPick(vxs, modelPicker(h), h.st.layers, fill, 0.5);
  // 강조: 객체를 묻는 동안 커서를 올린다
  void h.app.run('MEASUREGEOM');
  await settle();
  h.app.submitInput('R');
  await settle();
  (h.app as unknown as { updateHover(p: Pt): void }).updateHover(rim);
  const g = h.view.overlay.hover as { segs: number[]; tris?: number[] } | null;
  const rings = new Set<string>();
  for (let i = 0; i + 1 < (g?.segs.length ?? 0); i += 2) {
    const r = Math.hypot(g!.segs[i]! - VIEWS[side], g!.segs[i + 1]! - 100);
    if (r < 11) rings.add(r.toFixed(1));
  }
  h.app.cancel();
  await settle();
  return {
    반지름: await measure(h, 'MEASUREGEOM', 'R', rim),
    넓이: await measure(h, 'AREA', 'O', fill),
    근처점: snap('nea'),
    사분점: snap('qua'),
    '해치 고르기': !!picked,
    강조: [...rings].sort().join(),
    '강조한 해치': !!g?.tris?.length,
  };
}
const HIDDEN = { 반지름: '10.5', 넓이: '없음', 근처점: '10.5', 사분점: '10.5', '해치 고르기': false, 강조: '10.5', '강조한 해치': false };
const ONLY = { 반지름: '10', 넓이: '400', 근처점: '10', 사분점: '10', '해치 고르기': true, 강조: '10.0', '강조한 해치': true };
/** 맨 위의 객체는 고른 원만 강조한다 */
const want = (side: Side, top?: boolean) => (side === 'HID' ? HIDDEN : top ? { ...ONLY, '강조한 해치': false } : side === 'SEE' ? ONLY : { ...ONLY, 강조: '10.0,10.5' });

const swap = (h: RealApp, e: { handle: string }, after: Partial<Entity>, block = PAPER_SPACE): EditOp => ({ kind: 'modify', block, before: h.doc.entityIndex.get(e.handle)!, after: { ...h.doc.entityIndex.get(e.handle)!, ...after } as Entity });
const freeze = async (h: RealApp, handle: string, names: string[]) => {
  h.app.commit('VPLAYER', [swap(h, { handle }, { frozenLayers: names } as Partial<Entity>)]);
  await h.app.edits.flush(h.st);
};

beforeEach(() => files.clear());
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('뷰포트에서만 동결한 도면층', () => {
  it.each(Object.keys(PLACES))('%s: 뷰포트마다 제가 보이는 것만 재고 · 잡고 · 고르고 · 강조한다', async (name) => {
    const h = await setup(name);
    const got: [string, object][] = [];
    // 번갈아 보아도 섞이지 않는다
    for (const s of [...SIDES, 'HID', '그대로'] as Side[]) got.push([s, await seen(h, s)]);
    expect(got).toEqual([...SIDES, 'HID', '그대로'].map((s) => [s, want(s as Side, PLACES[name]!.top)]));
  });

  it.each(['블록', '외부 참조'])('%s: 동결을 풀거나 걸면 바로 따른다', async (name) => {
    const h = await setup(name);
    const of = async () => [(await seen(h, 'HID')).근처점, (await seen(h, '그대로')).근처점];
    const got = [await of()];
    await freeze(h, 'F2', []);
    await freeze(h, 'F4', both('HID'));
    got.push(await of());
    await freeze(h, 'F2', both('HID'));
    got.push(await of());
    expect(got).toEqual([['10.5', '10'], ['10', '10.5'], ['10.5', '10.5']]);
  });

  it('블록 안을 고치거나, 참조를 옮기거나, 도면층을 끄면 바로 따르고 옛 형상이 남지 않는다', async () => {
    const h = await setup('블록');
    const got: string[][] = [];
    const look = async () => {
      const s = await seen(h, 'HID');
      got.push([s.근처점, s.강조, s.넓이]);
    };
    await look();
    const def = h.doc.blocks.get('B')!;
    const top = h.doc.blocks.get(MODEL_SPACE)!.entities[0]!;
    // 다시 그리기를 기다리는 동안과 다시 그린 뒤
    for (const op of [
      (): EditOp => ({ kind: 'blockDef', key: 'B', before: def, after: { ...def, entities: [{ ...def.entities[0]!, radius: 10.3 } as Entity, ...def.entities.slice(1)] } }),
      (): EditOp => swap(h, top, { insert: V(0, 200) } as Partial<Entity>, MODEL_SPACE),
      (): EditOp => swap(h, top, { insert: V(0, 0) } as Partial<Entity>, MODEL_SPACE),
    ]) {
      h.app.commit('TEST', [op()]);
      await look();
      await h.app.edits.flush(h.st);
      await look();
    }
    h.st.layers.set('SEE', { ...h.st.layers.get('SEE')!, on: false });
    h.st.touchLayers();
    await look();
    const [first, small, gone] = [['10.5', '10.5', '없음'], ['10.3', '10.3', '없음'], ['없음', '', '없음']];
    expect(got).toEqual([first, small, small, gone, gone, small, small, gone]);
  });

  it('뷰포트 안 모형 공간(MSPACE)에서도 그 뷰포트가 동결한 외부 참조의 도면층은 잡히지 않는다', async () => {
    const got: string[][] = [];
    for (const name of ['블록', '외부 참조']) {
      const h = await setup(name);
      for (const f of ['F2', 'F4']) {
        expect(h.app.enterViewport(h.st, h.doc.entityIndex.get(f) as ViewportEntity)).toBe(true);
        await settle();
        const pk = h.app.picker()!;
        const s = findSnaps(h.doc, pk, { x: 10.02, y: 0 }, 0.8, new Set<SnapKind>(['nea']));
        got.push([name, f, s[0]!.x.toFixed(1), String(!!pk.pick(22, 2, 0.5)), String(!!pk.geometry(pk.pick(10.4, 0, 0.5)!).tris?.length)]);
        h.app.exitViewport(h.st);
        await settle();
      }
    }
    expect(got).toEqual(['블록', '외부 참조'].flatMap((n) => [[n, 'F2', '10.5', 'false', 'false'], [n, 'F4', '10.0', 'true', 'true']]));
  });

  it('커서를 움직이는 동안 형상을 다시 짓지 않는다', async () => {
    const build = vi.spyOn(SceneBuilder.prototype, 'buildEntities');
    const h = await setup('블록');
    const vxs = () => layoutXfs(h.doc, h.st.layoutFor(PAPER_SPACE));
    const move = (side: Side, i: number) => {
      const p = { x: VIEWS[side] + 10 + i / 50, y: 100 + i / 50 };
      viewportSnaps(h.doc, vxs(), modelPicker(h), h.st.layers, p, 0.8, new Set<SnapKind>(['nea', 'cen']), null, new Map());
      viewportPick(vxs(), modelPicker(h), h.st.layers, p, 0.5);
    };
    const count = (side: Side) => {
      const from = build.mock.calls.length;
      for (let i = 0; i < 10; i++) move(side, i);
      return build.mock.calls.length - from;
    };
    // 뷰포트마다 처음 한 번만 짓고, 돌아와도 외운 것을 쓴다
    expect([...SIDES, ...SIDES].map(count)).toEqual([1, 1, 1, 0, 0, 0]);
    // 동결한 목록이 같은 뷰포트는 하나를 함께 쓴다
    const [a, , c] = vxs().filter((v) => v.vp.id > 1);
    const pk = (v: typeof a) => throughViewport(v!, modelPicker(h), h.st.layers);
    expect([pk(a) === pk({ ...a!, frozen: new Set(a!.frozen) }), pk(a) === pk(c)]).toEqual([true, false]);
  });
});
