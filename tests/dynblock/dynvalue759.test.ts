/**
 * 동적 블록의 값을 손으로 셈한 값과 견줌(759차): 답을 아는 작은 블록에서 매개변수 하나를 바꾼 뒤의 좌표.
 * 거리 배율·각도 간격띄우기, 값 세트(목록·증분·최소·최대, 각도는 한 바퀴 차이), 틀에 반만 걸친 객체, 한 매개변수의 두 동작,
 * 이미 늘린 참조를 다시 바꿀 때, 뒤집은 뒤, 축척·회전·거울로 넣은 참조, 같은 태그의 속성, 참조마다 다른 값, 저장하고 다시 열기.
 */
import { describe, expect, it } from 'vitest';
import type { ArcEntity, AttribEntity, CircleEntity, Entity, InsertEntity, LineEntity, LwPolylineEntity, Vec3 } from '../../src/core/model';
import { lwVertices } from '../../src/core/lwpoly';
import { stretch as stretchCmd } from '../../src/edit/geom/stretch';
import { applyOps } from '../../src/edit/session';
import { DynEval, snapAngle } from '../../src/edit/dynblock/evaluate';
import { type DynRef, defaultValues, workItems } from '../../src/edit/dynblock/reference';
import type { BaseAction, DynAction, DynDefinition, DynParam, FlipParam, LinearParam, MoveAction, OtherAction, PolarParam, RotationParam, ValueSet, XYParam } from '../../src/edit/dynblock/types';
import { dynProperties, dynSetOps } from '../../src/edit/dynblock';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { P, arc, circle, line, lw, newDoc } from '../edit/make';
import { dynFixture, loadDyn } from './fixture';

const FREE: ValueSet = { type: 0, min: 0, max: 0, increment: 0, list: [] };
const deg = (a: number) => (a * Math.PI) / 180;
const pb = (id: number) => ({ id, handle: `A${id}`, type: '', name: `p${id}`, label: `p${id}`, description: '', show: true, chain: false, grips: [] });
const ab = (id: number, entities: string[], nodes: number[] = []) => ({ id, handle: `B${id}`, type: '', name: `a${id}`, nodes, entities });

const linear = (base: Vec3, end: Vec3, o: Partial<LinearParam> = {}): LinearParam => ({ ...pb(1), kind: 'linear', base, end, baseLocation: 0, values: FREE, ...o });
const polar = (base: Vec3, end: Vec3, o: Partial<PolarParam> = {}): PolarParam => ({ ...pb(1), kind: 'polar', base, end, baseLocation: 0, angleLabel: '', angleDescription: '', values: FREE, angleValues: FREE, ...o });
const rotation = (base: Vec3, end: Vec3, values = FREE): RotationParam => ({ ...pb(1), kind: 'rotation', base, end, baseAngle: end, baseLocation: 0, values });
const xy = (base: Vec3, end: Vec3): XYParam => ({ ...pb(1), kind: 'xy', base, end, labelX: 'X', labelY: 'Y', descriptionX: '', descriptionY: '', valuesX: FREE, valuesY: FREE });
const flip = (base: Vec3, end: Vec3): FlipParam => ({ ...pb(9), kind: 'flip', base, end, baseState: '', flippedState: '' });
const flipAct = (entities: string[], nodes: number[] = []): DynAction => ({ ...ab(90, entities, nodes), kind: 'flip', conns: [{ node: 9, prop: 'Flip' }] });
const move = (id: number, entities: string[], o: Partial<MoveAction> = {}): MoveAction => ({ ...ab(id, entities), kind: 'move', x: { node: 1, prop: 'EndXDelta' }, y: { node: 1, prop: 'EndYDelta' }, multiplier: 1, angle: 0, xyType: 0, frame: [], bindings: [], nodePoints: [], ...o });
const stretch = (id: number, entities: string[], x0: number, y0: number, x1: number, y1: number, o: Partial<MoveAction> = {}): MoveAction => ({ ...move(id, entities), kind: 'stretch', frame: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], ...o });
const none = { node: 0, prop: '' };
const based = (kind: 'scale' | 'rotate', entities: string[], base: Vec3, o: Partial<BaseAction> = {}): BaseAction => ({ ...ab(20, entities), kind, baseX: none, baseY: none, offset: P(0, 0), dependent: false, basePoint: base, ...(kind === 'scale' ? { scale: { node: 1, prop: 'Scale' } } : { angleConn: { node: 1, prop: 'AngleDelta' } }), ...o });

/** 정의 하나와 그 정의를 직접 가리키는 참조의 평가 */
function evalOf(params: DynParam[], actions: DynAction[], ents: Entity[]): DynEval {
  const doc = newDoc();
  const block = { name: 'T', handle: 'F1', recordHandle: 'F0', basePoint: P(0, 0), flags: 0, entities: ents };
  doc.blocks.set('T', block);
  const def: DynDefinition = { key: 'T', blockName: 'T', name: 'T', recordHandle: 'F0', graphHandle: 'F2', params, actions, grips: [], order: new Map([...params, ...actions].map((n, i) => [n.id, i])), nodeTypes: new Map(), indexOf: new Map(ents.map((e, i) => [e.handle, i])), handleAt: new Map(ents.map((e, i) => [i, e.handle])), undecoded: [], constrained: false };
  workItems(def, block, true);
  const ref: DynRef = { def, defBlock: block, block, blockKey: 'T', direct: true, values: defaultValues(def), cache: null };
  return new DynEval(doc, ref);
}
const now = <T extends Entity>(ev: DynEval, e: Entity): T => ev.item(e.handle)!.entity as T;
const ends = (e: LineEntity) => [e.start.x, e.start.y, e.end.x, e.end.y].map((v) => +v.toFixed(9) + 0);
const xyOf = (e: Entity) => lwVertices(e as LwPolylineEntity).map((v) => [+v.x.toFixed(9) + 0, +v.y.toFixed(9) + 0]);

describe('이동·신축: 거리 배율·각도 간격띄우기·틀', () => {
  it('거리 10 → 16: 배율 0.5의 이동은 3, 간격띄우기 90°는 위로 6, 180°는 반대로 6 — 한 매개변수가 셋을 함께 움직인다', () => {
    const [a, b, c] = [circle(10, 0, 1), circle(5, 0, 1), circle(0, 0, 1)];
    const p = linear(P(0, 0), P(10, 0));
    const ev = evalOf([p], [move(10, [a.handle], { multiplier: 0.5 }), move(11, [b.handle], { angle: deg(90) }), move(12, [c.handle], { angle: Math.PI })], [a, b, c]);
    expect(ev.setLinear(p, 16)).toBe(true);
    expect(now<CircleEntity>(ev, a).center).toMatchObject({ x: 13, y: 0 });
    expect(now<CircleEntity>(ev, b).center.y).toBeCloseTo(6, 9);
    expect(now<CircleEntity>(ev, c).center.x).toBeCloseTo(-6, 9);
  });

  it('중간점 기준 10 → 16: 양 끝이 3씩, 기울어진 매개변수는 그 방향으로', () => {
    const [a, b] = [circle(0, 0, 1), circle(6, 8, 1)];
    const p = linear(P(0, 0), P(6, 8), { baseLocation: 1 });
    const ev = evalOf([p], [move(10, [a.handle], { x: { node: 1, prop: 'BaseXDelta' }, y: { node: 1, prop: 'BaseYDelta' } }), move(11, [b.handle])], [a, b]);
    ev.setLinear(p, 16);
    // 방향 (0.6, 0.8)
    expect(now<CircleEntity>(ev, a).center.x).toBeCloseTo(-1.8, 9);
    expect(now<CircleEntity>(ev, a).center.y).toBeCloseTo(-2.4, 9);
    expect(now<CircleEntity>(ev, b).center.x).toBeCloseTo(7.8, 9);
    expect(now<CircleEntity>(ev, b).center.y).toBeCloseTo(10.4, 9);
  });

  it('틀에 반만 걸친 선·폴리선은 안의 점만, 원은 중심이 들 때만, 다 든 호는 통째로 — 다시 바꿔도 처음 틀의 점이 움직인다', () => {
    const box = lw([[0, 0], [10, 0], [10, 5], [0, 5]], true);
    const ln = line(0, 2, 10, 2);
    const [inn, out] = [circle(9, 3, 3), circle(2, 3, 3)];
    const ar = arc(9.5, 2, 0.5, 0, 180);
    const p = linear(P(0, 0), P(10, 0));
    const ev = evalOf([p], [stretch(10, [box, ln, inn, out, ar].map((e) => e.handle), 8, -1, 12, 6)], [box, ln, inn, out, ar]);
    for (const w of [16, 12, 25]) {
      ev.setLinear(p, w);
      expect(xyOf(now(ev, box)), `${w}`).toEqual([[0, 0], [w, 0], [w, 5], [0, 5]]);
      expect(ends(now(ev, ln)), `${w}`).toEqual([0, 2, w, 2]);
      expect(now<CircleEntity>(ev, inn).center.x, `${w}`).toBeCloseTo(w - 1, 9);
      expect(now<CircleEntity>(ev, out).center.x, `${w}`).toBe(2);
      expect(now<ArcEntity>(ev, ar).center.x, `${w}`).toBeCloseTo(w - 0.5, 9);
    }
  });

  it('틀에 한 끝만 든 호는 STRETCH처럼 그 끝만 옮기고 현의 높이를 지킨다, 볼록도 폴리선은 볼록도 그대로(761차)', () => {
    // 반원 (10, 0) → (0, 0), 높이 5
    const ar = arc(5, 0, 5, 0, 180);
    const pl = lw([[0, 0, 1], [10, 0]]);
    const p = linear(P(0, 0), P(10, 0));
    const ev = evalOf([p], [stretch(10, [ar.handle, pl.handle], 8, -1, 12, 6)], [ar, pl]);
    for (const w of [16, 6, 10]) {
      ev.setLinear(p, w);
      const a = now<ArcEntity>(ev, ar);
      // 현 w, 높이 5: r = (w²/4 + 25) / 10, 중심 (w/2, 5 − r)
      const r = (w * w / 4 + 25) / 10;
      expect(a.type, `${w}`).toBe('ARC');
      expect(a.radius, `${w}`).toBeCloseTo(r, 9);
      expect(a.center.x, `${w}`).toBeCloseTo(w / 2, 9);
      expect(a.center.y, `${w}`).toBeCloseTo(5 - r, 9);
      const at = (t: number) => [a.center.x + r * Math.cos(t), a.center.y + r * Math.sin(t)];
      expect(Math.hypot(at(a.startAngle)[0]! - w, at(a.startAngle)[1]!), `${w}`).toBeLessThan(1e-9);
      expect(Math.hypot(at(a.endAngle)[0]!, at(a.endAngle)[1]!), `${w}`).toBeLessThan(1e-9);
      if (w === 16) {
        const cmd = stretchCmd([ar], [{ x: 8, y: -1 }, { x: 12, y: 6 }], { x: 6, y: 0 }, newDoc()).replace![0] as ArcEntity;
        expect([cmd.radius, cmd.center.x, cmd.center.y, cmd.startAngle, cmd.endAngle]).toEqual([a.radius, a.center.x, a.center.y, a.startAngle, a.endAngle]);
      }
      expect(xyOf(now(ev, pl)), `${w}`).toEqual([[0, 0], [w, 0]]);
      expect(lwVertices(now<LwPolylineEntity>(ev, pl))[0]!.bulge, `${w}`).toBe(1);
    }
  });

  it('XY: X만·Y만 받는 신축, 부호는 지금 쪽', () => {
    const box = lw([[0, 0], [-4, 0], [-4, 3], [0, 3]], true);
    const p = xy(P(0, 0), P(-4, 3));
    const ev = evalOf([p], [stretch(10, [box.handle], -5, -1, -3, 4, { xyType: 1 }), stretch(11, [box.handle], -5, 2, 1, 4, { xyType: 2 })], [box]);
    ev.setXY(p, 6, 5);
    expect(xyOf(now(ev, box))).toEqual([[0, 0], [-6, 0], [-6, 5], [0, 5]]);
  });
});

describe('뒤집은 뒤의 값', () => {
  const make = (withAction: boolean, withParam: boolean) => {
    const a = line(10, 0, 10, 4);
    const p = linear(P(0, 0), P(10, 0));
    const f = flip(P(0, 0), P(1, 0));
    const ev = evalOf([p, f], [move(10, [a.handle], { angle: deg(90) }), flipAct([a.handle], [...(withParam ? [1] : []), ...(withAction ? [10] : [])])], [a]);
    return { ev, p, f, a };
  };

  it('각도 간격띄우기 90°의 이동: 늘린 뒤 뒤집은 것과 뒤집은 뒤 늘린 것이 같다(동작을 뒤집기에 함께 골랐을 때)', () => {
    for (const withParam of [true, false]) {
      const one = make(true, withParam);
      one.ev.setLinear(one.p, 13);
      one.ev.setFlip(one.f, true);
      const two = make(true, withParam);
      two.ev.setFlip(two.f, true);
      two.ev.setLinear(two.p, 13);
      // 위로 3 오른 선을 X축에 뒤집음
      for (const { ev, a } of [one, two]) expect(ends(now(ev, a)), `${withParam}`).toEqual([10, -3, 10, -7]);
      // 다시 뒤집으면 처음 방향
      two.ev.setFlip(two.f, false);
      two.ev.setLinear(two.p, 15);
      expect(ends(now(two.ev, two.a))).toEqual([10, 5, 10, 9]);
    }
  });

  it('반대쪽으로 늘리는 180° 간격띄우기도(매개변수는 그대로, 세로 축에 뒤집기)', () => {
    const a = line(0, 0, 0, 4);
    const p = linear(P(0, 0), P(10, 0));
    const f = flip(P(5, 0), P(5, 1));
    const ev = evalOf([p, f], [move(10, [a.handle], { angle: Math.PI }), flipAct([a.handle], [10])], [a]);
    ev.setFlip(f, true);
    expect(ends(now(ev, a))).toEqual([10, 0, 10, 4]);
    ev.setLinear(p, 13);
    // 뒤집기 전에는 왼쪽으로 3 가던 선이 이제 오른쪽으로 3
    expect(ends(now(ev, a))).toEqual([13, 0, 13, 4]);
  });
});

describe('극좌표·회전·축척·배열', () => {
  const T = (): { l: LineEntity; m: LineEntity } => ({ l: line(0, 0, 10, 0) as LineEntity, m: line(9, 0, 9, 2) as LineEntity });
  const ps = (h: string[]): OtherAction => ({ ...ab(10, h), kind: 'polar_stretch', conns: [{ node: 1, prop: 'EndXDelta' }], frame: [{ x: 8, y: -1 }, { x: 12, y: -1 }, { x: 12, y: 3 }, { x: 8, y: 3 }] });

  it('극 신축 10∠0° → 15∠90°: 반만 걸친 선은 늘고 돌고, 다 든 선은 옮겨 돈다. 다시 바꿔도, 뒤집은 뒤에도 같은 점', () => {
    const { l, m } = T();
    const p = polar(P(0, 0), P(10, 0));
    const f = flip(P(0, 0), P(1, 0));
    const ev = evalOf([p, f], [ps([l.handle, m.handle]), flipAct([l.handle, m.handle], [1])], [l, m]);
    ev.setPolar(p, 15, deg(90));
    expect(ends(now(ev, l))).toEqual([0, 0, 0, 15]);
    // (9, 0)-(9, 2) → 5만큼 옮겨 (14, 0)-(14, 2) → 90° 돌려
    expect(ends(now(ev, m))).toEqual([0, 14, -2, 14]);
    ev.setPolar(p, 12, deg(180));
    expect(ends(now(ev, l))).toEqual([0, 0, -12, 0]);
    expect(ends(now(ev, m))).toEqual([-11, 0, -11, -2]);
    ev.setPolar(p, 10, 0);
    ev.setFlip(f, true);
    ev.setPolar(p, 12, undefined);
    expect(ends(now(ev, l))).toEqual([0, 0, 12, 0]);
    expect(ends(now(ev, m))).toEqual([11, 0, 11, -2]);
  });

  it('회전 0° → 30° → 120°: 기준점 (1, 1) 둘레', () => {
    const a = line(1, 1, 3, 1);
    const p = rotation(P(1, 1), P(3, 1));
    const ev = evalOf([p], [based('rotate', [a.handle], P(1, 1))], [a]);
    ev.setRotation(p, deg(30));
    ev.setRotation(p, deg(120));
    expect(now<LineEntity>(ev, a).end.x).toBeCloseTo(1 + 2 * Math.cos(deg(120)), 9);
    expect(now<LineEntity>(ev, a).end.y).toBeCloseTo(1 + 2 * Math.sin(deg(120)), 9);
  });

  it('축척: 거리 10 → 25면 기준점 (2, 0)에서 2.5배, 이어 5로 줄이면 처음의 0.5배', () => {
    const a = circle(6, 0, 1);
    const p = linear(P(0, 0), P(10, 0));
    const ev = evalOf([p], [based('scale', [a.handle], P(2, 0))], [a]);
    ev.setLinear(p, 25);
    expect(now<CircleEntity>(ev, a)).toMatchObject({ radius: 2.5, center: { x: 12, y: 0 } });
    ev.setLinear(p, 5);
    expect(now<CircleEntity>(ev, a).radius).toBeCloseTo(0.5, 9);
    expect(now<CircleEntity>(ev, a).center.x).toBeCloseTo(4, 9);
  });

  it('배열: 기운 매개변수 (3, 4)/5 방향으로 간격 5, 거리 23이면 넷', () => {
    const a = circle(0, 0, 1);
    const p = linear(P(0, 0), P(3, 4));
    const ev = evalOf([p], [{ ...ab(10, [a.handle]), kind: 'array', conns: [{ node: 1, prop: 'EndXDelta' }], columnSpacing: 5, rowSpacing: 0 }], [a]);
    ev.setLinear(p, 23);
    ev.finish();
    expect(ev.copies.map((c) => (c.entity as CircleEntity).center).map((q) => [+q.x.toFixed(9), +q.y.toFixed(9)])).toEqual([[3, 4], [6, 8], [9, 12]]);
  });
});

describe('값 세트', () => {
  const set = (o: Partial<ValueSet>): ValueSet => ({ ...FREE, ...o });

  it('거리: 목록은 그려진 값까지, 증분은 최소에서, 최소·최대로 자른다', () => {
    const at = (values: ValueSet, v: number) => {
      const p = linear(P(0, 0), P(10, 0), { values });
      const ev = evalOf([p], [], []);
      ev.setLinear(p, 7);
      ev.setLinear(p, v);
      return ev.distance(p);
    };
    const list = set({ type: 8, list: [24, 30, 36] });
    expect([1, 16, 18, 34].map((v) => at(list, v))).toEqual([10, 10, 24, 36]);
    const inc = set({ type: 7, min: 20, max: 100, increment: 15 });
    expect([1, 27, 28, 63, 400].map((v) => at(inc, v))).toEqual([20, 20, 35, 65, 100]);
  });

  it('각도: 한 바퀴 차이는 같은 각 — 목록 0°·90°·270°에 −80°는 270°, 범위 0°~270°에 −160°(= 200°)는 그대로', () => {
    const list = set({ type: 8, list: [0, deg(90), deg(270)] });
    const same = (a: number, b: number) => expect(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))).toBeLessThan(1e-9);
    same(snapAngle(list, deg(-80), 0), deg(270));
    same(snapAngle(list, deg(350), 0), 0);
    same(snapAngle(list, deg(100), 0), deg(90));
    // 목록에 없어도 그려진 각도로 돌아갈 수 있다
    same(snapAngle(set({ type: 8, list: [deg(90)] }), deg(20), deg(15)), deg(15));
    const range = set({ type: 3, min: 0, max: deg(270) });
    same(snapAngle(range, deg(-160), 0), deg(200));
    same(snapAngle(range, deg(-30), 0), 0);
    same(snapAngle(range, deg(300), 0), deg(270));
    const inc = set({ type: 7, min: deg(-45), max: deg(45), increment: deg(15) });
    same(snapAngle(inc, deg(340), 0), deg(-15));
    // 매개변수로도: 선이 270° 쪽으로 돈다
    const a = line(0, 0, 5, 0);
    const p = rotation(P(0, 0), P(5, 0), list);
    const ev = evalOf([p], [based('rotate', [a.handle], P(0, 0))], [a]);
    ev.setRotation(p, deg(-80));
    expect(ends(now(ev, a))).toEqual([0, 0, 0, -5]);
  });
});

describe('넣은 참조', () => {
  const nh = () => {
    let n = 0x9000;
    return () => (n++).toString(16).toUpperCase();
  };
  /** 폭 5·10·15·20 상자(DYN-TEST) 참조 A를 넣은 자리 */
  const open = (o: Partial<InsertEntity>) => {
    const f = dynFixture();
    const doc = loadDyn(f.text);
    const ins = doc.entityIndex.get(f.h.insA!) as InsertEntity;
    Object.assign(ins, o);
    return { f, doc, ins, get: () => doc.entityIndex.get(f.h.insA!) as InsertEntity, h: nh() };
  };

  it('축척 2·회전 90°·거울로 넣은 참조: 블록 안 거리는 그대로 20이고, 따라가는 속성은 도면에서 배율·방향대로', () => {
    // 속성 이동 동작은 0.5배: 폭 10 → 20이면 블록에서 X로 5
    for (const [scale, rotationA, dx, dy] of [
      [P(2, 2, 2), 0, 10, 0],
      [P(2, 2, 2), Math.PI / 2, 0, 10],
      [P(-1, 1, 1), 0, -5, 0],
      [P(-3, 3, 3), Math.PI, 15, 0],
    ] as const) {
      const { doc, ins, get, h } = open({ scale: { ...scale }, rotation: rotationA });
      const a0 = { ...ins.attribs[0]!.insert };
      const r = dynSetOps(doc, ins, { key: '폭', value: 20 }, h);
      applyOps(doc, r.ops);
      const p = get().attribs[0]!.insert;
      expect(p.x - a0.x).toBeCloseTo(dx, 9);
      expect(p.y - a0.y).toBeCloseTo(dy, 9);
      expect(get()).toMatchObject({ scale, rotation: rotationA });
      expect(dynProperties(doc, get())!.find((q) => q.label === '폭')!.value).toBeCloseTo(20, 9);
    }
  });

  it('같은 태그의 속성이 둘이면 저마다 제 속성 정의를 따라간다', () => {
    const { f, doc, ins, get, h } = open({});
    // 움직이지 않는 둘째 속성 정의와 그 속성
    const key = ins.block.toUpperCase();
    const def = doc.blocks.get(key)!;
    const first = def.entities.find((e) => e.type === 'ATTDEF') as AttribEntity;
    def.entities.push({ ...first, handle: '7E01', insert: P(1, 1), xdata: undefined } as unknown as Entity);
    ins.attribs = [ins.attribs[0]!, { ...ins.attribs[0]!, handle: '7E02', insert: P(1, 1), text: '둘째' }];
    const x0 = ins.attribs[0]!.insert.x;
    applyOps(doc, dynSetOps(doc, ins, { key: '폭', value: 20 }, h).ops);
    const a = get().attribs;
    expect(a.map((q) => q.text)).toEqual(['A', '둘째']);
    expect(a[0]!.insert.x - x0).toBeCloseTo(5, 9);
    expect(a[1]!.insert).toMatchObject({ x: 1, y: 1 });
    void f;
  });

  it('같은 정의의 두 참조가 다른 값을 지니고, DXF·DWG로 저장하고 다시 열어 이어 바꿔도 값이 맞다', () => {
    const { f, doc, get, h } = open({});
    applyOps(doc, dynSetOps(doc, get(), [{ key: '폭', value: 15 }, { key: '각도', value: deg(90) }], h).ops);
    const width = (d: typeof doc, i: string) => dynProperties(d, d.entityIndex.get(i) as InsertEntity)!.find((q) => q.label === '폭')!.value;
    for (const back of [readDxf(writeDxf(doc, { version: 'AC1032' }).data), readDwg(writeDwg(doc, { version: 'AC1032' }).data)]) {
      expect(width(back, f.h.insA!)).toBeCloseTo(15, 9);
      expect(width(back, f.h.insB!)).toBeCloseTo(20, 9);
      applyOps(back, dynSetOps(back, back.entityIndex.get(f.h.insB!) as InsertEntity, { key: '폭', value: 5 }, nh()).ops);
      expect(width(back, f.h.insB!)).toBeCloseTo(5, 9);
      expect(width(back, f.h.insA!)).toBeCloseTo(15, 9);
    }
  });
});

