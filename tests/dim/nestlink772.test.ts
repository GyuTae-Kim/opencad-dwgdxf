// @vitest-environment jsdom
/**
 * 772차: 블록 참조 안에서 새로 잡히는 점(테두리로 잡은 중심 · 접점 · 다르게 늘인 원의 사분점 · 기운 참조의 점)으로 단 치수가 그 객체에 이어지고 따라가는지,
 * 접하는 선과 원이 블록 안 · 외부 참조 안의 곡선에 접하는지, 배치에서 중심 표식과 중심선이 뷰포트 너머의 객체를 고르는지. 답은 앱의 셈을 쓰지 않고 구한다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ArcEntity, type CircleEntity, type Entity, type InsertEntity, type LineEntity, MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { registerAnnot2Misc } from '../../src/app/annot2-misc';
import { linkXrefFiles } from '../../src/app/refs';
import { createNewDocument } from '../../src/core/newdoc';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type Pt, type V, mover } from '../app/nestmodel';
import { makeApp } from '../polish/real-app';
import { Hand, gap } from './linkdrive';
import { type Target, verify } from './linkscene';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
afterEach(() => document.body.replaceChildren());

type Get = (h: string) => Entity | undefined;
type Round = { center: { x: number; y: number }; radius: number };
const BASE: Record<string, V> = { UNIT771: [-50, 30, 0], PIN771: [10, 20, 0] };
/** 참조들(바깥부터)을 거쳐 놓은 자리 */
function placed(g: Get, path: readonly string[], p: readonly [number, number]): Pt {
  const v = [...path].reverse().reduce<V>((q, h) => {
    const e = g(h) as InsertEntity;
    const n = e.extrusion ?? { x: 0, y: 0, z: 1 };
    const b = BASE[e.block.toUpperCase()]!;
    return mover({ at: [e.insert.x, e.insert.y, e.insert.z], s: [e.scale.x, e.scale.y, e.scale.z], rot: e.rotation, n: [n.x, n.y, n.z], cols: 1, rows: 1, dx: 0, dy: 0 }).p([q[0] - b[0], q[1] - b[1], q[2] - b[2]]);
  }, [p[0], p[1], 0]);
  return { x: v[0], y: v[1] };
}
const rim = (e: Round, a: number): [number, number] => [e.center.x + e.radius * Math.cos(a), e.center.y + e.radius * Math.sin(a)];
/** 기운 참조 하나를 더한 도면 */
function scene(views?: object): Hand {
  const x = new Hand(makeApp());
  registerDrawCommands(x.h.app);
  registerAnnot2Misc(x.h.app);
  x.scene(views as never);
  const { session, doc } = x.h.st;
  const tilt = { ...entityDefaults(), type: 'INSERT', handle: (x.s.at.k7 = session.newHandle()), owner: doc.blocks.get(MODEL_SPACE)!.recordHandle, block: 'UNIT771', insert: { x: 300, y: 3000, z: 40 }, scale: { x: 1, y: 1.3, z: 1 }, rotation: 0.4, extrusion: { x: 0.48, y: -0.36, z: 0.8 }, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] };
  session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: tilt as unknown as Entity }] });
  return x;
}
/** 블록 안의 원이나 호의 중심을 테두리(각 a)로 */
const centre = (x: Hand, path: string[], name: string, a: number): Target => {
  const [ids, h] = [path.map((n) => x.s.at[n]!), x.s.at[name]!];
  return { snap: 'cen', ids: [...ids, h], link: true, at: (g) => { const e = g(h) as unknown as Round; return placed(g, ids, [e.center.x, e.center.y]); }, by: (g) => placed(g, ids, rim(g(h) as unknown as Round, a)) };
};
const end = (x: Hand, path: string[], name: string): Target => {
  const [ids, h] = [path.map((n) => x.s.at[n]!), x.s.at[name]!];
  return { snap: 'end', ids: [...ids, h], link: true, at: (g) => { const { end: p } = g(h) as LineEntity; return placed(g, ids, [p.x, p.y]); } };
};
const last = <T extends Entity>(x: Hand, type: string): T | undefined => x.h.doc.blocks.get(x.h.st.space)!.entities.findLast((e) => e.type === type) as T | undefined;

describe('새로 잡히는 점으로 단 치수는', () => {
  it.each([null, 'v', 'w'])('이어지고, 참조를 옮기거나 블록 안을 고치면 따라간다(뷰포트 %s)', async (view) => {
    const x = scene(view ? undefined : {});
    if (!view) x.h.st.space = MODEL_SPACE;
    const from = x.s.spots['폴리선 꼭짓점']!;
    const spots: Record<string, Target> = {
      '블록 호의 중심': centre(x, ['i'], 'q', 1.2),
      '겹블록 원의 중심': centre(x, ['i', 'j'], 'k', 4),
      '늘인 호의 중심': centre(x, ['u'], 'q', 0.9),
      '늘인 겹블록 원의 중심': centre(x, ['u', 'j'], 'k', 2.2),
      '기운 호의 중심': centre(x, ['k7'], 'q', 1.5),
      '기운 겹블록 원의 중심': centre(x, ['k7', 'j'], 'k', 0.3),
      '기운 끝점': end(x, ['k7'], 'l'),
    };
    const bad: string[] = [];
    const made: [string, string, Target][] = [];
    for (const [name, spot] of Object.entries(spots)) {
      const [d, ...more] = await x.run('DIMALIGNED', { spot: from, view }, { spot, view }, '20,20');
      if (!d || more.length) bad.push(`${name}: 치수 ${more.length + (d ? 1 : 0)}개`);
      else made.push([name, d.handle, spot]);
    }
    const look = (when: string): void => {
      for (const [name, h, spot] of made) bad.push(...verify(x.h.doc, x.s, x.h.doc.entityIndex.get(h) as never, { view, spots: [from, spot], value: gap }, `${when} ${name}`, 1e-5));
    };
    look('그린 뒤');
    x.replace(...['i', 'u', 'k7'].map((n) => { const e = x.get(n) as InsertEntity; return { ...e, insert: { ...e.insert, x: e.insert.x + 70, y: e.insert.y - 40 }, rotation: e.rotation + 0.3 }; }));
    look('참조를 옮긴 뒤');
    const [q, k] = [x.get('q') as ArcEntity, x.get('k') as CircleEntity];
    x.replace({ ...q, center: { ...q.center, x: q.center.x - 35, y: q.center.y + 15 } }, { ...k, center: { ...k.center, y: k.center.y + 22 } });
    look('블록 안을 고친 뒤');
    x.h.st.session.undo();
    x.h.st.session.undo();
    look('되돌린 뒤');
    expect(bad).toEqual([]);
  });

  // 773차: 전에는 객체가 400개를 넘는 블록 안의 끝점 · 중간점 · 중심 · 교차점이 잡히지 않아 이을 수도 없었다
  it.each([null, 'w'])('객체가 많은 블록의 점에도 이어지고, 참조를 옮기거나 블록 안을 고치거나 취소해도 따라간다(뷰포트 %s)', async (view) => {
    const x = scene(view ? undefined : {});
    if (!view) x.h.st.space = MODEL_SPACE;
    const { session, doc } = x.h.st;
    session.commit({
      label: 'TEST',
      ops: ['UNIT771', 'PIN771'].flatMap((block) => Array.from({ length: 410 }, (_, i) => ({ kind: 'add' as const, block, entity: { ...entityDefaults(), type: 'LINE', handle: session.newHandle(), owner: doc.blocks.get(block)!.recordHandle, start: { x: -400 + (i % 40), y: -300 + i / 40, z: 0 }, end: { x: -399.5 + (i % 40), y: -300 + i / 40, z: 0 } } as unknown as Entity }))),
    });
    const from = x.s.spots['폴리선 꼭짓점']!;
    const names = ['블록 끝점', '블록 중간점', '블록 중심', '블록 교차점', '겹블록 끝점', '겹블록 중심', '늘인 겹블록 끝점', '다중 삽입 첫 칸'];
    const bad: string[] = [];
    const made: [string, string][] = [];
    for (const name of names) {
      const [d, ...more] = await x.run('DIMALIGNED', { spot: from, view }, { spot: x.s.spots[name]!, view }, '20,20');
      if (!d || more.length) bad.push(`${name}: 치수 ${more.length + (d ? 1 : 0)}개`);
      else made.push([name, d.handle]);
    }
    const look = (when: string): void => {
      for (const [name, h] of made) bad.push(...verify(doc, x.s, doc.entityIndex.get(h) as never, { view, spots: [from, x.s.spots[name]!], value: gap }, `${when} ${name}`, 1e-5));
    };
    look('그린 뒤');
    x.replace(...['i', 'u', 'g'].map((n) => { const e = x.get(n) as InsertEntity; return { ...e, insert: { ...e.insert, x: e.insert.x - 60, y: e.insert.y + 35 }, rotation: e.rotation + (n === 'g' ? 0 : 0.2) }; }));
    look('참조를 옮긴 뒤');
    const [l, n] = [x.get('l') as LineEntity, x.get('n') as LineEntity];
    x.replace({ ...l, end: { ...l.end, y: l.end.y + 45 } }, { ...n, end: { ...n.end, x: n.end.x - 25 } });
    look('블록 안을 고친 뒤');
    x.h.st.session.undo();
    look('취소한 뒤');
    expect([made.length, bad]).toEqual([names.length, []]);
  });

  it('다르게 늘인 원의 사분점은 그 원 위의 점으로, 다중 삽입의 다른 칸은 잇지 않는다', async () => {
    const x = scene({});
    x.h.st.space = MODEL_SPACE;
    const [u, j, k] = ['u', 'j', 'k'].map((n) => x.s.at[n]!) as [string, string, string];
    const g: Get = (h) => x.h.doc.entityIndex.get(h);
    // 보이는 타원에서 가운데로부터 가장 먼 자리
    const c = placed(g, [u, j], [110, 220]);
    let [far, d0] = [c, 0];
    for (let i = 0; i < 7200; i++) {
      const p = placed(g, [u, j], rim(g(k) as unknown as Round, (i / 7200) * 2 * Math.PI));
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d > d0) [far, d0] = [p, d];
    }
    const from = x.s.spots['폴리선 꼭짓점']!;
    const [d] = await x.run('DIMALIGNED', { spot: from, view: null }, { spot: { snap: 'qua', ids: [u, j, k], link: true, at: () => far }, view: null }, '20,20');
    expect(verify(x.h.doc, x.s, d!, { view: null, spots: [from, { snap: 'nea', ids: [u, j, k], link: true, at: () => far }] }, '사분점', 0.05)).toEqual([]);
    const other: Target = { ...centre(x, ['g'], 'q', 1.2), link: false };
    const shifted = (f: (g: Get) => Pt) => (get: Get) => { const p = f(get); return { x: p.x + 800, y: p.y }; };
    const cell = { ...other, at: shifted(other.at as never), by: shifted(other.by!) };
    const [e] = await x.run('DIMALIGNED', { spot: from, view: null }, { spot: cell, view: null }, '20,20');
    expect(verify(x.h.doc, x.s, e!, { view: null, spots: [from, null] }, '둘째 칸')).toEqual([]);
    expect(Math.hypot(e!.defPoint3.x - cell.at(g).x, e!.defPoint3.y - cell.at(g).y)).toBeLessThan(1e-6);
  });
});

/** 접점 스냅으로 누르는 자리 */
const touch = (x: Hand, path: string[], name: string, a: number): Target => ({ ...centre(x, path, name, a), snap: 'tan' });

describe('블록 안의 곡선에', () => {
  /** 원 (c, r)에 접하는지: 중심에서 선까지의 거리 */
  const off = (c: Pt, r: number, l: LineEntity): number => Math.abs(Math.abs((l.end.x - l.start.x) * (c.y - l.start.y) - (l.end.y - l.start.y) * (c.x - l.start.x)) / Math.hypot(l.end.x - l.start.x, l.end.y - l.start.y) - r);

  it('접하는 선(한쪽 · 양쪽)과 접하는 원(접선 접선 반지름 · 세 접선 · 좌표로 준 점)을 그린다', async () => {
    const x = scene({});
    x.h.st.space = MODEL_SPACE;
    const g: Get = (h) => x.h.doc.entityIndex.get(h);
    const [k, n] = [g(x.s.at.k!) as unknown as Round, touch(x, ['i', 'j'], 'k', 0.4)];
    const c = n.at(g) as Pt;
    const big = g(x.s.at.c!) as unknown as Round;
    const R = k.radius * 1.5;
    await x.run('LINE', { spot: n, view: null }, '9000,-3000', '');
    const one = last<LineEntity>(x, 'LINE')!;
    expect([one.end.x, one.end.y, off(c, R, one) < 1e-6]).toEqual([9000, -3000, true]);
    await x.run('LINE', { spot: n, view: null }, { spot: { ...x.s.spots['원 위']!, snap: 'tan' }, view: null }, '');
    const two = last<LineEntity>(x, 'LINE')!;
    expect([two.handle !== one.handle, off(c, R, two) < 1e-6, off(big.center, big.radius, two) < 1e-6]).toEqual([true, true, true]);
    // 두 원과의 거리가 반지름만큼 떨어진 원
    const kiss = (o: CircleEntity, at: Pt, r: number): boolean => { const d = Math.hypot(o.center.x - at.x, o.center.y - at.y); return Math.min(Math.abs(d - o.radius - r), Math.abs(d - Math.abs(o.radius - r))) < 1e-6; };
    await x.run('CIRCLE', 'T', { spot: n, view: null }, { spot: { ...x.s.spots['원 위']!, snap: 'tan' }, view: null }, '2000');
    const t = last<CircleEntity>(x, 'CIRCLE')!;
    expect([t.radius, kiss(t, c, R), kiss(t, big.center, big.radius)]).toEqual([2000, true, true]);
    // 세 접선: 겹블록의 원, 맨 위의 원, 블록 안의 선
    const l = x.s.spots['블록 근처점']!;
    await x.run('CIRCLE', '3P', { spot: n, view: null }, { spot: { ...x.s.spots['원 위']!, snap: 'tan' }, view: null }, { spot: { ...l, snap: 'tan' }, view: null });
    const u = last<CircleEntity>(x, 'CIRCLE')!;
    const [p0, p1] = [x.s.spots['블록 시작점']!.at(g)!, x.s.spots['블록 끝점']!.at(g)!];
    expect([u.handle !== t.handle, kiss(u, c, R), kiss(u, big.center, big.radius), off(u.center, u.radius, { start: p0, end: p1 } as LineEntity) < 1e-6]).toEqual([true, true, true, true]);
    // 좌표로 준 점: 그 자리에 걸친 블록 안의 곡선
    const on = placed(g, [x.s.at.i!, x.s.at.j!], rim(k, 3.6));
    await x.run('CIRCLE', 'T', `${on.x},${on.y}`, { spot: { ...x.s.spots['원 위']!, snap: 'tan' }, view: null }, '2500');
    const m = last<CircleEntity>(x, 'CIRCLE')!;
    expect([m.radius, kiss(m, c, R), kiss(m, big.center, big.radius)]).toEqual([2500, true, true]);
  });

  it('이은 외부 참조 안의 원에도 접하고 중심이 잡히지만 잇지는 않는다', async () => {
    const text = new TextEngine(null);
    const ref = createNewDocument('metric');
    const inner = { ...entityDefaults(), type: 'CIRCLE', handle: 'C772', center: { x: 50, y: 20, z: 0 }, radius: 10 } as unknown as Entity;
    ref.blocks.get(MODEL_SPACE)!.entities.push(inner);
    ref.entityIndex.set('C772', inner);
    const x = scene({});
    const { h } = x;
    const { app, st, doc } = h;
    st.space = MODEL_SPACE;
    doc.blocks.set('R772', { name: 'R772', handle: 'R1', recordHandle: 'R2', basePoint: { x: 0, y: 0, z: 0 }, flags: 4, xrefPath: 'r772.dwg', entities: [] } as never);
    const ins = { ...(x.get('i') as InsertEntity), handle: st.session.newHandle(), block: 'R772', insert: { x: 8000, y: 8000, z: 0 }, scale: { x: 20, y: 20, z: 20 }, rotation: 0.5 };
    st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: ins }] });
    const msg = (d: typeof doc) => { const s = buildSpace(d, MODEL_SPACE, { text }); return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 }; };
    Object.assign(app.engine, { open: async () => ({ docId: 60, doc: ref, model: msg(ref) }), build: async () => msg(ref), images() {} });
    const renderer = { upload: () => ({}), dispose() {}, setImage() {}, hideEntities() {}, gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 } } as never;
    (app.view as unknown as { renderer: unknown }).renderer = renderer;
    app.edits.syncLayers(st);
    st.addScene(renderer, msg(doc) as never, MODEL_SPACE);
    await linkXrefFiles(app, [{ name: 'r772.dwg', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
    // 앱이 짓는 진짜 고르기로
    const { picker } = Object.getPrototypeOf(app) as { picker: () => unknown };
    Object.assign(app, { pickerFor: (Object.getPrototypeOf(app) as { pickerFor: unknown }).pickerFor, picker });
    app.resetPicker(st, MODEL_SPACE);
    const [C, S] = [Math.cos(0.5) * 20, Math.sin(0.5) * 20];
    const put = (u: number, v: number): Pt => ({ x: 8000 + C * u - S * v, y: 8000 + S * u + C * v });
    const c = put(50, 20);
    const spot = (snap: string): Target => ({ snap, ids: [ins.handle], link: false, at: () => c, by: () => put(50 + 10 * Math.cos(2), 20 + 10 * Math.sin(2)) });
    const from = x.s.spots['폴리선 꼭짓점']!;
    const [d] = await x.run('DIMALIGNED', { spot: from, view: null }, { spot: spot('cen'), view: null }, '20,20');
    expect([d!.defPoint3.x - c.x, d!.defPoint3.y - c.y].map((v) => Math.abs(v) < 1e-6)).toEqual([true, true]);
    expect(verify(doc, x.s, d!, { view: null, spots: [from, null] }, '외부 참조')).toEqual([]);
    await x.run('LINE', { spot: spot('tan'), view: null }, '2000,15000', '');
    expect(off(c, 200, last<LineEntity>(x, 'LINE')!)).toBeLessThan(1e-6);
  });
});

describe('배치에서 뷰포트 너머의 객체에', () => {
  it.each(['v', 'w'])('중심 표식과 중심선이 종이의 자리와 크기로 놓인다(뷰포트 %s)', async (view) => {
    const x = scene();
    const g: Get = (h) => x.h.doc.entityIndex.get(h);
    /** 새로 생긴 블록 참조의 선들 */
    const lines = (): LineEntity[] => { const e = last<InsertEntity>(x, 'INSERT'); return e ? (x.h.doc.blocks.get(e.block.toUpperCase())!.entities as LineEntity[]) : []; };
    const round = g(x.s.at.c!) as unknown as Round;
    const [cx, cy] = [round.center.x, round.center.y];
    const at = { x: cx + round.radius * Math.cos(0.7), y: cy + round.radius * Math.sin(0.7) };
    const c = x.paper(view, { x: cx, y: cy });
    await x.run('CENTERMARK', { click: at, view }, '');
    const mark = lines();
    const box = (l: LineEntity[]) => { const v = l.flatMap((e) => [e.start, e.end]); return [Math.min(...v.map((p) => p.x)), Math.min(...v.map((p) => p.y)), Math.max(...v.map((p) => p.x)), Math.max(...v.map((p) => p.y))] as const; };
    const [x0, y0, x1, y1] = box(mark);
    expect([mark.length > 1, Math.abs((x0 + x1) / 2 - c.x) < 1e-9, Math.abs((y0 + y1) / 2 - c.y) < 1e-9]).toEqual([true, true, true]);
    // 종이의 반지름보다 조금만 크다(모형의 크기로 놓이면 수백 배)
    const v = x.view(view);
    const r = (round.radius * v.height) / v.viewHeight;
    expect(x1 - c.x > r && x1 - c.x < r + 10).toBe(true);
    // 종이에 놓인 표식이 뷰포트 너머보다 먼저 골리므로 되돌리고 다음 것을 그린다
    x.h.st.session.undo();
    // 나란하지 않은 두 선: 가운데 선은 두 선이 만나는 자리를 지난다
    await x.run('CENTERLINE', { click: { x: 2600, y: 0 }, view }, { click: { x: 1200, y: 1100 }, view });
    const [mid] = lines();
    const p = x.paper(view, { x: 100, y: 0 });
    const dir = { x: mid!.end.x - mid!.start.x, y: mid!.end.y - mid!.start.y };
    expect([lines().length, Math.abs(dir.x * (p.y - mid!.start.y) - dir.y * (p.x - mid!.start.x)) / Math.hypot(dir.x, dir.y) < 1e-9]).toEqual([1, true]);
    x.h.st.session.undo();
    // DIMCEN의 표식
    const before = x.h.doc.blocks.get(x.key)!.entities.length;
    await x.run('DIMCENTER', { click: at, view });
    const made = x.h.doc.blocks.get(x.key)!.entities.slice(before) as LineEntity[];
    expect([made.length > 0, made.every((l) => l.type === 'LINE' && Math.hypot((l.start.x + l.end.x) / 2 - c.x, (l.start.y + l.end.y) / 2 - c.y) < r + 10)]).toEqual([true, true]);
  });
});
