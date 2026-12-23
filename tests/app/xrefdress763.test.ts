// @vitest-environment jsdom
/**
 * 763차: 부착한 참조의 선종류 재지정 · ByBlock · 도면층 0 · 자르기 반전 · 결합.
 * 참조로 그린 그림을 (1) 손셈과, (2) 같은 내용을 보통 블록으로 넣은 그림과, (3) 결합한 뒤의 그림과 견준다.
 * 앱은 화면 · 엔진만 가짜이고 장면은 워커와 같은 함수로 짓는다(762차 xreflt762 틀).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity, Layer } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { lwPoints } from '../../src/core/lwpoly';
import { registerDashMiscCommands } from '../../src/app/dashcmds-misc';
import { type Page, exportPageSvg, modelPage } from '../../src/app/export';
import { expandDisplayList } from '../../src/app/pick';
import { ensureXrefScenes, expandXrefBounds, linkXrefFiles, xrefPlacements } from '../../src/app/refs';
import { type SpaceScene, mapPoints } from '../../src/app/scene';
import { findSnap } from '../../src/app/snap';
import { scriptVars } from '../../src/app/script';
import { getSysVar, setSysVar } from '../../src/app/lisp-host';
import { sysvarInfo } from '../../src/app/sysvars';
import type { SnapKind } from '../../src/app/view';
import { registerXclipCommands } from '../../src/app/xclip';
import { XCompareSession } from '../../src/app/xcompare';
import { xrefDefinitionOps } from '../../src/edit/blkcmds/xref';
import { DefinitionCopier } from '../../src/edit/layertools/clone';
import { applyOps } from '../../src/edit/session';
import { setXclipOps, xclipParts } from '../../src/edit/xclip';
import { readCadFile } from '../../src/io';
import { writeDwg } from '../../src/io/dwg/writer';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { clipShape } from '../../src/render/displaylist';
import { type XrefDress, dressed } from '../../src/render/xrefdress';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';
import { line } from '../edit/make';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, gl: { getParameter: () => 4096 } } as never;
const files = new Map<string, CadDocument>();
const fileOf = (n: string) => ({ name: n, arrayBuffer: async () => new ArrayBuffer(8) }) as unknown as File;
/** 워커의 build */
const msgOf = (doc: CadDocument, space = MODEL_SPACE, ltf?: number, dress?: XrefDress) => {
  const s = buildSpace(dress ? dressed(doc, dress) : doc, space, { text, ltFactor: ltf, byBlock: dress?.block });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};
/** 워커에 청한 참조 장면 수 */
let asked = 0;

let serial = 0xa000;
const H = () => (serial++).toString(16).toUpperCase();
const P0 = { x: 0, y: 0, z: 0 };
const put = (d: CadDocument, ...ents: Entity[]) => {
  for (const e of ents) {
    e.handle = H();
    d.blocks.get(MODEL_SPACE)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
};
/** 선종류: 대시와 틈의 길이 */
const TYPES = { DASHED: [12, -6], HIDDEN: [5, -5], DOTTY: [2, -3] } as const;
/** 도면층 이름 → [ACI, 선종류, 나머지] */
type Layers = Record<string, [number, string, Partial<Layer>?]>;
function doc(layers: Layers, ...ents: Entity[]): CadDocument {
  const d = createNewDocument('metric');
  for (const [name, el] of Object.entries(TYPES))
    d.linetypes.set(name, { ...structuredClone(d.linetypes.get('CONTINUOUS')!), name, handle: H(), patternLength: el[0] - el[1], elements: el.map((length) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } })) });
  for (const [name, [aci, linetype, more]] of Object.entries(layers)) d.layers.set(tableKey(name), { ...structuredClone(d.layers.get('0')!), name, handle: name === '0' ? d.layers.get('0')!.handle : H(), color: { aci }, linetype, ...more });
  put(d, ...ents);
  return d;
}
const at = (y: number, more: Partial<Entity> = {}) => ({ ...line(0, y, 300, y), ...more }) as Entity;
const BY_BLOCK = { color: { aci: 0 }, linetype: 'ByBlock', lineweight: -2, transparency: -2 };
const insertOf = (block: string, more: Partial<InsertEntity> = {}): InsertEntity => ({
  ...entityDefaults(),
  type: 'INSERT',
  handle: H(),
  block,
  insert: { ...P0 },
  scale: { x: 1, y: 1, z: 1 },
  rotation: 0,
  columnCount: 1,
  rowCount: 1,
  columnSpacing: 0,
  rowSpacing: 0,
  attribs: [],
  ...more,
});
/** 참조 name을 부착한다(이 도면의 `참조|기호`까지). flags 8이면 덮어씌우기 */
function xref(d: CadDocument, name: string, more: Partial<InsertEntity> = {}, flags = 0): InsertEntity {
  const src = files.get(`${name}.dxf`);
  applyOps(d, xrefDefinitionOps(d, { name, path: `${name}.dxf`, overlay: !!(flags & 8), xdoc: src! }, H).ops);
  const e = insertOf(name, more);
  put(d, e);
  return e;
}

async function open(host: CadDocument): Promise<RealApp> {
  const h = makeApp();
  Object.assign(h.doc, host);
  h.app.edits.syncLayers(h.st);
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  let id = 50;
  const docs = new Map<number, CadDocument>();
  Object.assign(h.app.engine, {
    open: async (name: string) => {
      docs.set(++id, files.get(name)!);
      return { docId: id, doc: files.get(name)!, model: msgOf(files.get(name)!) };
    },
    build: async (d: number, sp: string, ltf?: number, _a?: unknown, _f?: unknown, dress?: XrefDress) => (asked++, msgOf(docs.get(d)!, sp, ltf, dress)),
  });
  registerXclipCommands(h.app);
  registerDashMiscCommands(h.app);
  for (const k of ['osnapOn', 'polarOn', 'otrackOn', 'dynOn'] as const) h.app[k] = false;
  await linkXrefFiles(h.app, [...files.keys()].map(fileOf));
  await redraw(h);
  return h;
}
/** 워커가 하는 다시 그리기와, 참조 장면을 다 받기까지 */
async function redraw(h: RealApp): Promise<SpaceScene> {
  const s = h.st.addScene(renderer, msgOf(h.doc) as never, MODEL_SPACE);
  await ensureXrefScenes(h.st, MODEL_SPACE);
  expandXrefBounds(h.app, h.st);
  h.app.resetPicker(h.st, MODEL_SPACE);
  return s;
}
/** 화면에 보이는 선: 색 · 굵기 · 알파와 선분들(0.01까지) */
function look(h: RealApp): string[] {
  const out: string[] = [];
  const lay = (sc: SpaceScene, sd: Float32Array, m: readonly number[], clips?: number[][]) => {
    for (let s = 0; s * 8 < sd.length; s++) {
      if (!sd[s * 8 + 5]) continue;
      const g = { segs: mapPoints(m, expandDisplayList(sc.source, undefined, (x) => x === s).segs) };
      const { segs } = clips ? clipShape(g, clips) : g;
      const pen = [...sd.slice(s * 8, s * 8 + 5)].map((v) => +v.toFixed(2)).join(' ');
      for (let i = 0; i < segs.length; i += 4) {
        const [a, b, c, d] = segs.slice(i, i + 4).map((v) => +v.toFixed(2) + 0) as [number, number, number, number];
        if (Math.hypot(c - a, d - b) <= 0.02) continue;
        const v = a < c || (a === c && b < d) ? [a, b, c, d] : [c, d, a, b];
        // 도려낸 다각형의 다리에서 나뉜 조각은 한 선이다
        const last = out.at(-1);
        const tail = ` : ${v[0]},${v[1]}`;
        const prev = last?.split(' : ')[1]!.split(',').map(Number);
        if (prev && last!.startsWith(`${pen} :`) && prev[2] === v[0] && prev[3] === v[1] && prev[1] === v[3]) out[out.length - 1] = `${pen} : ${[prev[0], prev[1], v[2], v[3]]}`;
        else out.push(`${pen}${tail},${v[2]},${v[3]}`);
      }
    }
  };
  const sc = h.st.scenes.get(MODEL_SPACE)!;
  const own = sc.styleData(h.st.sceneLayers(MODEL_SPACE), 'look', false, 0xffffff, true);
  lay(sc, own, [1, 0, 0, 1, 0, 0]);
  for (const p of xrefPlacements(h.st, sc.source, (s) => own[s * 8 + 5]! > 0)) lay(p.file.scene, p.file.scene.styleData(p.layers, p.key, false, 0xffffff, true, undefined, undefined, undefined, p.block), p.m, p.clips);
  return out.sort();
}
/** 높이 y에 놓인 선의 [색, 굵기 mm, 알파, 대시 길이](이어진 선이면 300) */
function lineAt(h: RealApp, y: number): [string, number, number, number] | null {
  const own = look(h).filter((s) => s.split(',')[1] === `${y}`);
  if (!own.length) return null;
  const [r, g, b, a, w] = own[0]!.split(' : ')[0]!.split(' ').map(Number) as [number, number, number, number, number];
  // 첫 대시와 끝 대시는 선의 길이에 맞춰 늘고 준다
  const len = own.map((s) => s.split(' : ')[1]!.split(',').map(Number)).map((v) => v[2]! - v[0]!).sort((p, q) => p - q);
  return [[r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join(''), w, a, +len[len.length >> 1]!.toFixed(1)];
}
const setLayer = (h: RealApp, name: string, more: Partial<Layer>) => {
  const key = tableKey(name);
  const before = h.doc.layers.get(key)!;
  h.st.session.commit({ label: 'LAYER', ops: [{ kind: 'layer', key, before, after: { ...before, ...more } }] });
  h.app.edits.syncLayers(h.st);
};
async function say(h: RealApp, ...inputs: string[]): Promise<void> {
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}
async function run(h: RealApp, name: string, ...inputs: string[]): Promise<void> {
  const p = h.app.run(name);
  await settle();
  await say(h, ...inputs);
  await p;
  h.app.edits.syncLayers(h.st);
  await redraw(h);
}
const svgOf = (page: Page) =>
  new Promise<string>((ok) => {
    const f = new FileReader();
    f.onload = () => ok(String(f.result));
    f.readAsText(exportPageSvg(page));
  });
const theInsert = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities.find((e): e is InsertEntity => e.type === 'INSERT')!;

beforeEach(() => {
  files.clear();
  asked = 0;
});
afterEach(() => {
  scriptVars.BINDTYPE = 0;
  document.body.replaceChildren();
});

describe('도면층 선종류의 재지정', () => {
  const wall = () => files.set('p.dxf', doc({ WALL: [3, 'DASHED'], OTHER: [2, 'HIDDEN'] }, at(0, { layer: 'WALL' }), at(10, { layer: 'OTHER' })));
  const host = (visretain?: number) => {
    const d = doc({});
    if (visretain !== undefined) d.header.set('$VISRETAIN', visretain);
    xref(d, 'p');
    return d;
  };

  it('이 도면이 준 선종류로 그리고 되돌리면 돌아온다. 색 · 켜짐은 장면을 늘리지 않는다', async () => {
    wall();
    const h = await open(host());
    expect([lineAt(h, 0), lineAt(h, 10), asked]).toEqual([['00ff00', 0.25, 1, 12], ['ffff00', 0.25, 1, 5], 0]);
    for (const [lt, len] of [['DOTTY', 2], ['Continuous', 300], ['p|HIDDEN', 5]] as const) {
      setLayer(h, 'p|WALL', { linetype: lt });
      await redraw(h);
      expect([lt, lineAt(h, 0)![3], lineAt(h, 10)![3]]).toEqual([lt, len, 5]);
    }
    expect(asked).toBe(3);
    setLayer(h, 'p|WALL', { color: { aci: 1 } });
    setLayer(h, 'p|OTHER', { off: true });
    await redraw(h);
    expect([lineAt(h, 0), lineAt(h, 10), asked]).toEqual([['ff0000', 0.25, 1, 5], null, 3]);
    setLayer(h, 'p|WALL', { linetype: 'p|DASHED' });
    await redraw(h);
    expect([lineAt(h, 0)![3], asked]).toEqual([12, 3]);
  });

  it('제 선종류가 따로 있는 블록 참조 · 겹친 참조의 도면층도, 안의 도면층 0 객체가 따른다', async () => {
    const own = { layer: 'WALL', linetype: 'Continuous' };
    const p = doc({ WALL: [3, 'Continuous'] });
    p.blocks.set('B', { name: 'B', handle: H(), recordHandle: H(), basePoint: P0, flags: 0, entities: [{ ...at(0), handle: H() } as Entity] });
    put(p, insertOf('B', own));
    files.set('in.dxf', doc({}, at(10)));
    xref(p, 'in', own);
    files.set('p.dxf', p);
    const h = await open(host());
    expect([lineAt(h, 0), lineAt(h, 10)]).toEqual([['00ff00', 0.25, 1, 300], ['00ff00', 0.25, 1, 300]]);
    setLayer(h, 'p|WALL', { linetype: 'DOTTY' });
    await redraw(h);
    expect([lineAt(h, 0), lineAt(h, 10)]).toEqual([['00ff00', 0.25, 1, 2], ['00ff00', 0.25, 1, 2]]);
    const before = look(h);
    await run(h, '-XREF', 'B', 'p');
    expect(look(h)).toEqual(before);
  });

  it('LTSCALE도 함께 걸리고, 뷰포트 밖 출력(SVG)도 같은 무늬다', async () => {
    wall();
    const h = await open(Object.assign(host(), {}));
    h.doc.header.set('$LTSCALE', 3);
    setLayer(h, 'p|WALL', { linetype: 'HIDDEN' });
    await redraw(h);
    expect([lineAt(h, 0)![3], lineAt(h, 10)![3]]).toEqual([15, 15]);
    const svg = await svgOf(modelPage(h.st, [0, -5, 300, 15], 400, 100, 1, 1, { lineweights: false })!);
    // 대시마다 선분 하나: 300 ÷ 30 = 10개 남짓이 두 줄
    const dashes = (svg.match(/M/g) ?? []).length;
    expect(dashes).toBeGreaterThanOrEqual(20);
    expect(dashes).toBeLessThan(26);
  });

  it('VISRETAIN 1이면 저장한 것을, 0이면 참조 도면의 것을 쓰고, 0에서도 이은 뒤에 바꾼 것은 남는다', async () => {
    for (const [v, first] of [[1, ['ff0000', 0.25, 1, 2]], [0, ['00ff00', 0.25, 1, 12]]] as const) {
      files.clear();
      wall();
      const d = host(v);
      Object.assign(d.layers.get('P|WALL')!, { color: { aci: 1 }, linetype: 'DOTTY' });
      const h = await open(d);
      expect(lineAt(h, 0)).toEqual(first);
      // 다른 도면층을 고쳐도 되돌아가지 않는다
      setLayer(h, 'p|OTHER', { linetype: 'Continuous', color: { aci: 5 } });
      await redraw(h);
      expect([lineAt(h, 0), lineAt(h, 10)]).toEqual([first, ['0000ff', 0.25, 1, 300]]);
      // 저장할 도면의 표와 워커에 보낸 것도 같다
      expect(h.doc.layers.get('P|WALL')!.linetype).toBe(v ? 'DOTTY' : 'p|DASHED');
      expect(h.engine.edits.flatMap((x) => x.ops).map((o) => o.kind === 'layer' && o.after?.name)).toEqual(v ? [] : ['p|WALL']);
    }
  });

  it('VISRETAIN 0: 참조 도면에 새로 생긴 도면층 · 선종류도 들어온다', async () => {
    wall();
    const d = host(0);
    const next = doc({ WALL: [6, 'NEW'], LATE: [4, 'NEW'] }, at(0, { layer: 'WALL' }));
    next.linetypes.set('NEW', { ...structuredClone(next.linetypes.get('DOTTY')!), name: 'NEW' });
    files.set('p.dxf', next);
    const h = await open(d);
    expect(['P|WALL', 'P|LATE'].map((k) => h.doc.layers.get(k)?.linetype)).toEqual(['p|NEW', 'p|NEW']);
    expect(h.doc.linetypes.get('P|NEW')?.elements.length).toBe(2);
    expect(lineAt(h, 0)).toEqual(['ff00ff', 0.25, 1, 2]);
  });
});

/** 참조 도면: 도면층 0 · ByBlock · 제 도면층의 것과, 도면층 0 · ByBlock 객체가 든 블록 */
const mixed = () => {
  const d = doc({ WALL: [3, 'DASHED'] }, at(0), at(10, BY_BLOCK), at(20, { layer: 'WALL' }), at(30, { layer: 'WALL', ...BY_BLOCK }));
  const def = { name: 'B', handle: H(), recordHandle: H(), basePoint: P0, flags: 0, entities: [at(40), at(50, BY_BLOCK)] };
  for (const e of def.entities) e.handle = H();
  d.blocks.set('B', def);
  put(d, insertOf('B'), insertOf('B', { insert: { x: 0, y: 20, z: 0 }, layer: 'WALL', ...BY_BLOCK }));
  return d;
};
const PLACED: [string, Partial<InsertEntity>][] = [
  ['도면층을 따르는 부착', { layer: 'Z' }],
  ['제 값이 있는 부착', { layer: 'Z', color: { aci: 1 }, linetype: 'HIDDEN', lineweight: 70, transparency: 100 }],
  ['트루컬러 · 이어진 선', { layer: 'Z', color: { aci: 256, rgb: 0x123456 }, linetype: 'Continuous', lineweight: 0 }],
  ['ByBlock 부착', { layer: 'Z', ...BY_BLOCK }],
  ['도면층 0', {}],
];
const Z: Layers = { Z: [6, 'DOTTY', { lineweight: 50, transparency: 128 }] };

describe('도면층 0과 ByBlock: 보통 블록 안에서와 같다', () => {
  it('손셈: 도면층 0은 삽입 도면층을, ByBlock은 부착한 객체를 따른다', async () => {
    files.set('p.dxf', mixed());
    const d = doc(Z);
    xref(d, 'p', PLACED[1]![1]);
    const h = await open(d);
    const [layer, block, own] = [['ff00ff', 0.5, 0.5, 2], ['ff0000', 0.7, 0.39, 5], ['00ff00', 0.25, 1, 12]];
    expect([0, 10, 20, 30, 40, 50].map((y) => lineAt(h, y))).toEqual([layer, block, own, block, layer, layer]);
  });

  it.each(PLACED)('%s: 결합하면 화면이 그대로다', async (_n, more) => {
    files.set('p.dxf', mixed());
    const d = doc(Z);
    xref(d, 'p', more);
    // 도면층 선종류의 재지정도 결합에 남는다
    Object.assign(d.layers.get('P|WALL')!, { linetype: 'HIDDEN', color: { aci: 4 } });
    const h = await open(d);
    const before = look(h);
    expect(before.length).toBeGreaterThan(20);
    // 다른 도면층에 놓인 ByBlock 객체도 부착한 객체의 도면층(Z)을 따른다
    if (more === PLACED[0]![1]) expect(lineAt(h, 30)).toEqual(['ff00ff', 0.5, 0.5, 2]);
    await run(h, '-XREF', 'B', 'p');
    expect(h.doc.blocks.get('P')!.flags & 4).toBe(0);
    expect(look(h)).toEqual(before);
  });

  it('한 참조를 다르게 두 번 부착해도 저마다 맞고, 장면은 다른 무늬 수만큼만', async () => {
    files.set('p.dxf', doc({}, at(0, BY_BLOCK)));
    const d = doc(Z);
    const up = (y: number, more: Partial<InsertEntity>) => xref(d, 'p', { insert: { x: 0, y, z: 0 }, ...more });
    up(0, { color: { aci: 1 }, linetype: 'HIDDEN' });
    up(10, { color: { aci: 2 }, linetype: 'HIDDEN' });
    up(20, { color: { aci: 3 }, linetype: 'DASHED' });
    up(30, { color: { aci: 4 } });
    const h = await open(d);
    expect([0, 10, 20, 30].map((y) => lineAt(h, y)).map((v) => [v![0], v![3]])).toEqual([['ff0000', 5], ['ffff00', 5], ['00ff00', 12], ['00ffff', 300]]);
    expect(asked).toBe(2);
  });
});

/** 겹친 참조: mid가 in을 부착했다 */
function nest(more: Partial<InsertEntity> = {}, flags = 0): CadDocument {
  files.set('in.dxf', doc({ L: [3, 'DASHED'], M: [5, 'HIDDEN'] }, at(0), at(10, BY_BLOCK), at(20, { layer: 'L' }), at(30, { layer: 'M' })));
  const mid = doc({ K: [2, 'HIDDEN', { lineweight: 35 }] }, at(100, { layer: 'K' }));
  xref(mid, 'in', more, flags);
  files.set('mid.dxf', mid);
  return mid;
}

describe('겹친 참조', () => {
  it.each<[string, Partial<InsertEntity>]>([
    ['안쪽 부착이 도면층을 따름', { layer: 'K' }],
    ['안쪽 부착이 ByBlock', { layer: 'K', ...BY_BLOCK }],
    ['안쪽 부착이 도면층 0', {}],
  ])('%s: 결합하면 겹친 참조까지 보통 블록이 되고 화면이 그대로다', async (_n, more) => {
    const mid = nest(more);
    // mid가 저장한 재지정(이 도면에 `in|M`이 없으면 이것)과 이 도면의 재지정
    Object.assign(mid.layers.get('IN|M')!, { color: { aci: 1 }, linetype: 'DOTTY' });
    const d = doc(Z);
    xref(d, 'mid', { layer: 'Z', color: { aci: 30 }, linetype: 'DASHED', lineweight: 100 });
    expect(d.layers.has('IN|M'), '의존 이름은 `in|M` 그대로').toBe(true);
    d.layers.delete('IN|M');
    d.layers.get('IN|L')!.linetype = 'DOTTY';
    const h = await open(d);
    const before = look(h);
    expect([lineAt(h, 20), lineAt(h, 30)]).toEqual([['00ff00', 0.25, 1, 2], ['ff0000', 0.25, 1, 2]]);
    await run(h, '-XREF', 'B', 'mid');
    expect([...h.doc.blocks.values()].filter((b) => b.flags & 4).length).toBe(0);
    expect([...h.doc.layers.keys(), ...h.doc.linetypes.keys()].filter((k) => k.includes('|'))).toEqual([]);
    expect(look(h)).toEqual(before);
  });

  it('덮어씌운 것 · 잇지 않은 것은 전처럼 빠지고, 서로 부르는 참조에서 멈춘다', async () => {
    nest({}, 8);
    const d = doc({});
    xref(d, 'mid');
    const h = await open(d);
    expect([lineAt(h, 0), lineAt(h, 100)![0]]).toEqual([null, 'ffff00']);
    await run(h, '-XREF', 'B', 'mid');
    expect([h.doc.blocks.has('IN'), h.out().some((t) => t.includes('중첩 참조 1개는 빠짐'))]).toEqual([false, true]);

    files.clear();
    nest();
    xref(files.get('in.dxf')!, 'mid', { insert: { x: 0, y: 500, z: 0 } });
    const e = doc({});
    xref(e, 'mid');
    const g = await open(e);
    const before = look(g);
    await run(g, '-XREF', 'B', 'mid');
    expect(look(g)).toEqual(before);
  });

  it('이 도면도 그 참조를 부착했으면 그것은 그대로 두고 따로 들인다', async () => {
    nest();
    const d = doc({});
    xref(d, 'mid');
    xref(d, 'in', { insert: { x: 0, y: 200, z: 0 } });
    const h = await open(d);
    const before = look(h);
    await run(h, '-XREF', 'B', 'mid');
    expect([...h.doc.blocks.values()].filter((b) => b.flags & 4).map((b) => b.name)).toEqual(['in']);
    expect(h.doc.layers.has('IN|L')).toBe(true);
    expect(look(h)).toEqual(before);
  });

  it('결합한 도면을 다시 부착해 결합해도 그림이 같다', async () => {
    nest({ layer: 'K' });
    const d = doc({});
    xref(d, 'mid');
    const h = await open(d);
    const before = look(h);
    await run(h, '-XREF', 'B', 'mid');
    const once = readCadFile(writeDxf(h.doc).data);
    files.clear();
    files.set('once.dxf', once);
    const e = doc({});
    xref(e, 'once');
    const g = await open(e);
    expect(look(g)).toEqual(before);
    await run(g, '-XREF', 'B', 'once');
    expect(look(g)).toEqual(before);
  });
});

describe('BINDTYPE 1', () => {
  it('앞머리 없이 들이고 같은 이름은 이 도면의 것. 겹친 참조와 이름이 같은 도면층은 하나', async () => {
    const mid = nest();
    mid.layers.set('M', { ...structuredClone(mid.layers.get('K')!), name: 'M', handle: H(), color: { aci: 4 }, linetype: 'Continuous' });
    put(mid, at(110, { layer: 'M' }));
    const d = doc({ L: [1, 'Continuous'] });
    xref(d, 'mid');
    const h = await open(d);
    scriptVars.BINDTYPE = 1;
    await run(h, '-XREF', 'B', 'mid');
    expect([...h.doc.layers.keys()].filter((k) => /[$|]/.test(k))).toEqual([]);
    expect(lineAt(h, 20), '이 도면의 도면층 L').toEqual(['ff0000', 0.25, 1, 300]);
    expect(lineAt(h, 30)!.slice(0, 1), '먼저 들어온 겹친 참조의 M').toEqual(lineAt(h, 110)!.slice(0, 1));
  });

  it('시스템 변수: 처음은 0, 0과 1만 받는다', async () => {
    const h = await open(doc({}));
    expect(sysvarInfo(h.app, 'bindtype')).toMatchObject({ source: 'session', value: 0, readOnly: false });
    expect([setSysVar(h.app, 'BINDTYPE', 2), getSysVar(h.app, 'BINDTYPE'), setSysVar(h.app, 'BINDTYPE', 1), getSysVar(h.app, 'BINDTYPE')]).toEqual(['', 0, null, 1]);
  });

  it('참조와 이름이 같은 블록이 안에 있어도 자신을 부르지 않는다', async () => {
    const p = doc({}, at(0));
    p.blocks.set('P', { name: 'P', handle: H(), recordHandle: H(), basePoint: P0, flags: 0, entities: [{ ...at(10), handle: H() }] });
    put(p, insertOf('P'));
    files.set('p.dxf', p);
    const d = doc({});
    xref(d, 'p');
    const h = await open(d);
    const before = look(h);
    scriptVars.BINDTYPE = 1;
    await run(h, '-XREF', 'B', 'p');
    expect(look(h)).toEqual(before);
  });
});

describe('자르기 반전', () => {
  /** 가로선 다섯(y 0 ~ 40). 가릴 네모는 x 100 ~ 200, y 5 ~ 25 */
  const rows = () => [0, 10, 20, 30, 40].map((y) => at(y, { layer: 'WALL' }));
  const CUT = [0, 10, 10, 20, 20, 30, 40];
  async function made(kind: 'block' | 'xref', ...cmd: string[]): Promise<RealApp> {
    files.set('p.dxf', doc({ WALL: [3, 'Continuous'] }, ...rows()));
    const d = doc({ WALL: [3, 'Continuous'] });
    d.header.set('$XCLIPFRAME', 0);
    if (kind === 'xref') xref(d, 'p', { insert: { x: 1000, y: 0, z: 0 } });
    else {
      const ents = rows();
      for (const e of ents) e.handle = H();
      d.blocks.set('P', { name: 'p', handle: H(), recordHandle: H(), basePoint: P0, flags: 0, entities: ents });
      put(d, insertOf('p', { insert: { x: 1000, y: 0, z: 0 } }));
    }
    const h = await open(d);
    h.st.selection.add(theInsert(h).handle);
    await run(h, 'XCLIP', ...(cmd.length ? cmd : ['', 'I', '1100,5', '1200,25']));
    return h;
  }
  const segs = (h: RealApp) => look(h).map((s) => s.split(' : ')[1]!.split(',').map(Number)).sort((a, b) => a[1]! - b[1]! || a[0]! - b[0]!);
  const want = CUT.map((y, i) => (y !== 10 && y !== 20 ? [1000, y, 1300, y] : CUT[i - 1] === y ? [1200, y, 1300, y] : [1000, y, 1100, y]));
  const snap = (h: RealApp, x: number, y: number, k: SnapKind) => {
    const s = findSnap(h.doc, h.app.pickerFor(h.st, MODEL_SPACE)!, { x, y }, 2, new Set([k]));
    return s && [+s.x.toFixed(3), +s.y.toFixed(3)];
  };

  it.each(['block', 'xref'] as const)('경계 안쪽만 사라진다: 화면 · 고르기 · 스냅 · 출력(%s)', async (kind) => {
    const h = await made(kind);
    expect(h.out().filter((t) => t.includes('모드 -')).map((t) => t.slice(0, 5))).toEqual(['외부 모드', '내부 모드']);
    expect(segs(h)).toEqual(want);
    const pk = h.app.pickerFor(h.st, MODEL_SPACE)!;
    const e = theInsert(h);
    expect([[1050, 10], [1150, 10], [1250, 20], [1150, 20], [1150, 30]].map(([x, y]) => pk.pick(x!, y!, 1) === e.handle)).toEqual([true, false, true, false, true]);
    // 도려낸 다각형의 다리가 지나는 자리에는 끝점이 없다
    expect(snap(h, 1150, 0, 'mid')).toEqual([1150, 0]);
    for (let x = 1005; x < 1100; x += 2) expect(snap(h, x, 0, 'end')).toBeNull();
    expect([snap(h, 1050, 10.5, 'nea'), snap(h, 1150, 10.5, 'nea'), snap(h, 1150, 30, 'mid'), snap(h, 1150, 20, 'mid')]).toEqual([[1050, 10], null, [1150, 30], null]);
    const page = modelPage(h.st, [1000, -5, 1300, 45], 600, 100, 2, 1, { lineweights: false })!;
    const svg = await svgOf(page);
    // 참조는 경계 다각형으로 자르고(네모 + 도려낸 네모), 블록은 이미 잘린 선이다
    if (kind === 'xref') expect(svg).toMatch(/<clipPath/);
    expect(page.layers.map((l) => l.clips?.length ?? 0)).toEqual(kind === 'xref' ? [1, 0] : [0]);
  });

  it.each(['block', 'xref'] as const)('저장해 다시 읽어도(DXF · DWG) 같고, 경계를 폴리선으로 만들면 친 네모다(%s)', async (kind) => {
    const h = await made(kind);
    for (const data of [writeDxf(h.doc).data, writeDwg(h.doc, { version: 'AC1032' } as never).data]) {
      const back = await open(readCadFile(data));
      expect(segs(back)).toEqual(want);
    }
    h.st.selection.add(theInsert(h).handle);
    await run(h, 'XCLIP', 'P');
    const pl = h.doc.blocks.get(MODEL_SPACE)!.entities.at(-1)!;
    expect(pl.type === 'LWPOLYLINE' && lwPoints(pl).map((p) => [+p.x.toFixed(6), +p.y.toFixed(6)]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!)).toEqual([[1100, 5], [1100, 25], [1200, 5], [1200, 25]]);
  });

  it('다각형 · 도는 방향이 달라도, 다시 자르거나 끄고 지워도 맞다', async () => {
    for (const tri of [['1100,5', '1200,5', '1150,35'], ['1150,35', '1200,5', '1100,5']]) {
      const h = await made('xref', '', 'I', 'P', ...tri, '');
      // y = 10: 경계의 변은 (1100, 5)–(1150, 35) → x = 1108.33, 오른쪽은 1191.67
      expect(segs(h).filter((s) => s[1] === 10)).toEqual([[1000, 10, 1108.33, 10], [1191.67, 10, 1300, 10]]);
      h.st.selection.add(theInsert(h).handle);
      await run(h, 'XCLIP', '', '', '1100,5', '1200,25');
      expect(segs(h)).toEqual([[1100, 10, 1200, 10], [1100, 20, 1200, 20]]);
      h.st.selection.add(theInsert(h).handle);
      await run(h, 'XCLIP', '', '', 'I', '1100,5', '1200,25');
      expect(segs(h)).toEqual(want);
      for (const [k, n] of [['OFF', 5], ['ON', 7], ['D', 5]] as const) {
        h.st.selection.add(theInsert(h).handle);
        await run(h, 'XCLIP', k);
        expect(segs(h).length).toBe(n);
      }
    }
  });

  it('자른 뒤에 참조 도면이 커져도 새 그림은 가려지지 않는다', async () => {
    const h = await made('xref');
    put(files.get('p.dxf')!, line(-90000, 900, 90000, 900));
    await linkXrefFiles(h.app, [fileOf('p.dxf')]);
    await redraw(h);
    expect(segs(h).at(-1)).toEqual([-89000, 900, 91000, 900]);
  });

  it('반전한 참조와 자른 블록을 품은 참조를 결합해도 그대로 잘려 있다', async () => {
    const p = doc({ WALL: [3, 'Continuous'] });
    p.header.set('$XCLIPFRAME', 0);
    const ents = rows();
    for (const e of ents) e.handle = H();
    p.blocks.set('IN', { name: 'IN', handle: H(), recordHandle: H(), basePoint: P0, flags: 0, entities: ents });
    put(p, insertOf('IN'), insertOf('IN', { insert: { x: 0, y: 100, z: 0 } }));
    const [a, b] = p.blocks.get(MODEL_SPACE)!.entities as [InsertEntity, InsertEntity];
    const box = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    applyOps(p, setXclipOps(p, a, MODEL_SPACE, box(100, 5, 200, 25), H));
    applyOps(p, setXclipOps(p, b, MODEL_SPACE, box(100, 105, 200, 125), H, [0, 100, 300, 140]));
    files.set('p.dxf', p);
    const d = doc({});
    d.header.set('$XCLIPFRAME', 0);
    const e = xref(d, 'p');
    applyOps(d, setXclipOps(d, e, MODEL_SPACE, box(150, 0, 400, 135), H, [0, 0, 300, 140]));
    const h = await open(d);
    const before = look(h);
    // 아래 블록은 x 100 ~ 150만, 위 블록은 y 140만 온 길이(나머지는 두 경계에 걸린다)
    expect(segs(h).filter((s) => s[1]! < 90)).toEqual([[100, 10, 150, 10], [100, 20, 150, 20]]);
    await run(h, '-XREF', 'B', 'p');
    expect(look(h)).toEqual(before);
    // 결합한 도면에 남은 필터는 저마다 제 블록 참조의 것이다
    const back = readCadFile(writeDxf(h.doc).data);
    const inner = back.blocks.get('P')!.entities.filter((x): x is InsertEntity => x.type === 'INSERT');
    expect(new Set(inner.map((x) => xclipParts(back, x).filter?.handle)).size).toBe(2);
  });

  it('다른 도면의 자른 블록 참조를 들여와도 자르기가 남는다', () => {
    const src = doc({ WALL: [3, 'Continuous'] });
    src.blocks.set('IN', { name: 'IN', handle: H(), recordHandle: H(), basePoint: P0, flags: 0, entities: rows() });
    put(src, insertOf('IN'));
    const e = src.blocks.get(MODEL_SPACE)!.entities[0] as InsertEntity;
    applyOps(src, setXclipOps(src, e, MODEL_SPACE, [{ x: 1, y: 2 }, { x: 3, y: 4 }], H));
    const dst = doc({});
    const cp = new DefinitionCopier(src, dst, H);
    const c = cp.entity(src.blocks.get(MODEL_SPACE)!.entities[0]!, dst.blocks.get(MODEL_SPACE)!.recordHandle) as InsertEntity;
    applyOps(dst, cp.finish());
    const { filter, filters, xdict } = xclipParts(dst, c);
    expect([filter?.boundary, filter?.owner, filters?.owner, xdict?.owner]).toEqual([[{ x: 1, y: 2 }, { x: 3, y: 4 }], filters!.handle, xdict!.handle, c.handle]);
  });
});

describe('외부 참조 비교의 선종류(770차)', () => {
  /** 비교 장면들이 그리는 선분(색은 비교 색이라 견주지 않는다) */
  const compared = (h: RealApp, prev: CadDocument) => {
    const cur = files.get('p.dxf')!;
    const s = new XCompareSession(h.app, h.st, 'P', 'p.dxf', { name: 'p.dxf', doc: prev }, { name: 'p.dxf', doc: cur });
    s.compare();
    const parts = s as unknown as Record<'newScene' | 'commonScene' | 'oldScene', { source: SpaceScene['source'] } | null>;
    const of = (k: 'newScene' | 'commonScene' | 'oldScene') => {
      const { segs } = parts[k] ? expandDisplayList(parts[k].source) : { segs: [] as number[] };
      const out: string[] = [];
      for (let i = 0; i < segs.length; i += 4) {
        const v = segs.slice(i, i + 4).map((x) => +x.toFixed(2) + 0);
        if (Math.hypot(v[2]! - v[0]!, v[3]! - v[1]!) > 0.02) out.push((v[0]! < v[2]! ? v : [v[2], v[3], v[0], v[1]]).join());
      }
      return out.sort();
    };
    const r = { now: [...of('newScene'), ...of('commonScene')].sort(), old: of('oldScene') };
    s.close();
    return r;
  };
  const lines = (h: RealApp) => look(h).map((s) => s.split(' : ')[1]!).sort();

  it('이 도면이 준 도면층 · 삽입 도면층 · 블록 참조의 선종류로 그리고, 끄면 보통 그림과 같다', async () => {
    const parts = () => [at(0, { layer: 'WALL' }), at(10, { layer: 'OTHER' }), at(20), at(30, BY_BLOCK)];
    const layers: Layers = { WALL: [3, 'DASHED'], OTHER: [2, 'HIDDEN'], IN: [5, 'Continuous'] };
    files.set('p.dxf', doc(layers, ...parts(), at(40, { layer: 'WALL' })));
    // 이전 버전: 같은 넷(핸들이 달라도 같은 자리)과 지워진 하나
    const prev = doc(layers, ...parts(), at(50, { layer: 'WALL' }));
    // 삽입 도면층의 이름이 참조 도면에도 있다: 이 도면의 것을 따른다
    const d = doc({ IN: [4, 'DOTTY'], AXIS: [6, 'HIDDEN'] });
    xref(d, 'p', { layer: 'IN', linetype: 'HIDDEN' });
    put(d, insertOf('p', { layer: 'AXIS', insert: { x: 0, y: 100, z: 0 } }));
    const h = await open(d);
    for (const lt of ['DOTTY', 'Continuous', 'p|HIDDEN', 'p|DASHED']) {
      setLayer(h, 'p|WALL', { linetype: lt });
      await redraw(h);
      const c = compared(h, prev);
      expect([lt, c.now]).toEqual([lt, lines(h)]);
      // 지워진 선도 같은 무늬다: 새로 생긴 선을 10만큼 옮긴 것
      expect(c.old).toEqual(c.now.map((x) => x.split(',').map(Number)).flatMap((v) => (v[1]! % 100 === 40 ? [[v[0], v[1]! + 10, v[2], v[3]! + 10].join()] : [])).sort());
    }
  });
});
