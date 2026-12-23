// @vitest-environment jsdom
/**
 * 배치에서 뷰포트 너머의 모형 객체를 잰 연관 치수(770차). 견주는 자리와 값은 앱의 셈을 쓰지 않고 따로 구한다(../edit/viewscene.ts).
 * 편집마다 바로 · 명령 취소와 다시 실행 뒤 · 저장했다 다시 연 뒤에 형상을 한 번 더 옮겨, 이어진 점이 모형 객체의 그 자리에 있고 값이 모형의 길이인지 본다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CircleEntity, type DimensionEntity, type Entity, type GenericObject, type LineEntity, type LwPolylineEntity, MODEL_SPACE, type ViewportEntity, tableKey } from '../../src/core/model';
import type { CommandContext } from '../../src/app/app';
import { defineBlockOps } from '../../src/app/blockdefine';
import { registerDimAssocCommands, toOps } from '../../src/app/dimassoc';
import { registerDrawCommands } from '../../src/app/draw';
import { commitResults } from '../../src/app/modify';
import { registerUtil2MiscCommands } from '../../src/app/util2-misc';
import { applyOverrides } from '../../src/edit/annot/override';
import { type PointRef, dimAssocOf, dimAssocRaw, parseDimAssoc, setDimAssocChanges } from '../../src/edit/dim/assoc';
import { transformEntity } from '../../src/edit/geom';
import { affTranslate } from '../../src/edit/geom/math';
import type { EditOp } from '../../src/edit/session';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { KINDS, type ViewScene, type XY, check, viewScene, viewport } from '../edit/viewscene';
import { type RealApp, settle } from '../polish/real-app';
import { feed, model, other, start } from './carry764';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
afterEach(() => document.body.replaceChildren());

let group = 95000;
const ctx = () => ({ print() {}, group: ++group }) as unknown as CommandContext;
const get = <T extends Entity>(h: RealApp, x: string) => h.doc.entityIndex.get(x) as T;
const replace = (h: RealApp, ...es: Entity[]) => commitResults(h.app, ctx(), [{ replace: es }], 'T', { quiet: true });
const FAR: XY = { x: 4187310.5, y: 512044.25 };

/** 화면을 만들지 않고 공간을 바꾼다 */
async function go(h: RealApp, space: string): Promise<void> {
  h.st.scenes.set(space, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  await h.app.setSpace(space);
  await settle();
  h.st.scenes.clear();
}

async function scene(origin?: XY): Promise<{ h: RealApp; s: ViewScene }> {
  const h = await start();
  registerDrawCommands(h.app);
  registerDimAssocCommands(h.app);
  registerUtil2MiscCommands(h.app);
  const key = tableKey(h.doc.layouts.find((l) => l.blockName.toUpperCase() !== MODEL_SPACE)!.blockName);
  await go(h, key);
  const o = origin ?? { x: 0, y: 0 };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: key, entity: viewport(h.st, key, { center: { x: 148, y: 105, z: 0 }, width: 420, height: 297, viewHeight: 297, status: 1, id: 1 }) }] });
  const s = viewScene(h.st, key, {
    v: viewport(h.st, key, { viewCenter: { x: 1500 + o.x, y: 400 + o.y } }),
    w: viewport(h.st, key, { id: 3, status: 3, center: { x: 300, y: 90, z: 0 }, height: 100, viewHeight: 10000, twistAngle: 0.6, viewTarget: { x: o.x + 900, y: o.y - 200, z: 0 }, viewCenter: { x: 120, y: 340 } }),
  }, origin);
  return { h, s };
}
const patch = (h: RealApp, handle: string, more: Partial<ViewportEntity>) => {
  const before = get<ViewportEntity>(h, handle);
  h.st.session.commit({ label: 'VPORT', ops: [{ kind: 'modify', block: h.st.session.ownerOf(handle)!, before, after: { ...before, ...more } }] });
};
const inModel = async (h: RealApp, run: () => Promise<unknown>) => {
  const was = h.st.space;
  await go(h, MODEL_SPACE);
  await run();
  await go(h, was);
};
const shapes = (s: ViewScene) => ['a', 'b', 'p', 'c', 'r', 'i'].map((x) => s.at[x]!);
const dims = (s: ViewScene, v: string) => KINDS.map((k) => s.at[`${v}.${k}`]!);
const nudge = (h: RealApp) => replace(h, ...model(h).filter((e) => e.reactors?.length).map((e) => transformEntity(e, affTranslate(37, -21), h.doc).replace![0]!));
/** 두 뷰포트의 치수가 모두 이어져 있으면 46점(뷰포트마다 23) */
const ALL = 46;

/** 이름: 편집, 뒤에 이어져 있어야 하는 점의 수 */
const EDITS: [string, (h: RealApp, s: ViewScene) => unknown, number, XY?][] = [
  ['형상을 모두 옮김', (h, s) => inModel(h, () => feed(h, 'MOVE', shapes(s), '0,0', '350,-120')), ALL, FAR],
  ['형상을 모두 돌림', (h, s) => inModel(h, () => feed(h, 'ROTATE', shapes(s), '0,0', '25')), ALL],
  ['형상을 하나씩 고침', (h, s) => {
    const [a, b, c, p] = [get<LineEntity>(h, s.at.a!), get<LineEntity>(h, s.at.b!), get<CircleEntity>(h, s.at.c!), get<LwPolylineEntity>(h, s.at.p!)];
    replace(h, { ...a, end: { ...a.end, x: a.end.x + 800 } });
    replace(h, { ...b, end: { ...b.end, y: b.end.y + 500 } });
    replace(h, { ...c, radius: 450, center: { ...c.center, y: c.center.y + 90 } });
    replace(h, { ...p, verts: Float64Array.from(p.verts, (x, i) => x + (i === 6 ? 300 : i === 7 ? 200 : 0)) });
  }, ALL],
  ['선 하나를 지움', (h, s) => inModel(h, () => feed(h, 'ERASE', [s.at.a!])), ALL - 12],
  ['뷰포트를 옮김', (h, s) => feed(h, 'MOVE', [s.at.v!, s.at.w!], '0,0', '15,-8'), ALL, FAR],
  ['뷰포트를 치수와 함께 옮김', (h, s) => feed(h, 'MOVE', [s.at.v!, ...dims(s, 'v')], '0,0', '15,-8'), ALL],
  ['뷰포트를 돌림', (h, s) => feed(h, 'ROTATE', [s.at.v!, s.at.w!], '100,100', '90'), ALL],
  ['뷰포트를 치수와 함께 돌림', (h, s) => feed(h, 'ROTATE', [s.at.v!, s.at.w!, ...dims(s, 'v'), ...dims(s, 'w')], '100,100', '90'), ALL],
  ['뷰포트의 틀을 키움', (h, s) => feed(h, 'SCALE', [s.at.v!], '40,20', '1.5'), ALL],
  ['뷰포트의 축척을 바꿈', (h, s) => (patch(h, s.at.v!, { viewHeight: 12000 }), patch(h, s.at.w!, { viewHeight: 4000 })), ALL, FAR],
  ['뷰포트 안에서 이동', (h, s) => patch(h, s.at.w!, { viewCenter: { x: -400, y: 900 } }), ALL, FAR],
  ['뷰를 돌림', (h, s) => (patch(h, s.at.v!, { twistAngle: -0.4 }), patch(h, s.at.w!, { twistAngle: 0 })), ALL],
  ['뷰포트의 도면층만 바꿈', (h, s) => patch(h, s.at.v!, { frozenLayers: ['0'], layer: 'Defpoints' }), ALL],
  ['뷰포트를 지움', (h, s) => feed(h, 'ERASE', [s.at.v!]), ALL / 2],
  ['치수만 옮김', (h, s) => feed(h, 'MOVE', dims(s, 'w'), '0,0', '3,4'), ALL / 2],
];

describe('배치에서 잰 모형 객체를 따라가는 치수(770차)', () => {
  it.each(EDITS)('%s', async (_, run, points, origin) => {
    const { h, s } = await scene(origin);
    const at = () => check(h.st, s);
    expect(at()).toEqual({ points: ALL, bad: [] });
    const top = h.st.session.undoTop();
    await run(h, s);
    const want = { points, bad: [] };
    expect(at()).toEqual(want);
    let k = 0;
    for (; h.st.session.undoTop() !== top; k++) h.st.session.undo();
    expect(at()).toEqual({ points: ALL, bad: [] });
    for (let i = 0; i < k; i++) h.st.session.redo();
    expect(at()).toEqual(want);
    const dxf = EDITS.findIndex((x) => x[1] === run) % 2 === 0;
    const file = dxf ? readDxf(writeDxf(h.doc).data) : await readDwg((await writeDwg(h.doc)).data);
    other(h, ((file as { doc?: RealApp['doc'] }).doc ?? file) as RealApp['doc']);
    expect(at()).toEqual(want);
    nudge(h);
    expect(at()).toEqual(want);
  });
});

/** 뷰포트 안에서 뷰를 옮긴다. hand = 휠이나 손가락(명령이 아니다) */
function pan(h: RealApp, v: string, more: Pick<ViewportEntity, 'viewHeight' | 'viewCenter'>, hand: boolean): void {
  h.app.enterViewport(h.st, get<ViewportEntity>(h, v));
  (h.app as unknown as { onViewportView(vp: ViewportEntity, p: typeof more, hand: boolean): void }).onViewportView(get<ViewportEntity>(h, v), more, hand);
  h.app.flushViewportView();
  h.app.exitViewport(h.st);
  h.st.scenes.clear();
}
const seat = (h: RealApp, x: string) => {
  const d = get<DimensionEntity>(h, x);
  return [d.defPoint, d.defPoint2, d.defPoint3, d.defPoint4].flatMap((p) => [p.x, p.y]);
};
const link = (h: RealApp, x: string) => dimAssocOf(h.doc, get<DimensionEntity>(h, x))?.data;

describe('뷰를 옮긴 길마다의 배치 치수(770차)', () => {
  const NEXT = { viewHeight: 9000, viewCenter: { x: 2600, y: -300 } };

  it('ZOOM 명령은 바로, 휠은 DIMREGEN 때 맞춘다', async () => {
    const { h, s } = await scene();
    const v = dims(s, 'v');
    pan(h, s.at.v!, NEXT, false);
    expect(check(h.st, s)).toEqual({ points: ALL, bad: [] });
    const before = v.map((x) => seat(h, x));
    pan(h, s.at.v!, { viewHeight: 5000, viewCenter: { x: 900, y: 700 } }, true);
    expect(v.map((x) => seat(h, x))).toEqual(before);
    await feed(h, 'DIMREGEN');
    expect(check(h.st, s)).toEqual({ points: ALL, bad: [] });
  });

  it('휠로 옮긴 뒤 DIMREGEN 없이 형상을 고쳐도 다른 점으로 튀지 않는다', async () => {
    const { h, s } = await scene();
    // 네모의 셋째 꼭짓점이 첫째가 있던 자리 가까이에 오게 옮긴다
    pan(h, s.at.v!, { viewHeight: 6000, viewCenter: { x: 3400, y: 1330 } }, true);
    const [a, p] = [get<LineEntity>(h, s.at.a!), get<LwPolylineEntity>(h, s.at.p!)];
    replace(h, { ...a, end: { ...a.end, x: 3300 } });
    replace(h, { ...p, verts: Float64Array.from(p.verts, (x) => x + 10) });
    const hit = ['linear', 'aligned', 'angle2', 'ordinate', 'cross'].map((k) => `v.${k}`);
    expect(check(h.st, s, s.at, hit)).toEqual({ points: 11, bad: [] });
    // 확대까지 바꾼 뒤
    pan(h, s.at.v!, NEXT, true);
    nudge(h);
    expect(check(h.st, s)).toEqual({ points: ALL, bad: [] });
  });

  it('휠로 옮긴 뒤 뷰포트를 치수와 함께 옮기거나 돌려도 모두 지금 뷰에 맞는다', async () => {
    for (const [cmd, ...more] of [['MOVE', '0,0', '30,-12'], ['ROTATE', '50,50', '40']] as const) {
      const { h, s } = await scene();
      const lines = dims(s, 'v').map((x) => get<DimensionEntity>(h, x).textMid);
      pan(h, s.at.v!, { viewHeight: 6000, viewCenter: { x: 900, y: 700 } }, true);
      await feed(h, cmd, [s.at.v!, ...dims(s, 'v')], ...more);
      expect(check(h.st, s)).toEqual({ points: ALL, bad: [] });
      // 치수선도 형상 곁에 있다: 되돌려 놓으면 처음 자리에서 뷰가 옮겨진 만큼만 떨어진다
      if (cmd !== 'MOVE') continue;
      const [d0, ...rest] = dims(s, 'v').map((x, i) => ({ x: get<DimensionEntity>(h, x).textMid.x - lines[i]!.x, y: get<DimensionEntity>(h, x).textMid.y - lines[i]!.y }));
      expect(rest.filter((d) => Math.hypot(d.x - d0!.x, d.y - d0!.y) > 1e-6)).toEqual([]);
    }
  });

  it('값은 스타일의 배율과 사용자가 정한 배율을 지킨다', async () => {
    const { h, s } = await scene();
    const set = (x: string, f: number) => {
      const before = get<DimensionEntity>(h, x);
      h.st.session.commit({ label: 'T', ops: [{ kind: 'modify', block: s.key, before, after: { ...applyOverrides(before, { 144: f }), measurement: before.measurement * Math.abs(f / Number(before.overrides![144])) } }] });
    };
    // 모형 길이의 천 분의 일(미터)로 적은 치수와, 양수 배율
    set(s.at['v.linear']!, -50 / 1000);
    set(s.at['v.aligned']!, 50);
    patch(h, s.at.v!, { viewHeight: 12000 });
    const [m, w] = ['linear', 'aligned'].map((k) => get<DimensionEntity>(h, s.at[`v.${k}`]!));
    expect([m!.overrides![144], w!.overrides![144]]).toEqual([-0.1, 100]);
    expect(m!.measurement).toBeCloseTo(3, 9);
    expect(w!.measurement).toBeCloseTo(Math.hypot(6000, 1000), 6);
  });

  it('축척을 바꿔도 치수선은 형상에서 같은 종이 거리에 있다', async () => {
    const { h, s } = await scene();
    // 꼭짓점 곁에 치수선을 둔 각도 하나
    const near = get<DimensionEntity>(h, s.at['w.angle3']!);
    const c = near.defPoint4;
    const r = Math.hypot(near.defPoint.x - c.x, near.defPoint.y - c.y);
    replace(h, { ...near, defPoint: { ...near.defPoint, x: c.x + ((near.defPoint.x - c.x) * 2) / r, y: c.y + ((near.defPoint.y - c.y) * 2) / r } });
    const gaps = () =>
      ['v.linear', 'v.aligned', 'v.angle3', 'v.arc', 'w.angle3'].map((k) => {
        const d = get<DimensionEntity>(h, s.at[k]!);
        const from = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
        const v = k === 'w.angle3' ? from(d.defPoint, d.defPoint4) : /angle|arc/.test(k) ? from(d.defPoint, d.defPoint4) - from(d.defPoint2, d.defPoint4) : from(d.defPoint, d.defPoint3);
        return +v.toFixed(6);
      });
    const was = gaps();
    expect(was[4]).toBe(2);
    for (const viewHeight of [1200, 24000]) {
      patch(h, s.at.v!, { viewHeight });
      patch(h, s.at.w!, { viewHeight });
      expect([check(h.st, s), gaps()]).toEqual([{ points: ALL, bad: [] }, was]);
    }
  });

  it('위에서 본 평행 뷰가 아니면 형상을 고칠 때 그대로 두고, 뷰포트를 옮기면 함께 옮긴다', async () => {
    for (const more of [{ viewDirection: { x: 1, y: -1, z: 1 } }, { flags: 1 }]) {
      const { h, s } = await scene();
      patch(h, s.at.v!, more);
      const v = dims(s, 'v');
      const before = v.map((x) => seat(h, x));
      nudge(h);
      expect(v.map((x) => seat(h, x))).toEqual(before);
      expect(v.every((x) => link(h, x)?.transSpace)).toBe(true);
      await feed(h, 'MOVE', [s.at.v!], '0,0', '7,-3');
      const [a, b] = [before[0]!, seat(h, v[0]!)];
      expect(b.slice(0, 6).map((x, i) => +(x - a[i]!).toFixed(6))).toEqual([7, -3, 7, -3, 7, -3]);
    }
  });

  it('기록의 점을 모형 좌표로 적은 파일은 고친 뒤에도 모형 좌표로 적고, 외부 참조 안의 점은 뷰포트가 옮겨진 만큼만 옮긴다', async () => {
    const { h, s } = await scene();
    const redo = (x: string, f: (r: PointRef) => PointRef) => {
      const d = get<DimensionEntity>(h, x);
      const o = dimAssocOf(h.doc, d)!;
      h.st.session.commit({ label: 'T', ops: [{ kind: 'object', key: o.obj.handle, before: o.obj, after: { ...o.obj, raw: dimAssocRaw({ ...o.data, refs: o.data.refs.map((r) => r && f(r)) as typeof o.data.refs }) } as GenericObject }] });
    };
    const [d1, d2] = [s.at['v.linear']!, s.at['v.nested']!];
    const a = get<LineEntity>(h, s.at.a!);
    redo(d1, (r) => ({ ...r, point: r.point.x < get<DimensionEntity>(h, d1).defPoint3.x - 1 ? a.start : a.end }));
    redo(d2, (r) => ({ ...r, xref: 'AB12' }));
    const was = seat(h, d2);
    nudge(h);
    patch(h, s.at.v!, { viewHeight: 12000 });
    const b = get<LineEntity>(h, s.at.a!);
    expect(link(h, d1)!.refs.flatMap((r) => (r ? [+(r.point.x - (r.osnap && b.start.x)).toFixed(6)] : []))).toEqual([0, b.end.x - b.start.x]);
    expect(check(h.st, s, s.at, ['v.linear'])).toEqual({ points: 2, bad: [] });
    // 축척이 반이 되었으므로 뷰포트의 가운데까지 거리도 반이다
    const c = get<ViewportEntity>(h, s.at.v!).center;
    const now = seat(h, d2);
    expect([2, 3, 4, 5].map((i) => +(now[i]! - (i % 2 ? c.y : c.x)).toFixed(6))).toEqual([2, 3, 4, 5].map((i) => +((was[i]! - (i % 2 ? c.y : c.x)) / 2).toFixed(6)));
    expect(link(h, d2)!.refs.filter((r) => r).map((r) => r!.xref)).toEqual(['AB12', 'AB12']);
  });

  it('종이의 객체를 함께 재는 치수는 뷰포트 너머의 점만 따라가고 배율은 그대로다', async () => {
    const { h, s } = await scene();
    const [mark] = [{ ...get<LineEntity>(h, s.at.a!), handle: h.st.session.newHandle(), owner: get(h, s.at.v!).owner, paperSpace: true, start: { x: 10, y: 10, z: 0 }, end: { x: 20, y: 10, z: 0 } } as LineEntity];
    delete mark!.reactors;
    h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: s.key, entity: mark! }] });
    const d = get<DimensionEntity>(h, s.at['v.linear']!);
    const a = dimAssocOf(h.doc, d)!;
    const { dim, changes } = setDimAssocChanges(h.doc, { ...d, defPoint3: { x: 20, y: 10, z: 0 } }, [a.data.refs[0]!, { ...a.data.refs[1]!, ids: [mark!.handle], point: { x: 20, y: 10, z: 0 } }], { alloc: () => h.st.session.newHandle(), current: (x) => h.doc.entityIndex.get(x) });
    h.st.session.commit({ label: 'T', ops: [{ kind: 'modify', block: s.key, before: d, after: dim }, ...toOps(h.st, changes, new Set([d.handle]))] });
    patch(h, s.at.v!, { viewHeight: 12000 });
    const at = check(h.st, s, s.at, ['v.linear']);
    expect(at.points).toBe(2);
    expect(at.bad.filter((x) => x.includes('점 0'))).toEqual([]);
    const now = get<DimensionEntity>(h, d.handle);
    expect([now.defPoint3.x, now.defPoint3.y, now.overrides![144]]).toEqual([20, 10, -50]);
  });
});

describe('뷰포트 너머를 잰 치수의 사본(770차)', () => {
  const paper = (h: RealApp, key: string) => h.doc.blocks.get(key)!.entities;
  /** 사본의 이름 → 핸들(뷰포트와 치수는 원본과 같은 차례로 붙는다) */
  const copies = (s: ViewScene, from: readonly string[], to: readonly Entity[]) => ({ ...s.at, ...Object.fromEntries(Object.entries(s.at).flatMap(([k, x]) => (from.includes(x) ? [[k, to[from.indexOf(x)]!.handle]] : []))) });
  const dangling = (h: RealApp) => {
    const bad: string[] = [];
    for (const b of h.doc.blocks.values()) for (const e of b.entities) for (const r of e.reactors ?? []) if (!h.doc.objects.has(r) && !h.doc.entityIndex.has(r)) bad.push(`${e.type} ${r}`);
    for (const o of h.doc.objects.values()) if (o.type === 'DIMASSOC' && !h.doc.entityIndex.has(parseDimAssoc((o as GenericObject).raw)!.dimension)) bad.push(`DIMASSOC ${o.handle}`);
    return bad;
  };

  it('뷰포트와 함께 복사하면 사본 뷰포트에 이어지고, 치수만 복사하면 이어지지 않는다', async () => {
    const { h, s } = await scene();
    const from = paper(h, s.key).map((e) => e.handle).filter((x) => x === s.at.v || dims(s, 'v').includes(x));
    const n = paper(h, s.key).length;
    await feed(h, 'COPY', from, '0,0', '10,200', '');
    const twin = copies(s, from, paper(h, s.key).slice(n));
    const mine = KINDS.map((k) => `v.${k}`);
    expect(check(h.st, s, twin, mine)).toEqual({ points: ALL / 2, bad: [] });
    nudge(h);
    patch(h, twin.v!, { viewHeight: 3000 });
    expect(check(h.st, s, twin, mine)).toEqual({ points: ALL / 2, bad: [] });
    expect(check(h.st, s)).toEqual({ points: ALL, bad: [] });
    const m = paper(h, s.key).length;
    await feed(h, 'COPY', dims(s, 'w'), '0,0', '5,5', '');
    expect(paper(h, s.key).slice(m).map((e) => link(h, e.handle))).toEqual(KINDS.map(() => undefined));
    expect(dangling(h)).toEqual([]);
  });

  it('배치를 복사하면 새 배치의 뷰포트에 이어지고, 지우면 모형 객체에 남는 표지가 없다', async () => {
    const { h, s } = await scene();
    const name = h.doc.layouts.find((l) => tableKey(l.blockName) === s.key)!.name;
    await feed(h, 'LAYOUT', 'C', name, 'TWIN');
    const key = tableKey(h.doc.layouts.find((l) => l.name === 'TWIN')!.blockName);
    const twin = copies(s, paper(h, s.key).map((e) => e.handle), paper(h, key));
    expect(check(h.st, s, twin)).toEqual({ points: ALL, bad: [] });
    nudge(h);
    expect(check(h.st, s, twin)).toEqual({ points: ALL, bad: [] });
    expect(check(h.st, s)).toEqual({ points: ALL, bad: [] });
    const [layout, blk, rec] = [h.doc.layouts.find((l) => l.name === 'TWIN')!, h.doc.blocks.get(key)!, h.doc.blockRecords.get(key)!];
    h.st.session.commit({ label: 'LAYOUT', ops: [{ kind: 'layout', key, before: layout, after: null }, { kind: 'blockDef', key, before: blk, after: null }, { kind: 'blockRecord', key, before: rec, after: null }] });
    expect(dangling(h)).toEqual([]);
    expect(check(h.st, s)).toEqual({ points: ALL, bad: [] });
    h.st.session.undo();
    expect(check(h.st, s, twin)).toEqual({ points: ALL, bad: [] });
  });

  it('모형 객체를 블록으로 바꾸면 그 객체를 재던 점만 풀린다', async () => {
    const { h, s } = await scene();
    await inModel(h, async () => h.st.session.commit({ label: 'BLOCK', ops: (defineBlockOps(h.app, { name: 'PART', handles: [s.at.a!], base: { x: 0, y: 0, z: 0 }, mode: 'convert' }) as { ops: EditOp[] }).ops }));
    expect(check(h.st, s)).toEqual({ points: ALL - 12, bad: [] });
    expect(dangling(h)).toEqual([]);
  });
});
