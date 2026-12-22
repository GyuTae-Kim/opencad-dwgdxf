// @vitest-environment jsdom
/**
 * 755차: 비스듬히 돌린 배치 뷰포트와 다각형 뷰포트의 짝(표는 docs/CHANGELOG.md 755차 절). 값은 모두 손으로 셌다.
 * 뷰포트 객체에는 틀의 각도 칸이 없어 돌아간 네모는 경계 객체(DXF 340)로 남긴다. 근거(AutoCAD 도움말, 우리말 요약):
 * VPROTATEASSOC 1 — 뷰포트를 돌리면 뷰도 함께 돈다 / To Create a Nonrectangular Layout Viewport — 경계를 정한 객체는 뷰포트와 이어져 있다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerLayoutCommands } from '../../src/app/layoutcmds';
import { registerModifyCommands } from '../../src/app/modify';
import { viewportXf } from '../../src/app/scene';
import { registerUtil2Commands } from '../../src/app/util2';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { modelToPaperVp } from '../../src/app/vpsnap';
import type { CadDocument, Entity, InsertEntity, LwPolylineEntity, ViewportEntity } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { lwVertices } from '../../src/core/lwpoly';
import { exportLayoutDocument } from '../../src/edit/exportlayout';
import { xclipBoundaryWorld } from '../../src/edit/xclip';
import { gripPoints } from '../../src/edit/geom/grips';
import { DefinitionCopier } from '../../src/edit/layertools/clone';
import { createNewDocument } from '../../src/core/newdoc';
import { readCadFile } from '../../src/io';
import { writeDwg } from '../../src/io/dwg';
import { writeDxf } from '../../src/io/dxf/writer';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const D = Math.PI / 180;
const n = (v: number) => +v.toFixed(4) + 0;
type Pt = { x: number; y: number };

/** 종이 (100, 100)의 80 × 40 뷰포트. 축척 1:2, 가운데 모형 점 (10, 20) */
const viewport = (): ViewportEntity =>
  ({
    ...entityDefaults(),
    handle: 'E51',
    type: 'VIEWPORT',
    paperSpace: true,
    center: { x: 100, y: 100, z: 0 },
    width: 80,
    height: 40,
    status: 2,
    id: 2,
    viewCenter: { x: 10, y: 20 },
    snapBase: { x: 0, y: 0 },
    snapSpacing: { x: 1, y: 1 },
    gridSpacing: { x: 1, y: 1 },
    viewDirection: { x: 0, y: 0, z: 1 },
    viewTarget: { x: 0, y: 0, z: 0 },
    lensLength: 50,
    frontClip: 0,
    backClip: 0,
    viewHeight: 80,
    snapAngle: 0,
    twistAngle: 0,
    circleSides: 100,
    flags: 0,
    frozenLayers: [],
    renderMode: 0,
    ucsPerViewport: false,
  }) as ViewportEntity;

/** 새 도면의 첫 배치에 뷰포트 하나 */
function sheet() {
  const h = makeApp();
  for (const f of [registerCommands, registerDrawCommands, registerModifyCommands, registerUtil2Commands, registerViewportCommands, registerLayoutCommands]) f(h.app);
  const space = tableKey(h.doc.layouts.find((l) => tableKey(l.blockName) !== '*MODEL_SPACE')!.blockName);
  h.st.space = space;
  const ents = () => h.doc.blocks.get(h.st.space)!.entities;
  h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: space, entity: viewport() }] });
  const vps = () => ents().filter((e): e is ViewportEntity => e.type === 'VIEWPORT' && e.id !== 1 && e.viewHeight / e.height === 2);
  const feed = async (cmd: string, inputs: string[] = []) => {
    void h.app.run(cmd);
    await settle();
    for (const t of inputs) {
      h.app.submitInput(t);
      await settle();
    }
  };
  /** 화면에서 고른 것처럼(그룹·짝으로 넓혀) 고른다 */
  const pick = (...hs: string[]) => {
    h.st.selection.clear();
    for (const x of h.app.selectionExpander!(hs)) h.st.selection.add(x);
  };
  return { ...h, space, ents, vps, feed, pick };
}
const clipOf = (doc: CadDocument, v: ViewportEntity) => doc.entityIndex.get(v.clipBoundary ?? '') as LwPolylineEntity | undefined;
const corners = (e: Entity | undefined) => lwVertices(e as LwPolylineEntity).map((p) => [n(p.x), n(p.y)]);
const seen = (doc: CadDocument, v: ViewportEntity, p: Pt) => {
  const q = modelToPaperVp(viewportXf(doc, v), p);
  return [n(q.x), n(q.y)];
};
/** (100, 100)에서 30도 돌린 자리 */
const turn = (x: number, y: number, a = 30): number[] => [n(100 + x * Math.cos(a * D) - y * Math.sin(a * D)), n(100 + x * Math.sin(a * D) + y * Math.cos(a * D))];
/** 80 × 40의 네 모서리(±40, ±20)를 30도 돌린 것 */
const TURNED = [turn(-40, -20), turn(40, -20), turn(40, 20), turn(-40, 20)];

async function turned() {
  const s = sheet();
  s.pick('E51');
  await s.feed('ROTATE', ['100,100', '30']);
  return s;
}

describe('비스듬히 돌린 네모 뷰포트', () => {
  it('30도 돌리면 돌아간 네모가 경계가 되고 틀은 그 범위, 그림은 함께 돈다', async () => {
    const s = await turned();
    const [v] = s.vps();
    expect(TURNED[1]).toEqual([144.641, 102.6795]);
    expect(corners(clipOf(s.doc, v!)), s.out().join('\n')).toEqual(TURNED);
    expect([n(v!.width), n(v!.height), v!.flags & 0x10000]).toEqual([89.282, 74.641, 0x10000]);
    // 가운데 모형 점 (10, 20)은 제자리, 모형 (30, 20)은 종이에서 오른쪽 10 → 30도 돌린 자리
    expect(seen(s.doc, v!, { x: 10, y: 20 })).toEqual([100, 100]);
    expect(seen(s.doc, v!, { x: 30, y: 20 })).toEqual(turn(10, 0));
  });
  it.each([90, 180, -90])('%d도는 경계 없이 네모 그대로', async (a) => {
    const s = sheet();
    s.pick('E51');
    await s.feed('ROTATE', ['100,100', String(a)]);
    expect([s.vps()[0]!.clipBoundary, s.ents().some((e) => e.type === 'LWPOLYLINE')]).toEqual([undefined, false]);
  });
  it('명령 취소 한 번에 뷰포트와 경계가 함께 되돌아간다', async () => {
    const s = await turned();
    s.st.session.undo();
    expect([s.vps()[0]!.width, s.vps()[0]!.clipBoundary, s.ents().some((e) => e.type === 'LWPOLYLINE')]).toEqual([80, undefined, false]);
  });
  it('DXF·DWG로 쓰고 다시 읽어도 경계와 그림이 같은 자리', async () => {
    const s = await turned();
    for (const [name, data] of [['a.dxf', writeDxf(s.doc, { version: 'AC1032' }).data], ['a.dwg', writeDwg(s.doc, { version: 'AC1032' }).data]] as const) {
      const back = readCadFile(data, name);
      const v = back.blocks.get(s.space)!.entities.find((e): e is ViewportEntity => e.type === 'VIEWPORT' && !!e.clipBoundary)!;
      expect(corners(clipOf(back, v)), name).toEqual(TURNED);
      expect(seen(back, v, { x: 30, y: 20 }), name).toEqual(turn(10, 0));
      expect(viewportXf(back, v).clip!.slice(0, 8).map(n), name).toEqual(TURNED.flat());
    }
  });
  it('EXPORTLAYOUT의 블록 참조도 돌아간 네모로 자른다', async () => {
    const s = await turned();
    s.doc.blocks.get('*MODEL_SPACE')!.entities.push({ ...entityDefaults(), type: 'LINE', handle: 'E60', start: { x: 0, y: 0, z: 0 }, end: { x: 30, y: 20, z: 0 } } as Entity);
    const x = viewportXf(s.doc, s.vps()[0]!);
    const out = exportLayoutDocument(s.doc, s.space, [x]);
    const ins = out.blocks.get('*MODEL_SPACE')!.entities.find((e): e is InsertEntity => e.type === 'INSERT')!;
    const at = xclipBoundaryWorld(out, ins)!.map((p) => [n(p.x), n(p.y)]);
    for (const c of TURNED) expect(at).toContainEqual(c);
  });
  it('ROTATE의 복사로 돌리면 원본은 네모, 복사본은 돌아간 네모', async () => {
    const s = sheet();
    s.pick('E51');
    await s.feed('ROTATE', ['100,100', 'C', '30']);
    const vs = s.vps();
    expect(vs.map((v) => [n(v.width), v.clipBoundary ? corners(clipOf(s.doc, v)) : null]), s.out().join('\n')).toEqual([[80, null], [89.282, TURNED]]);
  });
  it('여러 각도로 이어 돌려도(30 + 60) 모서리와 그림이 90도 돌린 것과 같은 자리', async () => {
    const s = await turned();
    s.pick('E51');
    await s.feed('ROTATE', ['100,100', '60']);
    const [v] = s.vps();
    expect(corners(clipOf(s.doc, v!))).toEqual([turn(-40, -20, 90), turn(40, -20, 90), turn(40, 20, 90), turn(-40, 20, 90)]);
    expect([n(v!.width), n(v!.height)]).toEqual([40, 80]);
    expect(seen(s.doc, v!, { x: 30, y: 20 })).toEqual([100, 110]);
  });
});

describe('다각형 뷰포트와 경계의 짝', () => {
  it('하나를 고르면 둘 다 골라지고, 옮기면 그림이 함께 간다', async () => {
    const s = await turned();
    const c = s.vps()[0]!.clipBoundary!;
    expect(s.app.selectionExpander!([c])).toEqual([c, 'E51']);
    expect(s.app.selectionExpander!(['E51'])).toEqual(['E51', c]);
    // 틀의 그립은 경계 것만
    expect(gripPoints(s.doc.entityIndex.get('E51')!, s.doc)).toEqual([]);
    s.pick(c);
    await s.feed('MOVE', ['0,0', '50,7']);
    const [v] = s.vps();
    expect(corners(clipOf(s.doc, v!))).toEqual(TURNED.map(([x, y]) => [n(x! + 50), n(y! + 7)]));
    expect([n(v!.center.x), n(v!.center.y), n(v!.width), n(v!.height)]).toEqual([150, 107, 89.282, 74.641]);
    expect(seen(s.doc, v!, { x: 10, y: 20 })).toEqual([150, 107]);
  });
  it('복사하면 복사본은 자기 경계를 가리킨다', async () => {
    const s = await turned();
    const c = s.vps()[0]!.clipBoundary!;
    s.pick(c);
    await s.feed('COPY', ['0,0', '200,0', '']);
    const vs = s.vps();
    expect(vs.length, s.out().join('\n')).toBe(2);
    expect([vs[0]!.clipBoundary === c, vs[1]!.clipBoundary === c]).toEqual([true, false]);
    expect(corners(clipOf(s.doc, vs[1]!))).toEqual(TURNED.map(([x, y]) => [n(x! + 200), y]));
    // 복사본만 지워도 원본은 그대로
    s.pick(vs[1]!.handle);
    await s.feed('ERASE');
    expect([s.vps().length, corners(clipOf(s.doc, s.vps()[0]!))]).toEqual([1, TURNED]);
  });
  it('뷰포트만 복사하면(짝 없이) 네모 틀이 된다', async () => {
    const s = await turned();
    s.st.selection.clear();
    s.st.selection.add('E51');
    await s.feed('COPY', ['0,0', '200,0', '']);
    const v = s.vps()[1]!;
    expect([v.clipBoundary, v.flags & 0x10000]).toEqual([undefined, 0]);
  });
  it('경계만 고치면 틀이 따라가고 그림은 제자리, 경계만 지우면 네모 틀', async () => {
    const s = await turned();
    const v0 = s.vps()[0]!;
    const clip = clipOf(s.doc, v0)!;
    const at = seen(s.doc, v0, { x: 30, y: 20 });
    // 경계 폴리선을 아래 왼쪽 (100, 100)을 기준으로 두 배
    s.st.selection.clear();
    s.st.selection.add(clip.handle);
    await s.feed('SCALE', ['100,100', '2']);
    const v1 = s.vps()[0]!;
    expect([n(v1.width), n(v1.height)]).toEqual([178.5641, 149.282]);
    expect(seen(s.doc, v1, { x: 30, y: 20 })).toEqual(at);
    s.st.selection.clear();
    s.st.selection.add(clip.handle);
    await s.feed('ERASE');
    const v2 = s.vps()[0]!;
    expect([v2.clipBoundary, v2.flags & 0x10000, n(v2.width)]).toEqual([undefined, 0, 178.5641]);
  });
  it('VPCLIP으로 다시 자르거나 삭제하면 원래 경계 객체가 지워지고, 취소하면 돌아온다', async () => {
    const s = await turned();
    const old = s.vps()[0]!.clipBoundary!;
    const polys = () => s.ents().filter((e) => e.type === 'LWPOLYLINE').map((e) => e.handle);
    // 가짜 화면이라 객체 고르기에 경계로 답한다
    vi.spyOn(s.app as unknown as { requestEntity(): Promise<unknown> }, 'requestEntity').mockResolvedValue({ handle: old, point: { x: 100, y: 100 } });
    await s.feed('VPCLIP', ['P', '#80,90', '#120,90', '#100,120', 'C']);
    const v = s.vps()[0]!;
    expect(corners(clipOf(s.doc, v)), s.out().join('\n')).toEqual([[80, 90], [120, 90], [100, 120]]);
    expect([polys(), n(v.width), n(v.height), seen(s.doc, v, { x: 10, y: 20 })]).toEqual([[v.clipBoundary], 40, 30, [100, 100]]);
    s.st.session.undo();
    expect([polys(), s.vps()[0]!.clipBoundary]).toEqual([[old], old]);
    await s.feed('VPCLIP', ['D']);
    expect([polys(), s.vps()[0]!.clipBoundary, s.vps()[0]!.flags & 0x10000]).toEqual([[], undefined, 0]);
  });
  it('배치를 복사하면 복사한 배치의 경계를 따르고, 다른 도면으로 배치를 가져와도 다각형이다', async () => {
    const s = await turned();
    const c = s.vps()[0]!.clipBoundary!;
    await s.feed('LAYOUT', ['C', '', '둘째']);
    const l2 = s.doc.layouts.find((l) => l.name === '둘째')!;
    const v = s.doc.blocks.get(tableKey(l2.blockName))!.entities.find((e): e is ViewportEntity => e.type === 'VIEWPORT' && !!e.clipBoundary)!;
    expect(v.clipBoundary).not.toBe(c);
    expect([s.st.session.ownerOf(v.clipBoundary!), corners(clipOf(s.doc, v))]).toEqual([tableKey(l2.blockName), TURNED]);
    let k = 0;
    const got = new DefinitionCopier(s.doc, createNewDocument('metric'), () => `F${k++}`).entities(s.doc.blocks.get(s.space)!.entities, 'A', true);
    const w = got.find((e): e is ViewportEntity => e.type === 'VIEWPORT' && e.id === 2 && !!e.clipBoundary)!;
    expect(corners(got.find((e) => e.handle === w.clipBoundary))).toEqual(TURNED);
  });
});
