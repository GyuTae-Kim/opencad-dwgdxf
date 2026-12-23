// @vitest-environment jsdom
/**
 * 762차: 부착한 외부 참조의 점선은 참조 도면이 아니라 이 도면의 LTSCALE로 그린다. 무늬 [12.7, −6.35]의 대시 길이를 손셈과 견준다.
 * 앱은 화면 · 엔진만 가짜이고 장면은 진짜 빌더로 짓는다(760차 xrefvalue760 틀).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { layoutPage } from '../../src/app/export';
import { expandDisplayList } from '../../src/app/pick';
import { ltFactor } from '../../src/app/psltscale';
import { ensureXrefScenes, linkXrefFiles, xrefPlacements } from '../../src/app/refs';
import { layoutViewports, viewportXf } from '../../src/app/scene';
import { EditSession } from '../../src/edit/session';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';
import { line } from '../edit/make';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const text = new TextEngine(null);
const files = new Map<string, CadDocument>();
const disposed: unknown[] = [];
const renderer = { upload: () => ({}), dispose: (g: unknown) => void disposed.push(g), gl: { getParameter: () => 4096 } } as never;
const fileOf = (n: string) => ({ name: n, arrayBuffer: async () => new ArrayBuffer(8) }) as unknown as File;
const msgOf = (doc: CadDocument, space = MODEL_SPACE, ltf?: number) => {
  const s = buildSpace(doc, space, { text, ltFactor: ltf });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};
/** 워커에 청한 [문서 번호, 배율] */
const asked: [number, number | undefined][] = [];
let broken = false;

function setup(prep?: (d: CadDocument) => void): RealApp {
  const h = makeApp(prep);
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  let id = 50;
  const docs = new Map<number, CadDocument>();
  Object.assign(h.app.engine, {
    open: async (name: string) => {
      const doc = files.get(name.toLowerCase())!;
      docs.set(++id, doc);
      return { docId: id, doc, model: msgOf(doc) };
    },
    build: async (d: number, sp: string, ltf?: number) => {
      asked.push([d, ltf]);
      if (broken) throw new Error('memory');
      return msgOf(docs.get(d)!, sp, ltf);
    },
  });
  return h;
}

let serial = 0xa000;
const H = () => (serial++).toString(16).toUpperCase();
function put(d: CadDocument, space: string, ...ents: Entity[]): void {
  for (const e of ents) {
    if (!e.handle || d.entityIndex.has(e.handle)) e.handle = H();
    d.blocks.get(space)!.entities.push(e);
    d.entityIndex.set(e.handle, e);
  }
}
/** 점선 하나(0,0 – 100000,0)가 든 참조 도면. name을 주면 그 파일을 (0, 10)에 겹쳐 부착한다 */
function xdoc(lt: number, name?: string): CadDocument {
  const d = createNewDocument('metric');
  d.header.set('$LTSCALE', lt);
  d.linetypes.set('DASHED', { ...structuredClone(d.linetypes.get('CONTINUOUS')!), name: 'DASHED', handle: H(), patternLength: 19.05, elements: [12.7, -6.35].map((length) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } })) });
  put(d, MODEL_SPACE, { ...line(0, 0, 100000, 0), linetype: 'DASHED' });
  if (name) xref(d, name);
  return d;
}
function xref(d: CadDocument, file: string, scale = 1, space = MODEL_SPACE): void {
  const name = file.replace(/\..*/, '');
  d.blocks.set(tableKey(name), { name, handle: H(), recordHandle: H(), basePoint: { x: 0, y: 0, z: 0 }, flags: 4, xrefPath: file, entities: [] });
  put(d, space, { ...entityDefaults(), type: 'INSERT', handle: H(), block: name, insert: { x: 0, y: 10, z: 0 }, scale: { x: scale, y: scale, z: scale }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] });
}
const draw = (st: DocState) => st.addScene(renderer, msgOf(st.doc) as never, MODEL_SPACE);
const setVar = (st: DocState, name: string, after: number) => st.session.commit({ label: name, ops: [{ kind: 'header', name, before: st.doc.header.get(name), after }] });
/** 선분들의 대시 길이: 둘째 대시부터 잰 무늬의 간격 ÷ 1.5(첫 대시와 끝 대시는 선의 길이에 맞춰 늘고 준다). 이어진 선이면 그 길이 */
function dashOf(s: ArrayLike<number>): number {
  const n = s.length / 4;
  const x = Array.from({ length: n }, (_, i) => Math.min(s[i * 4]!, s[i * 4 + 2]!)).sort((a, b) => a - b);
  return n < 3 ? Math.abs(s[2]! - s[0]!) : (x[n - 1]! - x[1]!) / (n - 2) / 1.5;
}
/** 놓인 참조마다 대시의 길이(이 도면의 단위) */
const dash = (st: DocState, f?: number) =>
  xrefPlacements(st, st.scenes.get(MODEL_SPACE)!.source, () => true, undefined, f).map((p) => {
    return +(dashOf(expandDisplayList(p.file.scene.source).segs) * p.m[0]).toFixed(2);
  });

beforeEach(() => {
  files.clear();
  asked.length = 0;
  disposed.length = 0;
  broken = false;
});
afterEach(() => void vi.useRealTimers());

describe('외부 참조의 선종류 축척', () => {
  it('참조 도면의 LTSCALE이 아니라 이 도면의 LTSCALE. 바꾸면 따라 바뀌고, 삽입 축척은 그대로 곱한다', async () => {
    files.set('p.dxf', xdoc(1000));
    const h = setup((d) => (d.header.set('$LTSCALE', 2), xref(d, 'p.dxf', 3)));
    await linkXrefFiles(h.app, [fileOf('p.dxf')]);
    draw(h.st);
    await ensureXrefScenes(h.st, MODEL_SPACE);
    expect(dash(h.st)).toEqual([76.2]); // 12.7 × 2 × 3
    setVar(h.st, '$LTSCALE', 10);
    await ensureXrefScenes(h.st, MODEL_SPACE);
    expect(dash(h.st)).toEqual([381]);
    h.st.session.undo();
    expect(dash(h.st)).toEqual([76.2]);
    expect(asked.map((a) => a[1])).toEqual([0.002, 0.01]);
  });

  it('LTSCALE이 같거나 점선이 없으면 새 장면을 짓지 않는다', async () => {
    files.set('p.dxf', xdoc(5));
    const plain = createNewDocument('metric');
    plain.header.set('$LTSCALE', 700);
    put(plain, MODEL_SPACE, line(0, 0, 9, 0));
    files.set('q.dxf', plain);
    const h = setup((d) => (d.header.set('$LTSCALE', 5), xref(d, 'p.dxf'), xref(d, 'q.dxf')));
    await linkXrefFiles(h.app, [fileOf('p.dxf'), fileOf('q.dxf')]);
    draw(h.st);
    await ensureXrefScenes(h.st, MODEL_SPACE);
    expect(dash(h.st)).toEqual([63.5, 9]);
    expect(asked).toEqual([]);
  });

  it('LTSCALE이 다른 두 도면이 한 참조를 함께 써도, 겹친 참조도 저마다 맞다', async () => {
    files.set('in.dxf', xdoc(7));
    files.set('mid.dxf', xdoc(30, 'in.dxf'));
    const h = setup((d) => (d.header.set('$LTSCALE', 2), xref(d, 'mid.dxf')));
    const doc = createNewDocument('metric');
    doc.header.set('$LTSCALE', 4);
    xref(doc, 'mid.dxf');
    const b = new DocState(2, doc, 'b.dwg', 0, 0);
    b.session = new EditSession(doc, () => {});
    bindCommitHooks(h.app, b);
    h.app.docs.push(b);
    await linkXrefFiles(h.app, [fileOf('mid.dxf'), fileOf('in.dxf')]);
    for (const st of [h.st, b]) {
      draw(st);
      await ensureXrefScenes(st, MODEL_SPACE);
    }
    expect([dash(h.st), dash(b), dash(h.st)]).toEqual([[25.4, 25.4], [50.8, 50.8], [25.4, 25.4]]);
    expect(asked.length).toBe(4);
  });

  it('배치: PSLTSCALE 1이면 종이에서 LTSCALE대로, 0이면 모형에서 LTSCALE대로. 출력의 다시 그리기도 같은 배율', async () => {
    files.set('p.dxf', xdoc(1000));
    const vp = (id: number, viewHeight: number) =>
      ({ ...entityDefaults(), type: 'VIEWPORT', handle: H(), paperSpace: true, center: { x: 100, y: 100, z: 0 }, width: 200, height: 100, status: id, id, viewCenter: { x: 500, y: 0 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 1, y: 1 }, gridSpacing: { x: 1, y: 1 }, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: { x: 0, y: 0, z: 0 }, lensLength: 50, frontClip: 0, backClip: 0, viewHeight, snapAngle: 0, twistAngle: 0, circleSides: 100, flags: 32864, frozenLayers: [], renderMode: 0, ucsPerViewport: false }) as unknown as Entity;
    const h = setup((d) => {
      d.header.set('$LTSCALE', 2);
      d.header.set('$PSLTSCALE', 1);
      xref(d, 'p.dxf');
    });
    const lay = h.doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!;
    const paper = tableKey(lay.blockName);
    h.doc.blocks.get(paper)!.entities.length = 0;
    put(h.doc, paper, vp(1, 100), vp(2, 5000));
    await linkXrefFiles(h.app, [fileOf('p.dxf')]);
    draw(h.st);
    h.st.addScene(renderer, msgOf(h.doc, paper) as never, paper);
    const vx = viewportXf(h.doc, layoutViewports(h.doc, lay)[0]!);
    const paperDash = () => +(dash(h.st, ltFactor(h.st, vx))[0]! * vx.k).toFixed(4);
    const out = async () => {
      await ensureXrefScenes(h.st, paper);
      const l = layoutPage(h.st, paper, 1, { lineweights: false } as never)!.layers.find((x) => x.source?.docId !== h.st.docId)!;
      return [paperDash(), +(dashOf(expandDisplayList(l.scene.source).segs) * Math.hypot(l.m[0], l.m[1])).toFixed(4), l.source!.ltFactor];
    };
    expect(await out()).toEqual([25.4, 25.4, 0.1]); // 12.7 × 2, 배율 2 × 50 ÷ 1000
    setVar(h.st, '$PSLTSCALE', 0);
    expect(await out()).toEqual([0.508, 0.508, 0.002]);
  });

  it('파일을 다시 이으면 앞 장면을 모두 버리고 새 파일로, 짓지 못하면 다시 청하지 않고 지어 둔 장면으로', async () => {
    files.set('p.dxf', xdoc(1000));
    const h = setup((d) => xref(d, 'p.dxf'));
    await linkXrefFiles(h.app, [fileOf('p.dxf')]);
    draw(h.st);
    await ensureXrefScenes(h.st, MODEL_SPACE);
    expect(dash(h.st)).toEqual([12.7]);
    files.set('p.dxf', xdoc(100));
    broken = true;
    disposed.length = 0;
    await linkXrefFiles(h.app, [fileOf('p.dxf')]);
    expect(disposed.length).toBe(2);
    asked.length = 0;
    for (let i = 0; i < 3; i++) await ensureXrefScenes(h.st, MODEL_SPACE);
    expect([dash(h.st), asked.length]).toEqual([[1270], 1]);
  });

  it('배율이 바뀌는 동안에는 짓지 않고, 멈춘 배율만 한 번 짓는다', async () => {
    files.set('p.dxf', xdoc(1));
    const h = setup((d) => xref(d, 'p.dxf'));
    await linkXrefFiles(h.app, [fileOf('p.dxf')]);
    draw(h.st);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    for (const f of [2, 3, 4, 5]) {
      dash(h.st, f);
      vi.advanceTimersByTime(200);
    }
    expect(asked).toEqual([]);
    dash(h.st, 5);
    await vi.advanceTimersByTimeAsync(300);
    expect(asked.map((a) => a[1])).toEqual([5]);
    expect(dash(h.st, 5)).toEqual([63.5]);
  });
});
