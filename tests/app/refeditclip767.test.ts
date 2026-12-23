// @vitest-environment jsdom
/**
 * 767차: 참조 편집(REFEDIT)을 하는 동안 블록 참조에 새로 걸거나 바꾸거나 지운 자르기(XCLIP)가 저장(REFCLOSE)한 정의에 남는지.
 * 전에는 어느 것도 저장되지 않았다. 앱은 화면 · 엔진만 가짜이고 명령과 편집 확정 고리는 진짜다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { installCarryHook } from '../../src/app/carry';
import { linkXrefFiles, xrefOfDoc } from '../../src/app/refs';
import { refEditSession, registerRefEditCommands } from '../../src/app/refedit';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { removeXclipOps, setXclipOps, xclipBoundaryWorld, xclipParts } from '../../src/edit/xclip';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: vi.fn() }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/refedit-ui', async (orig) => ({ ...(await orig<object>()), refEditDialog: async () => ({ index: 0, mode: 'auto', settings: { unique: false, attdefs: false, lock: false } }) }));
afterEach(() => document.body.replaceChildren());

const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, setImage() {}, hideEntities() {}, gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 } } as never;
const P = (x: number, y: number) => ({ x, y, z: 0 });
let serial = 0xb000;
const H = () => (serial++).toString(16).toUpperCase();
const insert = (block: string, x: number, more: object = {}): InsertEntity =>
  ({ ...entityDefaults(), type: 'INSERT', handle: H(), block, insert: P(x, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more }) as unknown as InsertEntity;
const define = (d: CadDocument, name: string, entities: Entity[], more: object = {}) => d.blocks.set(tableKey(name), { name, handle: H(), recordHandle: H(), basePoint: P(0, 0), flags: 0, entities, ...more } as never);
/** x부터 폭 w인 네모 */
const box = (x: number, w: number) => [{ x, y: -5 }, { x: x + w, y: -5 }, { x: x + w, y: 5 }, { x, y: 5 }];
const msgOf = (doc: CadDocument) => {
  const s = buildSpace(doc, MODEL_SPACE, { text });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};

/** 바디: x = 0(자르기 없음), 100(폭 10), 200(폭 10), 300(폭 10)에 S를 놓는다 */
function body(d: CadDocument): InsertEntity[] {
  define(d, 'S', [{ ...entityDefaults(), type: 'LINE', handle: H(), start: P(0, 0), end: P(50, 0) } as unknown as Entity]);
  return [0, 100, 200, 300].map((x) => {
    let e = insert('S', x);
    if (x)
      for (const op of setXclipOps(d, e, MODEL_SPACE, box(x, 10), H)) {
        if (op.kind === 'modify') e = op.after as InsertEntity;
        else if (op.kind === 'object') d.objects.set(op.key, op.after!);
      }
    return e;
  });
}
/** 앱 하나를 함께 쓴다(참조 편집의 시계는 모듈에 하나 — refeditblock618) */
let made: RealApp | null = null;
const xdoc = createNewDocument('metric');
function theApp(): RealApp {
  if (made) return made;
  const h = makeApp((d) => {
    define(d, 'K', body(d));
    define(d, 'X', [], { flags: 4, xrefPath: 'clip767.dwg' });
    // 두 배로 키워 돌려 놓은 블록과, 부착한 참조
    for (const e of [insert('K', 1000, { scale: { x: 2, y: 2, z: 2 }, rotation: Math.PI / 2 }), insert('X', 5000)]) {
      d.blocks.get(MODEL_SPACE)!.entities.push(e);
      d.entityIndex.set(e.handle, e);
    }
  });
  for (const e of body(xdoc)) {
    xdoc.blocks.get(MODEL_SPACE)!.entities.push(e);
    xdoc.entityIndex.set(e.handle, e);
  }
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  (h.app.view as unknown as { el: HTMLElement }).el = document.createElement('div');
  Object.assign(h.app.engine, {
    images() {},
    open: async () => ({ docId: 60, doc: xdoc, model: msgOf(xdoc) }),
    build: async (d: number) => msgOf(d === 60 ? xdoc : h.doc),
    save: async () => ({ data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 }),
  });
  registerRefEditCommands(h.app);
  // 작업 사본이 제 확장 사전을 갖게 하는 두 고리(실제 앱과 같은 차례로)
  installCarryHook(h.app);
  registerAnnoScaleCommands(h.app);
  h.st.addScene(renderer, msgOf(h.doc) as never, MODEL_SPACE);
  return (made = h);
}
const model = (d: CadDocument) => d.blocks.get(MODEL_SPACE)!.entities;
/** 참조마다 [놓은 x, 자르기 경계의 왼쪽과 폭] */
const clips = (d: CadDocument, list: readonly Entity[]) =>
  (list as InsertEntity[]).map((e) => {
    const b = xclipBoundaryWorld(d, e)?.map((p) => p.x);
    return b ? [Math.round(e.insert.x), Math.round(Math.min(...b)), Math.round(Math.max(...b) - Math.min(...b))] : [Math.round(e.insert.x)];
  });

/** 참조 편집 → 자르기를 걸고(0) 그대로 두고(100) 넓히고(200) 지우고(300) 자른 참조를 하나 더(400) → 저장 */
async function edit(top: InsertEntity): Promise<void> {
  const h = theApp();
  const { st, doc } = h;
  const before = new Set(model(doc).map((e) => e.handle));
  await h.app.run('REFEDIT', `${top.handle}@${top.insert.x},${top.insert.y}`);
  await settle();
  expect(refEditSession(st)).not.toBeNull();
  const work = model(doc).filter((e) => !before.has(e.handle)) as InsertEntity[];
  expect(work).toHaveLength(4);
  const newHandle = () => st.session.newHandle();
  /** 정의의 점을 작업 자리로 */
  const at = (p: { x: number; y: number }) => {
    const [c, s] = [Math.cos(top.rotation) * top.scale.x, Math.sin(top.rotation) * top.scale.x];
    return { x: top.insert.x + c * p.x - s * p.y, y: top.insert.y + s * p.x + c * p.y };
  };
  const commit = (ops: ReturnType<typeof setXclipOps>) => void st.session.commit({ label: 'XCLIP', ops });
  const clip = (e: InsertEntity, x: number, w: number) => commit(setXclipOps(doc, e, MODEL_SPACE, box(x, w).map(at), newHandle));
  expect(work.map((e) => !!xclipParts(doc, e).filter)).toEqual([false, true, true, true]);
  clip(work[0]!, 5, 20);
  clip(work[2]!, 200, 30);
  commit(removeXclipOps(doc, work[3]!));
  const more = { ...insert('S', 0), handle: newHandle(), insert: { ...at({ x: 400, y: 0 }), z: 0 }, scale: { ...top.scale }, rotation: top.rotation, layer: work[0]!.layer, block: work[0]!.block } as InsertEntity;
  st.session.commit({ label: 'INSERT', ops: [{ kind: 'add', block: MODEL_SPACE, entity: more }] });
  clip(doc.entityIndex.get(more.handle) as InsertEntity, 410, 15);
  await h.app.run('REFCLOSE', 'S');
  await settle();
  expect(refEditSession(st)).toBeNull();
  expect(model(doc).map((e) => e.handle)).toEqual([...before]);
}
/** 자른 참조 n개가 저마다 제 것인 사전과 필터를 쥔다 */
function owned(d: CadDocument, list: readonly Entity[], n: number): void {
  const parts = (list as InsertEntity[]).map((e) => ({ e, ...xclipParts(d, e) })).filter((x) => x.filter);
  expect(new Set(parts.map((x) => x.filter!.handle)).size).toBe(n);
  for (const { e, xdict } of parts) expect(xdict!.owner).toBe(e.handle);
}
const WANT = [[0, 5, 20], [100, 100, 10], [200, 200, 30], [300], [400, 410, 15]];
const FIRST = [[0], [100, 100, 10], [200, 200, 10], [300, 300, 10]];

describe('767 참조 편집 중에 바꾼 자르기의 저장', () => {
  it('블록: 걸기 · 바꾸기 · 지우기 · 새로 넣은 자른 참조가 정의에 남고, 되돌리면 원래대로', async () => {
    const h = theApp();
    const def = () => h.doc.blocks.get('K')!.entities;
    expect(clips(h.doc, def())).toEqual(FIRST);
    await edit(model(h.doc)[0] as InsertEntity);
    expect(clips(h.doc, def())).toEqual(WANT);
    expect(h.out().at(-1)).toContain('그대로 1, 바뀜 3, 새로 1, 지움 0');
    owned(h.doc, def(), 4);
    h.st.session.undo();
    expect(clips(h.doc, def())).toEqual(FIRST);
    h.st.session.redo();
    expect(clips(h.doc, def())).toEqual(WANT);
  });

  it('외부 참조: 참조 도면에 같은 자르기가 남는다', async () => {
    const h = theApp();
    await linkXrefFiles(h.app, [{ name: 'clip767.dwg', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
    expect(xrefOfDoc(h.doc, 'X')?.doc).toBe(xdoc);
    expect(clips(xdoc, model(xdoc))).toEqual(FIRST);
    await edit(model(h.doc)[1] as InsertEntity);
    expect(clips(xdoc, model(xdoc))).toEqual(WANT);
    owned(xdoc, model(xdoc), 4);
  });
});
