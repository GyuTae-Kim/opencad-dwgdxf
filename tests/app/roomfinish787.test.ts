// @vitest-environment jsdom
/**
 * 787차: 방의 벽에 난 문과 창을 찾아 걸레받이와 벽면적을 셈한다. 방은 모두 안쪽 4000 × 3000이고 답은 그 치수에서 손으로 셈했다(둘레 14000).
 * 두 줄 벽은 두께 200으로 방 밖에 놓인다. 자리는 아래 벽(y = 0)에 난다
 */
import { describe, expect, it } from 'vitest';
import { type CadDocument, type Entity, MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { createNewDocument } from '../../src/core/newdoc';
import { isWallName, saysOf, waysOf } from '../../src/edit/hatch/doorways';
import type { RoomRule } from '../../src/app/roomrule';
import { H, define, insertOf, put } from './nestmodel';
import { type Choice, spotsIn } from '../../src/app/roomfinish';
import { desk, reopen } from './roomdesk';

type XY = readonly [number, number];
type Draw = Entity[];
const at = ([x, y]: XY) => ({ x, y, z: 0 });
const L = (a: XY, b: XY, layer = '0'): Entity => ({ ...entityDefaults(), type: 'LINE', handle: H(), layer, start: at(a), end: at(b) }) as unknown as Entity;
const path = (pts: readonly XY[], layer = '0', closed = true): Entity =>
  ({ ...entityDefaults(), type: 'LWPOLYLINE', handle: H(), layer, ...packLw(pts.map(([x, y]) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 }))), closed, plinegen: false, constantWidth: 0, elevation: 0 }) as unknown as Entity;
const box = (x0: number, y0: number, x1: number, y1: number, layer = '0'): Entity => path([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], layer);
/** 가운데 c, 반지름 r, 각은 도 */
const arc = (c: XY, r: number, from: number, to: number, layer = '0', linetype?: string): Entity =>
  ({ ...entityDefaults(), type: 'ARC', handle: H(), layer, center: at(c), radius: r, startAngle: (from * Math.PI) / 180, endAngle: (to * Math.PI) / 180, thickness: 0, ...(linetype ? { linetype } : {}) }) as unknown as Entity;

/** 아래 벽의 자리들을 비운 방. 마구리까지 그린다. 두 줄 벽이면 바깥 면도 같은 데서 끊긴다 */
function room(holes: readonly XY[] = [], { thick = 200, capped = true, layer = '0' } = {}): Draw {
  const cut = (y: number, x0: number, x1: number): Draw => {
    const xs = [x0, ...holes.flat(), x1];
    return Array.from({ length: xs.length / 2 }, (_, i) => L([xs[2 * i]!, y], [xs[2 * i + 1]!, y], layer));
  };
  const side: Draw = [path([[0, 0], [0, 3000], [4000, 3000], [4000, 0]], layer, false), ...cut(0, 0, 4000)];
  if (!thick) return side;
  const t = thick;
  return [...side, path([[-t, -t], [-t, 3000 + t], [4000 + t, 3000 + t], [4000 + t, -t]], layer, false), ...cut(-t, -t, 4000 + t), ...(capped ? holes.flat().map((x) => L([x, 0], [x, -t], layer)) : [])];
}
/** 방 안으로 여는 문짝과 호. 경첩은 왼쪽 */
const inward = (x: number, r: number, layer = '0'): Draw => [L([x, 0], [x, r], layer), arc([x, 0], r, 0, 90, layer)];
/** 밖으로 여는 문. 경첩은 바깥 면(y = -200)의 왼쪽 */
const outward = (x: number, r: number, y = -200, layer = '0'): Draw => [L([x, y], [x, y - r], layer), arc([x, y], r, 270, 360, layer)];
const rows = (x0: number, x1: number, ys: readonly number[], layer = '0'): Draw => ys.map((y) => L([x0, y], [x1, y], layer));

interface Seen {
  skirt: number;
  door: number[];
  open: number[];
  window: number[];
  unsure: number[];
  loose: number;
  /** 둘레가 문짝이나 벽 속을 따라가 확실하지 않다고 하는지 */
  odd: boolean;
}
/** 방 한가운데 위쪽을 눌러 찾은 것 */
function look(ents: Draw, { rule = {}, prep = () => {}, k = 1, ins = 4, p = [3000, 2500] }: { rule?: Partial<RoomRule>; prep?: (d: CadDocument) => void; k?: number; ins?: number; p?: XY } = {}) {
  const doc = createNewDocument('metric');
  prep(doc);
  put(doc, ...ents);
  const { rooms, l } = desk(doc, 'a.dwg', ins);
  l.finish.on = true;
  l.rule = { ...l.rule, ...rule };
  const q = { x: p[0] * k, y: p[1] * k };
  const got = rooms.add(l, { space: MODEL_SPACE, vp: '', p: q, px: 20 * k, view: [q.x - 9000 * k, q.y - 7000 * k, q.x + 9000 * k, q.y + 7000 * k], to: (v: XY) => v } as never);
  if (typeof got === 'string') throw new Error(got);
  return { rooms, l, r: got.room };
}
function find(ents: Draw, how: Parameters<typeof look>[1] = {}): Seen {
  const { rooms, l, r } = look(ents, how);
  const mm = (v: number): number => Math.round(v / (how?.k ?? 1));
  const of = (kind: string): number[] => r.walls!.ways.filter((w) => w.kind === kind).map((w) => mm(w.w)).sort((a, b) => a - b);
  return { skirt: mm(rooms.quantity(l, r)!.skirt), door: of('door'), open: of('open'), window: of('window'), unsure: of('unsure'), loose: r.walls!.loose.n, odd: ((r.walls as { odd?: unknown[] }).odd ?? []).length > 0 };
}
const none: Seen = { skirt: 14000, door: [], open: [], window: [], unsure: [], loose: 0, odd: false };
/** 어긋난 것만 모아 한 번에 본다 */
function same(table: Record<string, [Draw, Partial<Seen>, Parameters<typeof look>[1]?]>): void {
  const wrong = Object.entries(table).flatMap(([name, [ents, want, how]]) => {
    const [got, all] = [JSON.stringify(find(ents, how)), JSON.stringify({ ...none, ...want })];
    return got === all ? [] : [`${name}: ${got} 이어야 할 것 ${all}`];
  });
  expect(wrong).toEqual([]);
}
const HOLE: XY = [1000, 1900];

describe('문의 폭은 걸레받이에서 빠진다', () => {
  it('문짝과 호로 그린 문: 안팎 · 문턱 · 두 짝 · 문틀 · 두꺼운 문짝', () => {
    same({
      안으로: [[...room([HOLE]), ...inward(1000, 900)], { skirt: 13100, door: [900] }],
      밖으로: [[...room([HOLE]), ...outward(1000, 900)], { skirt: 13100, door: [900] }],
      '밖으로, 문턱 두 줄': [[...room([HOLE]), ...outward(1000, 900), ...rows(...HOLE, [0, -200])], { skirt: 13100, door: [900] }],
      '두 짝': [[...room([[1000, 2600]]), ...inward(1000, 800), L([2600, 0], [2600, 800]), arc([2600, 0], 800, 90, 180)], { skirt: 12400, door: [1600] }],
      // 문틀 40씩, 문짝의 두께 40: 벽에서 벽까지는 900이고 호의 반지름은 820
      '문틀과 두꺼운 문짝': [[...room([HOLE]), box(1000, -200, 1040, 0), box(1860, -200, 1900, 0), box(1040, 0, 1080, 820), arc([1040, 0], 820, 0, 90)], { skirt: 13100, door: [900] }],
      '마구리 없는 벽 끝': [[...room([HOLE], { capped: false }), ...inward(1000, 900)], { skirt: 13100, door: [900] }],
      '한 줄 벽': [[...room([HOLE], { thick: 0 }), ...inward(1000, 900)], { skirt: 13100, door: [900] }],
      // 문짝이 옆벽에 붙었다: 문짝 뒤의 벽도 걸레받이가 있다
      '구석에 단 문': [[...room([[0, 900]], { thick: 0 }), ...inward(0, 900)], { skirt: 13100, door: [900] }],
    });
  });
  it('숨은선으로 그린 호, 가로로만 줄인 블록(타원의 호), 피트 도면', () => {
    const dash = (d: CadDocument): void => void d.linetypes.set('HIDDEN', { name: 'HIDDEN', handle: 'LT9', description: '', patternLength: 9, elements: [{ length: 6 }, { length: -3 }] } as never);
    const block = (d: CadDocument): void => define(d, 'DOOR-1000', inward(0, 1000));
    // 인치 도면: 같은 방을 통째로 25.4분의 1로 넣는다
    const [k, all] = [1 / 25.4, { s: [1 / 25.4, 1 / 25.4, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 } as const];
    const small = (d: CadDocument): void => define(d, 'PLAN', [...room([HOLE]), ...outward(1000, 900)]);
    same({
      숨은선: [[...room([HOLE]), L([1000, 0], [1000, 900]), arc([1000, 0], 900, 0, 90, '0', 'HIDDEN'), L([1000, 0], [1900, 0])], { skirt: 13100, door: [900] }, { prep: dash }],
      '줄인 블록': [[...room([HOLE]), insertOf('DOOR-1000', { at: [1000, 0, 0], s: [0.9, 1, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 })], { skirt: 13100, door: [900] }, { prep: block }],
      '인치 도면': [[insertOf('PLAN', { at: [0, 0, 0], ...all })], { skirt: 13100, door: [900] }, { prep: small, k, ins: 1 }],
    });
  });
  it('막고 잰 열린 자리: 아무것도 없으면 트인 데, 문짝만 떠 있으면 문, 벽으로 고르지 않은 도면층의 문짝도 본다', () => {
    const gap = { gap: 1000 };
    same({
      '트인 데': [room([HOLE]), { skirt: 13100, open: [900] }, { rule: gap }],
      '문짝만': [[...room([HOLE]), L([1000, 0], [1450, 779])], { skirt: 13100, door: [900] }, { rule: gap }],
      // 두 벽이 다 모서리 앞에서 끝났다: 모서리까지 이어 막은 것은 문인지 알 수 없다
      '모서리의 틈': [[path([[0, 500], [0, 3000], [4000, 3000], [4000, 0], [400, 0]], '0', false)], { unsure: [900] }, { rule: gap }],
      '벽 도면층만': [[...room([HOLE], { layer: 'WALL' }), ...inward(1000, 900, 'DOOR')], { skirt: 13100, door: [900] }, { rule: { ...gap, layers: { only: true, names: new Set(['WALL']) } } }],
    });
  });
});

describe('창은 걸레받이에 남고, 모르는 것은 빼지 않고 말한다', () => {
  it('두 면과 유리, 유리 두 줄, 마구리 없는 벽의 창, 한 줄 벽에 걸친 네모, 이름으로 아는 창', () => {
    const wide: XY = [1000, 2800];
    same({
      '네 줄': [[...room([wide]), ...rows(...wide, [0, -80, -120, -200])], { window: [1800] }],
      '유리 두 줄': [[...room([wide]), ...rows(...wide, [-80, -120])], { window: [1800] }],
      '마구리 없음': [[...room([wide], { capped: false }), ...rows(...wide, [0, -100, -200])], { window: [1800] }],
      '한 줄 벽의 네모': [[...room([wide], { thick: 0 }), box(1000, -50, 2800, 50)], { window: [1800] }],
      '창 도면층의 한 줄': [[...room([wide]), ...rows(...wide, [-100], '창')], { window: [1800] }],
    });
  });
  it('줄 하나로 막힌 자리와 어긋나 겹친 두 짝은 모른다고 하고, 이름이 있으면 그것을 따른다', () => {
    const wide: XY = [1000, 2800];
    const sashes = (layer?: string): Draw => [box(1000, -100, 1950, -60, layer), box(1850, -140, 2800, -100, layer), ...rows(...wide, [0, -200], layer)];
    same({
      '안쪽 줄만': [[...room([wide]), ...rows(...wide, [0])], { unsure: [1800] }],
      // 둘레가 유리까지 들어갔다 나온 길이가 아니라 곧은 폭을 센다
      '유리 한 줄': [[...room([wide]), ...rows(...wide, [-100])], { unsure: [1800] }],
      '두 짝': [[...room([wide]), ...sashes()], { unsure: [1800] }],
      '문 도면층의 두 짝': [[...room([wide]), ...sashes('A-DOOR')], { skirt: 12200, door: [1800] }],
      '창호 도면층의 두 짝': [[...room([wide]), ...sashes('창호')], { unsure: [1800] }],
      '문 가운데에 그은 창의 줄': [[...room([HOLE]), ...outward(1000, 900), ...rows(...HOLE, [0, -80, -120, -200])], { unsure: [900] }],
    });
  });
});

describe('구석에 붙은 것과 가려진 것', () => {
  it('구석까지 벽이 거의 남지 않은 창도, 벽 하나를 다 차지한 창도 말한다', () => {
    const [near, touch]: XY[] = [[50, 1850], [0, 1800]];
    same({
      '50 떨어진 안쪽 줄': [[...room([near]), ...rows(...near, [0])], { unsure: [1800] }],
      '구석에 닿은 두 면과 유리': [[...room([touch], { capped: false }), ...rows(...touch, [0, -100, -200])], { window: [1800] }],
      '50 떨어진 두 면과 유리': [[...room([near]), ...rows(...near, [0, -100, -200])], { window: [1800] }],
      // 벽 전체에 유리의 줄이 있으면 마감선일 수도 있다
      '벽 하나를 다 차지한 창': [[...room([[0, 4000]]), ...rows(0, 4000, [0, -100, -200])], { unsure: [4000] }],
    });
  });
  it('구석에 달아 옆벽에 붙여 연 두꺼운 문짝도 문이다. 그 문짝이 옆벽의 창을 가렸으면 확실하지 않다', () => {
    const door: Draw = [box(0, 0, 40, 900), arc([0, 0], 900, 0, 90)];
    const side = (...left: XY[]): Draw => [...rows(900, 4000, [0]), path([[4000, 0], [4000, 3000], [0, 3000]], '0', false), ...left.map(([a, b]) => L([0, a], [0, b]))];
    same({
      '두꺼운 문짝': [[...side([0, 3000]), ...door], { skirt: 13100, door: [900] }],
      // 옆벽의 네모난 창 600 ~ 1500이 문짝 뒤에서 시작한다
      '가려진 창': [[...side([0, 600], [1500, 3000]), box(-50, 600, 50, 1500), ...door], { ...find([...side([0, 600], [1500, 3000]), box(-50, 600, 50, 1500), ...door]), odd: true }],
    });
  });
  it('옆벽과 나란히 열린 문짝을 벽 끝으로 보고 막은 방과, 벽 속까지 붙은 둘레는 확실하지 않다', () => {
    const through = (...all: XY[]) => all.map(([x, y], i) => ({ k: 'line' as const, a: { x, y }, b: { x: all[(i + 1) % all.length]![0], y: all[(i + 1) % all.length]![1] } }));
    const ring = (a: number, b: number, c: number, d: number) => through([a, b], [c, b], [c, d], [a, d]);
    const [inner, outer] = [ring(0, 0, 4000, 3000), ring(-200, -200, 4200, 3200)];
    const odd = (loop: typeof inner, ink: typeof inner, bars: { x: number; y: number }[][] = []): boolean => waysOf(loop, ink.map((pc) => ({ pc, says: null })), { bars }, 400).odd.length > 0;
    // 한 줄 벽의 문 300 ~ 1300에서 왼쪽 경첩의 문짝이 왼쪽 벽과 나란히 열렸다
    const leaf = through([300, 0], [1300, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 1000], [300, 1000]);
    expect([odd(leaf, [...leaf, ...through([0, 0], [0, 1000]), ...through([0, 0], [300, 0])], [[{ x: 0, y: 1000 }, { x: 300, y: 1000 }]]), odd(inner, [...inner, ...outer]), odd(outer, [...inner, ...outer])]).toEqual([true, false, true]);
  });
});

describe('문이 아닌 것은 벽 그대로다', () => {
  it('구석의 기둥과 가구 곁의 벽, 벽 뒤에 붙은 옆방의 가구는 들어간 자리가 아니다', () => {
    same({
      '구석의 기둥': [[...room(), box(0, 0, 400, 400)], {}],
      '한 줄 벽의 기둥': [[...room([], { thick: 0 }), box(0, 0, 400, 400)], {}],
      '구석의 가구와 문': [[...room([HOLE]), ...outward(1000, 900), box(3400, 0, 4000, 300)], { skirt: 13100, door: [900] }],
      '옆방의 가구': [[...room(), box(3700, -500, 4000, -200)], {}],
      '한 줄 벽 너머의 가구': [[...room([], { thick: 0 }), box(3700, -300, 4000, 0)], {}],
    });
  });
  it('덧기둥 · 벽감 · 붙박이 가구 · 둥근 구석 · 부채꼴 · 벽 속의 마감선 · 옆방의 가구', () => {
    same({
      // 벽에서 300 나온 기둥: 양옆이 더 든다
      덧기둥: [[...room(), path([[1500, 0], [1500, 300], [1900, 300], [1900, 0]], '0', false)], { skirt: 14600 }],
      벽감: [[path([[0, 0], [0, 3000], [4000, 3000], [4000, 0], [1900, 0], [1900, -100], [1000, -100], [1000, 0]]), box(-200, -200, 4200, 3200)], { skirt: 14200 }],
      '벽에 붙은 가구': [[...room(), box(1000, 0, 2800, 600, '가구')], { skirt: 15200 }],
      // 반지름 900의 둥근 구석: 1800이 빠지고 4분의 1 원이 든다
      '둥근 구석': [[L([900, 0], [4000, 0]), path([[4000, 0], [4000, 3000], [0, 3000], [0, 900]], '0', false), arc([900, 900], 900, 180, 270)], { skirt: Math.round(14000 - 1800 + 450 * Math.PI) }],
      '구석의 부채꼴 샤워실': [[...room([], { thick: 0 }), arc([0, 0], 900, 0, 90)], { skirt: Math.round(14000 - 1800 + 450 * Math.PI) }],
      '벽 속의 마감선': [[...room(), box(-60, -60, 4060, 3060)], {}],
      '벽 너머의 가구': [[...room(), box(1000, -350, 2000, -260)], {}],
    });
  });
  it('문 곁의 폭이 같은 벽 토막과, 옆방에서 우리 벽에 나란히 열린 문짝', () => {
    same({
      // 두 문 사이의 벽도 900
      '두 문 사이': [[...room([[500, 1400], [2300, 3200]]), ...inward(500, 900), ...outward(2300, 900), ...rows(2300, 3200, [0])], { skirt: 12200, door: [900, 900] }],
      // 옆방의 문: 경첩이 왼쪽 벽의 바깥 면에서 150 떨어진 데 있고 문짝이 그 벽과 나란하다
      '나란히 열린 문짝': [[...room(), L([-350, 1000], [-350, 1900]), arc([-350, 1000], 900, 90, 180), L([-1250, 1000], [-350, 1000])], {}],
    });
  });
  it('따로 선 기둥은 이름이 기둥일 때만 넣고, 가구는 수를 말한다', () => {
    const { rooms, l, r } = look([...room(), box(2000, 1000, 2400, 1400, '기둥'), box(500, 1500, 1500, 2500, '가구'), box(3300, 500, 3700, 900)]);
    expect([rooms.quantity(l, r)!.skirt, r.walls!.loose]).toEqual([14000 + 1600, { n: 2, per: 4000 + 1600 }]);
  });
});

describe('높이와 벽면적', () => {
  const ents = [...room([HOLE, [2300, 3500]]), ...inward(1000, 900), ...rows(2300, 3500, [0, -100, -200])];
  it('드는 높이가 다 있을 때만 셈하고, 방만의 높이가 먼저이고, 문이 천장보다 높으면 천장까지만 뺀다', () => {
    const { rooms, l, r } = look(ents);
    const q = () => ((x) => [x.wall === null ? null : Math.round(x.wall), x.lack])(rooms.quantity(l, r)!);
    const out: unknown[] = [q()];
    for (const f of [{ tall: 2400 }, { door: 2100 }, { window: 1200 }, { door: 9999 }]) {
      Object.assign(l.finish, f);
      out.push(q());
    }
    r.tall = 3000;
    Object.assign(l.finish, { door: 2100 });
    out.push(q());
    // 문 900 × 2100, 창 1200 × 1200
    expect(out).toEqual([
      [null, ['tall', 'door', 'window']], [null, ['door', 'window']], [null, ['window']], [14000 * 2400 - 900 * 2100 - 1200 * 1200, []],
      [14000 * 2400 - 900 * 2400 - 1200 * 1200, []], [14000 * 3000 - 900 * 2100 - 1200 * 1200, []],
    ]);
  });
  it('끄고 있으면 문과 창을 찾지 않는다', () => {
    const { rooms, l } = look(ents);
    l.finish.on = false;
    l.rooms = [];
    const p = { x: 3000, y: 2500 };
    const got = rooms.add(l, { space: MODEL_SPACE, vp: '', p, px: 20, view: [-6000, -4500, 12000, 9500], to: (v: unknown) => v } as never) as { room: { walls: unknown; per: number } };
    expect([got.room.walls, Math.round(got.room.per)]).toEqual([null, Math.round(14000 - 900 + 900 + 450 * Math.PI)]);
  });
});

describe('788차: 막을 틈을 넓게 넣어 막은 선이 방을 가로질렀으면 확실하지 않다고 한다', () => {
  it('방 안으로 길게 나온 벽의 끝에서 건너편 벽까지 막은 선', () => {
    // 폭 200인 벽이 아래 벽에서 h만큼 나와 방을 1900과 1900으로 나누고, 남은 틈을 막았다. 그 선은 트인 데로 세지 않는다
    const spur = (h: number): Draw => [path([[0, 0], [0, 3000], [4000, 3000], [4000, 0], [2100, 0], [2100, h], [1900, h], [1900, 0], [0, 0]])];
    same({
      '틈 1000': [spur(2000), { skirt: 9800, unsure: [1000], odd: true }, { rule: { gap: 1000 } }],
      '틈 1300, 넓은 틈': [spur(1700), { skirt: 9800, unsure: [1300], odd: true }, { rule: { gap: 3300 } }],
    });
  });
  it('창의 귀 · 미닫이 짝의 끝 · 붙박이 가구의 변에서 건너편 벽까지는 789차부터 막지 않아, 틈을 넓게 넣어도 답이 분명하다', () => {
    const wide: XY = [1000, 2800];
    same({
      '네모난 창': [[...room([HOLE], { thick: 0 }), box(1000, -60, 1900, 60)], { window: [900] }, { rule: { gap: 3000 } }],
      '미닫이 짝': [[...room([HOLE], { thick: 0 }), box(1000, -40, 1495, 0), box(1405, 0, 1900, 40), L([1000, 0], [1900, 0])], { unsure: [900] }, { rule: { gap: 3000 } }],
      // 14000 − 700
      '두 줄 벽의 창': [[...room([wide, [3200, 3900]]), ...rows(...wide, [-80, -120])], { skirt: 13300, open: [700], window: [1800] }, { rule: { gap: 3300 } }],
      // 14000 − 900 + 가구의 두 옆면 700씩
      '가구의 변': [[...room([[3000, 3900]], { thick: 0 }), box(1200, 0, 1600, 700)], { skirt: 14500, open: [900] }, { rule: { gap: 2700 } }],
      '두 자리 사이의 좁은 벽': [[...room([[400, 1600], [1800, 3000]]), path([[1600, 0], [1600, -200], [1800, -200], [1800, 0]], '0', false)], { skirt: 11600, open: [1200, 1200] }, { rule: { gap: 3300 } }],
    });
  });
  it('벽의 바깥 면에서 막은 두 짝 문의 문간 옆면은 걸레받이가 아니고, 구석에서 다른 문과 만난 호 없는 문짝도 문이다', () => {
    const pair = [box(1000, -1100, 1040, -200), arc([1000, -200], 900, 270, 360), box(2760, -1100, 2800, -200), arc([2800, -200], 900, 180, 270)];
    const corner = [path([[0, 800], [0, 3000], [4000, 3000], [4000, 0], [900, 0]], '0', false), L([0, 0], [0, 800]), L([0, 0], [-400, 692.82]), L([900, 0], [900, -900]), arc([900, 0], 900, 180, 270)];
    same({
      '바깥 면의 두 짝': [[...room([[1000, 2800]]), ...pair], { skirt: 12200, door: [1800] }, { rule: { gap: 2500 } }],
      '바깥 면의 두 짝, 넓은 틈': [[...room([[1000, 2800]]), ...pair], { skirt: 12200, door: [1800] }, { rule: { gap: 4000 } }],
      '구석의 두 문': [corner, { skirt: 12300, door: [800, 900] }],
    });
  });
  it('벽의 줄 위에 놓인 넓은 자리는 그대로 트인 데다', () => {
    const gap = { rule: { gap: 3000 } };
    same({
      '두 줄 벽, 좁게 남은 벽': [room([[100, 2500]]), { skirt: 11600, open: [2400] }, gap],
      '한 줄 벽의 두 자리': [room([[600, 2400], [2600, 3500]], { thick: 0 }), { skirt: 11300, open: [900, 1800] }, { rule: { gap: 2000 } }],
      '문과 나란한 자리': [[...room([[300, 1200], [1400, 3400]]), ...inward(300, 900)], { skirt: 11100, door: [900], open: [2000] }, { rule: { gap: 2200 } }],
    });
  });
});

it('이름은 낱말로 떼어 읽는다', () => {
  const says = Object.fromEntries(['A-DOOR', 'D900', '문', '현관문', '창문', '창', 'A-WIN-FRAME', 'GLAZING', '창호', 'DOOR_WINDOW', '문자', '창고', '방문자', 'WINDING', 'XREF|DOOR', '门', '窗', 'ドア'].map((k) => [k, saysOf(k)]));
  expect(says).toEqual({ 'A-DOOR': 'door', D900: null, 문: 'door', 현관문: 'door', 창문: 'window', 창: 'window', 'A-WIN-FRAME': 'window', GLAZING: 'window', 창호: 'either', DOOR_WINDOW: 'either', 문자: null, 창고: null, 방문자: null, WINDING: null, 'XREF|DOOR': 'door', 门: 'door', 窗: 'window', ドア: 'door' });
  expect(['WALL', 'A-COLS', '기둥', '벽체', 'COL', 'COLOR', '벽지', '가구'].map(isWallName)).toEqual([true, true, true, true, true, false, false, false]);
  expect(tableKey('door')).toBe('DOOR');
});

describe('모르는 자리를 정한다', () => {
  /** 방 하나를 LINE으로: 아래 벽의 1000 ~ 2800이 줄 하나로 막혔다. s = 크기, x = 옮긴 거리, from = 그 자리의 왼쪽 끝, more = 더 그은 줄의 깊이 */
  const plan = (s = 1, x = 0, from = 1000, more: number[] = []): CadDocument => {
    const doc = createNewDocument('metric');
    const at = ([a, b]: XY): XY => [(a + x) * s, b * s];
    const all: [XY, XY][] = [
      [[0, 0], [0, 3000]], [[0, 3000], [4000, 3000]], [[4000, 3000], [4000, 0]], [[-200, -200], [-200, 3200]], [[-200, 3200], [4200, 3200]], [[4200, 3200], [4200, -200]],
      ...[0, -200].flatMap((y): [XY, XY][] => [[[y, y], [from, y]], [[2800, y], [4000 - y, y]]]), [[from, 0], [from, -200]], [[2800, 0], [2800, -200]], ...[0, ...more].map((y): [XY, XY] => [[from, y], [2800, y]]),
    ];
    put(doc, ...all.map(([a, b]) => L(at(a), at(b))));
    return doc;
  };
  const press = async (doc: CadDocument) => {
    const { rooms, l } = desk(doc, '평면도.dwg');
    l.finish = { on: true, sched: false, given: [], tall: 2400, door: 2100, window: 1200 };
    const got = rooms.add(l, { space: MODEL_SPACE, vp: '', p: { x: 2000, y: 1500 }, px: 20, view: [-6000, -4500, 12000, 9500], to: (v: unknown) => v } as never) as { room: { id: number } };
    await rooms.fresh(l);
    return { rooms, l, id: got.room.id };
  };
  it('문 · 창 · 트인 데 · 벽으로 정하면 그대로 셈하고, 되돌리면 다시 모르는 자리다', async () => {
    const { rooms, l, id } = await press(plan());
    const r = rooms.find(l, id)!;
    const told = (as: Choice | null): unknown[] => {
      rooms.settle(l, id, spotsIn(r.walls!)[0]!, as);
      const [row] = rooms.rows(l);
      const q = rooms.quantity(l, r)!;
      return [as, Math.round(q.skirt), Math.round(q.wall! / 1e3), row!.fin!.unsure.length, row!.fin!.said.map((s) => `${s.as} ${Math.round(s.w)}`).join()];
    };
    expect((['door', 'window', 'open', 'wall', null] as const).map(told)).toEqual([
      // 둘레 14000, 높이 2400, 문은 1800 × 2100, 창은 1800 × 1200
      ['door', 12200, 29820, 0, 'door 1800'], ['window', 14000, 31440, 0, 'window 1800'], ['open', 12200, 29820, 0, 'open 1800'], ['wall', 14000, 33600, 0, 'wall 1800'], [null, 14000, 33600, 1, ''],
    ]);
  });
  it('창호표의 부호가 말하면 그것으로 정하고(818차), 사용자가 정한 것이 먼저다. 끄거나 모르는 부호면 모르는 자리다', async () => {
    const got = async (mark: string, sched = true): Promise<unknown> => {
      const doc = plan();
      const write = (text: string, x: number, y: number): void => put(doc, { ...entityDefaults(), handle: H(), type: 'TEXT', insert: { x, y, z: 0 }, halign: 0, valign: 0, height: 200, text, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0 } as never);
      [['부호', '규격'], [mark, '1800x1500']].forEach((row, i) => row.forEach((t, k) => (put(doc, box(k * 3000, -5700 - i * 700, (k + 1) * 3000, -5000 - i * 700)), write(t, k * 3000 + 300, -5450 - i * 700))));
      write(mark, 1700, -700);
      const { rooms, l, id } = await press(doc);
      const seen = (): unknown[] => ((r, fin) => [r.walls!.ways[0]!.kind, r.walls!.ways[0]!.mark ?? '', Math.round(fin.skirt), Math.round(fin.wall! / 1e3), fin.said.length, fin.unsure.length])(rooms.find(l, id)!, rooms.rows(l)[0]!.fin!);
      rooms.setFinish(l, { sched });
      const first = seen();
      rooms.settle(l, id, spotsIn(rooms.find(l, id)!.walls!)[0]!, 'wall');
      const wall = seen();
      rooms.settle(l, id, spotsIn(rooms.find(l, id)!.walls!)[0]!, null);
      return [first, wall, seen()];
    };
    // 둘레 14 × 2.4에서 1.8 × 1.5를 뺀다
    const wall = ['wall', '', 14000, 33600, 1, 0];
    const none = ['unsure', '', 14000, 33600, 0, 1];
    expect([await got('AW1'), await got('SD1'), await got('XX1'), await got('AW1', false)]).toEqual([[['window', 'AW1', 14000, 30900, 0, 0], wall, ['window', 'AW1', 14000, 30900, 0, 0]], [['door', 'SD1', 12200, 30900, 0, 0], wall, ['door', 'SD1', 12200, 30900, 0, 0]], [none, wall, none], [none, wall, none]]);
  });
  it('간직한 목록에 남고, 새 판의 그 자리가 그대로면 따라가고 달라졌으면 다시 묻는다', async () => {
    const { rooms, l, id } = await press(plan());
    rooms.settle(l, id, spotsIn(rooms.find(l, id)!.walls!)[0]!, 'window');
    await rooms.fresh(l);
    rooms.keep(l);
    const after = async (doc: CadDocument, way = {}): Promise<string> => {
      const now = await reopen(doc, way);
      await now.rooms.fresh(now.l);
      return now.l.rooms.flatMap((r) => spotsIn(r.walls!).map((w) => w.kind)).join();
    };
    expect([
      await after(plan()), await after(plan(1, 7000)), await after(plan(0.001), { s: 0.001, units: 6 }),
      // 창의 폭이 달라졌다 / 폭은 같고 줄이 하나 늘었다
      await after(plan(1, 0, 1300)), await after(plan(1, 0, 1000, [-60])),
    ]).toEqual(['window', 'window', 'window', 'unsure', 'unsure']);
  });
});
