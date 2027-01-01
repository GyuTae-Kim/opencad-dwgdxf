/** 826차: 같은 밝기의 선(ROOMLIGHT) — 등 하나의 동그라미, 벽과 기둥에서 끊김, 도면에 넣고 맞추고 걷기. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { lateLights, lightsOf } from '../src/app/light';
import { lwPoints } from '../src/core/lwpoly';
import { type Entity, type LwPolylineEntity, MODEL_SPACE, type MTextEntity } from '../src/core/model';
import type { Lit, Shape } from '../src/edit/light/calc';
import { isoOf } from '../src/edit/light/iso';
import { cfgOf, isIsoMark, lampOf } from '../src/edit/light/mark';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

type P = [number, number];
const box = (x0: number, y0: number, x1: number, y1: number) => ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as P[]).map(([x, y]) => ({ x, y }));
const soft = (x: number, y: number, h: number): Lit => ({ at: { x, y }, turn: 0, flip: false, h, spread: { k: 'soft', out: Math.PI * 1000 }, keep: 1 });
/** 1,000 cd인 확산 등에서 밝기가 v인 반지름: I h² ÷ (d² + h²)² */
const radius = (v: number, h: number): number => Math.sqrt(Math.sqrt((1000 * h * h) / v) * 1000 - h * h);

describe('같은 밝기의 선', () => {
  it('등 하나면 등을 가운데로 한 동그라미이고, 벽에서 끊기고, 가장 밝은 값보다 큰 밝기에는 선이 없다', () => {
    const room: Shape = { ring: box(0, 0, 10000, 8000), inner: [] };
    const [r100, r20] = [radius(100, 2000), radius(20, 2000)];
    const got = isoOf(room, 0, [soft(3000, 4000, 2000)], [20, 100, 250.5]);
    const off = (l: (typeof got)[number], r: number): number => l.pts.reduce((m, p) => Math.max(m, Math.abs(Math.hypot(p.x - 3000, p.y - 4000) - r)), 0);
    // 바로 아래가 250 lx. 20 lx의 반지름 3.2 m는 왼쪽 벽을 넘는다
    expect([got.map((l) => [l.v, l.closed]), off(got[1]!, r100) < 4, off(got[0]!, r20) < 4, [got[0]!.pts[0]!, got[0]!.pts.at(-1)!].map((p) => Math.round(p.x))]).toEqual([[[20, false], [100, true]], true, true, [0, 0]]);
  });
  it('기둥의 뒤에는 닿지 않아 그늘의 가장자리를 따라가고, 기둥 속과 방 밖에는 선이 없다', () => {
    const room: Shape = { ring: box(0, 0, 10000, 8000), inner: [box(4000, 3800, 4400, 4200)] };
    const got = isoOf(room, 0, [soft(3000, 4000, 2000)], [60]);
    const all = got.flatMap((l) => l.pts);
    const shade = all.filter((p) => p.x > 4450 && Math.abs(p.y - 4000) < ((p.x - 3000) * 200) / 1000 - 8);
    expect([all.length > 10, shade.length, all.filter((p) => p.x > 4001 && p.x < 4399 && p.y > 3801 && p.y < 4199).length]).toEqual([true, 0, 0]);
  });
});

describe('도면에', () => {
  beforeEach(() => void globalThis.localStorage?.clear?.());
  it('넣은 선과 글을 제 도면층에 두고, 등을 옮기면 옛것이라고 말하고 맞추면 바꾸고, 지우고 되돌린다', async () => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 6);
    d.at = { x: 0, y: 0, s: 0.001, turn: 0 };
    d.layer('벽체').rect([-200, -200, 10200, 8200]);
    d.rect([0, 0, 10000, 8000]);
    const lamp = d.block('LED등', () => void d.rect([-300, -300, 300, 300]));
    d.layer('전등');
    const own = lamp({ insert: { x: 5, y: 4, z: 0 } });
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    const set = await lightsOf(app, st);
    set.set({ plane: 0, hang: 2, keep: 1, iso: [50, 100], lamps: { 'b:LED등': lampOf({ flux: Math.PI * 1000, base: 'out' }) } });
    const mine = (): Entity[] => d.doc.blocks.get(MODEL_SPACE)!.entities.filter(isIsoMark);
    expect([set.drawIso(ctx()), set.hasIso, set.isoLate()]).toEqual([2, true, false]);
    await set.load();
    const ring = mine().find((e): e is LwPolylineEntity => e.type === 'LWPOLYLINE')!;
    expect([lwPoints(ring).every((p) => Math.abs(Math.hypot(p.x - 5, p.y - 4) * 1000 - radius(50, 2000)) < 4), d.doc.layers.get(ring.layer)?.name ?? ring.layer, mine().filter((e): e is MTextEntity => e.type === 'MTEXT').map((e) => `${e.text} ${e.style}`).sort()]).toEqual([true, '조명-같은 밝기', ['100 lx Standard', '50 lx Standard']]);
    // 2.5 lx는 반지름 6 m라 네 구석(6.4 m)에 짧은 선만 남는다: 그 글도 방 안에 놓인다
    set.set({ iso: [2.5] });
    set.drawIso(ctx());
    const texts = mine().filter((e): e is MTextEntity => e.type === 'MTEXT');
    expect([texts.length, texts.every((e) => e.insert.x > 0.2 && e.insert.x < 9.8 && e.insert.y > 0.1 && e.insert.y < 7.9)]).toEqual([4, true]);
    st.session.undo();
    set.set({ iso: [50, 100] });
    await set.load();
    // 넣은 선은 방이나 기둥으로 읽지 않는다
    expect([set.rooms.length, set.read.lone.length, set.read.loose.length, set.isoLate(), await lateLights(app, st)]).toEqual([1, 0, 0, false, []]);
    const e = d.doc.entityIndex.get(own)!;
    st.session.commit({ label: 'MOVE', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, insert: { x: 4, y: 4, z: 0 } } as never }] });
    await set.load();
    expect([set.isoLate(), (await lateLights(app, st)).map((x) => x.text)]).toEqual([true, ['지금과 다른 같은 밝기의 선']]);
    expect([await set.refit(ctx()), set.isoLate(), mine().length]).toEqual([1, false, 4]);
    // 값이 비어 셈할 수 없으면 옛것인지 말하지 않고 그대로 둔다
    set.set({ hang: null });
    expect([set.isoHeld, set.isoLate()]).toEqual([1, false]);
    set.set({ hang: 2 });
    set.drawIso(ctx(), true);
    expect([mine().length, cfgOf({ iso: [100, -1, 'x', 50] }).iso]).toEqual([0, [100, 50]]);
    st.session.undo();
    expect(mine().length).toBe(4);
  });
});
